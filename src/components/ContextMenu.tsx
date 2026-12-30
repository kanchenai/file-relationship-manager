import { ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface ContextMenuItem {
  label: string;
  icon?: ReactNode;
  onSelect?(): void;
  danger?: boolean;
  disabled?: boolean;
  submenu?: ContextMenuItem[];
}

interface ContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose(): void;
}

export function ContextMenu({ x, y, items, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [openSubmenu, setOpenSubmenu] = useState<string | null>(null);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      onClose();
    };
    const close = () => onClose();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    // Capture phase: clicks on the canvas/node are often stopped before they
    // reach React Flow's pane handlers, but document capture still sees them.
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', close);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', close);
    };
  }, [onClose]);

  const left = Math.min(x, window.innerWidth - 190);
  const maxSubmenuItems = Math.max(
    0,
    ...items.map((item) => item.submenu?.length ?? 0),
  );
  const top = Math.min(
    y,
    window.innerHeight - (items.length + maxSubmenuItems) * 36 - 12,
  );
  const submenuToLeft = left + 380 > window.innerWidth;

  const renderItems = (menuItems: ContextMenuItem[]) =>
    menuItems.map((item, index) => {
      const key = `${item.label}-${index}`;
      if (item.submenu && item.submenu.length > 0) {
        const isOpen = openSubmenu === item.label;
        return (
          <div
            key={key}
            className="context-menu-row"
            onMouseEnter={() => setOpenSubmenu(item.label)}
            onMouseLeave={() =>
              setOpenSubmenu((current) => (current === item.label ? null : current))
            }
          >
            <button
              className={`context-menu-item ${item.danger ? 'danger' : ''} ${
                isOpen ? 'is-open' : ''
              }`}
              disabled={item.disabled}
              aria-haspopup="menu"
              aria-expanded={isOpen}
              onClick={(event) => {
                event.stopPropagation();
                setOpenSubmenu(item.label);
              }}
            >
              {item.icon}
              <span>{item.label}</span>
              <ChevronRight size={14} className="context-menu-chevron" />
            </button>
            {isOpen && (
              <div
                className={`context-menu context-menu-submenu ${
                  submenuToLeft ? 'is-left' : ''
                }`}
                role="menu"
              >
                {renderItems(item.submenu)}
              </div>
            )}
          </div>
        );
      }
      return (
        <button
          key={key}
          className={`context-menu-item ${item.danger ? 'danger' : ''}`}
          disabled={item.disabled}
          onClick={() => {
            onClose();
            item.onSelect?.();
          }}
        >
          {item.icon}
          <span>{item.label}</span>
        </button>
      );
    });

  return createPortal(
    <div
      ref={menuRef}
      className="context-menu"
      style={{ left, top }}
      onMouseDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
    >
      {renderItems(items)}
    </div>,
    document.body,
  );
}
