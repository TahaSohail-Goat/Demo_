import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { api } from '../api.ts';
import { shortDate } from '../format.ts';
import { useWrite } from '../queries.ts';
import { Field } from '../ui/Field.tsx';
import { PublicPage } from './PublicPage.tsx';

const TITLE = 'Therapz Service Agreement';

export function SignPage() {
  const { token } = useParams() as { token: string };
  const contract = useQuery({
    queryKey: ['contract', token],
    queryFn: () => api.publicContract(token),
  });
  const sign = useWrite((name: string) => api.signContract(token, name));
  const [name, setName] = useState('');

  // Count one open per visit, even though development runs effects twice.
  const counted = useRef(false);
  const loaded = contract.data !== undefined;
  useEffect(() => {
    if (!loaded || counted.current) return;
    counted.current = true;
    api.openContract(token).catch(() => {}); // Tracking must never get in the way of signing.
  }, [loaded, token]);

  if (!contract.data) {
    return (
      <PublicPage title={TITLE}>
        <p role="status">{contract.error?.message ?? 'Loading…'}</p>
      </PublicPage>
    );
  }

  const { clinic, contactName, sentAt, signedAt, signedName } = contract.data;
  if (signedAt) {
    return (
      <PublicPage title="Signed, thank you">
        <p role="status">
          {signedName} signed for {clinic} on {shortDate(signedAt)}. Your account executive will be
          in touch about kickoff.
        </p>
      </PublicPage>
    );
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    sign.mutate(name);
  };

  return (
    <PublicPage title={TITLE}>
      <p>
        Prepared for <strong>{clinic}</strong>
        {contactName && `, attention ${contactName}`}. Sent {shortDate(sentAt)}.
      </p>
      <ol className="agreement">
        <li>Therapz provides scheduling, session notes and billing for the clinic’s locations.</li>
        <li>The clinic owns its data and may export it at any time during the agreement.</li>
        <li>On leaving, the clinic has 30 days to export its records before they are deleted.</li>
      </ol>
      <p className="agreement__note">
        Placeholder terms for demonstration. They are not a legal agreement.
      </p>
      <form onSubmit={submit}>
        <Field
          label="Type your full name to sign"
          value={name}
          autoComplete="name"
          maxLength={120}
          onChange={(event) => setName(event.target.value)}
        />
        <button
          type="submit"
          className="button button--primary"
          disabled={name.trim().length < 2 || sign.isPending}
        >
          Sign agreement
        </button>
      </form>
    </PublicPage>
  );
}
