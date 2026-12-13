import React from 'react';
import { SCHOOL_EMBLEM_URL, SchoolSettings } from '../types/school';

export type CertificateTemplateType =
  | 'appreciation'
  | 'excellence'
  | 'merit_rank'
  | 'discipline';

export interface CertificateStudentEntry {
  key: string;
  studentId: string;
  studentName: string;
  fatherName: string;
  motherName: string;
  gender: 'Male' | 'Female' | 'Other';
  className: string;
  section: string;
  rollNo: string;
  admissionNo: string;
  session: string;
  examName: string;
  rank: number | null;
  classTotalRanked: number;
  totalObtained: number | null;
  totalMax: number | null;
  percentage: number | null;
  grade: string | null;
  status: 'Pass' | 'Fail' | null;
  classTeacher: string;
  certificateNo: string;
}

export interface CertificateTemplateConfig {
  templateType: CertificateTemplateType;
  customTitle: string;
  customCitation: string;
  issueDate: string;
  principalName: string;
  directorLabel: string;
  showMarksDetails: boolean;
  showRankMedallion: boolean;
}

export const CERTIFICATE_TEMPLATE_PRESETS: Record<
  CertificateTemplateType,
  {
    label: string;
    heading: string;
    subheading: string;
    badgeText: string;
  }
> = {
  appreciation: {
    label: 'Certificate of Appreciation',
    heading: 'CERTIFICATE OF APPRECIATION',
    subheading: 'In Recognition of Outstanding Academic Dedication & Performance',
    badgeText: 'APPRECIATION',
  },
  excellence: {
    label: 'Academic Excellence',
    heading: 'CERTIFICATE OF EXCELLENCE',
    subheading: 'Awarded for Exemplary Scholastic Achievement & Perseverance',
    badgeText: 'EXCELLENCE',
  },
  merit_rank: {
    label: 'Merit Rank Holder',
    heading: 'CERTIFICATE OF MERIT',
    subheading: 'Honoring Top Academic Rank & Distinguished Examination Results',
    badgeText: 'MERIT RANK',
  },
  discipline: {
    label: 'Best Conduct & Discipline',
    heading: 'CERTIFICATE OF HONOR',
    subheading: 'Recognizing Ideal Discipline, Values & All-Round Excellence',
    badgeText: 'HONOR ROLL',
  },
};

export function formatOrdinalRank(rank: number): string {
  const mod100 = rank % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${rank}th`;
  switch (rank % 10) {
    case 1:
      return `${rank}st`;
    case 2:
      return `${rank}nd`;
    case 3:
      return `${rank}rd`;
    default:
      return `${rank}th`;
  }
}

export function buildAutoCitationText(
  entry: CertificateStudentEntry,
  templateType: CertificateTemplateType
): string {
  const examPart = entry.examName ? `in the ${entry.examName}` : 'during the academic session';
  const sessionPart = entry.session ? `(${entry.session})` : '';

  if (entry.rank !== null && entry.percentage !== null) {
    const ord = formatOrdinalRank(entry.rank);
    const pctStr = `${entry.percentage.toFixed(1)}%`;
    const gradePart = entry.grade ? ` with Grade ${entry.grade}` : '';

    if (templateType === 'discipline') {
      return `for exemplary conduct, sincere discipline, and commendable academic performance, securing ${ord} Position in ${entry.className} ${examPart} ${sessionPart} with ${pctStr}${gradePart}. We deeply appreciate this dedication and wish continued success ahead.`;
    }
    if (templateType === 'excellence') {
      return `for demonstrating outstanding scholastic excellence and securing ${ord} Rank in ${entry.className} ${examPart} ${sessionPart}, scoring ${entry.totalObtained}/${entry.totalMax} (${pctStr})${gradePart}. We commend this remarkable effort and bright potential.`;
    }
    if (templateType === 'merit_rank') {
      return `for achieving ${ord} Rank in ${entry.className} ${examPart} ${sessionPart} with an impressive score of ${pctStr}${gradePart}. This honor celebrates consistent hard work, focus, and academic merit.`;
    }
    return `in sincere appreciation of commendable academic achievement and dedication, having secured ${ord} Rank in ${entry.className} ${examPart} ${sessionPart} with ${pctStr}${gradePart}. We applaud this accomplishment and wish every success in future endeavors.`;
  }

  if (templateType === 'discipline') {
    return `in sincere appreciation of exemplary discipline, positive character, and active participation as a valued student of ${entry.className} during academic session ${entry.session}. We commend your dedication and wish you a bright future.`;
  }
  return `in sincere appreciation of consistent dedication, earnest participation, and commendable progress in ${entry.className} during academic session ${entry.session}. We applaud your commitment to learning and wish you continued success.`;
}

function formatReadableDate(iso: string): string {
  if (!iso) return '';
  const parsed = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

interface CertificatePreviewProps {
  entry: CertificateStudentEntry;
  settings: SchoolSettings;
  config: CertificateTemplateConfig;
  logoOverride?: string;
  a4Mode?: boolean;
}

const CornerOrnament: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    className={`w-14 h-14 pointer-events-none ${className}`}
    aria-hidden="true"
  >
    <path d="M4 4H48V9H9V48H4V4Z" fill="#0b245b" />
    <path d="M13 13H40V16H16V40H13V13Z" fill="#e5a91f" />
    <path d="M21 21H32V23.5H23.5V32H21V21Z" fill="#0b245b" opacity="0.55" />
    <circle cx="9.5" cy="9.5" r="2.2" fill="#e5a91f" />
  </svg>
);

export const CertificatePreview: React.FC<CertificatePreviewProps> = ({
  entry,
  settings,
  config,
  logoOverride,
  a4Mode = false,
}) => {
  const preset = CERTIFICATE_TEMPLATE_PRESETS[config.templateType];
  const titleText = (config.customTitle || '').trim() || preset.heading;
  const citationText =
    (config.customCitation || '').trim() ||
    buildAutoCitationText(entry, config.templateType);

  const relationLabel =
    entry.gender === 'Female'
      ? 'Daughter of'
      : entry.gender === 'Male'
        ? 'Son of'
        : 'Ward of';

  const parentLine =
    entry.fatherName && entry.motherName
      ? `Shri ${entry.fatherName} & Smt. ${entry.motherName}`
      : entry.fatherName
        ? `Shri ${entry.fatherName}`
        : entry.motherName
          ? `Smt. ${entry.motherName}`
          : '—';

  const rankDisplay = entry.rank !== null ? `${formatOrdinalRank(entry.rank)} Rank` : 'Appreciation';
  const issueDateDisplay = formatReadableDate(config.issueDate);
  const logoSrc = logoOverride || SCHOOL_EMBLEM_URL;

  return (
    <div
      className="relative bg-[#fffdf8] text-[#0f1b33] select-none overflow-hidden"
      style={{
        width: '1123px',
        height: '794px',
        boxShadow: a4Mode ? 'none' : '0 14px 40px rgba(11, 36, 91, 0.14)',
      }}
    >
      {/* Subtle ceremonial parchment border geometry */}
      <div className="absolute inset-[16px] border-[5px] border-[#0b245b] pointer-events-none" />
      <div className="absolute inset-[25px] border-[2px] border-[#e5a91f] pointer-events-none" />
      <div className="absolute inset-[31px] border border-[#0b245b]/25 pointer-events-none" />

      {/* Top & bottom subtle Navy-Gold ribbon bands */}
      <div className="absolute top-[16px] left-[16px] right-[16px] h-[10px] bg-gradient-to-r from-[#0b245b] via-[#e5a91f] to-[#0b245b] pointer-events-none" />
      <div className="absolute bottom-[16px] left-[16px] right-[16px] h-[10px] bg-gradient-to-r from-[#0b245b] via-[#e5a91f] to-[#0b245b] pointer-events-none" />

      {/* 4 Precision Corner Ornaments */}
      <CornerOrnament className="absolute top-[28px] left-[28px]" />
      <CornerOrnament className="absolute top-[28px] right-[28px] rotate-90" />
      <CornerOrnament className="absolute bottom-[28px] right-[28px] rotate-180" />
      <CornerOrnament className="absolute bottom-[28px] left-[28px] -rotate-90" />

      {/* Main Content Canvas */}
      <div className="relative z-10 h-full px-[74px] pt-[46px] pb-[44px] flex flex-col justify-between">
        {/* Top Metadata Strip (Cert No + Affiliation No) */}
        <div className="flex items-center justify-between text-[12px] font-bold text-[#0b245b]/80 tracking-wide">
          <span className="font-mono-num">
            Certificate No: <span className="text-[#0b245b]">{entry.certificateNo}</span>
          </span>
          <span className="font-mono-num">
            {settings.affiliationNo ? `Affiliation No: ${settings.affiliationNo}` : `Session: ${entry.session}`}
          </span>
        </div>

        {/* School Header with Official Emblem */}
        <div className="flex flex-col items-center text-center -mt-2">
          <div className="flex items-center justify-center gap-5">
            <div className="w-[82px] h-[82px] rounded-full bg-white border-[2.5px] border-[#e5a91f] p-1 shadow-xs flex items-center justify-center shrink-0 overflow-hidden">
              <img
                src={logoSrc}
                alt="School Crest"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain rounded-full"
              />
            </div>
            <div className="text-left">
              <div className="font-display text-[29px] font-black text-[#0b245b] tracking-tight leading-tight">
                {settings.schoolName || 'Swami Vivekanand Gurukulam Residential School'}
              </div>
              <div className="text-[13px] font-semibold text-slate-600 mt-0.5">
                {settings.address || 'Chainpur, Palamu, Jharkhand'}
              </div>
              {settings.motto && (
                <div className="text-[12px] font-bold text-[#b8820e] mt-0.5">
                  {settings.motto}
                </div>
              )}
            </div>
          </div>

          {/* Ornamental Gold Divider */}
          <div className="mt-4 flex items-center justify-center gap-3 w-[560px]">
            <div className="h-[1.5px] flex-1 bg-gradient-to-r from-transparent via-[#e5a91f] to-[#0b245b]" />
            <div className="w-2.5 h-2.5 rotate-45 bg-[#e5a91f] border border-[#0b245b]" />
            <div className="h-[1.5px] flex-1 bg-gradient-to-l from-transparent via-[#e5a91f] to-[#0b245b]" />
          </div>

          {/* Ceremonial Certificate Heading */}
          <h1
            className="mt-3 font-display text-[38px] font-black tracking-[0.06em] text-[#0b245b] leading-none"
          >
            {titleText}
          </h1>
          <div className="mt-1.5 text-[13px] font-bold tracking-wider uppercase text-[#b8820e]">
            {preset.subheading}
          </div>
        </div>

        {/* Recipient Body & Gold Rank Medallion */}
        <div className="relative flex flex-col items-center text-center px-8">
          <div className="text-[15px] font-semibold italic text-slate-600">
            This certificate is proudly presented to
          </div>

          {/* Student Name */}
          <div className="mt-2 px-10 pb-1.5 border-b-2 border-[#e5a91f] min-w-[460px]">
            <div className="font-display text-[36px] font-black text-[#0b245b] tracking-tight leading-tight">
              {entry.studentName}
            </div>
          </div>

          {/* Father's & Mother's Name */}
          <div className="mt-2.5 text-[15px] text-slate-700 font-medium">
            {relationLabel}{' '}
            <span className="font-extrabold text-[#0b245b]">{parentLine}</span>
          </div>

          {/* Structured Student & Academic Metadata Strip (Clean Unboxed Typography) */}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-[13px] font-bold text-[#0b245b] bg-[#eef1f6]/80 border border-[#0b245b]/15 px-6 py-2 rounded-lg tabular-nums">
            <span>
              Class: <strong className="font-black">{entry.className}</strong>
              {entry.section ? ` (${entry.section})` : ''}
            </span>
            <span className="text-[#e5a91f]" aria-hidden="true">|</span>
            <span>
              Roll No: <strong className="font-black">{entry.rollNo || '—'}</strong>
            </span>
            {entry.admissionNo && (
              <>
                <span className="text-[#e5a91f]" aria-hidden="true">|</span>
                <span>
                  Adm No: <strong className="font-black">{entry.admissionNo}</strong>
                </span>
              </>
            )}
            <span className="text-[#e5a91f]" aria-hidden="true">|</span>
            <span>
              Session: <strong className="font-black">{entry.session}</strong>
            </span>
            {config.showMarksDetails && entry.rank !== null && (
              <>
                <span className="text-[#e5a91f]" aria-hidden="true">|</span>
                <span className="text-[#b8820e]">
                  Class Rank: <strong className="font-black text-[#0b245b]">{formatOrdinalRank(entry.rank)}</strong>
                </span>
              </>
            )}
            {config.showMarksDetails && entry.percentage !== null && (
              <>
                <span className="text-[#e5a91f]" aria-hidden="true">|</span>
                <span>
                  Score: <strong className="font-black">{entry.percentage.toFixed(1)}%</strong>
                  {entry.grade ? ` (${entry.grade})` : ''}
                </span>
              </>
            )}
          </div>

          {/* Appreciation Citation Paragraph */}
          <p className="mt-4 max-w-[780px] text-[15px] leading-[1.65] text-slate-700 font-medium">
            {citationText}
          </p>

          {/* Ceremonial Gold Rank Medallion (Right Accent) */}
          {config.showRankMedallion && (
            <div className="absolute right-0 top-1/2 -translate-y-1/2 flex flex-col items-center">
              <div className="relative w-[108px] h-[108px] flex items-center justify-center">
                <svg viewBox="0 0 120 120" className="w-full h-full" aria-hidden="true">
                  <circle cx="60" cy="60" r="54" fill="#0b245b" stroke="#e5a91f" strokeWidth="4" />
                  <circle
                    cx="60"
                    cy="60"
                    r="46"
                    fill="none"
                    stroke="#e5a91f"
                    strokeWidth="1.5"
                    strokeDasharray="4 3"
                  />
                  <polygon
                    points="60,18 64,28 75,28 66,34 69,44 60,38 51,44 54,34 45,28 56,28"
                    fill="#e5a91f"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center pt-5 text-center px-2">
                  <div className="font-display text-[17px] font-black text-white leading-tight tabular-nums">
                    {rankDisplay}
                  </div>
                  <div className="text-[8.5px] font-extrabold tracking-widest uppercase text-[#fff1b8] mt-0.5">
                    {preset.badgeText}
                  </div>
                </div>
              </div>
              <div className="flex gap-1 -mt-2" aria-hidden="true">
                <div className="w-4 h-7 bg-[#0b245b] border-x border-[#e5a91f] [clip-path:polygon(0_0,100%_0,100%_100%,50%_75%,0_100%)]" />
                <div className="w-4 h-7 bg-[#e5a91f] [clip-path:polygon(0_0,100%_0,100%_100%,50%_75%,0_100%)]" />
              </div>
            </div>
          )}
        </div>

        {/* Bottom Signature & Verification Row */}
        <div className="grid grid-cols-3 items-end gap-8 pt-4">
          {/* Date & Class Teacher */}
          <div className="text-center">
            <div className="text-[13px] font-extrabold text-[#0b245b] pb-1.5 border-b border-[#0b245b]/60">
              {issueDateDisplay || '—'}
            </div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mt-1.5">
              Date of Issue
            </div>
            {entry.classTeacher && (
              <div className="text-[11px] font-semibold text-slate-600 mt-0.5 truncate">
                Class Teacher: {entry.classTeacher}
              </div>
            )}
          </div>

          {/* Center Verification / Director Signature */}
          <div className="text-center">
            <div className="h-[24px] border-b border-[#0b245b]/60" />
            <div className="text-[12px] font-extrabold text-[#0b245b] mt-1.5">
              {config.directorLabel || 'Class Teacher / Coordinator'}
            </div>
            <div className="text-[10px] font-semibold text-slate-500">
              {settings.shortName || 'SV Gurukulam'}
            </div>
          </div>

          {/* Principal Signature */}
          <div className="text-center">
            <div className="h-[24px] border-b border-[#0b245b]/60" />
            <div className="text-[12px] font-extrabold text-[#0b245b] mt-1.5">
              Principal
            </div>
            <div className="text-[10px] font-semibold text-slate-500">
              {config.principalName || settings.shortName || 'Swami Vivekanand Gurukulam'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
