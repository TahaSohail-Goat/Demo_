import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { api } from '../api.ts';
import { useWrite } from '../queries.ts';
import { PublicPage } from './PublicPage.tsx';

/** Consent needs a click: email scanners open links, so opening the page must not count. */
export function OptInPage() {
  const { token } = useParams() as { token: string };
  const request = useQuery({ queryKey: ['opt-in', token], queryFn: () => api.optIn(token) });
  const confirm = useWrite(() => api.confirmOptIn(token));

  if (!request.data) {
    return (
      <PublicPage title="Can we text you?">
        <p role="status">{request.error?.message ?? 'Loading…'}</p>
      </PublicPage>
    );
  }
  const { clinic, phoneEnding, confirmed } = request.data;
  if (confirmed) {
    return (
      <PublicPage title="You’re opted in">
        <p role="status">
          Therapz can now text the number ending {phoneEnding}. Reply STOP to any text to opt out.
        </p>
      </PublicPage>
    );
  }
  return (
    <PublicPage title="Can we text you?">
      <p>
        Therapz would like to text the number ending <strong>{phoneEnding}</strong> about {clinic}.
        Message and data rates may apply. Reply STOP at any time to opt out.
      </p>
      <button
        type="button"
        className="button button--primary"
        disabled={confirm.isPending}
        onClick={() => confirm.mutate(undefined)}
      >
        Yes, you can text me
      </button>
    </PublicPage>
  );
}
