import React from 'react';
import { MessageCircle } from 'lucide-react';

export const WHATSAPP_DIRECT_URL = `https://wa.me/918409503992?text=${encodeURIComponent(
  'Namaste, mujhe Swami Vivekanand Gurukulam Residential School ke baare me jankari chahiye.'
)}`;

interface WhatsAppActionLinkProps {
  variant?:
    | 'solid'
    | 'hero'
    | 'banner'
    | 'mobile-header'
    | 'sidebar'
    | 'footer'
    | 'menu'
    | 'inline'
    | 'floating';
  className?: string;
  onClick?: () => void;
}

export const WhatsAppActionLink: React.FC<WhatsAppActionLinkProps> = ({
  variant = 'solid',
  className = '',
  onClick,
}) => {
  const variantClasses: Record<NonNullable<WhatsAppActionLinkProps['variant']>, string> = {
    solid:
      'inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-extrabold transition-colors whitespace-nowrap shadow-xs',
    hero:
      'inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold transition-colors whitespace-nowrap shrink-0 shadow-xs',
    banner:
      'inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition-colors whitespace-nowrap shrink-0',
    'mobile-header':
      'inline-flex items-center justify-center gap-1 min-h-[38px] min-w-[38px] px-2.5 sm:px-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0',
    sidebar:
      'w-full inline-flex items-center justify-center gap-2 min-h-[40px] px-3 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-xs font-bold text-white transition-colors whitespace-nowrap',
    footer:
      'inline-flex items-center gap-1.5 text-emerald-400 font-bold hover:text-emerald-300 transition-colors whitespace-nowrap',
    menu:
      'inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition-colors whitespace-nowrap',
    inline:
      'inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors whitespace-nowrap',
    floating:
      'no-print hidden lg:inline-flex fixed bottom-5 right-5 z-40 items-center justify-center gap-2 h-11 px-5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold shadow-lg border border-white/25 transition-transform hover:scale-105 whitespace-nowrap',
  };

  return (
    <a
      href={WHATSAPP_DIRECT_URL}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onClick}
      aria-label="WhatsApp"
      className={`${variantClasses[variant]} ${className}`.trim()}
    >
      <MessageCircle className="w-4 h-4 shrink-0" />
      <span className={variant === 'mobile-header' ? 'hidden sm:inline' : undefined}>WhatsApp</span>
    </a>
  );
};
