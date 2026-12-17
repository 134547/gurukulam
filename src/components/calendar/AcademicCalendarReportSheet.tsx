import React, { useMemo, useState } from 'react';
import { BookOpen } from 'lucide-react';
import {
  buildCalendarMonthGrid,
  CALENDAR_COLOR_LEGEND,
  CALENDAR_COLOR_MAP,
  filterEventsByScope,
  formatCompactEventDateRange,
  getEventsForMonth,
  getSessionMonths,
  type AcademicCalendarEvent,
  type AcademicCalendarSession,
  type AcademicCalendarStats,
  type CalendarColorKey,
  type CalendarEventScope,
  type CalendarReportLayoutMode,
} from '../../types/academicCalendar';
import { SCHOOL_EMBLEM_URL } from '../../types/school';

interface AcademicCalendarReportSheetProps {
  session: AcademicCalendarSession;
  stats: AcademicCalendarStats;
  scopeFilter: 'All' | CalendarEventScope;
  layoutMode: CalendarReportLayoutMode;
  canEdit: boolean;
  onSelectDate?: (isoDate: string, existingEvents: AcademicCalendarEvent[]) => void;
  onSelectEvent?: (ev: AcademicCalendarEvent) => void;
  page1Ref?: React.RefObject<HTMLDivElement | null>;
  page2Ref?: React.RefObject<HTMLDivElement | null>;
  singlePageRef?: React.RefObject<HTMLDivElement | null>;
}

const WEEK_HEADERS_SUN = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const WEEK_HEADERS_MON = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function getContrastCellStyle(colorKey: CalendarColorKey, customHex?: string): React.CSSProperties {
  if (customHex && /^#[0-9a-fA-F]{6}$/.test(customHex)) {
    return {
      backgroundColor: `${customHex}22`,
      color: '#0f172a',
      borderColor: `${customHex}88`,
      fontWeight: 700,
    };
  }
  const meta = CALENDAR_COLOR_MAP[colorKey] || CALENDAR_COLOR_MAP.grey;
  return {
    backgroundColor: meta.cellBg,
    color: meta.cellText,
    borderColor: colorKey === 'grey' ? '#e2e8f0' : meta.cellBorder,
    fontWeight: colorKey === 'grey' ? 500 : 700,
  };
}

function getSwatchColor(ev: AcademicCalendarEvent): string {
  if (ev.customHex && /^#[0-9a-fA-F]{6}$/.test(ev.customHex)) return ev.customHex;
  return (CALENDAR_COLOR_MAP[ev.colorKey] || CALENDAR_COLOR_MAP.green).swatchHex;
}

const ReportHeaderBanner: React.FC<{
  session: AcademicCalendarSession;
  stats: AcademicCalendarStats;
  scopeFilter: 'All' | CalendarEventScope;
  pageIndicator?: string;
  compact?: boolean;
}> = ({ session, stats, scopeFilter, pageIndicator, compact = false }) => {
  const [logoErr, setLogoErr] = useState(false);

  const scopeSubtitle =
    scopeFilter === 'All'
      ? 'Combined School & Hostel Calendar'
      : scopeFilter === 'Hostel'
        ? 'Residential Hostel Calendar'
        : scopeFilter === 'School'
          ? 'School Academic Calendar'
          : 'School + Hostel Common Events';

  return (
    <div className={compact ? 'mb-2' : 'mb-3'}>
      <div className={`flex items-center justify-between gap-4 ${compact ? 'pb-1.5' : 'pb-2.5'} border-b-2 border-[#0f766e]`}>
        <div className="flex items-center gap-3 min-w-0">
          <div className={`${compact ? 'w-11 h-11' : 'w-14 h-14'} rounded-full bg-white border-2 border-[#0f766e] p-0.5 flex items-center justify-center shrink-0 overflow-hidden shadow-xs`}>
            {!logoErr ? (
              <img
                src={SCHOOL_EMBLEM_URL}
                alt={`${session.schoolTitle} Logo`}
                referrerPolicy="no-referrer"
                onError={() => setLogoErr(true)}
                className="w-full h-full object-contain rounded-full"
              />
            ) : (
              <BookOpen className="w-6 h-6 text-[#0f766e]" />
            )}
          </div>

          <div className="min-w-0">
            <div className="text-[10px] font-bold tracking-[0.08em] text-[#15803d] uppercase">
              {session.schoolTitle}
            </div>
            <h1
              className={`font-display ${
                compact ? 'text-lg sm:text-xl' : 'text-xl sm:text-2xl'
              } font-black tracking-tight text-[#0f172a] leading-tight`}
            >
              {session.reportTitle || 'ANNUAL SCHOOL CALENDAR REPORT'}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-semibold text-slate-600 mt-0.5">
              <span className="text-[#0f766e] font-bold tabular-nums">
                Academic Session {session.sessionLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span>{scopeSubtitle}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Sem I: {session.semester1Start} to {session.semester1End}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Sem II: {session.semester2Start} to {session.semester2End}
              </span>
              {pageIndicator && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-500">{pageIndicator}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="a3-header-summary hidden sm:flex print:flex flex-col items-end text-right shrink-0 pl-3 border-l border-slate-200">
          <div className="text-[9px] font-bold uppercase tracking-wider text-slate-500">
            A3 Full-Year Summary
          </div>
          <div className="text-[11px] font-extrabold text-[#0f766e] tabular-nums mt-0.5">
            1st Sem: {stats.semester1InstructionalDays} Days · 2nd Sem: {stats.semester2InstructionalDays} Days
          </div>
          <div className="text-[10px] font-bold text-[#15803d] tabular-nums">
            Total Working: {stats.totalWorkingDays} Days · Holidays: {stats.totalHolidays}
          </div>
        </div>
      </div>

      {session.headerNote && (
        <p className={`${compact ? 'text-[10px] mt-1' : 'text-[11px] mt-1.5'} leading-snug text-slate-600 max-w-6xl`}>
          {session.headerNote}
        </p>
      )}
    </div>
  );
};

const MonthMiniGrid: React.FC<{
  session: AcademicCalendarSession;
  year: number;
  month: number;
  monthName: string;
  headerVariant: 'teal' | 'green';
  scopedEvents: AcademicCalendarEvent[];
  compact?: boolean;
  ultraCompact?: boolean;
  canEdit?: boolean;
  onSelectDate?: (isoDate: string, existingEvents: AcademicCalendarEvent[]) => void;
}> = ({
  session,
  year,
  month,
  monthName,
  headerVariant,
  scopedEvents,
  compact = false,
  ultraCompact = false,
  canEdit = false,
  onSelectDate,
}) => {
  const cells = useMemo(
    () => buildCalendarMonthGrid(session, year, month, scopedEvents),
    [session, year, month, scopedEvents]
  );
  const weekHeaders = session.weekStartsOn === 'monday' ? WEEK_HEADERS_MON : WEEK_HEADERS_SUN;
  const headerBg = headerVariant === 'teal' ? '#0f766e' : '#15803d';

  const rowHeightCls = ultraCompact ? 'h-[16px]' : compact ? 'h-[19px]' : 'h-[22px]';
  const cellTextCls = ultraCompact ? 'text-[9px]' : compact ? 'text-[10px]' : 'text-[11px]';

  return (
    <div className="border border-slate-300 bg-white overflow-hidden shrink-0">
      <div
        className="px-2 py-0.5 flex items-center justify-between text-white"
        style={{ backgroundColor: headerBg }}
      >
        <span className={`${ultraCompact ? 'text-[10px]' : compact ? 'text-[11px]' : 'text-xs'} font-extrabold uppercase tracking-wider`}>
          {monthName}
        </span>
        <span className={`${ultraCompact ? 'text-[10px]' : compact ? 'text-[11px]' : 'text-xs'} font-bold font-mono-num opacity-95`}>
          {year}
        </span>
      </div>

      <table className="w-full border-collapse table-fixed">
        <thead>
          <tr className="bg-slate-50 border-b border-slate-200">
            {weekHeaders.map((wd) => {
              const isSun = wd === 'Su';
              return (
                <th
                  key={wd}
                  className={`${ultraCompact ? 'py-0 text-[8.5px]' : compact ? 'py-0.5 text-[9px]' : 'py-1 text-[10px]'} font-extrabold text-center ${
                    isSun ? 'text-red-700' : 'text-slate-600'
                  }`}
                >
                  {wd}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: cells.length / 7 }, (_, rowIdx) => (
            <tr key={rowIdx}>
              {cells.slice(rowIdx * 7, rowIdx * 7 + 7).map((cell) => {
                if (!cell.inCurrentMonth) {
                  return (
                    <td
                      key={cell.isoDate}
                      className={`${rowHeightCls} border border-slate-100 bg-slate-50/40`}
                    />
                  );
                }

                const style = getContrastCellStyle(cell.primaryColorKey, cell.customHex);
                const tooltipLines = cell.events.map(
                  (ev) => `${ev.title} (${ev.scope})`
                );
                if (cell.isWeeklyHoliday && tooltipLines.length === 0) {
                  tooltipLines.push('Weekly Holiday');
                }

                return (
                  <td
                    key={cell.isoDate}
                    style={style}
                    title={tooltipLines.join(' · ') || cell.isoDate}
                    onClick={
                      canEdit && onSelectDate
                        ? () => onSelectDate(cell.isoDate, cell.events)
                        : undefined
                    }
                    className={`${rowHeightCls} ${cellTextCls} border text-center align-middle tabular-nums select-none ${
                      canEdit && onSelectDate
                        ? 'cursor-pointer hover:ring-1 hover:ring-inset hover:ring-[#0f766e]'
                        : ''
                    }`}
                  >
                    {cell.dayNumber}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const AcademicSummaryAndLegendFooter: React.FC<{
  stats: AcademicCalendarStats;
  session: AcademicCalendarSession;
  compact?: boolean;
}> = ({ stats, session, compact = false }) => {
  return (
    <div className={`${compact ? 'mt-2 pt-2' : 'mt-3 pt-2.5'} border-t-2 border-[#0f766e] space-y-2`}>
      {/* Academic Information Metrics Bar */}
      <div className="a3-metrics-grid grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 print:grid-cols-6 gap-2">
        <div className="border border-teal-200 bg-teal-50/60 px-2.5 py-1">
          <div className="text-[9.5px] font-bold text-[#0f766e]">First Semester</div>
          <div className="text-[11px] font-extrabold text-[#0f172a] tabular-nums">
            {stats.semester1InstructionalDays} Instructional Days
          </div>
        </div>
        <div className="border border-emerald-200 bg-emerald-50/60 px-2.5 py-1">
          <div className="text-[9.5px] font-bold text-[#15803d]">Second Semester</div>
          <div className="text-[11px] font-extrabold text-[#0f172a] tabular-nums">
            {stats.semester2InstructionalDays} Instructional Days
          </div>
        </div>
        <div className="border border-slate-200 bg-slate-50 px-2.5 py-1">
          <div className="text-[9.5px] font-bold text-slate-600">Total Working Days</div>
          <div className="text-[11px] font-extrabold text-[#0f172a] tabular-nums">
            {stats.totalWorkingDays} Days
          </div>
        </div>
        <div className="border border-red-200 bg-red-50/50 px-2.5 py-1">
          <div className="text-[9.5px] font-bold text-red-700">Total Holidays</div>
          <div className="text-[11px] font-extrabold text-[#0f172a] tabular-nums">
            {stats.totalHolidays} Days
          </div>
        </div>
        <div className="border border-orange-200 bg-orange-50/60 px-2.5 py-1">
          <div className="text-[9.5px] font-bold text-orange-700">Examination Days</div>
          <div className="text-[11px] font-extrabold text-[#0f172a] tabular-nums">
            {stats.examinationDays} Days
          </div>
        </div>
        <div className="border border-amber-200 bg-amber-50/60 px-2.5 py-1">
          <div className="text-[9.5px] font-bold text-amber-800">Vacation Days</div>
          <div className="text-[11px] font-extrabold text-[#0f172a] tabular-nums">
            {stats.vacationDays} Days
          </div>
        </div>
      </div>

      {/* Exact Colour Key Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1 border-t border-slate-200">
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
          <span className="font-display text-xs font-black text-[#0f172a] mr-0.5">Key</span>
          {CALENDAR_COLOR_LEGEND.map((item) => (
            <div key={item.key} className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-xs border border-slate-400/50 shrink-0 inline-block"
                style={{ backgroundColor: item.swatchHex }}
                aria-hidden="true"
              />
              <span className="text-[10px] font-semibold text-slate-700 whitespace-nowrap">
                {item.label}
              </span>
            </div>
          ))}
        </div>
        <div className="text-[9.5px] font-medium text-slate-500 whitespace-nowrap">
          {session.schoolTitle} · Session {session.sessionLabel} · A3 Full-Year Report
        </div>
      </div>
    </div>
  );
};

export const AcademicCalendarReportSheet: React.FC<AcademicCalendarReportSheetProps> = ({
  session,
  stats,
  scopeFilter,
  layoutMode,
  canEdit,
  onSelectDate,
  onSelectEvent,
  page1Ref,
  page2Ref,
  singlePageRef,
}) => {
  const months = useMemo(
    () => getSessionMonths(session.startYear, session.startMonth),
    [session.startYear, session.startMonth]
  );

  const scopedEvents = useMemo(
    () => filterEventsByScope(session.events, scopeFilter),
    [session.events, scopeFilter]
  );

  // DEFAULT MODE: A3 Full-Year Single Sheet (All 12 Months Paired with Events on 1 A3 Landscape Page)
  if (layoutMode === 'a3-full') {
    return (
      <div
        ref={singlePageRef}
        className="calendar-report-sheet a3-full-sheet bg-white border border-slate-300 shadow-sm p-4 sm:p-5 text-[#0f172a]"
      >
        <ReportHeaderBanner
          session={session}
          stats={stats}
          scopeFilter={scopeFilter}
          pageIndicator="All 12 Months · Single A3 Sheet"
          compact
        />

        <div className="a3-12month-grid grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 print:grid-cols-3 gap-x-3.5 gap-y-2.5">
          {months.map((m, idx) => {
            const monthEvents = getEventsForMonth(scopedEvents, m.year, m.month);
            const headerVariant = idx % 2 === 0 ? 'teal' : 'green';

            return (
              <div
                key={`${m.year}-${m.month}`}
                className="grid grid-cols-12 gap-2 items-start pb-1.5 border-b border-slate-100"
              >
                {/* Left: Compact Month Calendar Grid */}
                <div className="col-span-6">
                  <MonthMiniGrid
                    session={session}
                    year={m.year}
                    month={m.month}
                    monthName={m.monthName}
                    headerVariant={headerVariant}
                    scopedEvents={scopedEvents}
                    ultraCompact
                    canEdit={canEdit}
                    onSelectDate={onSelectDate}
                  />
                </div>

                {/* Right: Month Events & Dates List */}
                <div className="col-span-6 min-w-0">
                  <div className="text-[9px] font-extrabold uppercase tracking-wider text-[#0f766e] pb-0.5 mb-0.5 border-b border-slate-200 flex items-center justify-between">
                    <span>{m.shortName} {m.year}</span>
                    <span className="text-slate-400 font-semibold normal-case tabular-nums">
                      {monthEvents.length} {monthEvents.length === 1 ? 'event' : 'events'}
                    </span>
                  </div>

                  {monthEvents.length === 0 ? (
                    <div className="text-[9.5px] text-slate-400 italic py-0.5">
                      Regular academic classes.
                    </div>
                  ) : (
                    <ul className="space-y-0.5">
                      {monthEvents.map((ev) => (
                        <li
                          key={`${m.month}-${ev.id}`}
                          onClick={
                            canEdit && onSelectEvent ? () => onSelectEvent(ev) : undefined
                          }
                          className={`flex items-start gap-1 text-[9.5px] leading-[1.24] ${
                            canEdit && onSelectEvent
                              ? 'cursor-pointer hover:bg-teal-50/70 rounded px-0.5 -mx-0.5 transition-colors'
                              : ''
                          }`}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-xs shrink-0 mt-[3px]"
                            style={{ backgroundColor: getSwatchColor(ev) }}
                            aria-hidden="true"
                          />
                          <span className="font-mono-num font-bold text-[#0f172a] whitespace-nowrap shrink-0">
                            {formatCompactEventDateRange(ev.startDate, ev.endDate, m.year, m.month)}
                          </span>
                          <span className="font-semibold text-slate-800 min-w-0 break-words">
                            {ev.title}
                            {ev.scope !== 'Common' && (
                              <span className="text-[8.5px] font-bold text-[#15803d]">
                                {' '}
                                ({ev.scope})
                              </span>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <AcademicSummaryAndLegendFooter stats={stats} session={session} compact />
      </div>
    );
  }

  // Reference Image 2 style: 4x3 full-year grid + side Semester 1 / Semester 2 schedules on one A3 Landscape sheet
  if (layoutMode === 'overview') {
    const sem1Events = scopedEvents.filter(
      (ev) => ev.startDate <= session.semester1End
    );
    const sem2Events = scopedEvents.filter(
      (ev) => ev.startDate >= session.semester2Start || ev.endDate >= session.semester2Start
    );

    return (
      <div
        ref={singlePageRef}
        className="calendar-report-sheet a3-overview-sheet bg-white border border-slate-300 shadow-sm p-5 text-[#0f172a]"
      >
        <ReportHeaderBanner
          session={session}
          stats={stats}
          scopeFilter={scopeFilter}
          pageIndicator="All 12 Months · Single A3 Wall Sheet"
          compact
        />

        <div className="a3-overview-grid grid grid-cols-1 lg:grid-cols-12 print:grid-cols-12 gap-4 items-start">
          {/* 4 x 3 All-12-Months Grid Block */}
          <div className="a3-overview-months lg:col-span-8 print:col-span-8 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 print:grid-cols-4 gap-2.5">
            {months.map((m, idx) => (
              <MonthMiniGrid
                key={`${m.year}-${m.month}`}
                session={session}
                year={m.year}
                month={m.month}
                monthName={m.monthName}
                headerVariant={idx % 2 === 0 ? 'teal' : 'green'}
                scopedEvents={scopedEvents}
                compact
                canEdit={canEdit}
                onSelectDate={onSelectDate}
              />
            ))}
          </div>

          {/* Right Side Semester 1 & Semester 2 Schedule Panel */}
          <div className="a3-overview-sidebar lg:col-span-4 print:col-span-4 space-y-2.5 border border-slate-200 bg-slate-50/50 p-2.5">
            <div>
              <div className="px-2.5 py-1 bg-[#0f766e] text-white text-[11px] font-extrabold flex items-center justify-between">
                <span>Semester 1 Schedule</span>
                <span className="tabular-nums">{stats.semester1InstructionalDays} Inst. Days</span>
              </div>
              <div className="a3-overview-scroll divide-y divide-slate-200/80 max-h-[260px] overflow-y-auto print:max-h-none print:overflow-visible bg-white px-2">
                {sem1Events.length === 0 ? (
                  <div className="py-2 text-[10.5px] text-slate-500">No events scheduled in Semester 1.</div>
                ) : (
                  sem1Events.map((ev) => (
                    <div
                      key={`s1-${ev.id}`}
                      onClick={canEdit && onSelectEvent ? () => onSelectEvent(ev) : undefined}
                      className={`py-1 flex items-baseline gap-1.5 text-[10.5px] leading-snug ${
                        canEdit && onSelectEvent ? 'cursor-pointer hover:bg-teal-50/60 px-1 -mx-1' : ''
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-xs shrink-0 self-center"
                        style={{ backgroundColor: getSwatchColor(ev) }}
                      />
                      <span className="font-mono-num font-bold text-[#0f766e] whitespace-nowrap shrink-0 w-[76px]">
                        {formatCompactEventDateRange(ev.startDate, ev.endDate)}
                      </span>
                      <span className="font-semibold text-slate-800 flex-1 min-w-0">
                        {ev.title}
                        {ev.scope !== 'Common' && (
                          <span className="text-[9.5px] text-slate-500 font-normal"> · {ev.scope}</span>
                        )}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div>
              <div className="px-2.5 py-1 bg-[#15803d] text-white text-[11px] font-extrabold flex items-center justify-between">
                <span>Semester 2 Schedule</span>
                <span className="tabular-nums">{stats.semester2InstructionalDays} Inst. Days</span>
              </div>
              <div className="a3-overview-scroll divide-y divide-slate-200/80 max-h-[260px] overflow-y-auto print:max-h-none print:overflow-visible bg-white px-2">
                {sem2Events.length === 0 ? (
                  <div className="py-2 text-[10.5px] text-slate-500">No events scheduled in Semester 2.</div>
                ) : (
                  sem2Events.map((ev) => (
                    <div
                      key={`s2-${ev.id}`}
                      onClick={canEdit && onSelectEvent ? () => onSelectEvent(ev) : undefined}
                      className={`py-1 flex items-baseline gap-1.5 text-[10.5px] leading-snug ${
                        canEdit && onSelectEvent ? 'cursor-pointer hover:bg-emerald-50/60 px-1 -mx-1' : ''
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-xs shrink-0 self-center"
                        style={{ backgroundColor: getSwatchColor(ev) }}
                      />
                      <span className="font-mono-num font-bold text-[#15803d] whitespace-nowrap shrink-0 w-[76px]">
                        {formatCompactEventDateRange(ev.startDate, ev.endDate)}
                      </span>
                      <span className="font-semibold text-slate-800 flex-1 min-w-0">
                        {ev.title}
                        {ev.scope !== 'Common' && (
                          <span className="text-[9.5px] text-slate-500 font-normal"> · {ev.scope}</span>
                        )}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        <AcademicSummaryAndLegendFooter stats={stats} session={session} compact />
      </div>
    );
  }

  // Optional 2-Page Detailed Split (Months 1-6 + Months 7-12) for larger type
  const pageGroups = [
    {
      pageNumber: 1,
      ref: page1Ref,
      monthsSlice: months.slice(0, 6),
      label: 'Term I (Months 1–6)',
    },
    {
      pageNumber: 2,
      ref: page2Ref,
      monthsSlice: months.slice(6, 12),
      label: 'Term II (Months 7–12)',
    },
  ];

  return (
    <div className="space-y-6">
      {pageGroups.map((group) => (
        <div
          key={group.pageNumber}
          ref={group.ref}
          className={`calendar-report-sheet bg-white border border-slate-300 shadow-sm p-5 sm:p-6 text-[#0f172a] ${
            group.pageNumber === 2 ? 'calendar-page-break' : ''
          }`}
        >
          <ReportHeaderBanner
            session={session}
            stats={stats}
            scopeFilter={scopeFilter}
            pageIndicator={`Page ${group.pageNumber} of 2 · ${group.label}`}
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 print:grid-cols-2 gap-x-5 gap-y-4">
            {group.monthsSlice.map((m, idx) => {
              const monthEvents = getEventsForMonth(scopedEvents, m.year, m.month);
              const globalIdx = (group.pageNumber - 1) * 6 + idx;
              const headerVariant = globalIdx % 2 === 0 ? 'teal' : 'green';

              return (
                <div
                  key={`${m.year}-${m.month}`}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start pb-2 border-b border-slate-100"
                >
                  <div className="sm:col-span-6">
                    <MonthMiniGrid
                      session={session}
                      year={m.year}
                      month={m.month}
                      monthName={m.monthName}
                      headerVariant={headerVariant}
                      scopedEvents={scopedEvents}
                      canEdit={canEdit}
                      onSelectDate={onSelectDate}
                    />
                  </div>

                  <div className="sm:col-span-6 min-w-0">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#0f766e] pb-1 mb-1 border-b border-slate-200 flex items-center justify-between">
                      <span>{m.shortName} {m.year} Schedule</span>
                      <span className="text-slate-500 font-semibold normal-case tabular-nums">
                        {monthEvents.length} {monthEvents.length === 1 ? 'event' : 'events'}
                      </span>
                    </div>

                    {monthEvents.length === 0 ? (
                      <div className="text-[11px] text-slate-400 italic py-1.5">
                        Regular academic classes as per timetable.
                      </div>
                    ) : (
                      <ul className="space-y-1">
                        {monthEvents.map((ev) => (
                          <li
                            key={`${m.month}-${ev.id}`}
                            onClick={
                              canEdit && onSelectEvent ? () => onSelectEvent(ev) : undefined
                            }
                            className={`flex items-start gap-1.5 text-[11px] leading-[1.32] ${
                              canEdit && onSelectEvent
                                ? 'cursor-pointer hover:bg-teal-50/70 rounded px-1 -mx-1 py-0.5 transition-colors'
                                : ''
                            }`}
                          >
                            <span
                              className="w-2 h-2 rounded-xs shrink-0 mt-[3px]"
                              style={{ backgroundColor: getSwatchColor(ev) }}
                              aria-hidden="true"
                            />
                            <span className="font-mono-num font-bold text-[#0f172a] whitespace-nowrap shrink-0 min-w-[68px]">
                              {formatCompactEventDateRange(ev.startDate, ev.endDate, m.year, m.month)}
                            </span>
                            <div className="min-w-0 flex-1">
                              <span className="font-bold text-[#0f172a]">{ev.title}</span>
                              {ev.scope !== 'Common' && (
                                <span className="text-[10px] font-semibold text-[#15803d]">
                                  {' '}
                                  · {ev.scope}
                                </span>
                              )}
                              {ev.description && (
                                <div className="text-[10px] text-slate-500 line-clamp-1">
                                  {ev.description}
                                </div>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <AcademicSummaryAndLegendFooter stats={stats} session={session} />
        </div>
      ))}
    </div>
  );
};
