import { randomUUID } from 'node:crypto';
import { firstName, STAGE, type Channel, type Source } from '../shared/domain.ts';
import type { ComposeView, MessageTemplate } from '../shared/types.ts';
import { getClinicRow, type ClinicRow } from './clinics.ts';
import { getRep, logActivity, type Context } from './context.ts';
import { transaction } from './db.ts';
import { HttpError } from './errors.ts';
import { deliver } from './outbox.ts';
import { isQuietHours, localTime, nextTextingWindow, shortDate } from './time.ts';

const ARRIVED_BY: Record<Source, string> = {
  Facebook: 'a Facebook lead form',
  Google: 'a Google search ad',
  Indeed: 'their job posts on Indeed',
  Website: 'the website inquiry form',
  Referral: 'a referral',
};

const EMAIL_SUBJECTS: Record<string, string> = {
  intro: 'Therapz and your clinic',
  'demo-follow-up': 'After the demo',
  'contract-nudge': 'Re: Service Agreement',
};

function displayPhone(e164: string): string {
  return e164.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');
}

function templatesFor(
  channel: Channel,
  { to, me, clinic }: { to: string; me: string; clinic: string },
): MessageTemplate[] {
  if (channel === 'sms') {
    // Plain ASCII on purpose: one curly quote drops a segment from 160 characters to 70.
    const text = (id: string, label: string, middle: string) => ({
      id,
      label,
      body: `Hi ${to}, ${me} from Therapz. ${middle} Reply STOP to opt out`,
    });
    return [
      text('demo-reminder', 'Demo reminder', 'A quick reminder about our demo. Still good?'),
      text('nudge', 'Quick nudge', 'Any questions I can clear up for you?'),
      text('confirm-time', 'Confirm a time', 'What time works for a quick call this week?'),
    ];
  }
  const email = (id: string, label: string, middle: string) => ({
    id,
    label,
    body: `Hi ${to},\n\n${middle}\n\n${me}`,
  });
  return [
    email(
      'intro',
      'Intro after inquiry',
      `Thanks for reaching out about ${clinic}. Therapz handles scheduling, session notes and billing in one place, and your RBTs can use it on an iPad.\n\nCould you spare 20 minutes this week for me to show you?`,
    ),
    email(
      'demo-follow-up',
      'Demo follow-up',
      `Thank you for the time on the demo. What would you need to see next to know whether Therapz is right for ${clinic}?`,
    ),
    email(
      'contract-nudge',
      'Contract nudge',
      `The service agreement for ${clinic} is ready when you are. If your counsel has questions, send them my way and I will get you answers.`,
    ),
  ];
}

/**
 * Decides what may be sent to this contact right now. The composer renders this and sending
 * re-checks it, so the screen and the rule cannot drift apart.
 */
export function composeView(ctx: Context, clinicId: string, channel: Channel): ComposeView {
  return viewFor(ctx, getClinicRow(ctx, clinicId), channel);
}

function viewFor(ctx: Context, clinic: ClinicRow, channel: Channel): ComposeView {
  const me = getRep(ctx, ctx.me);
  const myName = firstName(me.name);
  const recipient = clinic.contact_name ?? clinic.name;
  const first = clinic.contact_name ? firstName(clinic.contact_name) : null;
  const they = first ?? 'the contact';
  const place = [clinic.city, clinic.state].filter(Boolean).join(', ');
  const phone = clinic.phone && displayPhone(clinic.phone);
  const to = channel === 'email' ? clinic.email : phone;

  const base = {
    channel,
    recipient,
    firstName: they,
    to,
    subtitle: [to, place].filter(Boolean).join(' · ') || clinic.name,
    templates: templatesFor(channel, { to: first ?? 'there', me: myName, clinic: clinic.name }),
    primaryLabel: 'Send',
    footnote: null,
  };

  if (!to) {
    return {
      ...base,
      status: 'unreachable',
      banner: {
        title: `No ${channel === 'email' ? 'email address' : 'mobile number'} on file`,
        body: `Add one under “About the clinic” on ${clinic.name}, then come back here.`,
      },
    };
  }

  if (channel === 'email') {
    // No consent gate here: an inquiry is consent to be replied to.
    return {
      ...base,
      status: 'email',
      subtitle: `${to} · from ${me.email}`,
      banner: {
        title: `Sends as ${myName}, not as no-reply`,
        body: `It goes out from ${me.email}, so it threads into the existing conversation and ${they} can simply hit reply.`,
      },
    };
  }

  if (!clinic.sms_consent_at) {
    const asked = clinic.opt_in_requested_at;
    return {
      ...base,
      status: 'blocked',
      banner: asked
        ? {
            title: `Opt-in emailed ${shortDate(asked)}, not confirmed yet`,
            body: `Texting opens the moment ${they} confirms from the email.`,
          }
        : {
            title: 'No SMS consent on file',
            body: `${recipient} came in through ${ARRIVED_BY[clinic.source]}, which is not consent to be texted. Email the one-click opt-in instead — it gets recorded the moment ${they} confirms.`,
          },
      primaryLabel: asked ? 'Resend opt-in' : 'Request opt-in',
    };
  }

  const now = ctx.now();
  const time = localTime(clinic.state, now);
  const where = clinic.city ?? clinic.state ?? 'Pacific time';

  if (isQuietHours(clinic.state, now)) {
    const opens = localTime(clinic.state, nextTextingWindow(clinic.state, now));
    return {
      ...base,
      status: 'queued',
      banner: {
        title: `Quiet hours — ${time} in ${where}`,
        body: `Outside 8am–9pm where they are. Sending queues it for ${opens} their time rather than waking someone.`,
      },
      primaryLabel: `Queue for ${opens}`,
      footnote: `Nothing is lost — it sits in the queue and goes out at ${opens} their time.`,
    };
  }

  return {
    ...base,
    status: 'clear',
    banner: {
      title: `Consent on file — ${clinic.sms_consent_source ?? 'recorded'}`,
      body: `${time} in ${where}. Fine to send now.`,
    },
  };
}

export function sendMessage(
  ctx: Context,
  clinicId: string,
  message: { channel: Channel; body: string; templateId?: string | undefined },
): { status: 'sent' | 'queued' } {
  return transaction(ctx.db, () => {
    const clinic = getClinicRow(ctx, clinicId);
    const view = viewFor(ctx, clinic, message.channel);
    if (view.status === 'blocked' || view.status === 'unreachable') {
      throw new HttpError(409, view.banner.title);
    }

    const sender = getRep(ctx, ctx.me).email;

    if (message.channel === 'email') {
      const fallback =
        clinic.stage >= STAGE.sentContract ? 'Re: Service Agreement' : 'A note from Therapz';
      const subject = EMAIL_SUBJECTS[message.templateId ?? ''] ?? fallback;
      deliver(ctx, {
        clinicId,
        channel: 'email',
        recipient: clinic.email!,
        sender,
        subject,
        body: message.body,
      });
      logActivity(ctx, clinicId, { kind: 'sent', title: `Sent: ${subject}`, body: message.body });
      return { status: 'sent' };
    }

    const sendAt =
      view.status === 'queued' ? nextTextingWindow(clinic.state, ctx.now()) : undefined;
    deliver(ctx, {
      clinicId,
      channel: 'sms',
      recipient: clinic.phone!,
      sender,
      body: message.body,
      ...(sendAt && { sendAt }),
    });
    logActivity(ctx, clinicId, {
      kind: 'sent',
      title: sendAt
        ? `Text queued for ${localTime(clinic.state, sendAt)} their time`
        : `Text sent to ${view.firstName}`,
      body: message.body,
    });
    return { status: sendAt ? 'queued' : 'sent' };
  });
}

export function requestOptIn(ctx: Context, clinicId: string): void {
  transaction(ctx.db, () => {
    const clinic = getClinicRow(ctx, clinicId);
    if (clinic.sms_consent_at) throw new HttpError(409, 'Consent is already on file.');
    if (!clinic.phone) throw new HttpError(409, 'There is no mobile number to opt in.');
    if (!clinic.email) throw new HttpError(409, 'There is no email address to send the opt-in to.');

    const token = clinic.opt_in_token ?? randomUUID();
    ctx.db
      .prepare('UPDATE clinics SET opt_in_token = ?, opt_in_requested_at = ? WHERE id = ?')
      .run(token, ctx.now().toISOString(), clinicId);

    const me = getRep(ctx, ctx.me);
    const link = `/opt-in/${token}`;
    deliver(ctx, {
      clinicId,
      channel: 'email',
      recipient: clinic.email,
      sender: me.email,
      subject: 'Can we text you?',
      body: `Confirm that ${firstName(me.name)} at Therapz may text ${displayPhone(clinic.phone)}: ${link}`,
    });
    logActivity(ctx, clinicId, {
      kind: 'sent',
      title: 'Sent: Can we text you?',
      body: `One-click opt-in emailed to ${clinic.email}.`,
      link,
    });
  });
}

function clinicByOptIn(ctx: Context, token: string): ClinicRow & { phone: string } {
  const row = ctx.db.prepare('SELECT * FROM clinics WHERE opt_in_token = ?').get(token) as
    (ClinicRow & { phone: string }) | undefined;
  if (!row) throw new HttpError(404, 'This opt-in link is no longer valid.');
  return row;
}

export function getOptIn(ctx: Context, token: string) {
  const clinic = clinicByOptIn(ctx, token);
  return {
    clinic: clinic.name,
    phoneEnding: clinic.phone.slice(-4),
    confirmed: clinic.sms_consent_at !== null,
  };
}

export function confirmOptIn(ctx: Context, token: string): void {
  transaction(ctx.db, () => {
    const clinic = clinicByOptIn(ctx, token);
    if (clinic.sms_consent_at) return;
    ctx.db
      .prepare('UPDATE clinics SET sms_consent_at = ?, sms_consent_source = ? WHERE id = ?')
      .run(ctx.now().toISOString(), 'confirmed the opt-in email', clinic.id);
    logActivity(ctx, clinic.id, {
      kind: 'received',
      title: 'Opted in to texts',
      body: `Confirmed for ${displayPhone(clinic.phone)}.`,
    });
  });
}
