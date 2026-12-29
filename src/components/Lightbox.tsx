import { X } from 'lucide-react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';

interface LightboxProps {
  src: string;
  name: string;
  onClose(): void;
}

export function Lightbox({ src, name, onClose }: LightboxProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return createPortal(
    <div className="lightbox" onClick={onClose}>
      <button className="lightbox-close" onClick={onClose} title="关闭">
        <X size={20} />
      </button>
      <img src={src} alt={name} onClick={(event) => event.stopPropagation()} />
      <div className="lightbox-caption" onClick={(event) => event.stopPropagation()}>
        {name}
      </div>
    </div>,
    document.body,
  );
}
