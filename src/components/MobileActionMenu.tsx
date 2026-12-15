import React, { useEffect, useRef, useState } from 'react';
import { Check, MoreVertical } from 'lucide-react';

export interface MobileActionMenuItem {
  id: string;
  label: string;
  sublabel?: string;
  icon?: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  tone?: 'default' | 'emerald' | 'amber' | 'danger';
  dividerBefore?: boolean;
  hidden?: boolean;
}

interface MobileActionMenuProps {
  items: MobileActionMenuItem[];
  label?: string;
  align?: 'right' | 'left';
  buttonClassName?: string;
  /** Default hides trigger on >= sm screens so desktop toolbars remain unchanged. */
  showAlways?: boolean;
}

export const MobileActionMenu: React.FC<MobileActionMenuProps> = ({
  items,
  label = 'More options',
  align = 'right',
  buttonClassName = '',
  showAlways = false,
}) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const visibleItems = items.filter((item) => !item.hidden);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (visibleItems.length === 0) return null;

  return (
    <div
      ref={wrapRef}
      className={`relative shrink-0 ${showAlways ? 'inline-flex' : 'inline-flex sm:hidden'}`}
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="menu"
        className={`w-10 h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 active:scale-95 text-[#0b245b] flex items-center justify-center shadow-2xs transition-all cursor-pointer ${buttonClassName}`}
      >
        <MoreVertical className="w-5 h-5" />
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute top-full mt-2 ${
            align === 'left' ? 'left-0' : 'right-0'
          } w-64 max-w-[calc(100vw-2rem)] rounded-2xl bg-white border border-slate-200/90 shadow-xl py-1.5 z-50`}
        >
          {visibleItems.map((item, idx) => {
            const toneClass =
              item.tone === 'danger'
                ? 'text-red-700 hover:bg-red-50'
                : item.tone === 'emerald'
                  ? 'text-emerald-800 hover:bg-emerald-50'
                  : item.tone === 'amber'
                    ? 'text-amber-900 hover:bg-amber-50'
                    : item.active
                      ? 'bg-[#0b245b]/8 text-[#0b245b] font-extrabold'
                      : 'text-slate-800 hover:bg-slate-50';

            return (
              <React.Fragment key={item.id}>
                {item.dividerBefore && idx > 0 && (
                  <div className="my-1.5 border-t border-slate-100" />
                )}
                <button
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => {
                    setOpen(false);
                    item.onClick();
                  }}
                  className={`w-full min-h-[44px] px-3.5 py-2 text-left text-xs font-bold flex items-center justify-between gap-2.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${toneClass}`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {item.icon && <span className="shrink-0 opacity-90">{item.icon}</span>}
                    <span className="min-w-0">
                      <span className="block truncate">{item.label}</span>
                      {item.sublabel && (
                        <span className="block text-[10.5px] font-medium text-slate-500 truncate mt-0.5">
                          {item.sublabel}
                        </span>
                      )}
                    </span>
                  </span>
                  {item.active && <Check className="w-4 h-4 text-[#0b245b] shrink-0" />}
                </button>
              </React.Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
};
