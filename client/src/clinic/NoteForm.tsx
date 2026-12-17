import { useState, type FormEvent } from 'react';
import { api } from '../api.ts';
import { useWrite } from '../queries.ts';

export function NoteForm({ clinicId, onDone }: { clinicId: string; onDone: () => void }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [blocking, setBlocking] = useState(false);
  const save = useWrite(() => api.addNote(clinicId, { title, body, blocking }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate(undefined, { onSuccess: onDone });
  };

  return (
    <form className="note-form" onSubmit={submit}>
      <input
        className="input"
        aria-label="Note headline"
        placeholder="What happened, in a line"
        maxLength={200}
        required
        autoFocus
        value={title}
        onChange={(event) => setTitle(event.target.value)}
      />
      <textarea
        className="input"
        aria-label="Note detail"
        placeholder="Anything else worth knowing (optional)"
        rows={3}
        maxLength={5000}
        value={body}
        onChange={(event) => setBody(event.target.value)}
      />
      <div className="note-form__foot">
        <label className="checkbox">
          <input
            type="checkbox"
            checked={blocking}
            onChange={(event) => setBlocking(event.target.checked)}
          />
          This is holding it up
        </label>
        <button type="button" className="button" onClick={onDone}>
          Cancel
        </button>
        <button
          type="submit"
          className="button button--primary"
          disabled={!title.trim() || save.isPending}
        >
          Save note
        </button>
      </div>
    </form>
  );
}
