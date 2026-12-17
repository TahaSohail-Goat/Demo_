interface AvatarProps {
  text: string;
  color: string;
  size?: 'tile' | 'row' | 'picker';
  title?: string;
}

export function Avatar({ text, color, size = 'row', title }: AvatarProps) {
  return (
    <span className={`avatar avatar--${size}`} style={{ background: color }} title={title}>
      {text}
    </span>
  );
}
