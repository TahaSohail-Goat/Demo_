import { useId, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { SOURCES, TEMPLATE_COLUMNS } from '../../../shared/domain.ts';
import type { RowInput } from '../../../shared/types.ts';
import { api, ApiError } from '../api.ts';
import { useWrite } from '../queries.ts';
import { Field } from '../ui/Field.tsx';

const PLACEHOLDERS: RowInput = {
  state: 'WA',
  postcode: '98101',
  phone: '(425) 555-0100',
  funders: 'Premera; Molina',
};

/** The same ten fields as the sheet, checked by the same rules. */
export function OneClinicForm({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const ids = useId();
  const create = useWrite(api.createClinic);
  const errors = create.error instanceof ApiError ? create.error.fields : {};

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(event.currentTarget)) as RowInput;
    create.mutate(input, { onSuccess: ({ id }) => navigate(`/clinics/${id}`) });
  };

  return (
    <form className="dialog__form" onSubmit={submit} noValidate>
      <div className="dialog__scroll form-grid">
        {TEMPLATE_COLUMNS.map(({ field, header }) => {
          if (field === 'source') {
            return (
              <div key={field} className="field">
                <label htmlFor={`${ids}-source`}>Source (required)</label>
                <select
                  id={`${ids}-source`}
                  name="source"
                  className="input"
                  defaultValue=""
                  aria-invalid={Boolean(errors.source)}
                  aria-describedby={errors.source ? `${ids}-source-error` : undefined}
                >
                  <option value="" disabled>
                    Choose one
                  </option>
                  {SOURCES.map((source) => (
                    <option key={source}>{source}</option>
                  ))}
                </select>
                {errors.source && (
                  <p id={`${ids}-source-error`} className="field__error">
                    {errors.source}
                  </p>
                )}
              </div>
            );
          }
          if (field === 'notes') {
            return (
              <div key={field} className="field field--wide">
                <label htmlFor={`${ids}-notes`}>Notes — lands on the card</label>
                <textarea
                  id={`${ids}-notes`}
                  name="notes"
                  className="input"
                  rows={3}
                  maxLength={2000}
                />
              </div>
            );
          }
          return (
            <Field
              key={field}
              label={field === 'name' ? `${header} (required)` : header}
              name={field}
              placeholder={PLACEHOLDERS[field]}
              data-autofocus={field === 'name' || undefined}
              error={errors[field]}
            />
          );
        })}
      </div>
      <footer className="dialog__foot">
        <span>Goes into Inquiry with a fresh clock</span>
        <button type="button" className="button" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="button button--primary" disabled={create.isPending}>
          Add clinic
        </button>
      </footer>
    </form>
  );
}
