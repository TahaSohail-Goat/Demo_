import type { Channel } from '../shared/domain.ts';
import type { Context } from './context.ts';

interface OutboundMessage {
  clinicId: string | null;
  channel: Channel;
  recipient: string;
  sender: string;
  subject?: string;
  body: string;
  /** Hold until then. Sends immediately when absent. */
  sendAt?: Date;
}

/**
 * Records an outbound message. This is the one place to connect a real provider (Gmail API,
 * Twilio): until then a "sent" message exists only in this table and nothing leaves the machine.
 */
export function deliver(ctx: Context, message: OutboundMessage): void {
  const now = ctx.now().toISOString();
  const queued = message.sendAt !== undefined;
  ctx.db
    .prepare(
      `INSERT INTO outbox (clinic_id, channel, recipient, sender, subject, body, status, send_at, sent_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      message.clinicId,
      message.channel,
      message.recipient,
      message.sender,
      message.subject ?? null,
      message.body,
      queued ? 'queued' : 'sent',
      message.sendAt?.toISOString() ?? now,
      queued ? null : now,
    );
}
