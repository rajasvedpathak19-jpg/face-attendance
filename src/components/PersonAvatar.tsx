import { useEffect, useState } from 'react';
import { User } from 'lucide-react';

interface PersonAvatarProps {
  name: string;
  photo?: string;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES = {
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-16 h-16 text-base',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0 || !parts[0]) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function PersonAvatar({ name, photo, size = 'md' }: PersonAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [photo]);

  if (photo && !imgFailed) {
    return (
      <img
        src={photo}
        alt={`${name} reference portrait`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${SIZE_CLASSES[size]} rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-100`}
      />
    );
  }

  return (
    <div
      className={`${SIZE_CLASSES[size]} rounded-lg border border-slate-200 bg-slate-100 text-slate-700 font-semibold flex items-center justify-center shrink-0 select-none`}
      aria-label={name}
    >
      {name.trim() ? getInitials(name) : <User className="w-4 h-4 text-slate-400" />}
    </div>
  );
}
