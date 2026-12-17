import { useState, type ChangeEvent, type DragEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { SOURCES, TEMPLATE_COLUMNS } from '../../../shared/domain.ts';
import type { ImportPreview, ImportRow } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { plural } from '../format.ts';
import { useWrite } from '../queries.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { useToast } from '../ui/toast.ts';

const ROW_ICON: Record<ImportRow['status'], { name: IconName; label: string }> = {
  ready: { name: 'check', label: 'Ready' },
  duplicate: { name: 'skipped', label: 'Skipped' },
  invalid: { name: 'blocked', label: 'Needs fixing' },
};

const ALL_OF = new Intl.ListFormat('en-US');
const ONE_OF = new Intl.ListFormat('en-US', { type: 'disjunction' });

function tallyOf({ ready, duplicates, invalid, rows, splitAcross }: ImportPreview): string {
  if (ready < rows.length) {
    return `${ready} ready · ${duplicates} already here · ${invalid} need fixing`;
  }
  return splitAcross.length
    ? `${ready} ready · split across ${ALL_OF.format(splitAcross)}`
    : `${ready} ready`;
}

function importLabel(preview: ImportPreview | undefined): string {
  if (!preview?.ready) return 'Import';
  return preview.invalid > 0
    ? `Import the ${plural(preview.ready, 'clean row')}`
    : `Import ${plural(preview.ready, 'clinic')}`;
}

export function BulkUpload({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const check = useMutation({ mutationFn: api.previewImport });
  const commit = useWrite(api.commitImport);
  const preview = check.data;
  const idle = check.isPending ? 'Checking the sheet…' : 'No sheet yet';

  const submit = () =>
    commit.mutate(preview!.id, {
      onSuccess: ({ imported }) => {
        toast(`${plural(imported, 'clinic')} added to Inquiry`);
        onClose();
      },
    });

  return (
    <>
      <div className="dialog__scroll">
        {preview ? (
          <Results preview={preview} onFile={check.mutate} />
        ) : (
          <EmptyState error={check.error?.message} busy={check.isPending} onFile={check.mutate} />
        )}
      </div>
      <footer className="dialog__foot">
        <span role="status">{preview ? tallyOf(preview) : idle}</span>
        <button type="button" className="button" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="button button--primary"
          disabled={!preview?.ready || commit.isPending}
          onClick={submit}
        >
          {importLabel(preview)}
        </button>
      </footer>
    </>
  );
}

function FileInput({ onFile, disabled }: { onFile: (file: File) => void; disabled?: boolean }) {
  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // So choosing the same file again, once fixed, still counts.
    if (file) onFile(file);
  };
  return (
    <input
      type="file"
      accept=".xlsx,.xls"
      className="visually-hidden"
      disabled={disabled}
      onChange={onChange}
    />
  );
}

interface EmptyStateProps {
  error: string | undefined;
  busy: boolean;
  onFile: (file: File) => void;
}

function EmptyState({ error, busy, onFile }: EmptyStateProps) {
  const [over, setOver] = useState(false);
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    const file = event.dataTransfer.files[0];
    if (file && !busy) onFile(file);
  };

  return (
    <>
      <div className="template-card">
        <span className="template-card__icon">
          <Icon name="document" size={19} weight={1.9} />
        </span>
        <div>
          <strong>Start from the Therapz template</strong>
          <p>
            Ten columns in a fixed order. A sheet that doesn’t match is refused before a single row
            is read, so a renamed or reordered header never silently imports into the wrong field.
          </p>
        </div>
        <a href="/api/imports/template.xlsx" download className="button button--primary">
          <Icon name="download" size={14} weight={2.1} />
          Download .xlsx
        </a>
      </div>

      {error && (
        <div className="banner banner--blocked" role="alert">
          <Icon name="blocked" size={17} />
          <div>
            <strong>That sheet was refused</strong>
            <p>{error}</p>
          </div>
        </div>
      )}

      <label
        className={`dropzone${over ? ' dropzone--over' : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        <FileInput onFile={onFile} disabled={busy} />
        <Icon name="upload" size={24} weight={1.8} />
        <strong>{busy ? 'Checking the sheet…' : 'Drop the filled-in sheet here'}</strong>
        <span>
          or <u>choose a file</u> · .xlsx or .xls · up to 2,000 rows
        </span>
      </label>

      <section className="section">
        <h2>What the template expects</h2>
        <ol className="spec">
          {TEMPLATE_COLUMNS.map(({ field, header, rule }, index) => (
            <li key={field} className={rule.startsWith('required') ? 'is-required' : undefined}>
              <b>{String.fromCharCode(65 + index)}</b>
              <span>{header}</span>
              <small>{rule || '—'}</small>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

function summaryOf({ rows, ready, invalid }: ImportPreview): { title: string; body: string } {
  const total = rows.length;
  if (ready === total) {
    return {
      title: `${total === 1 ? 'The only row matches' : `All ${total} rows match`} the template`,
      body: 'Headers, order and every value check out. Nothing here is already on the board.',
    };
  }
  return {
    title: `${ready} of ${plural(total, 'row')} ${ready === 1 ? 'is' : 'are'} ready to import`,
    body:
      invalid > 0
        ? 'The sheet is the right shape — these are problems inside the rows, so the good ones can still go in.'
        : 'The rest are already here, so they will be skipped.',
  };
}

function Results({ preview, onFile }: { preview: ImportPreview; onFile: (file: File) => void }) {
  const { rows, invalid } = preview;
  const clean = preview.ready === rows.length;
  const summary = summaryOf(preview);

  return (
    <>
      <div className={`banner banner--${clean ? 'clear' : 'queued'} import-bar`}>
        <Icon name={clean ? 'check' : 'warning'} size={16} />
        <div>
          <strong>{summary.title}</strong>
          <p>{summary.body}</p>
        </div>
        <span className="import-bar__file tnum">
          <span title={preview.filename}>{preview.filename}</span>
          {plural(rows.length, 'row')} · headers match
        </span>
        <label className="button button--small">
          <FileInput onFile={onFile} />
          <Icon name="upload" size={13} />
          Replace
        </label>
      </div>

      <div className="box import-table">
        <table>
          <thead>
            <tr>
              <th>
                <span className="visually-hidden">Status</span>
              </th>
              <th>Row</th>
              <th>Clinic name</th>
              <th>Where</th>
              <th>Source</th>
              <th>What we found</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.row} className={`is-${row.status}`}>
                <td>
                  <Icon {...ROW_ICON[row.status]} size={14} weight={2.3} />
                </td>
                <td className="tnum">{row.row}</td>
                <td>{row.name}</td>
                <td className="tnum">{row.where || '—'}</td>
                <td className={row.badSource ? 'is-wrong' : undefined}>{row.source}</td>
                <td>{row.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {invalid > 0 && (
        <p className="import-help">
          Fix {invalid === 1 ? 'the row' : `the ${invalid} rows`} in your own sheet and upload
          again, or{' '}
          <a href={`/api/imports/${preview.id}/failed.xlsx`} download>
            download just the failed rows
          </a>{' '}
          as a sheet of their own — it comes back in the same template with the reason in an extra
          column, so you edit those lines rather than hunting through the whole list.
        </p>
      )}
      {clean && preview.splitAcross.length > 0 && (
        <p className="import-help">
          Every row lands in Inquiry, and the rotation deals them out one at a time across whoever
          is available — so five rows across two SDRs go three and two, not five to whoever happened
          to be lightest when the file opened.
        </p>
      )}

      <div className="box template-note">
        <h2>The template, in short</h2>
        <p>
          <strong>Clinic name</strong> and <strong>Source</strong> are the only required columns.
          Source must be {ONE_OF.format(SOURCES)}; Funders take semicolons between them. Postcode is
          a text column, so 02134 keeps its leading zero.
        </p>
      </div>
    </>
  );
}
