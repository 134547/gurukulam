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
    label: 'Certificate of Academic Excellence',
    heading: 'CERTIFICATE OF ACADEMIC EXCELLENCE',
    pillText: 'OF ACADEMIC EXCELLENCE',
    subheading: 'RECOGNITION OF OUTSTANDING ACHIEVEMENT',
    badgeText: 'EXCELLENCE',
  },
  excellence: {
    label: 'Certificate of Appreciation',
    heading: 'CERTIFICATE OF APPRECIATION',
    pillText: 'OF APPRECIATION',
    subheading: 'RECOGNITION OF OUTSTANDING ACHIEVEMENT',
    badgeText: 'APPRECIATION',
  },
  merit_rank: {
    label: 'Merit Rank Holder',
    heading: 'CERTIFICATE OF MERIT',
    pillText: 'OF MERIT',
    subheading: 'HONORING TOP ACADEMIC RANK & DISTINCTION',
    badgeText: 'MERIT RANK',
  },
  discipline: {
    label: 'Best Conduct & Discipline',
    heading: 'CERTIFICATE OF HONOR',
    pillText: 'OF HONOR',
    subheading: 'RECOGNIZING IDEAL DISCIPLINE & ALL-ROUND EXCELLENCE',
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

function toTitleCaseExam(raw: string): string {
  const cleaned = (raw || '').trim();
  if (!cleaned) return 'Annual Examination';
  return cleaned.toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatFullAcademicSession(session: string): string {
  const cleaned = (session || '2026-27').trim();
  const shortMatch = cleaned.match(/^(\d{4})\s*[-–]\s*(\d{2})$/);
  if (shortMatch) {
    const startYear = shortMatch[1];
    const century = startYear.slice(0, 2);
    return `${startYear}–${century}${shortMatch[2]}`;
  }
  return cleaned.replace(/-/g, '–');
}

function formatShortClassValue(className: string): string {
  const cleaned = (className || '').trim();
  if (!cleaned) return '—';
  if (/^class\s+/i.test(cleaned)) {
    return cleaned.replace(/^class\s+/i, '').trim();
  }
  if (/^nursery$/i.test(cleaned)) return 'Nursery';
  return cleaned;
}

export function buildAutoCitationText(
  entry: CertificateStudentEntry,
  templateType: CertificateTemplateType
): string {
  const examTitle = toTitleCaseExam(entry.examName || 'Annual Examination');
  const fullSession = formatFullAcademicSession(entry.session);
  const achievement =
    entry.rank !== null
      ? `${formatOrdinalRank(entry.rank)} Rank`
      : templateType === 'discipline'
        ? 'Exemplary Discipline & Merit'
        : 'Outstanding Academic Achievement';

  return `In sincere recognition of outstanding academic performance, dedication and hard work, this certificate is awarded to ${entry.studentName} for achieving ${achievement} in the ${examTitle} during the academic session ${fullSession}.`;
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
  if (!cleaned) return 'S.V.N GURUKULAM RESIDENTIAL SCHOOL';
  return cleaned
    .replace(/^swami\s+vivekananda?\b/i, 'S.V.N')
    .replace(/^s\.?\s*v\.?\s+(?=gurukulam)/i, 'S.V.N ')
    .toUpperCase();
}

function formatCertificateSchoolTitleCase(rawName?: string): string {
  const cleaned = (rawName || '').trim();
  if (!cleaned) return 'S.V.N Gurukulam Residential School';
  return cleaned
    .replace(/^swami\s+vivekananda?\b/i, 'S.V.N')
    .replace(/^s\.?\s*v\.?\s+(?=gurukulam)/i, 'S.V.N ');
}

function resolvePillSubtitle(
  customTitle: string,
  fallbackPill: string
): string {
  const cleaned = customTitle.trim();
  if (!cleaned) return fallbackPill;
  const stripped = cleaned.replace(/^certificate\s+/i, '').trim();
  if (!stripped) return fallbackPill;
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
  const customCitationTrimmed = (config.customCitation || '').trim();

  const relationLabel =
    entry.gender === 'Female'
      ? 'Daughter of:'
      : entry.gender === 'Male'
        ? 'Son of:'
        : 'Son / Daughter of:';

  const parentLine =
    entry.fatherName && entry.motherName
      ? `Shri ${entry.fatherName} & Smt. ${entry.motherName}`
      : entry.fatherName
        ? `Shri ${entry.fatherName}`
        : entry.motherName
          ? `Smt. ${entry.motherName}`
          : '—';

  const rankValue = entry.rank !== null ? formatOrdinalRank(entry.rank) : 'Merit';
  const rankBadgeDisplay = entry.rank !== null ? `${formatOrdinalRank(entry.rank)} Rank` : 'Excellence';
  const examTitle = toTitleCaseExam(entry.examName || 'Annual Examination');
  const fullSession = formatFullAcademicSession(entry.session);
  const issueDateDisplay = formatReadableDate(config.issueDate);
  const logoSrc = logoOverride || SCHOOL_EMBLEM_URL;

  const schoolHeadingUpper = formatCertificateSchoolName(settings.schoolName);
  const schoolSubtitle = formatCertificateSchoolTitleCase(settings.schoolName);
  const shortClassVal = formatShortClassValue(entry.className);
  const classSectionDisplay = entry.section ? `${shortClassVal} (${entry.section})` : shortClassVal;

  const marksDisplay =
    entry.totalObtained !== null && entry.totalMax !== null
      ? `${entry.totalObtained} / ${entry.totalMax}`
      : '—';
  const pctDisplay = entry.percentage !== null ? `${entry.percentage.toFixed(1)}%` : '—';
  const gradeDisplay = entry.grade || '—';

  const achievementInline =
    entry.rank !== null
      ? `${formatOrdinalRank(entry.rank)} Rank`
      : config.templateType === 'discipline'
        ? 'Exemplary Discipline & Merit'
        : 'Outstanding Academic Achievement';

  const trimmedPrincipal = (config.principalName || '').trim();
  const principalLine =
    trimmedPrincipal && !/^principal$/i.test(trimmedPrincipal)
      ? `PRINCIPAL (${trimmedPrincipal.toUpperCase()})`
      : 'PRINCIPAL';

  const coordinatorLine = (
    (config.directorLabel || '').trim() || 'CLASS TEACHER / COORDINATOR'
  ).toUpperCase();

  return (
    <div
      className="relative svn-security-paper-print text-[#0f1b33] select-none overflow-hidden"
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
        <rect x="0" y="0" width="1123" height="794" fill="#fdfcf8" fillOpacity="0.18" />

        {/* Thin sky-blue outer rectangular frame */}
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
        <polygon points="0,126 0,164 242,206" fill="#7bc9ec" />
        <polygon points="0,76 0,108 242,206" fill="#f8b600" />
        <polygon points="0,20 0,42 242,206" fill="#f8b600" />
        <polygon points="0,0 526,0 242,206 0,18" fill="#7bc9ec" />

        {/* Right-side sweeping golden & sky-blue ribbons */}
        <polygon points="518,0 554,0 242,206" fill="#f8b600" />
        <polygon points="554,0 568,0 242,206" fill="#7bc9ec" />
        <polygon points="622,0 732,0 242,206" fill="#f8b600" />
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

      {/* Top-Left "CERTIFICATE" Title Inside Sky-Blue Wedge */}
      <div
        className="absolute z-20 pointer-events-none"
        style={{ left: '90px', top: '54px', width: '312px' }}
      >
        <div
          className="text-center font-black text-[#0a0a0a] leading-none tracking-[0.06em]"
          style={{
            fontFamily: "'Georgia', 'Times New Roman', serif",
            fontSize: '36px',
          }}
        >
          CERTIFICATE
        </div>
      </div>

      {/* Gurukulam Circular Logo Overlapping Sky-Blue / Gold Title Pill */}
      <div
        className="absolute z-20 flex items-center"
        style={{ left: '104px', top: '160px' }}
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
          style={{ minWidth: '235px' }}
        >
          <span className="block text-[14px] font-black tracking-[0.04em] text-[#0a0a0a] leading-none whitespace-nowrap">
            {pillSubtitle}
          </span>
        </div>
      </div>

      {/* Top-Right Institutional Header */}
      <div
        className="absolute z-20 text-right"
        style={{ top: '74px', right: '40px', maxWidth: '620px' }}
      >
        <div className="font-display text-[23px] font-black text-[#0b245b] tracking-[0.02em] leading-tight">
          {schoolHeadingUpper}
        </div>
        <div className="text-[12.5px] italic font-semibold text-slate-600 mt-1">
          {settings.address || 'Near Block, Behind the Pintu Hotel, Chainpur, Palamu, Jharkhand'}
        </div>
        <div className="mt-2 inline-flex flex-wrap items-center justify-end gap-x-3 gap-y-0.5 text-[11px] font-bold text-[#0b245b]/85 font-mono-num">
          <span>
            CERTIFICATE NO.: <strong className="text-[#0b245b]">{entry.certificateNo}</strong>
          </span>
          <span className="text-[#f8b600]" aria-hidden="true">|</span>
          <span>
            ACADEMIC SESSION: <strong className="text-[#0b245b]">{fullSession}</strong>
          </span>
        </div>
        <div className="mt-2 ml-auto w-[310px] h-[2.5px] bg-gradient-to-l from-[#0b245b] via-[#4db8e8] to-transparent rounded-full" />
      </div>

      {/* Optional Gold & Navy Rank Medallion (Positioned cleanly above right L-corner) */}
      {config.showRankMedallion && (
        <div
          className="absolute z-20 flex flex-col items-center"
          style={{ right: '46px', top: '206px' }}
        >
          <div className="relative w-[102px] h-[102px] flex items-center justify-center">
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
              <div className="font-display text-[15px] font-black text-white leading-tight tabular-nums">
                {rankBadgeDisplay}
              </div>
              <div className="text-[7.5px] font-extrabold tracking-widest uppercase text-[#ffe48a] mt-0.5">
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

      {/* Center Certificate Body */}
      <div
        className="absolute z-10 flex flex-col items-center text-center"
        style={{
          top: '234px',
          left: '58px',
          right: config.showRankMedallion ? '170px' : '112px',
        }}
      >
        <div className="text-[11.5px] font-extrabold tracking-[0.2em] uppercase text-[#0284c7]">
          {preset.subheading}
        </div>
        <div className="mt-1.5 text-[12px] font-extrabold tracking-[0.14em] uppercase text-slate-600">
          THIS CERTIFICATE IS PROUDLY PRESENTED TO
        </div>

        {/* Recipient Full Name */}
        <div className="mt-1.5 px-8 pb-1.5 min-w-[440px] max-w-[760px] border-b-[2.5px] border-[#f8b600]">
          <div className="font-display text-[38px] font-black text-[#0b245b] tracking-[0.03em] leading-tight uppercase">
            {entry.studentName}
          </div>
          <div
            className="mx-auto mt-1 h-[2.5px] w-24 rounded-full bg-[#4db8e8]"
            aria-hidden="true"
          />
        </div>

        {/* Parent / Guardian Name */}
        <div className="mt-2 text-[14.5px] text-slate-700 font-semibold">
          <strong className="text-[#0b245b]">{relationLabel}</strong>{' '}
          <span className="font-extrabold text-[#0b245b]">{parentLine}</span>
        </div>

        {/* Structured 5-Metric Academic Summary Bar */}
        <div className="mt-3 w-full max-w-[780px] bg-[#f0f9ff] border border-[#7bc9ec] rounded-xl overflow-hidden tabular-nums">
          <div
            className={`grid divide-x divide-[#7bc9ec]/60 ${
              config.showMarksDetails ? 'grid-cols-5' : 'grid-cols-2'
            }`}
          >
            <div className="px-3 py-2 text-center">
              <div className="text-[9.5px] font-extrabold tracking-wider uppercase text-slate-500">
                CLASS
              </div>
              <div className="text-[13.5px] font-black text-[#0b245b] mt-0.5">
                {classSectionDisplay}
              </div>
            </div>

            <div className="px-3 py-2 text-center">
              <div className="text-[9.5px] font-extrabold tracking-wider uppercase text-slate-500">
                RANK
              </div>
              <div className="text-[13.5px] font-black text-[#b87b00] mt-0.5">
                {rankValue}
              </div>
            </div>

            {config.showMarksDetails && (
              <>
                <div className="px-3 py-2 text-center">
                  <div className="text-[9.5px] font-extrabold tracking-wider uppercase text-slate-500">
                    MARKS OBTAINED
                  </div>
                  <div className="text-[13.5px] font-black text-[#0b245b] mt-0.5">
                    {marksDisplay}
                  </div>
                </div>

                <div className="px-3 py-2 text-center">
                  <div className="text-[9.5px] font-extrabold tracking-wider uppercase text-slate-500">
                    PERCENTAGE
                  </div>
                  <div className="text-[13.5px] font-black text-[#0b245b] mt-0.5">
                    {pctDisplay}
                  </div>
                </div>

                <div className="px-3 py-2 text-center">
                  <div className="text-[9.5px] font-extrabold tracking-wider uppercase text-slate-500">
                    GRADE
                  </div>
                  <div className="text-[13.5px] font-black text-emerald-700 mt-0.5">
                    {gradeDisplay}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Two-Paragraph Formal Appreciation Citation */}
        <div className="mt-3 max-w-[770px] space-y-1.5 text-[13.2px] leading-[1.55] text-slate-700 font-medium">
          {customCitationTrimmed ? (
            <p>{customCitationTrimmed}</p>
          ) : (
            <p>
              In sincere recognition of outstanding academic performance, dedication and hard work,
              this certificate is awarded to{' '}
              <strong className="font-extrabold text-[#0b245b]">{entry.studentName}</strong> for
              achieving{' '}
              <strong className="font-extrabold text-[#0b245b]">{achievementInline}</strong> in the{' '}
              <strong className="font-extrabold text-[#0b245b]">{examTitle}</strong> during the
              academic session{' '}
              <strong className="font-extrabold text-[#0b245b]">{fullSession}</strong>.
            </p>
          )}
          <p className="text-slate-600">
            We appreciate this remarkable accomplishment and encourage the student to continue
            striving for excellence in all future endeavours.
          </p>
        </div>

        {/* Motivational Slogan */}
        <div className="mt-2.5 text-[12px] font-black tracking-[0.2em] uppercase text-[#0b245b]">
          KEEP LEARNING <span className="text-[#f8b600] mx-1">•</span> KEEP GROWING{' '}
          <span className="text-[#f8b600] mx-1">•</span> KEEP ACHIEVING
        </div>
      </div>

      {/* Bottom Date, Signatories & Official School Seal Row (Clear of bottom-right L-corner) */}
      <div
        className="absolute z-20 grid grid-cols-[1fr_1.2fr_1.2fr_0.92fr] items-end gap-5"
        style={{
          left: '48px',
          right: '298px',
          bottom: '54px',
        }}
      >
        {/* Date of Issue */}
        <div className="text-center">
          <div className="text-[12.5px] font-extrabold text-[#0b245b] pb-1.5 border-b-[1.5px] border-[#0b245b]/65">
            {issueDateDisplay || '—'}
          </div>
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#0b245b] mt-1.5">
            DATE OF ISSUE
          </div>
          <div className="text-[9.5px] font-semibold text-slate-500 mt-0.5 truncate">
            Roll: {entry.rollNo || '—'}
            {entry.admissionNo ? ` · Adm: ${entry.admissionNo}` : ''}
          </div>
        </div>

        {/* Class Teacher / Coordinator */}
        <div className="text-center">
          <div className="h-[24px] border-b-[1.5px] border-[#0b245b]/65" />
          <div className="text-[10px] font-extrabold uppercase tracking-wide text-[#0b245b] mt-1.5 truncate">
            {coordinatorLine}
          </div>
          <div className="text-[9.5px] font-semibold text-slate-500 mt-0.5 truncate">
            {schoolSubtitle}
          </div>
        </div>

        {/* Principal */}
        <div className="text-center">
          <div className="h-[24px] border-b-[1.5px] border-[#0b245b]/65" />
          <div className="text-[10px] font-extrabold uppercase tracking-wide text-[#0b245b] mt-1.5 truncate">
            {principalLine}
          </div>
          <div className="text-[9.5px] font-semibold text-slate-500 mt-0.5 truncate">
            {schoolSubtitle}
          </div>
        </div>

        {/* Official School Seal Stamp Circle */}
        <div className="flex flex-col items-center justify-end">
          <div className="w-[74px] h-[74px] rounded-full border-[1.8px] border-dashed border-[#0b245b]/55 bg-[#f8fbff] flex flex-col items-center justify-center text-center p-1.5">
            <img
              src={logoSrc}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="w-7 h-7 object-contain opacity-30 mb-0.5"
            />
            <span className="text-[7px] font-black uppercase tracking-wider text-[#0b245b]/80 leading-tight">
              OFFICIAL
              <br />
              SCHOOL SEAL
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Institutional Motto Strip */}
      <div
        className="absolute z-20 text-center italic text-[11px] font-semibold text-slate-600 tracking-wide"
        style={{
          left: '48px',
          right: '300px',
          bottom: '22px',
        }}
      >
        Excellence in Education <span className="text-[#f8b600] mx-1">•</span> Discipline in Life{' '}
        <span className="text-[#f8b600] mx-1">•</span> Success in Future
      </div>
    </div>
  );
};
