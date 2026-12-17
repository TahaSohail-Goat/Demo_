import type { ClinicDetail } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { shortDate } from '../format.ts';
import { useWrite } from '../queries.ts';
import { useToast } from '../ui/toast.ts';

function openedLabel(opens: number): string {
  if (opens === 0) return 'Not opened';
  if (opens === 1) return 'Opened';
  return opens === 2 ? 'Opened twice' : `Opened ${opens} times`;
}

export function ContractCard({ clinic }: { clinic: ClinicDetail }) {
  const toast = useToast();
  const { contract } = clinic;
  const send = useWrite(() => api.sendContract(clinic.id));
  const onSend = () =>
    send.mutate(undefined, {
      onSuccess: () => toast(contract ? 'Signing link resent' : 'Agreement sent'),
    });

  if (!contract) {
    return (
      <div className="box contract">
        <div className="contract__head">
          <span>Therapz Service Agreement</span>
          <span className="tag tone--grey">Not sent</span>
        </div>
        <button
          type="button"
          className="contract__action"
          disabled={send.isPending}
          onClick={onSend}
        >
          Send the agreement →
        </button>
      </div>
    );
  }

  const status = contract.signedAt
    ? { text: 'Signed', tone: 'green' }
    : contract.opens > 0
      ? { text: 'Opened, not signed', tone: 'amber' }
      : { text: 'Sent, not opened', tone: 'grey' };
  const steps = [
    { label: 'Sent', at: contract.sentAt },
    { label: openedLabel(contract.opens), at: contract.lastOpenedAt },
    { label: 'Signed', at: contract.signedAt },
  ];

  return (
    <div className="box contract">
      <div className="contract__head">
        <span>Therapz Service Agreement</span>
        <span className={`tag tone--${status.tone}`}>{status.text}</span>
      </div>
      <ol className="contract__steps">
        {steps.map(({ label, at }) => (
          <li key={label} className={at ? 'is-done' : undefined}>
            <i />
            <span>{label}</span>
            <small className="tnum">{at ? shortDate(at) : '—'}</small>
          </li>
        ))}
      </ol>
      {!contract.signedAt && (
        <button
          type="button"
          className="contract__action"
          disabled={send.isPending}
          onClick={onSend}
        >
          Resend the signing link →
        </button>
      )}
    </div>
  );
}
