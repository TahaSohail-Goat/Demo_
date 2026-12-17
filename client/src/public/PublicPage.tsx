import type { ReactNode } from 'react';

/** The frame for pages a clinic reaches from an email, outside the CRM itself. */
export function PublicPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="public-page">
      <div className="public-page__card">
        <div className="brand">
          <div className="brand__mark" aria-hidden="true">
            T
          </div>
          <span>Therapz</span>
        </div>
        <h1>{title}</h1>
        {children}
      </div>
    </main>
  );
}
