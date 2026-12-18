import React, { useState } from 'react';
import { BookOpen, User } from 'lucide-react';
import { SCHOOL_EMBLEM_URL } from '../../types/school';
import type { IdCardTemplateConfig } from '../../types/idCard';

export interface IdCardRenderPerson {
  kind: 'student' | 'teacher';
  id: string;
  name: string;
  photoDataUrl?: string;
  // Student fields
  fatherName?: string;
  motherName?: string;
  dobFormatted?: string;
  classLabel?: string;
  rollNo?: string;
  admissionNo?: string;
  // Teacher fields
  designation?: string;
  qualification?: string;
  subjectOrClass?: string;
  staffCode?: string;
  email?: string;
  // Common fields
  phone?: string;
  address?: string;
  bloodGroup?: string;
}

interface IdCardVisualProps {
  person: IdCardRenderPerson;
  config: IdCardTemplateConfig;
  showLanyard?: boolean;
  scale?: number;
  cardRef?: React.Ref<HTMLDivElement>;
}

const DefaultCursiveSignature: React.FC = () => (
  <svg
    viewBox="0 0 120 42"
    className="w-[62px] h-[22px] mx-auto block"
    fill="none"
    aria-hidden="true"
  >
    <path
      d="M12 30 C16 14, 28 8, 25 22 C23 30, 14 33, 21 28 C29 22, 36 16, 40 24 C42 29, 46 21, 52 24 C56 26, 61 19, 67 23 C73 27, 81 18, 92 21 C99 22, 106 19, 111 17"
      stroke="#1e3a8a"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M18 34 C38 29, 64 27, 98 28"
      stroke="#1e40af"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
  </svg>
);

export const IdCardVisual: React.FC<IdCardVisualProps> = ({
  person,
  config,
  showLanyard = false,
  scale = 1,
  cardRef,
}) => {
  const [logoErr, setLogoErr] = useState(false);
  const headerColor = config.headerColorHex || '#1d4ed8';
  const schoolTitle =
    config.schoolName?.trim() || 'Swami Vivekanand Gurukulam Residential School';
  const isLongSchoolName = schoolTitle.length > 26;

  const innerCard = (
    <div
      className="relative bg-white overflow-hidden flex flex-col justify-between select-none"
      style={{
        width: '258px',
        height: '408px',
        borderRadius: showLanyard ? '10px' : '11px',
        border: `1.5px solid ${showLanyard ? '#cbd5e1' : headerColor}`,
        boxSizing: 'border-box',
        fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
      }}
    >
      {/* TOP BLUE CURVED HEADER */}
      <div className="relative shrink-0">
        <div
          className="px-3 pt-2.5 pb-11 text-white relative"
          style={{
            background: `linear-gradient(180deg, ${headerColor} 0%, ${headerColor}f2 100%)`,
          }}
        >
          <div className="flex items-start gap-2">
            {/* Circular School Logo */}
            <div className="w-[44px] h-[44px] rounded-full bg-white p-[2px] border border-white/90 shadow-xs flex items-center justify-center shrink-0 overflow-hidden mt-0.5">
              {!logoErr ? (
                <img
                  src={SCHOOL_EMBLEM_URL}
                  alt="School Logo"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoErr(true)}
                  className="w-full h-full object-contain rounded-full"
                />
              ) : (
                <BookOpen className="w-5 h-5" style={{ color: headerColor }} />
              )}
            </div>

            {/* School Name, Recognition, Address, Phone */}
            <div className="flex-1 min-w-0 text-center pr-1">
              <div
                className={`font-extrabold text-white tracking-tight leading-[1.12] ${
                  isLongSchoolName ? 'text-[10.5px]' : 'text-[13px]'
                }`}
              >
                {schoolTitle}
              </div>
              {config.recognitionLine && (
                <div className="text-[8.5px] font-semibold text-blue-100 leading-tight mt-[1px]">
                  {config.recognitionLine}
                </div>
              )}
              {config.schoolAddress && (
                <div className="text-[8px] font-medium text-blue-50/95 leading-[1.15] mt-[1px] line-clamp-2">
                  {config.schoolAddress}
                </div>
              )}
              <div className="text-[9.5px] font-extrabold text-white tracking-tight mt-[2px] tabular-nums">
                Phone No.: {config.schoolPhone || '6299345370'}
              </div>
            </div>
          </div>

          {/* Concave White Arch Wave Behind Photo */}
          <svg
            viewBox="0 0 258 30"
            preserveAspectRatio="none"
            className="absolute bottom-0 left-0 w-full h-[26px] block"
            aria-hidden="true"
          >
            <path
              d="M0,26 Q129,-4 258,26 L258,30 L0,30 Z"
              fill="#ffffff"
            />
          </svg>
        </div>

        {/* Centered Rectangular Photo */}
        <div
          className="relative z-10 mx-auto -mt-[42px] bg-white p-[2px] shadow-xs"
          style={{
            width: '84px',
            height: '96px',
            border: `2px solid ${headerColor}`,
          }}
        >
          {person.photoDataUrl ? (
            <img
              src={person.photoDataUrl}
              alt={person.name}
              className="w-full h-full object-cover object-top"
            />
          ) : (
            <div className="w-full h-full bg-slate-100 flex flex-col items-center justify-center text-slate-400">
              <User className="w-8 h-8" />
              <span className="text-[7px] font-bold uppercase tracking-wider mt-0.5">
                Photo
              </span>
            </div>
          )}
        </div>
      </div>

      {/* HOLDER NAME + DETAILS BODY */}
      <div className="flex-1 px-3 pt-1 flex flex-col justify-between min-h-0">
        <div>
          <div className="text-center pb-1 border-b border-slate-200">
            <div className="text-[14.5px] font-extrabold text-[#0f172a] leading-tight truncate">
              {person.name || '—'}
            </div>
            {person.kind === 'teacher' && (
              <div
                className="text-[8px] font-extrabold uppercase tracking-[0.12em] mt-[1px]"
                style={{ color: headerColor }}
              >
                {config.teacherCardBadge || 'TEACHER ID CARD'}
              </div>
            )}
          </div>

          {person.kind === 'student' ? (
            <div className="mt-1 divide-y divide-slate-100 text-[9px] leading-[1.3]">
              <div className="py-[2.5px] flex items-baseline gap-1.5">
                <span className="w-[70px] shrink-0 font-semibold text-slate-600">
                  Father&apos;s Name
                </span>
                <span className="font-bold text-[#0f172a] truncate flex-1">
                  {person.fatherName || '—'}
                </span>
              </div>
              <div className="py-[2.5px] flex items-baseline gap-1.5">
                <span className="w-[70px] shrink-0 font-semibold text-slate-600">
                  Mother&apos;s Name
                </span>
                <span className="font-bold text-[#0f172a] truncate flex-1">
                  {person.motherName || '—'}
                </span>
              </div>
              <div className="py-[2.5px] flex items-baseline gap-1.5">
                <span className="w-[70px] shrink-0 font-semibold text-slate-600">
                  {person.dobFormatted && person.dobFormatted !== '—'
                    ? 'D.O.B.'
                    : config.showAdmissionNo
                      ? 'Adm. No.'
                      : 'D.O.B.'}
                </span>
                <span className="font-bold text-[#0f172a] tabular-nums truncate flex-1">
                  {person.dobFormatted && person.dobFormatted !== '—'
                    ? person.dobFormatted
                    : config.showAdmissionNo && person.admissionNo
                      ? person.admissionNo
                      : '—'}
                </span>
              </div>
              <div className="py-[2.5px] flex items-baseline gap-1.5">
                <span className="w-[70px] shrink-0 font-semibold text-slate-600">
                  Contact No.
                </span>
                <span className="font-bold text-[#0f172a] tabular-nums truncate flex-1">
                  {person.phone || '—'}
                </span>
              </div>
              {config.showBloodGroup && person.bloodGroup && (
                <div className="py-[2.5px] flex items-baseline gap-1.5">
                  <span className="w-[70px] shrink-0 font-semibold text-slate-600">
                    Blood Group
                  </span>
                  <span className="font-extrabold text-red-700 truncate flex-1">
                    {person.bloodGroup}
                  </span>
                </div>
              )}
              <div className="pt-[3px] text-[8.8px] leading-[1.25] text-[#0f172a]">
                <span className="font-semibold text-slate-600">Add.: </span>
                <span className="font-bold break-words line-clamp-2">
                  {person.address || config.schoolAddress || '—'}
                </span>
              </div>
            </div>
          ) : (
            <div className="mt-1 divide-y divide-slate-100 text-[9px] leading-[1.3]">
              <div className="py-[2.5px] flex items-baseline gap-1.5">
                <span className="w-[70px] shrink-0 font-semibold text-slate-600">
                  Designation
                </span>
                <span className="font-bold text-[#0f172a] truncate flex-1">
                  {person.designation || 'Teacher'}
                </span>
              </div>
              <div className="py-[2.5px] flex items-baseline gap-1.5">
                <span className="w-[70px] shrink-0 font-semibold text-slate-600">
                  Qualification
                </span>
                <span className="font-bold text-[#0f172a] truncate flex-1">
                  {person.qualification || '—'}
                </span>
              </div>
              <div className="py-[2.5px] flex items-baseline gap-1.5">
                <span className="w-[70px] shrink-0 font-semibold text-slate-600">
                  Subject/Class
                </span>
                <span className="font-bold text-[#0f172a] truncate flex-1">
                  {person.subjectOrClass || '—'}
                </span>
              </div>
              <div className="py-[2.5px] flex items-baseline gap-1.5">
                <span className="w-[70px] shrink-0 font-semibold text-slate-600">
                  Contact No.
                </span>
                <span className="font-bold text-[#0f172a] tabular-nums truncate flex-1">
                  {person.phone || '—'}
                </span>
              </div>
              {config.showBloodGroup && person.bloodGroup && (
                <div className="py-[2.5px] flex items-baseline gap-1.5">
                  <span className="w-[70px] shrink-0 font-semibold text-slate-600">
                    Blood Group
                  </span>
                  <span className="font-extrabold text-red-700 truncate flex-1">
                    {person.bloodGroup}
                  </span>
                </div>
              )}
              <div className="pt-[3px] text-[8.8px] leading-[1.25] text-[#0f172a]">
                <span className="font-semibold text-slate-600">
                  {person.address ? 'Add.: ' : 'Email: '}
                </span>
                <span className="font-bold break-words line-clamp-2">
                  {person.address || person.email || config.schoolAddress || '—'}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* BOTTOM FOOTER: CLASS / STAFF ID (LEFT) + PRINCIPAL SIGN (RIGHT) */}
        <div className="pb-2 pt-1 flex items-end justify-between gap-2">
          <div className="min-w-0">
            {person.kind === 'student' ? (
              <div>
                <div className="text-[10.5px] font-extrabold text-[#0f172a] leading-tight">
                  Class : {person.classLabel || '—'}
                </div>
                {person.rollNo && (
                  <div className="text-[8px] font-semibold text-slate-500 tabular-nums">
                    Roll No.: {person.rollNo}
                  </div>
                )}
              </div>
            ) : (
              <div>
                <div className="text-[10px] font-extrabold text-[#0f172a] leading-tight tabular-nums">
                  ID : {person.staffCode || 'FACULTY'}
                </div>
                {config.sessionLabel && (
                  <div className="text-[8px] font-semibold text-slate-500 tabular-nums">
                    Session : {config.sessionLabel}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="text-center shrink-0">
            {config.principalSignatureDataUrl ? (
              <img
                src={config.principalSignatureDataUrl}
                alt="Principal Signature"
                className="h-[22px] max-w-[74px] object-contain mx-auto"
              />
            ) : (
              <DefaultCursiveSignature />
            )}
            <div className="text-[8.5px] font-bold text-[#0f172a] leading-none mt-[1px]">
              {config.principalSignLabel || 'Principal Sign.'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  if (!showLanyard) {
    return (
      <div
        ref={cardRef}
        style={
          scale !== 1
            ? { transform: `scale(${scale})`, transformOrigin: 'top center' }
            : undefined
        }
        className="inline-block"
      >
        {innerCard}
      </div>
    );
  }

  // Lanyard Strap + Metal Lobster Clasp + Translucent Frosted PVC Card Pouch Frame
  return (
    <div
      ref={cardRef}
      className="inline-flex flex-col items-center select-none"
      style={
        scale !== 1
          ? { transform: `scale(${scale})`, transformOrigin: 'top center' }
          : undefined
      }
    >
      {/* Blue Lanyard Strap & Chrome Clasp */}
      <div className="flex flex-col items-center -mb-[10px] relative z-20">
        <div
          className="w-[22px] h-[28px] shadow-inner"
          style={{
            background: 'linear-gradient(90deg, #1e293b 0%, #0f172a 50%, #1e293b 100%)',
          }}
        />
        <div className="w-[24px] h-[10px] rounded-b-sm bg-gradient-to-b from-[#1e3a8a] to-[#0f172a]" />
        {/* Silver Metal Clasp SVG */}
        <svg viewBox="0 0 36 40" className="w-[30px] h-[34px] -mt-[4px]" aria-hidden="true">
          <rect
            x="9"
            y="1"
            width="18"
            height="8"
            rx="4"
            fill="none"
            stroke="#94a3b8"
            strokeWidth="3"
          />
          <circle cx="18" cy="13" r="4" fill="#cbd5e1" stroke="#64748b" strokeWidth="1.5" />
          <path
            d="M18 16 C25 16, 28 24, 24 31 C21 36, 15 36, 12 31 C9 26, 12 20, 16 18"
            fill="none"
            stroke="#94a3b8"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {/* Frosted Translucent PVC Holder Sleeve */}
      <div className="relative rounded-[18px] p-[11px] pt-[24px] bg-gradient-to-b from-slate-200/90 via-white/95 to-slate-200/85 border border-slate-300 shadow-[0_18px_36px_-12px_rgba(15,23,42,0.32)]">
        {/* Top Slot Punch Cutout */}
        <div className="absolute top-[7px] left-1/2 -translate-x-1/2 w-[38px] h-[7px] rounded-full bg-slate-100 border border-slate-300 shadow-inner" />
        {/* Subtle Gloss Reflection Highlight */}
        <div
          className="pointer-events-none absolute inset-0 rounded-[18px] opacity-35"
          style={{
            background:
              'linear-gradient(125deg, rgba(255,255,255,0.85) 0%, transparent 45%, rgba(255,255,255,0.35) 100%)',
          }}
        />
        {innerCard}
      </div>
    </div>
  );
};
