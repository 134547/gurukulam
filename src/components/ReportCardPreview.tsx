import React, { useState } from 'react';
import { BookOpen, GraduationCap, MapPin } from 'lucide-react';
import {
  calculateSubjectGrade,
  computeResultTotals,
  DEFAULT_SCHOOL_SETTINGS,
  getSubjectPassFailLabel,
  REPORT_CARD_FOOTER_URL,
  REPORT_CARD_HEADER_URL,
  SCHOOL_EMBLEM_URL,
  SchoolSettings,
  SubjectMark,
  SWAMI_PORTRAIT_URL,
} from '../types/school';
import { CircularProgressRing } from './CircularProgressRing';

export interface ReportCardDraft {
  studentName: string;
  className: string;
  section: string;
  admissionNo: string;
  rollNo: string;
  fatherName: string;
  motherName: string;
  session: string;
  examName: string;
  subjects: SubjectMark[];
  heightFeet: string;
  weightKg: string;
  uniform: string;
  hair: string;
  nail: string;
  shoes: string;
  attendance: string;
  homeWork: string;
  handWriting: string;
}

interface ReportCardPreviewProps {
  draft: ReportCardDraft;
  settings: SchoolSettings;
  cardRef?: React.RefObject<HTMLDivElement | null>;
  a4Mode?: boolean;
  headerImageOverride?: string;
  footerImageOverride?: string;
}

const GRADE_SCALE = [
  { range: '80-100%', grade: 'A+', bg: '#a7f3d0', text: '#064e3b' },
  { range: '70-80%', grade: 'A', bg: '#d9f99d', text: '#365314' },
  { range: '60-70%', grade: 'B+', bg: '#fef08a', text: '#713f12' },
  { range: '50-60%', grade: 'B', bg: '#fed7aa', text: '#7c2d12' },
  { range: '40-50%', grade: 'C', bg: '#fecaca', text: '#7f1d1d' },
  { range: 'Below 40%', grade: 'D', bg: '#e2e8f0', text: '#334155' },
];

export const ReportCardPreview: React.FC<ReportCardPreviewProps> = ({
  draft,
  settings,
  cardRef,
  a4Mode = false,
  headerImageOverride,
  footerImageOverride,
}) => {
  const [headerImgErr, setHeaderImgErr] = useState(false);
  const [footerImgErr, setFooterImgErr] = useState(false);
  const [emblemErr, setEmblemErr] = useState(false);
  const [portraitErr, setPortraitErr] = useState(false);

  const totals = computeResultTotals(draft.subjects, settings.passPercentage);
  const isPass = totals.status === 'Pass';

  const isDefaultBranding =
    settings.schoolName.trim() === DEFAULT_SCHOOL_SETTINGS.schoolName &&
    settings.affiliationNo.trim() === DEFAULT_SCHOOL_SETTINGS.affiliationNo &&
    settings.motto.trim() === DEFAULT_SCHOOL_SETTINGS.motto;

  const isDefaultAddress = settings.address.trim() === DEFAULT_SCHOOL_SETTINGS.address;

  const subjectCount = draft.subjects.length;
  const isCompactRows = a4Mode && subjectCount >= 10 && subjectCount < 13;
  const isUltraCompactRows = a4Mode && subjectCount >= 13;

  const headerSrc = headerImageOverride || REPORT_CARD_HEADER_URL;
  const footerSrc = footerImageOverride || REPORT_CARD_FOOTER_URL;

  return (
    <div
      ref={cardRef}
      className={
        a4Mode
          ? 'report-card-surface flex flex-col justify-between select-none overflow-hidden'
          : 'report-card-surface mx-auto w-full max-w-[660px] select-none overflow-hidden shadow-lg'
      }
      style={{
        backgroundColor: '#faf8f2',
        backgroundImage: "url('/assets/svn-fingerprint-paper.svg?v=2')",
        backgroundRepeat: 'repeat',
        backgroundSize: '420px 420px',
        fontFamily: "'Plus Jakarta Sans', 'DM Sans', sans-serif",
        color: '#0b2577',
        ...(a4Mode
          ? {
              width: '794px',
              height: '1123px',
              minWidth: '794px',
              maxWidth: '794px',
              minHeight: '1123px',
              maxHeight: '1123px',
            }
          : {}),
      }}
    >
      {/* TOP HEADER — Exact authentic SV Gurukulam PDF header artwork */}
      {isDefaultBranding && !headerImgErr ? (
        <div className="w-full leading-none shrink-0">
          <img
            src={headerSrc}
            alt="Swami Vivekanand Gurukulam Residential School Report Card Header"
            referrerPolicy="no-referrer"
            onError={() => setHeaderImgErr(true)}
            className="w-full h-auto block"
          />
        </div>
      ) : (
        <div
          className="px-4 pt-2 pb-2 shrink-0"
          style={{
            background:
              'linear-gradient(180deg, #073ba8 0%, #1d64e8 18%, #fffbeb 48%, #fffdf7 100%)',
          }}
        >
          <div className="flex justify-center mb-1">
            <div
              className="px-6 py-0.5 rounded-full"
              style={{
                backgroundColor: '#0b2577',
                border: '2px solid #facc15',
              }}
            >
              <span
                className="text-xs font-bold"
                style={{ color: '#ffffff', fontFamily: "'Noto Sans Devanagari', sans-serif" }}
              >
                {settings.motto || 'विद्या ददाति विनयम्'}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-[84px_1fr_84px] items-center gap-2">
            <div className="w-[80px] h-[80px] rounded-full overflow-hidden bg-white border-2 border-[#0b2577] flex items-center justify-center">
              {!emblemErr ? (
                <img
                  src={SCHOOL_EMBLEM_URL}
                  alt="School Emblem"
                  referrerPolicy="no-referrer"
                  onError={() => setEmblemErr(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <BookOpen className="w-8 h-8 text-[#0b2577]" />
              )}
            </div>
            <div className="text-center flex flex-col items-center">
              <div className="font-extrabold text-[20px] leading-tight text-[#0b2577]">
                {settings.schoolName}
              </div>
              <div
                className="mt-1 px-4 py-0.5 rounded-full font-bold text-[11px]"
                style={{ backgroundColor: '#facc15', color: '#0b2577' }}
              >
                Affiliation No. : {settings.affiliationNo}
              </div>
              <div
                className="mt-1.5 px-6 py-1 rounded font-extrabold tracking-[0.12em] text-base text-white"
                style={{ backgroundColor: '#0b2577' }}
              >
                REPORT CARD
              </div>
            </div>
            <div className="w-[80px] h-[90px] rounded-lg overflow-hidden flex items-center justify-center">
              {!portraitErr ? (
                <img
                  src={SWAMI_PORTRAIT_URL}
                  alt="Swami Vivekananda"
                  referrerPolicy="no-referrer"
                  onError={() => setPortraitErr(true)}
                  className="w-full h-full object-cover object-top"
                />
              ) : (
                <GraduationCap className="w-8 h-8 text-amber-700" />
              )}
            </div>
          </div>
        </div>
      )}

      {/* A4 BODY WRAPPER — fills full vertical space cleanly between header and footer */}
      <div
        data-a4-body="true"
        className={a4Mode ? 'flex-1 flex flex-col justify-between min-h-0' : ''}
      >
        {/* EXAM BANNER PILL — Exact rounded deep navy pill matching PDF */}
        <div className={a4Mode ? 'px-6 pt-1.5 pb-1.5 flex justify-center shrink-0' : 'px-6 pt-1 pb-2 flex justify-center'}>
          <div
            className={`w-full ${a4Mode ? 'max-w-[580px] py-1.5 text-[14.5px]' : 'max-w-[500px] py-1 text-[13px]'} px-5 rounded-full text-center font-extrabold tracking-wide uppercase`}
            style={{
              backgroundColor: '#0b2577',
              color: '#ffffff',
            }}
          >
            FOR {draft.examName || settings.defaultExam || 'HALF YEARLY EXAMINATION'}{' '}
            {draft.session || settings.defaultSession || '2026-27'}
          </div>
        </div>

        {/* MAIN BODY CONTENT */}
        <div
          className={
            a4Mode
              ? 'flex-1 flex flex-col justify-between px-5 pb-2.5 gap-2.5'
              : 'px-3.5 pb-2 space-y-2.5'
          }
        >
          {/* STUDENT INFORMATION BOX — Exact rounded border + center blue vertical bar */}
          <div
            className={`rounded-xl ${a4Mode ? 'px-4 py-2.5 text-[13.5px]' : 'px-3.5 py-2 text-[12px]'}`}
            style={{
              border: '1.8px solid #1d63c4',
              backgroundColor: '#ffffff',
            }}
          >
          <div className="grid grid-cols-[1.22fr_1px_0.95fr] gap-x-3 items-stretch">
            {/* Left Info Column */}
            <div className="space-y-1.5">
              <div className="flex items-baseline gap-1.5">
                <span className="font-extrabold whitespace-nowrap" style={{ color: '#0b2577' }}>
                  Student&apos;s Name :
                </span>
                <span
                  className="flex-1 font-bold uppercase truncate pb-[1px]"
                  style={{ borderBottom: '1px solid #4c7399', color: '#0b2577' }}
                >
                  {draft.studentName || '\u00A0'}
                </span>
              </div>

              <div className="grid grid-cols-[1.15fr_0.85fr] gap-2">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-extrabold whitespace-nowrap w-[52px]" style={{ color: '#0b2577' }}>
                    Class
                  </span>
                  <span className="font-extrabold" style={{ color: '#0b2577' }}>:</span>
                  <span
                    className="flex-1 font-extrabold uppercase text-center pb-[1px]"
                    style={{ borderBottom: '1px solid #4c7399', color: '#0b2577' }}
                  >
                    {draft.className || '\u00A0'}
                  </span>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="font-extrabold whitespace-nowrap" style={{ color: '#0b2577' }}>
                    Section :
                  </span>
                  <span
                    className="flex-1 font-extrabold uppercase text-center pb-[1px]"
                    style={{ borderBottom: '1px solid #4c7399', color: '#0b2577' }}
                  >
                    {draft.section || '\u00A0'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-[1.15fr_0.85fr] gap-2">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-extrabold whitespace-nowrap w-[52px]" style={{ color: '#0b2577' }}>
                    Roll No.
                  </span>
                  <span className="font-extrabold" style={{ color: '#0b2577' }}>:</span>
                  <span
                    className="flex-1 font-bold text-center tabular-nums pb-[1px]"
                    style={{ borderBottom: '1px solid #4c7399', color: '#0b2577' }}
                  >
                    {draft.rollNo || '\u00A0'}
                  </span>
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="font-extrabold whitespace-nowrap text-[11px]" style={{ color: '#0b2577' }}>
                    Admission No.:
                  </span>
                  <span
                    className="flex-1 font-semibold text-center tabular-nums truncate pb-[1px]"
                    style={{ borderBottom: '1px solid #4c7399', color: '#0b2577' }}
                  >
                    {draft.admissionNo || '\u00A0'}
                  </span>
                </div>
              </div>
            </div>

            {/* Center Vertical Blue Divider */}
            <div style={{ backgroundColor: '#1d63c4', width: '2px' }} />

            {/* Right Info Column */}
            <div className="space-y-1.5">
              <div className="flex items-baseline gap-1.5">
                <span className="font-extrabold whitespace-nowrap" style={{ color: '#0b2577' }}>
                  Father&apos;s Name :
                </span>
                <span
                  className="flex-1 font-semibold truncate pb-[1px]"
                  style={{ borderBottom: '1px solid #4c7399', color: '#0b2577' }}
                >
                  {draft.fatherName || '\u00A0'}
                </span>
              </div>

              <div className="flex items-baseline gap-1.5">
                <span className="font-extrabold whitespace-nowrap" style={{ color: '#0b2577' }}>
                  Mother&apos;s Name :
                </span>
                <span
                  className="flex-1 font-semibold truncate pb-[1px]"
                  style={{ borderBottom: '1px solid #4c7399', color: '#0b2577' }}
                >
                  {draft.motherName || '\u00A0'}
                </span>
              </div>

              <div className="flex items-baseline gap-1.5">
                <span className="font-extrabold whitespace-nowrap w-[85px]" style={{ color: '#0b2577' }}>
                  Session
                </span>
                <span className="font-extrabold" style={{ color: '#0b2577' }}>:</span>
                <span
                  className="flex-1 font-extrabold tabular-nums pb-[1px]"
                  style={{ borderBottom: '1px solid #4c7399', color: '#0b2577' }}
                >
                  {draft.session || '2026-27'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* MARKS TABLE — Exact rounded top navy header + yellow Total Marks row */}
        <div
          className="rounded-t-xl overflow-hidden"
          style={{ border: '1.8px solid #0b2577', backgroundColor: '#ffffff' }}
        >
          <table
            className={`w-full border-collapse ${
              isUltraCompactRows
                ? 'text-[11px]'
                : isCompactRows
                  ? 'text-[12px]'
                  : a4Mode
                    ? 'text-[13.5px]'
                    : 'text-[12.5px]'
            }`}
          >
            <thead>
              <tr style={{ backgroundColor: '#0b2577', color: '#ffffff' }}>
                <th
                  className={`${isUltraCompactRows ? 'py-1' : 'py-2'} px-2 text-center font-extrabold w-[52px]`}
                  style={{ borderRight: '1.5px solid #ffffff' }}
                >
                  S.No.
                </th>
                <th
                  className={`${isUltraCompactRows ? 'py-1' : 'py-2'} px-3 text-center font-extrabold ${a4Mode ? 'text-[16px]' : 'text-[15px]'}`}
                  style={{ borderRight: '1.5px solid #ffffff' }}
                >
                  Subject
                </th>
                <th
                  className={`${isUltraCompactRows ? 'py-1' : 'py-1.5'} px-2 text-center font-extrabold leading-tight w-[86px]`}
                  style={{ borderRight: '1.5px solid #ffffff' }}
                >
                  Max.
                  <br />
                  Marks
                </th>
                <th
                  className={`${isUltraCompactRows ? 'py-1' : 'py-1.5'} px-2 text-center font-extrabold leading-tight w-[104px]`}
                  style={{ borderRight: '1.5px solid #ffffff' }}
                >
                  Marks
                  <br />
                  Obtained
                </th>
                <th
                  className={`${isUltraCompactRows ? 'py-1' : 'py-2'} px-2 text-center font-extrabold w-[86px]`}
                  style={{ borderRight: '1.5px solid #ffffff' }}
                >
                  Grade
                </th>
                <th className={`${isUltraCompactRows ? 'py-1' : 'py-2'} px-2 text-center font-extrabold w-[114px]`}>
                  Remarks
                </th>
              </tr>
            </thead>
            <tbody>
              {draft.subjects.map((sub, idx) => {
                const hasAnyScore = totals.totalObtained > 0;
                const hasScore = sub.obtainedMarks > 0 || hasAnyScore;
                const subGrade = hasScore
                  ? calculateSubjectGrade(sub.obtainedMarks, sub.maxMarks)
                  : '';
                const subPassFail = getSubjectPassFailLabel(
                  sub,
                  settings.passPercentage,
                  hasAnyScore
                );
                const remarkText = sub.remarks.trim()
                  ? subPassFail
                    ? `${subPassFail} · ${sub.remarks.trim()}`
                    : sub.remarks.trim()
                  : subPassFail;
                const remarkColor =
                  subPassFail === 'Pass'
                    ? '#15803d'
                    : subPassFail === 'Fail'
                      ? '#dc2626'
                      : '#1e293b';
                const rowPad = isUltraCompactRows
                  ? 'py-[2px]'
                  : isCompactRows
                    ? 'py-[3.5px]'
                    : a4Mode
                      ? 'py-[6px]'
                      : 'py-[4px]';

                return (
                  <tr key={`${sub.name}-${idx}`} style={{ backgroundColor: '#ffffff' }}>
                    <td
                      className={`${rowPad} px-2 text-center font-extrabold tabular-nums`}
                      style={{
                        borderTop: '1px solid #1d63c4',
                        borderRight: '1.2px solid #1d63c4',
                        color: '#0b2577',
                      }}
                    >
                      {idx + 1}.
                    </td>
                    <td
                      className={`${rowPad} px-2.5 font-extrabold`}
                      style={{
                        borderTop: '1px solid #1d63c4',
                        borderRight: '1.2px solid #1d63c4',
                        color: '#0b2577',
                      }}
                    >
                      {sub.name || 'Subject'}
                    </td>
                    <td
                      className={`${rowPad} px-2 text-center font-bold tabular-nums`}
                      style={{
                        borderTop: '1px solid #1d63c4',
                        borderRight: '1.2px solid #1d63c4',
                        color: '#0b2577',
                      }}
                    >
                      {sub.maxMarks}
                    </td>
                    <td
                      className={`${rowPad} px-2 text-center font-bold tabular-nums`}
                      style={{
                        borderTop: '1px solid #1d63c4',
                        borderRight: '1.2px solid #1d63c4',
                        color: subPassFail === 'Fail' ? '#dc2626' : '#0b2577',
                      }}
                    >
                      {hasScore ? sub.obtainedMarks : ''}
                    </td>
                    <td
                      className={`${rowPad} px-2 text-center font-bold`}
                      style={{
                        borderTop: '1px solid #1d63c4',
                        borderRight: '1.2px solid #1d63c4',
                        color: '#0b2577',
                      }}
                    >
                      {subGrade}
                    </td>
                    <td
                      className={`${rowPad} px-2 text-center ${a4Mode ? 'text-[12px]' : 'text-[11px]'} font-extrabold`}
                      style={{
                        borderTop: '1px solid #1d63c4',
                        color: remarkColor,
                      }}
                    >
                      {remarkText}
                    </td>
                  </tr>
                );
              })}

              {/* TOTAL MARKS GOLDEN FOOTER ROW */}
              <tr style={{ backgroundColor: '#fde047', color: '#0b2577' }}>
                <td
                  colSpan={2}
                  className={`${isUltraCompactRows ? 'py-1' : 'py-1.5'} px-3 text-center font-extrabold ${a4Mode ? 'text-[15px]' : 'text-[14px]'}`}
                  style={{
                    borderTop: '1.5px solid #0b2577',
                    borderRight: '1.2px solid #0b2577',
                  }}
                >
                  Total Marks
                </td>
                <td
                  className={`${isUltraCompactRows ? 'py-1' : 'py-1.5'} px-2 text-center font-extrabold tabular-nums`}
                  style={{
                    borderTop: '1.5px solid #0b2577',
                    borderRight: '1.2px solid #0b2577',
                  }}
                >
                  {totals.totalMax}
                </td>
                <td
                  className={`${isUltraCompactRows ? 'py-1' : 'py-1.5'} px-2 text-center font-extrabold tabular-nums`}
                  style={{
                    borderTop: '1.5px solid #0b2577',
                    borderRight: '1.2px solid #0b2577',
                  }}
                >
                  {totals.totalObtained}
                </td>
                <td
                  className={`${isUltraCompactRows ? 'py-1' : 'py-1.5'} px-2 text-center font-extrabold`}
                  style={{
                    borderTop: '1.5px solid #0b2577',
                    borderRight: '1.2px solid #0b2577',
                  }}
                >
                  {totals.grade}
                </td>
                <td
                  className={`${isUltraCompactRows ? 'py-1' : 'py-1.5'} px-2 text-center font-extrabold tracking-wide`}
                  style={{
                    borderTop: '1.5px solid #0b2577',
                    color: isPass ? '#15803d' : '#dc2626',
                  }}
                >
                  {isPass ? 'PASS' : 'FAIL'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* LOWER 3-COLUMN ASSESSMENT CARDS — Exact rounded blue-bordered cards */}
        <div
          className={`grid grid-cols-[1.08fr_0.9fr_1.06fr] gap-2.5 ${
            a4Mode ? 'text-[12.5px]' : 'text-[11.5px]'
          }`}
        >
          {/* Column 1: Student's Physical Details + Discipline */}
          <div className="flex flex-col gap-2">
            {/* Physical Details */}
            <div
              className="rounded-xl overflow-hidden bg-white"
              style={{ border: '1.8px solid #1d63c4' }}
            >
              <div
                className="py-1 px-2 text-center font-extrabold text-[12px]"
                style={{ backgroundColor: '#0b2577', color: '#ffffff' }}
              >
                Student&apos;s Physical Details
              </div>
              <div className="px-2.5 py-2 space-y-1.5">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-extrabold w-[48px]" style={{ color: '#0b2577' }}>
                    Height
                  </span>
                  <span className="font-extrabold">:</span>
                  <span
                    className="flex-1 text-center font-bold"
                    style={{ borderBottom: '1px solid #4c7399', color: '#0b2577' }}
                  >
                    {draft.heightFeet || '\u00A0'}
                  </span>
                  <span className="font-extrabold w-[30px]" style={{ color: '#0b2577' }}>
                    Feet
                  </span>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="font-extrabold w-[48px]" style={{ color: '#0b2577' }}>
                    Weight
                  </span>
                  <span className="font-extrabold">:</span>
                  <span
                    className="flex-1 text-center font-bold"
                    style={{ borderBottom: '1px solid #4c7399', color: '#0b2577' }}
                  >
                    {draft.weightKg || '\u00A0'}
                  </span>
                  <span className="font-extrabold w-[30px]" style={{ color: '#0b2577' }}>
                    kg
                  </span>
                </div>
              </div>
            </div>

            {/* Discipline */}
            <div
              className="rounded-xl overflow-hidden bg-white flex-1"
              style={{ border: '1.8px solid #1d63c4' }}
            >
              <div
                className="py-1 px-2 text-center font-extrabold text-[12.5px]"
                style={{ backgroundColor: '#0b2577', color: '#ffffff' }}
              >
                Discipline
              </div>
              <div className="px-2.5 py-2 space-y-1.5">
                {[
                  ['Attendance', draft.attendance],
                  ['Home Work', draft.homeWork],
                  ['Hand Writing', draft.handWriting],
                ].map(([label, val]) => (
                  <div key={label} className="flex items-baseline gap-1.5">
                    <span
                      className="font-extrabold whitespace-nowrap w-[84px]"
                      style={{ color: '#0b2577' }}
                    >
                      {label}
                    </span>
                    <span className="font-extrabold">:</span>
                    <span
                      className="flex-1 text-center font-bold truncate"
                      style={{ borderBottom: '1px solid #4c7399', color: '#0b2577' }}
                    >
                      {val || '\u00A0'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Column 2: Cleanliness */}
          <div
            className="rounded-xl overflow-hidden bg-white flex flex-col"
            style={{ border: '1.8px solid #1d63c4' }}
          >
            <div
              className="py-1.5 px-2 text-center font-extrabold text-[13px]"
              style={{ backgroundColor: '#0b2577', color: '#ffffff' }}
            >
              Cleanliness
            </div>
            <div className="px-3 py-2.5 flex-1 flex flex-col justify-around">
              {[
                ['Uniform', draft.uniform],
                ['Hair', draft.hair],
                ['Nail', draft.nail],
                ['Shoes', draft.shoes],
              ].map(([label, val]) => (
                <div key={label} className="flex items-baseline gap-1.5">
                  <span className="font-extrabold w-[54px]" style={{ color: '#0b2577' }}>
                    {label}
                  </span>
                  <span className="font-extrabold">:</span>
                  <span
                    className="flex-1 text-center font-bold truncate"
                    style={{ borderBottom: '1px solid #4c7399', color: '#0b2577' }}
                  >
                    {val || '\u00A0'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Column 3: Percentage */}
          <div
            className="rounded-xl overflow-hidden bg-white flex flex-col"
            style={{ border: '1.8px solid #1d63c4' }}
          >
            <div
              className="py-1.5 px-2 text-center font-extrabold text-[13px]"
              style={{ backgroundColor: '#0b2577', color: '#ffffff' }}
            >
              Percentage
            </div>
            <div className="p-2 flex-1 flex items-center justify-between gap-2">
              {/* Grade Scale Color Rows with -> Arrows */}
              <div className={`flex-1 space-y-1 ${a4Mode ? 'text-[10.5px]' : 'text-[9.5px]'} font-extrabold`}>
                {GRADE_SCALE.map((row) => (
                  <div
                    key={row.grade}
                    className="flex items-center justify-between px-1.5 py-[2px] rounded-sm"
                    style={{ backgroundColor: row.bg, color: row.text }}
                  >
                    <span>{row.range}</span>
                    <span>&#8594; {row.grade}</span>
                  </div>
                ))}
              </div>

              {/* Donut Ring + Grade + Pass/Fail */}
              <div className="flex flex-col items-center justify-center shrink-0 pr-0.5">
                <CircularProgressRing
                  percentage={totals.percentage}
                  size={a4Mode ? 76 : 66}
                  strokeWidth={a4Mode ? 8 : 7}
                  fontSize={a4Mode ? 14 : 13}
                  trackColor="#e5e7eb"
                />
                <div className="mt-1.5 text-center leading-tight">
                  <div className={`${a4Mode ? 'text-[12px]' : 'text-[11px]'} font-extrabold`} style={{ color: '#0b2577' }}>
                    Grade <span className="text-[15px] font-black">{totals.grade}</span>
                  </div>
                  <div
                    className={`${a4Mode ? 'text-[12px]' : 'text-[11px]'} font-extrabold tracking-wider mt-0.5`}
                    style={{ color: isPass ? '#15803d' : '#dc2626' }}
                  >
                    {isPass ? 'PASS' : 'FAIL'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* SIGNATURE BOXES — Exact golden outer frame + navy header with ornaments */}
        <div className="grid grid-cols-2 gap-3 pt-0.5">
          {['Director Signature', 'Principal Signature'].map((title) => (
            <div
              key={title}
              className="rounded-2xl p-[3px]"
              style={{
                border: '2px solid #facc15',
                backgroundColor: '#ffffff',
              }}
            >
              <div
                className="rounded-[12px] overflow-hidden"
                style={{ border: '1.8px solid #0b2577', backgroundColor: '#ffffff' }}
              >
                <div
                  className="py-1.5 px-3 flex items-center justify-between font-extrabold text-[13px]"
                  style={{ backgroundColor: '#0b2577', color: '#ffffff' }}
                >
                  <span
                    className="inline-flex items-center gap-1 text-[12px]"
                    style={{ color: '#facc15' }}
                  >
                    <span>&#9670;</span>
                    <span>&#8594;</span>
                  </span>
                  <span>{title}</span>
                  <span
                    className="inline-flex items-center gap-1 text-[12px]"
                    style={{ color: '#facc15' }}
                  >
                    <span>&#8592;</span>
                    <span>&#9670;</span>
                  </span>
                </div>
                <div className={`${a4Mode ? (isUltraCompactRows ? 'h-[48px]' : 'h-[62px]') : 'h-[54px]'} bg-white`} />
              </div>
            </div>
          ))}
        </div>
        </div>
      </div>

      {/* BOTTOM FOOTER — Exact authentic SV Gurukulam PDF wave footer */}
      {isDefaultAddress && !footerImgErr ? (
        <div className="w-full leading-none shrink-0">
          <img
            src={footerSrc}
            alt="Near Block, Behind the Pintu Hotel, Chainpur, Palamu, Jharkhand"
            referrerPolicy="no-referrer"
            onError={() => setFooterImgErr(true)}
            className="w-full h-auto block"
          />
        </div>
      ) : (
        <div
          className="px-4 py-3 flex items-center justify-center shrink-0"
          style={{
            background: 'linear-gradient(90deg, #073ba8 0%, #0b2577 50%, #073ba8 100%)',
            borderTop: '4px solid #facc15',
          }}
        >
          <div
            className="inline-flex items-center gap-1.5 px-4 py-1 rounded-full text-[11.5px] font-extrabold"
            style={{
              backgroundColor: '#0b2577',
              color: '#ffffff',
              border: '2px solid #facc15',
            }}
          >
            <MapPin className="w-4 h-4 shrink-0" style={{ color: '#facc15' }} />
            <span>
              {settings.address ||
                'Near Block, Behind the Pintu Hotel, Chainpur, Palamu, Jharkhand'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
