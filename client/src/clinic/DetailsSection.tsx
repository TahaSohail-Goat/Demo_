import { useState, type FormEvent } from 'react';
import { displayPhone } from '../../../shared/domain.ts';
import type { ClinicDetail } from '../../../shared/types.ts';
import { api, ApiError, type DetailsInput } from '../api.ts';
import { useWrite } from '../queries.ts';
import { Field } from '../ui/Field.tsx';

/** What used to crowd the card: funders, figures, and how to reach them. */
export function DetailsSection({ clinic }: { clinic: ClinicDetail }) {
  const [editing, setEditing] = useState(false);
  const { figures, contact } = clinic;
  const rows: [string, string | number | null][] = [
    ['Active clients', figures.clients],
    ['BCBAs', figures.bcba],
    ['RBTs', figures.rbt],
    ['Running on', figures.system],
    ['Funders', clinic.funders.join(', ') || null],
    ['Email', contact.email],
    ['Mobile', contact.phone && displayPhone(contact.phone)],
  ];

  return (
    <section className="section">
      <h2>
        About the clinic
        {!editing && (
          <button type="button" className="link-button" onClick={() => setEditing(true)}>
            Edit
          </button>
        )}
      </h2>
      {editing ? (
        <DetailsForm clinic={clinic} onDone={() => setEditing(false)} />
      ) : (
        <div className="box details">
          {clinic.quote && <p className="details__quote">{clinic.quote}</p>}
          <dl>
            {rows.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className="tnum">{value ?? '—'}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  );
}

function DetailsForm({ clinic, onDone }: { clinic: ClinicDetail; onDone: () => void }) {
  const save = useWrite((input: DetailsInput) => api.saveDetails(clinic.id, input));
  const errors = save.error instanceof ApiError ? save.error.fields : {};

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    const count = (name: string) => (text(name) === '' ? null : Number(text(name)));
    save.mutate(
      {
        contactName: text('contactName'),
        contactTitle: text('contactTitle'),
        email: text('email'),
        phone: text('phone'),
        sites: count('sites') ?? 1,
        clients: count('clients'),
        bcba: count('bcba'),
        rbt: count('rbt'),
        system: text('system'),
        funders: text('funders')
          .split(/[;,]/)
          .map((funder) => funder.trim())
          .filter(Boolean),
        nextStep: text('nextStep'),
      },
      { onSuccess: onDone },
    );
  };

  const { figures, contact } = clinic;
  const numeric = { type: 'number', min: 0, max: 100000 };
  const field = (name: string, value: string | number | null) => ({
    name,
    defaultValue: value ?? '',
    error: errors[name],
  });

  return (
    <form className="box form-grid" onSubmit={submit}>
      <Field label="Active clients" {...field('clients', figures.clients)} {...numeric} autoFocus />
      <Field label="Locations" {...field('sites', clinic.sites)} {...numeric} min={1} max={1000} />
      <Field label="BCBAs" {...field('bcba', figures.bcba)} {...numeric} />
      <Field label="RBTs" {...field('rbt', figures.rbt)} {...numeric} />
      <Field label="Running on" {...field('system', figures.system)} />
      <Field label="Funders" {...field('funders', clinic.funders.join('; '))} />
      <Field label="Contact name" {...field('contactName', contact.name)} />
      <Field label="Contact title" {...field('contactTitle', contact.title)} />
      <Field label="Email" {...field('email', contact.email)} />
      <Field label="Mobile" {...field('phone', contact.phone && displayPhone(contact.phone))} />
      <Field label="Next step" {...field('nextStep', clinic.nextStep)} />
      <div className="form-grid__foot">
        {contact.smsConsent && <p>Changing the mobile clears the consent to text it.</p>}
        <button type="button" className="button" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="button button--primary" disabled={save.isPending}>
          Save
        </button>
      </div>
    </form>
  );
}
