import React from 'react';

export const SettingsCard: React.FC<{
  title: string;
  description?: string;
  badge?: string;
  children: React.ReactNode;
}> = ({ title, description, badge, children }) => (
  <div className="bg-white border border-slate-200/90 rounded-[22px] p-5 sm:p-6 space-y-4 shadow-2xs">
    <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100">
      <div>
        <h3 className="text-sm sm:text-base font-extrabold text-[#0b245b] leading-tight">
          {title}
        </h3>
        {description && <p className="text-xs text-slate-500 mt-0.5">{description}</p>}
      </div>
      {badge && (
        <span className="px-2.5 py-1 rounded-full bg-[#eef1f6] text-[#0b245b] text-[11px] font-extrabold whitespace-nowrap">
          {badge}
        </span>
      )}
    </div>
    {children}
  </div>
);

export const ToggleSwitch: React.FC<{
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}> = ({ label, description, checked, disabled, onChange }) => (
  <div className="flex items-center justify-between gap-4 py-2.5 px-3.5 rounded-2xl bg-slate-50/75 border border-slate-200/70">
    <div className="min-w-0">
      <div className="text-xs sm:text-sm font-bold text-[#0f1b33]">{label}</div>
      {description && <div className="text-[11px] text-slate-500 mt-0.5">{description}</div>}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
        checked ? 'bg-[#0b245b]' : 'bg-slate-300'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
          checked ? 'translate-x-6 ring-2 ring-[#e5a91f]' : 'translate-x-1'
        }`}
      />
    </button>
  </div>
);

export const TextInputField: React.FC<{
  label: string;
  value: string | number;
  type?: 'text' | 'number' | 'time' | 'date' | 'email' | 'url';
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number | string;
  disabled?: boolean;
  helper?: string;
  onChange: (val: string) => void;
}> = ({
  label,
  value,
  type = 'text',
  placeholder,
  min,
  max,
  step,
  disabled,
  helper,
  onChange,
}) => (
  <div className="space-y-1">
    <label className="block text-xs font-bold text-slate-700">{label}</label>
    <input
      type={type}
      value={value}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-medium text-[#0f1b33] focus:outline-none focus:border-[#0b245b] focus:ring-2 focus:ring-[#0b245b]/10 disabled:bg-slate-100 disabled:text-slate-500"
    />
    {helper && <p className="text-[11px] text-slate-500">{helper}</p>}
  </div>
);

export const SelectInputField: React.FC<{
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  disabled?: boolean;
  helper?: string;
  onChange: (val: string) => void;
}> = ({ label, value, options, disabled, helper, onChange }) => (
  <div className="space-y-1">
    <label className="block text-xs font-bold text-slate-700">{label}</label>
    <select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-[#0f1b33] focus:outline-none focus:border-[#0b245b] focus:ring-2 focus:ring-[#0b245b]/10 disabled:bg-slate-100 disabled:text-slate-500"
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
    {helper && <p className="text-[11px] text-slate-500">{helper}</p>}
  </div>
);

export const TextareaInputField: React.FC<{
  label: string;
  value: string;
  rows?: number;
  placeholder?: string;
  disabled?: boolean;
  helper?: string;
  onChange: (val: string) => void;
}> = ({ label, value, rows = 3, placeholder, disabled, helper, onChange }) => (
  <div className="space-y-1">
    <label className="block text-xs font-bold text-slate-700">{label}</label>
    <textarea
      rows={rows}
      value={value}
      disabled={disabled}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm text-[#0f1b33] focus:outline-none focus:border-[#0b245b] focus:ring-2 focus:ring-[#0b245b]/10 disabled:bg-slate-100 disabled:text-slate-500"
    />
    {helper && <p className="text-[11px] text-slate-500">{helper}</p>}
  </div>
);
