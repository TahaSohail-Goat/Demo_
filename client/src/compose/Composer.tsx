import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Navigate, useNavigate, useParams } from 'react-router';
import { smsSegments, type Channel } from '../../../shared/domain.ts';
import type { ComposeView, MessageTemplate } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { plural } from '../format.ts';
import { useWrite } from '../queries.ts';
import { CloseButton } from '../ui/CloseButton.tsx';
import { Dialog } from '../ui/Dialog.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { useToast } from '../ui/toast.ts';

const BANNER_ICON: Record<ComposeView['status'], IconName> = {
  clear: 'check',
  email: 'check',
  queued: 'clock',
  blocked: 'blocked',
  unreachable: 'blocked',
};

export function Composer() {
  const { id, channel } = useParams() as { id: string; channel: string };
  const navigate = useNavigate();
  const close = () => navigate(`/clinics/${id}`);
  const valid = channel === 'sms' || channel === 'email';

  const view = useQuery({
    queryKey: ['compose', id, channel],
    queryFn: () => api.compose(id, channel as Channel),
    enabled: valid,
    refetchInterval: 60_000, // Quiet hours can begin or end while this is open.
  });

  if (!valid) return <Navigate to={`/clinics/${id}`} replace />;

  return (
    <Dialog label="Composer" variant="panel" width={480} onClose={close}>
      {view.data ? (
        <ComposerBody clinicId={id} view={view.data} onClose={close} />
      ) : (
        <div className="panel__message">
          <CloseButton label="Close composer" onClick={close} />
          {view.isError ? <p role="alert">{view.error.message}</p> : <p role="status">Loading…</p>}
        </div>
      )}
    </Dialog>
  );
}

interface ComposerBodyProps {
  clinicId: string;
  view: ComposeView;
  onClose: () => void;
}

function ComposerBody({ clinicId, view, onClose }: ComposerBodyProps) {
  const toast = useToast();
  const [body, setBody] = useState('');
  const [template, setTemplate] = useState<MessageTemplate | null>(null);
  const draft = useRef(''); // What they had written before picking a template.

  const isText = view.channel === 'sms';
  const locked = view.status === 'blocked' || view.status === 'unreachable';

  const send = useWrite(() =>
    api.sendMessage(clinicId, {
      channel: view.channel,
      body,
      ...(template && { templateId: template.id }),
    }),
  );
  const optIn = useWrite(() => api.requestOptIn(clinicId));
  const pending = send.isPending || optIn.isPending;

  const submit = () => {
    if (view.status === 'blocked') {
      optIn.mutate(undefined, {
        onSuccess: () => {
          toast(`Opt-in emailed to ${view.firstName}`);
          onClose();
        },
      });
      return;
    }
    send.mutate(undefined, {
      onSuccess: ({ status }) => {
        toast(status === 'queued' ? 'Queued for the morning' : `Sent to ${view.firstName}`);
        onClose();
      },
    });
  };

  const pick = (choice: MessageTemplate) => {
    if (template?.id === choice.id) {
      setTemplate(null);
      setBody(draft.current);
      return;
    }
    if (!template || body !== template.body) draft.current = body;
    setTemplate(choice);
    setBody(choice.body);
  };

  const segments = smsSegments(body);
  const words = body.trim() ? body.trim().split(/\s+/).length : 0;
  const meter = isText
    ? `${plural(body.length, 'char')} · ${plural(segments, 'segment')}`
    : plural(words, 'word');

  return (
    <div className="panel">
      <header className="composer__head">
        <span className={`composer__icon composer__icon--${view.channel}`}>
          <Icon name={isText ? 'text' : 'mail'} size={16} />
        </span>
        <div>
          <h1>
            {isText ? 'Text' : 'Email'} {view.recipient}
          </h1>
          <p className="tnum">{view.subtitle}</p>
        </div>
        <CloseButton label="Close composer" onClick={onClose} />
      </header>

      <div className="composer__body">
        <div className={`banner banner--${view.status}`}>
          <Icon name={BANNER_ICON[view.status]} size={17} />
          <div>
            <strong>{view.banner.title}</strong>
            <p>{view.banner.body}</p>
          </div>
        </div>

        <div className="chips composer__templates" role="group" aria-label="Templates">
          {view.templates.map((choice) => (
            <button
              key={choice.id}
              type="button"
              className="chip"
              disabled={locked}
              aria-pressed={template?.id === choice.id}
              onClick={() => pick(choice)}
            >
              {choice.label}
            </button>
          ))}
        </div>

        <div className="composer__to">
          <span>To</span>
          <span className="tnum">{view.to ?? '—'}</span>
        </div>

        {locked ? (
          <p className="composer__locked">
            {view.status === 'blocked' ? (
              <>
                Writing is off until {view.firstName} opts in.
                <br />
                Nothing typed here could be sent anyway.
              </>
            ) : (
              'There is nowhere to send this yet.'
            )}
          </p>
        ) : (
          <label className="composer__message">
            <span>{isText ? 'Message' : 'Body'}</span>
            <textarea
              className="input"
              autoFocus
              data-autofocus
              value={body}
              maxLength={10_000}
              onChange={(event) => setBody(event.target.value)}
              placeholder={
                isText
                  ? 'Under 160 characters is one segment. Every template ends with “Reply STOP to opt out”.'
                  : 'Write your message...'
              }
            />
          </label>
        )}
        {view.footnote && <p className="composer__footnote">{view.footnote}</p>}
      </div>

      <footer className="dialog__foot">
        <span className={`tnum${isText && segments > 2 ? ' is-late' : ''}`}>{meter}</span>
        <button type="button" className="button" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="button button--primary"
          disabled={
            pending || view.status === 'unreachable' || (view.status !== 'blocked' && !body.trim())
          }
          onClick={submit}
        >
          <Icon name={view.status === 'blocked' ? 'mail' : 'send'} size={14} weight={2.1} />
          {view.primaryLabel}
        </button>
      </footer>
    </div>
  );
}
