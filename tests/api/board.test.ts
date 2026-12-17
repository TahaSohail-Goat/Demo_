import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { isOverClock, needsOwner, STAGE } from '../../shared/domain.ts';
import type { ClinicCard } from '../../shared/types.ts';
import { runDueJobs } from '../../server/jobs.ts';
import { DAY } from '../../server/time.ts';
import { MIDDAY, useApp } from './harness.ts';

const app = useApp();
beforeEach(app.reset);

const card = async (id: string): Promise<ClinicCard> =>
  (await app.get('/board')).body.clinics.find((c: ClinicCard) => c.id === id);

describe('board', () => {
  it('matches the headline counts in the design', async () => {
    const { clinics } = (await app.get('/board')).body as { clinics: ClinicCard[] };
    const open = clinics.filter((c) => c.stage < STAGE.closedWon);
    assert.equal(clinics.length, 15);
    assert.equal(open.length, 12);
    assert.equal(open.filter(isOverClock).length, 6);
    assert.equal(open.filter(needsOwner).length, 3);
  });

  it('shows the quote until discovery, then the figures', async () => {
    assert.match((await card('soundbridge')).quote!, /Drowning/);
    const qualified = await card('cedarsummit');
    assert.equal(qualified.quote, null);
    assert.equal(qualified.facts, '68 clients · 5 BCBA · 24 RBT · on Sheets + Jane');
  });

  it('derives each flag from the record', async () => {
    assert.deepEqual((await card('sunrise')).flag, {
      tone: 'amber',
      text: 'In the AE lane with no account owner',
    });
    assert.deepEqual((await card('evergreen')).flag, {
      tone: 'red',
      text: 'Contract sent 9 days ago · never opened',
    });
    assert.match((await card('northstar')).flag!.text, /clause 8/);
    assert.equal((await card('lakeside')).flag!.text, 'Revisit May 2027 — comes back on its own');
  });
});

describe('moving a clinic', () => {
  it('restarts the clock and logs the move', async () => {
    const moved = await app.put('/clinics/coastal/stage', { stage: STAGE.demoScheduled });
    assert.equal(moved.status, 200);
    const after = (await app.get('/clinics/coastal')).body;
    assert.equal(after.stage, STAGE.demoScheduled);
    assert.equal(after.days, 0);
    assert.ok(after.demoBookedAt);
    assert.equal(after.activity[0].title, 'Moved to Demo Scheduled');
    assert.equal(after.activity[0].body, 'After 6 days in Call or Email.');
  });

  it('asks for an owner only when it crosses into a lane where nobody is accountable', async () => {
    const move = async (id: string, stage: number) =>
      (await app.put(`/clinics/${id}/stage`, { stage })).body.needsOwner;
    assert.equal(await move('coastal', STAGE.demoCompleted), true);
    assert.equal(await move('coastal', STAGE.demoCompleted + 1), false, 'same lane');
    assert.equal(await move('anchorpoint', STAGE.demoCompleted), false, 'already has an AE');
    assert.equal(await move('cedarsummit', STAGE.closedLost), false, 'closed');
  });

  it('rejects a stage that does not exist', async () => {
    assert.equal((await app.put('/clinics/coastal/stage', { stage: 10 })).status, 400);
    assert.equal((await app.put('/clinics/nobody/stage', { stage: 1 })).status, 404);
  });

  it('brings a lost clinic back to Inquiry on its revisit date', async () => {
    assert.equal((await app.put('/clinics/lakeside/revisit', { date: '2026-12-17' })).status, 422);
    assert.equal((await app.put('/clinics/coastal/revisit', { date: '2027-01-05' })).status, 409);
    assert.equal((await app.put('/clinics/lakeside/revisit', { date: '2027-01-05' })).status, 204);

    app.setClock(new Date('2027-01-03T19:00:00Z'));
    runDueJobs(app.ctx);
    assert.equal((await card('lakeside')).stage, STAGE.closedLost);

    app.setClock(new Date('2027-01-05T19:00:00Z'));
    runDueJobs(app.ctx);
    const back = await card('lakeside');
    assert.equal(back.stage, STAGE.inquiry);
    assert.equal(back.days, 0);
  });
});

describe('owners', () => {
  const assign = (id: string, role: string, rep: string | null) =>
    app.put(`/clinics/${id}/owner`, { role, rep });

  it('rotation picks the least loaded rep and skips anyone out of office', async () => {
    const { reps } = (await app.get('/board')).body;
    const load = (id: string) => reps.find((r: { id: string }) => r.id === id);
    assert.deepEqual([load('JW').openDeals, load('JW').backOn], [0, '2026-12-21']);
    assert.ok(load('DK').openDeals < load('MR').openDeals);

    assert.equal((await assign('sunrise', 'AE', 'auto')).status, 204);
    const after = await card('sunrise');
    assert.equal(after.ae, 'DK');
    assert.equal(after.sdr, 'AL', 'the sourcing SDR stays on');
    assert.equal(after.flag, null);
  });

  it('puts a rep back in rotation the day they return', async () => {
    app.setClock(new Date(MIDDAY.getTime() + 4 * DAY));
    await assign('sunrise', 'AE', 'auto');
    assert.equal((await card('sunrise')).ae, 'JW');
  });

  it('notifies the new owner, and does nothing when the owner is unchanged', async () => {
    const notices = () =>
      app.ctx.db
        .prepare("SELECT subject FROM outbox WHERE recipient = 'dev@therapz.com'")
        .all()
        .map((row) => row.subject);
    await assign('sunrise', 'AE', 'DK');
    await assign('sunrise', 'AE', 'DK');
    assert.deepEqual(notices(), ['Sunrise Spectrum Services is yours']);
  });

  it('sends a clinic back to the pool', async () => {
    await assign('northstar', 'AE', null);
    const after = await card('northstar');
    assert.deepEqual([after.ae, after.sdr], [null, 'PT']);
  });

  it('refuses the wrong role and unknown people', async () => {
    assert.equal((await assign('sunrise', 'AE', 'AL')).status, 400);
    assert.equal((await assign('sunrise', 'AE', 'ZZ')).status, 400);
  });
});

describe('notes, blockers and details', () => {
  it('a blocking note leads the panel until it is resolved', async () => {
    const note = { title: 'Budget frozen', body: 'Until January.', blocking: true };
    assert.equal((await app.post('/clinics/cascade/notes', note)).status, 204);
    const { blocker } = (await app.get('/clinics/cascade')).body;
    assert.equal(blocker.title, 'Budget frozen');
    assert.equal(blocker.raisedBy, 'Maya Reyes');
    assert.equal((await card('cascade')).flag!.text, 'Budget frozen');

    const resolve = `/clinics/cascade/blockers/${blocker.id}/resolve`;
    assert.equal((await app.post(resolve)).status, 204);
    assert.equal((await app.post(resolve)).status, 404);
    assert.equal((await card('cascade')).flag, null);
  });

  it('refuses an empty note', async () => {
    const note = { title: '  ', body: '', blocking: false };
    assert.equal((await app.post('/clinics/cascade/notes', note)).status, 400);
  });

  const details = {
    contactName: 'Dana Whitfield',
    contactTitle: '',
    email: 'dana@soundbridge.com',
    phone: '(425) 555-0142',
    sites: 1,
    clients: 40,
    bcba: 2,
    rbt: 11,
    system: 'Paper',
    funders: ['Premera'],
    nextStep: '',
  };

  it('saves discovery figures, and consent survives a reformatted number', async () => {
    assert.equal((await app.put('/clinics/soundbridge/details', details)).status, 204);
    assert.equal((await card('soundbridge')).facts, '40 clients · 2 BCBA · 11 RBT · on Paper');
    assert.equal((await app.get('/clinics/soundbridge')).body.contact.smsConsent, true);
  });

  it('drops SMS consent when the number changes', async () => {
    await app.put('/clinics/soundbridge/details', { ...details, phone: '425 555 0199' });
    const { contact } = (await app.get('/clinics/soundbridge')).body;
    assert.deepEqual([contact.phone, contact.smsConsent], ['+14255550199', false]);
  });

  it('names the field that is wrong', async () => {
    const bad = await app.put('/clinics/soundbridge/details', { ...details, phone: '12' });
    assert.equal(bad.status, 422);
    assert.ok(bad.body.fields.phone);
  });
});

describe('API hygiene', () => {
  it('answers unknown routes and malformed requests with JSON errors', async () => {
    assert.equal((await app.get('/nope')).body.error, 'There is nothing at that address.');
    assert.equal((await app.get('/clinics/nobody')).status, 404);
    assert.equal((await app.post('/clinics', [])).status, 400);
  });

  it('refuses writes driven from another site', async () => {
    const res = await app.post('/clinics/evergreen/contract', undefined, {
      'Sec-Fetch-Site': 'cross-site',
    });
    assert.equal(res.status, 403);
  });
});
