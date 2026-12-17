import { Icon } from './icons.tsx';

export function CloseButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="icon-button close-button" aria-label={label} onClick={onClick}>
      <Icon name="close" size={14} />
    </button>
  );
}
