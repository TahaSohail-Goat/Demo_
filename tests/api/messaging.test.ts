import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { firstName, smsSegments } from '../../shared/domain.ts';
import { runDueJobs } from '../../server/jobs.ts';
import { isQuietHours, nextTextingWindow } from '../../server/time.ts';
import { NIGHT, useApp } from './harness.ts';

const app = useApp();
beforeEach(app.reset);

const compose = async (id: string, channel = 'sms') =>
  (await app.get(`/clinics/${id}/compose/${channel}`)).body;
const text = (id: string, body = 'Hello') =>
  app.post(`/clinics/${id}/messages`, { channel: 'sms', body });
const outbox = () =>
  app.ctx.db.prepare('SELECT status, send_at, sent_at FROM outbox ORDER BY id').all();
const logged = async (id: string, title: string) => {
  const { activity } = (await app.get(`/clinics/${id}`)).body;
  return activity.filter((entry: { title: string }) => entry.title === title).length;
};

describe('what may be sent', () => {
  it('blocks a text without consent, on the screen and on send', async () => {
    const view = await compose('evergreen');
    assert.equal(view.status, 'blocked');
    assert.match(view.banner.body, /Sofia Marchetti came in through a Facebook lead form/);
    assert.equal(view.primaryLabel, 'Request opt-in');
    assert.equal((await text('evergreen')).status, 409);
    assert.equal(outbox().length, 0);
  });

  it('sends straight away with consent in texting hours', async () => {
    const view = await compose('soundbridge');
    assert.equal(view.status, 'clear');
    assert.equal(view.banner.title, 'Consent on file — ticked the opt-in box');
    assert.equal(view.banner.body, '11:00 AM in Renton. Fine to send now.');
    assert.equal((await text('soundbridge')).body.status, 'sent');
  });

  it('queues in quiet hours and releases once at 8:00 AM their time', async () => {
    app.setClock(NIGHT);
    const view = await compose('northstar');
    assert.equal(view.status, 'queued');
    assert.equal(view.banner.title, 'Quiet hours — 10:00 PM in Sacramento');
    assert.equal(view.primaryLabel, 'Queue for 8:00 AM');

    assert.equal((await text('northstar')).body.status, 'queued');
    assert.equal(outbox()[0]!.send_at, '2026-12-18T16:00:00.000Z');

    runDueJobs(app.ctx);
    assert.equal(outbox()[0]!.status, 'queued');
    app.setClock(new Date('2026-12-18T16:00:30Z'));
    runDueJobs(app.ctx);
    runDueJobs(app.ctx);
    assert.equal(outbox()[0]!.status, 'sent');
    assert.equal(await logged('northstar', 'Queued text went out'), 1);
  });

  it('cancels a queued text if consent went away in the meantime', async () => {
    app.setClock(NIGHT);
    await text('northstar');
    app.ctx.db.exec("UPDATE clinics SET sms_consent_at = NULL WHERE id = 'northstar'");
    app.setClock(new Date('2026-12-18T16:00:30Z'));
    runDueJobs(app.ctx);
    assert.equal(outbox()[0]!.status, 'cancelled');
  });

  it('has no consent gate on email', async () => {
    const view = await compose('evergreen', 'email');
    assert.equal(view.status, 'email');
    assert.equal(view.banner.title, 'Sends as Maya, not as no-reply');
    const sent = await app.post('/clinics/evergreen/messages', {
      channel: 'email',
      body: 'Hi Sofia',
      templateId: 'contract-nudge',
    });
    assert.equal(sent.body.status, 'sent');
    assert.equal(await logged('evergreen', 'Sent: Re: Service Agreement'), 1);
  });

  it('refuses an empty message', async () => {
    assert.equal((await text('soundbridge', '   ')).status, 400);
  });

  it('keeps every SMS template to one segment with the opt-out line', async () => {
    for (const template of (await compose('soundbridge')).templates) {
      assert.ok(template.body.endsWith('Reply STOP to opt out'));
      assert.equal(smsSegments(template.body), 1, template.label);
    }
  });
});

describe('opt-in', () => {
  it('opens texting the moment the contact confirms, once', async () => {
    assert.equal((await app.post('/clinics/evergreen/opt-in')).status, 204);
    const waiting = await compose('evergreen');
    assert.equal(waiting.status, 'blocked');
    assert.equal(waiting.primaryLabel, 'Resend opt-in');

    const { link } = (await app.get('/clinics/evergreen')).body.activity[0];
    const path = `/public${link}`;
    assert.deepEqual((await app.get(path)).body, {
      clinic: 'Evergreen Behavior Studio',
      phoneEnding: '0153',
      confirmed: false,
    });
    assert.equal((await compose('evergreen')).status, 'blocked', 'viewing is not consenting');

    await app.post(path);
    await app.post(path);
    assert.equal((await compose('evergreen')).status, 'clear');
    assert.equal(await logged('evergreen', 'Opted in to texts'), 1);
  });

  it('refuses a made-up link', async () => {
    assert.equal((await app.post('/public/opt-in/nope')).status, 404);
  });
});

describe('contracts', () => {
  it('tracks sent, opened and signed', async () => {
    assert.equal((await app.post('/clinics/meridian/contract')).status, 204);
    const { contract } = (await app.get('/clinics/meridian')).body;
    const path = `/public/contracts/${contract.token}`;
    assert.equal((await app.get(path)).body.clinic, 'Meridian Behavior Health');

    await app.post(`${path}/open`);
    await app.post(`${path}/open`);
    assert.equal((await app.get('/clinics/meridian')).body.contract.opens, 2);

    assert.equal((await app.post(`${path}/sign`, { name: 'S' })).status, 400);
    assert.equal((await app.post(`${path}/sign`, { name: 'Samir Haddad' })).status, 204);
    assert.equal((await app.post(`${path}/sign`, { name: 'Samir Haddad' })).status, 409);
    const after = (await app.get('/clinics/meridian')).body;
    assert.equal(after.contract.signedName, 'Samir Haddad');
    assert.equal(after.flag.tone, 'green');
    assert.equal((await app.post('/clinics/meridian/contract')).status, 409, 'already signed');
  });

  it('resends the same link rather than starting a second agreement', async () => {
    const before = (await app.get('/clinics/evergreen')).body.contract;
    await app.post('/clinics/evergreen/contract');
    const after = (await app.get('/clinics/evergreen')).body;
    assert.deepEqual(after.contract, before);
    assert.match(after.activity[0].title, /^Signing link resent/);
  });
});

describe('texting hours', () => {
  const at = (iso: string) => new Date(iso);

  it('follows the clinic’s own time zone', () => {
    const nineInBoston = at('2026-12-17T14:00:00Z');
    assert.equal(isQuietHours('MA', nineInBoston), false);
    assert.equal(isQuietHours('WA', nineInBoston), true);
  });

  it('is open from 8:00 AM up to, not including, 9:00 PM', () => {
    assert.equal(isQuietHours('WA', at('2026-12-17T15:59:59Z')), true);
    assert.equal(isQuietHours('WA', at('2026-12-17T16:00:00Z')), false);
    assert.equal(isQuietHours('WA', at('2026-12-18T04:59:59Z')), false);
    assert.equal(isQuietHours('WA', at('2026-12-18T05:00:00Z')), true);
  });

  it('needs both coasts to be awake when the state is unknown', () => {
    assert.equal(isQuietHours(null, at('2026-12-17T14:00:00Z')), true);
    assert.equal(isQuietHours(null, at('2026-12-18T02:30:00Z')), true);
    assert.equal(isQuietHours(null, at('2026-12-17T19:00:00Z')), false);
  });

  it('lands on 8:00 AM across a daylight-saving change', () => {
    // Clocks go forward overnight, so 8:00 AM is UTC-7 even though the text was written in UTC-8.
    const next = nextTextingWindow('WA', at('2027-03-14T06:00:00Z'));
    assert.equal(next.toISOString(), '2027-03-14T15:00:00.000Z');
  });
});

describe('text helpers', () => {
  it('counts segments the way carriers bill them', () => {
    assert.equal(smsSegments(''), 0);
    assert.equal(smsSegments('a'.repeat(160)), 1);
    assert.equal(smsSegments('a'.repeat(161)), 2);
    assert.equal(smsSegments('a'.repeat(307)), 3);
    assert.equal(smsSegments('“' + 'a'.repeat(69)), 1);
    assert.equal(smsSegments('“' + 'a'.repeat(70)), 2);
  });

  it('greets people without their honorific', () => {
    assert.equal(firstName('Dr. Luis Alvarez'), 'Luis');
    assert.equal(firstName('Drew Park'), 'Drew');
  });
});
