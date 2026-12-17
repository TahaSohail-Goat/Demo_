import { Link, useNavigate } from 'react-router';
import { CloseButton } from '../ui/CloseButton.tsx';
import { Dialog } from '../ui/Dialog.tsx';
import { BulkUpload } from './BulkUpload.tsx';
import { OneClinicForm } from './OneClinicForm.tsx';

export function AddClinicsDialog({ mode }: { mode: 'one' | 'bulk' }) {
  const navigate = useNavigate();
  const close = () => navigate('/');
  const tab = (to: string, label: string, on: boolean) => (
    <Link to={to} replace aria-current={on ? 'page' : undefined}>
      {label}
    </Link>
  );

  return (
    <Dialog label="Add clinics" variant="modal" width={840} onClose={close}>
      <header className="dialog__head">
        <div className="dialog__title">
          <div>
            <h1>Add clinics</h1>
            <p>
              {mode === 'one'
                ? 'It lands in Inquiry, waiting on an owner'
                : 'One template, ten columns, in order — download it, fill it, drop it back'}
            </p>
          </div>
          <CloseButton label="Close" onClick={close} />
        </div>
        <nav aria-label="Add mode" className="segmented segmented--large">
          {tab('/add', 'One clinic', mode === 'one')}
          {tab('/add/bulk', 'Bulk upload', mode === 'bulk')}
        </nav>
      </header>
      {mode === 'one' ? <OneClinicForm onClose={close} /> : <BulkUpload onClose={close} />}
    </Dialog>
  );
}
