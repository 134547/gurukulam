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
    pillText: string;
    subheading: string;
    badgeText: string;
  }
> = {
  appreciation: {
    label: 'Certificate of Appreciation',
    heading: 'CERTIFICATE OF APPRECIATION',
    pillText: 'Of APPRECIATION',
    subheading: 'In Recognition of Outstanding Academic Dedication & Performance',
    badgeText: 'APPRECIATION',
  },
  excellence: {
    label: 'Academic Excellence',
    heading: 'CERTIFICATE OF EXCELLENCE',
    pillText: 'Of EXCELLENCE',
    subheading: 'Awarded for Exemplary Scholastic Achievement & Perseverance',
    badgeText: 'EXCELLENCE',
  },
  merit_rank: {
    label: 'Merit Rank Holder',
    heading: 'CERTIFICATE OF MERIT',
    pillText: 'Of MERIT',
    subheading: 'Honoring Top Academic Rank & Distinguished Examination Results',
    badgeText: 'MERIT RANK',
  },
  discipline: {
    label: 'Best Conduct & Discipline',
    heading: 'CERTIFICATE OF HONOR',
    pillText: 'Of HONOR',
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

function formatCertificateSchoolName(rawName?: string): string {
  const cleaned = (rawName || '').trim();
  if (!cleaned) return 'S.V. Gurukulam Residential School';
  return cleaned.replace(/^swami\s+vivekananda?\b/i, 'S.V.');
}

function resolvePillSubtitle(
  customTitle: string,
  fallbackPill: string
): string {
  const cleaned = customTitle.trim();
  if (!cleaned) return fallbackPill;
  const stripped = cleaned.replace(/^certificate\s+/i, '').trim();
  if (!stripped) return fallbackPill;
  if (/^of\s+/i.test(stripped)) {
    return `Of ${stripped.slice(3).trim().toUpperCase()}`;
  }
  return stripped.toUpperCase();
}

interface CertificatePreviewProps {
  entry: CertificateStudentEntry;
  settings: SchoolSettings;
  config: CertificateTemplateConfig;
  logoOverride?: string;
  a4Mode?: boolean;
}

export const CertificatePreview: React.FC<CertificatePreviewProps> = ({
  entry,
  settings,
  config,
  logoOverride,
  a4Mode = false,
}) => {
  const preset = CERTIFICATE_TEMPLATE_PRESETS[config.templateType];
  const pillSubtitle = resolvePillSubtitle(config.customTitle || '', preset.pillText);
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

  const rankDisplay =
    entry.rank !== null ? `${formatOrdinalRank(entry.rank)} Rank` : 'Appreciation';
  const issueDateDisplay = formatReadableDate(config.issueDate);
  const logoSrc = logoOverride || SCHOOL_EMBLEM_URL;

  return (
    <div
      className="relative bg-white text-[#0f1b33] select-none overflow-hidden"
      style={{
        width: '1123px',
        height: '794px',
        boxShadow: a4Mode ? 'none' : '0 14px 40px rgba(11, 36, 91, 0.14)',
      }}
    >
      {/* Full-bleed precision geometric vector frame matching custom template */}
      <svg
        viewBox="0 0 1123 794"
        className="absolute inset-0 w-full h-full pointer-events-none"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {/* Crisp pure white canvas */}
        <rect x="0" y="0" width="1123" height="794" fill="#ffffff" />

        {/* Thin sky-blue outer border frame */}
        <rect
          x="12"
          y="12"
          width="1099"
          height="770"
          fill="none"
          stroke="#4db8e8"
          strokeWidth="2.2"
        />

        {/* Top-left sunburst ribbons converging cleanly at apex (242, 206) */}
        {/* Lower-left sky-blue ray */}
        <polygon points="0,126 0,164 242,206" fill="#7bc9ec" />
        {/* Middle-left golden-yellow ray */}
        <polygon points="0,76 0,108 242,206" fill="#f8b600" />
        {/* Upper-left slim golden-yellow ray along wedge */}
        <polygon points="0,20 0,42 242,206" fill="#f8b600" />

        {/* Main top-left sky-blue wedge holding "Certificate" title */}
        <polygon points="0,0 526,0 242,206 0,18" fill="#7bc9ec" />

        {/* Right-side inner golden-yellow ray hugging the main wedge */}
        <polygon points="518,0 554,0 242,206" fill="#f8b600" />
        {/* Hairline sky-blue accent beside the inner gold ray */}
        <polygon points="554,0 568,0 242,206" fill="#7bc9ec" />

        {/* Middle-right golden-yellow sweeping ray */}
        <polygon points="622,0 732,0 242,206" fill="#f8b600" />

        {/* Outer-right wide sweeping sky-blue ribbon reaching toward top-right */}
        <polygon points="804,0 1026,0 242,206" fill="#7bc9ec" />

        {/* Bottom-right bold beveled Jet-Black outer L-corner */}
        <polygon
          points="1111,346 1080,398 1080,756 854,756 838,782 1111,782"
          fill="#0a0a0a"
        />

        {/* Bottom-right bold beveled Crimson-Red inner L-corner */}
        <polygon
          points="1071,412 1048,450 1048,730 882,730 870,748 1071,748"
          fill="#e60000"
        />
      </svg>

      {/* Top-Left Title & Overlapping Crest + Sky-Blue/Gold Pill Lockup */}
      <div
        className="absolute z-20 pointer-events-none"
        style={{ left: '104px', top: '52px', width: '286px' }}
      >
        <div
          className="text-center font-bold italic text-[#0a0a0a] leading-none"
          style={{
            fontFamily: "'Georgia', 'Times New Roman', serif",
            fontSize: '50px',
            letterSpacing: '-0.015em',
          }}
        >
          Certificate
        </div>
      </div>

      {/* Gurukulam Circular Logo Overlapping the Sky-Blue / Gold Badge */}
      <div
        className="absolute z-20 flex items-center"
        style={{ left: '112px', top: '162px' }}
      >
        <div className="relative z-20 w-[82px] h-[82px] rounded-full bg-white p-[2.5px] shadow-xs border border-[#0b245b]/25 flex items-center justify-center shrink-0 overflow-hidden">
          <img
            src={logoSrc}
            alt="School Crest"
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain rounded-full"
          />
        </div>
        <div
          className="relative z-10 -ml-[20px] pl-[28px] pr-[20px] py-[8px] rounded-[11px] bg-[#7bc9ec] border-[2.5px] border-[#f8b600] shadow-2xs"
          style={{ minWidth: '210px' }}
        >
          <span className="block text-[15px] font-black tracking-[0.04em] text-[#0a0a0a] leading-none whitespace-nowrap">
            {pillSubtitle}
          </span>
        </div>
      </div>

      {/* Top-Right Institutional Header (Cleanly clear of top sweeping ribbons) */}
      <div
        className="absolute z-20 text-right"
        style={{ top: '86px', right: '42px', maxWidth: '580px' }}
      >
        <div className="font-display text-[24px] font-black text-[#0b245b] tracking-tight leading-tight">
          {formatCertificateSchoolName(settings.schoolName)}
        </div>
        <div className="text-[12.5px] font-semibold text-slate-600 mt-1">
          {settings.address || 'Chainpur, Palamu, Jharkhand'}
          {settings.affiliationNo ? ` • Aff. No: ${settings.affiliationNo}` : ''}
        </div>
        <div className="mt-2 inline-flex items-center justify-end gap-3 text-[11.5px] font-bold text-[#0b245b]/85 font-mono-num">
          <span>
            Cert. No: <strong className="text-[#0b245b]">{entry.certificateNo}</strong>
          </span>
          <span className="text-[#f8b600]" aria-hidden="true">|</span>
          <span>
            Session: <strong className="text-[#0b245b]">{entry.session}</strong>
          </span>
        </div>
        <div className="mt-2 ml-auto w-[280px] h-[2.5px] bg-gradient-to-l from-[#0b245b] via-[#4db8e8] to-transparent rounded-full" />
      </div>

      {/* Optional Official Gold & Navy Rank Medallion (Positioned above right L-corner) */}
      {config.showRankMedallion && (
        <div
          className="absolute z-20 flex flex-col items-center"
          style={{ right: '48px', top: '214px' }}
        >
          <div className="relative w-[104px] h-[104px] flex items-center justify-center">
            <svg viewBox="0 0 120 120" className="w-full h-full" aria-hidden="true">
              <circle cx="60" cy="60" r="54" fill="#0b245b" stroke="#f8b600" strokeWidth="4" />
              <circle
                cx="60"
                cy="60"
                r="46"
                fill="none"
                stroke="#7bc9ec"
                strokeWidth="1.5"
                strokeDasharray="4 3"
              />
              <polygon
                points="60,17 64,27 75,27 66,33 69,43 60,37 51,43 54,33 45,27 56,27"
                fill="#f8b600"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center pt-5 text-center px-2">
              <div className="font-display text-[16px] font-black text-white leading-tight tabular-nums">
                {rankDisplay}
              </div>
              <div className="text-[8px] font-extrabold tracking-widest uppercase text-[#ffe48a] mt-0.5">
                {preset.badgeText}
              </div>
            </div>
          </div>
          <div className="flex gap-1 -mt-2" aria-hidden="true">
            <div className="w-3.5 h-6 bg-[#0b245b] border-x border-[#f8b600] [clip-path:polygon(0_0,100%_0,100%_100%,50%_75%,0_100%)]" />
            <div className="w-3.5 h-6 bg-[#f8b600] [clip-path:polygon(0_0,100%_0,100%_100%,50%_75%,0_100%)]" />
          </div>
        </div>
      )}

      {/* Center Awardee Details Body (Balanced with right clearance for L-corner) */}
      <div
        className="absolute z-10 flex flex-col items-center text-center"
        style={{
          top: '266px',
          left: '64px',
          right: config.showRankMedallion ? '176px' : '116px',
        }}
      >
        <div className="text-[12.5px] font-extrabold tracking-[0.22em] uppercase text-[#0284c7]">
          This Certificate is Proudly Presented To
        </div>

        {/* Recipient Name */}
        <div className="mt-2.5 px-8 pb-2 min-w-[460px] max-w-[760px] border-b-[2.5px] border-[#f8b600] relative">
          <div className="font-display text-[42px] font-black text-[#0b245b] tracking-tight leading-tight">
            {entry.studentName}
          </div>
          <div
            className="mx-auto mt-1 h-[3px] w-24 rounded-full bg-[#4db8e8]"
            aria-hidden="true"
          />
        </div>

        {/* Father & Mother Name */}
        <div className="mt-3 text-[16px] text-slate-700 font-medium">
          {relationLabel}{' '}
          <span className="font-extrabold text-[#0b245b]">{parentLine}</span>
        </div>

        {/* Auto-Filled Student Academic Details Strip */}
        <div className="mt-4 inline-flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[13.5px] font-bold text-[#0b245b] bg-[#f0f9ff] border border-[#7bc9ec] px-6 py-2.5 rounded-xl tabular-nums">
          <span>
            Class: <strong className="font-black">{entry.className}</strong>
            {entry.section ? ` (${entry.section})` : ''}
          </span>
          <span className="text-[#f8b600] font-black" aria-hidden="true">|</span>
          <span>
            Roll No: <strong className="font-black">{entry.rollNo || '—'}</strong>
          </span>
          {entry.admissionNo && (
            <>
              <span className="text-[#f8b600] font-black" aria-hidden="true">|</span>
              <span>
                Adm. No: <strong className="font-black">{entry.admissionNo}</strong>
              </span>
            </>
          )}
          {config.showMarksDetails && entry.rank !== null && (
            <>
              <span className="text-[#f8b600] font-black" aria-hidden="true">|</span>
              <span className="text-[#b87b00]">
                Rank:{' '}
                <strong className="font-black text-[#0b245b]">
                  {formatOrdinalRank(entry.rank)}
                </strong>
              </span>
            </>
          )}
          {config.showMarksDetails && entry.percentage !== null && (
            <>
              <span className="text-[#f8b600] font-black" aria-hidden="true">|</span>
              <span>
                Score: <strong className="font-black">{entry.percentage.toFixed(1)}%</strong>
                {entry.grade ? ` (Grade ${entry.grade})` : ''}
              </span>
            </>
          )}
        </div>

        {/* Appreciation Citation Paragraph */}
        <p className="mt-4 max-w-[740px] text-[15.5px] leading-[1.68] text-slate-700 font-medium">
          {citationText}
        </p>

        {/* Subheading Motto Line */}
        <div className="mt-3 text-[12px] font-bold tracking-wider uppercase text-[#0284c7]">
          {preset.subheading}
        </div>
      </div>

      {/* Bottom Date & Signature Row (Constrained left of bottom-right Black & Red L-corner) */}
      <div
        className="absolute z-20 grid grid-cols-3 items-end gap-7"
        style={{
          left: '56px',
          right: '306px',
          bottom: '44px',
        }}
      >
        {/* Date of Issue */}
        <div className="text-center">
          <div className="text-[13.5px] font-extrabold text-[#0b245b] pb-1.5 border-b-[1.5px] border-[#0b245b]/65">
            {issueDateDisplay || '—'}
          </div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mt-1.5">
            Date of Issue
          </div>
          {entry.classTeacher ? (
            <div className="text-[10.5px] font-semibold text-slate-600 mt-0.5 truncate">
              Class Teacher: {entry.classTeacher}
            </div>
          ) : (
            <div className="text-[10.5px] font-semibold text-slate-400 mt-0.5">
              {entry.examName}
            </div>
          )}
        </div>

        {/* Class Teacher / Coordinator Signature */}
        <div className="text-center">
          <div className="h-[26px] border-b-[1.5px] border-[#0b245b]/65" />
          <div className="text-[12px] font-extrabold text-[#0b245b] mt-1.5 truncate">
            {config.directorLabel || 'Class Teacher / Coordinator'}
          </div>
          <div className="text-[10.5px] font-semibold text-slate-500 truncate">
            S.V. Gurukulam
          </div>
        </div>

        {/* Principal Signature */}
        <div className="text-center">
          <div className="h-[26px] border-b-[1.5px] border-[#0b245b]/65" />
          <div className="text-[12px] font-extrabold text-[#0b245b] mt-1.5">
            Principal
          </div>
          <div className="text-[10.5px] font-semibold text-slate-500 truncate">
            {config.principalName || 'S.V. Gurukulam'}
          </div>
        </div>
      </div>
    </div>
  );
};
