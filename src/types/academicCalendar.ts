export type CalendarColorKey =
  | 'red'
  | 'blue'
  | 'yellow'
  | 'green'
  | 'orange'
  | 'purple'
  | 'grey';

export type CalendarEventScope = 'Common' | 'School' | 'Hostel';

export type CalendarEventCategory =
  | 'School Opening Day'
  | 'School Closing Day'
  | 'Admission Dates'
  | 'Orientation Programme'
  | 'Parent-Teacher Meeting (PTM)'
  | 'Examination Dates'
  | 'Result Declaration'
  | 'Annual Function'
  | 'Sports Day'
  | 'Cultural Programme'
  | 'Debate & Competition'
  | 'Workshop / Professional Learning'
  | 'National Festival'
  | 'Religious & Cultural Holiday'
  | 'Summer Vacation'
  | 'Winter Vacation'
  | 'Bad Weather / Emergency Holiday'
  | 'Weekly Holiday'
  | 'Hostel Special Event'
  | 'Special School Event';

export type CalendarWeekStart = 'sunday' | 'monday';
export type CalendarReportLayoutMode = 'a3-full' | 'overview' | 'paired';

export type CalendarHolidayRulePreset =
  | 'sunday_only'
  | 'sunday_and_2nd_4th_sat'
  | 'saturday_sunday'
  | 'custom';

export interface CalendarColorLegendItem {
  key: CalendarColorKey;
  label: string;
  shortLabel: string;
  cellBg: string;
  cellText: string;
  cellBorder: string;
  swatchHex: string;
  textHex: string;
}

export const CALENDAR_COLOR_LEGEND: CalendarColorLegendItem[] = [
  {
    key: 'red',
    label: 'Weekly Holidays',
    shortLabel: 'Weekly Holiday',
    cellBg: '#fee2e2',
    cellText: '#991b1b',
    cellBorder: '#fca5a5',
    swatchHex: '#dc2626',
    textHex: '#991b1b',
  },
  {
    key: 'blue',
    label: 'Bad Weather / Emergency Holidays',
    shortLabel: 'Weather / Emergency',
    cellBg: '#dbeafe',
    cellText: '#1e40af',
    cellBorder: '#93c5fd',
    swatchHex: '#2563eb',
    textHex: '#1e40af',
  },
  {
    key: 'yellow',
    label: 'Public and National Holidays',
    shortLabel: 'Public / National',
    cellBg: '#fef08a',
    cellText: '#854d0e',
    cellBorder: '#facc15',
    swatchHex: '#eab308',
    textHex: '#854d0e',
  },
  {
    key: 'green',
    label: 'Professional Learning / Student Activities',
    shortLabel: 'Activities / Learning',
    cellBg: '#dcfce7',
    cellText: '#166534',
    cellBorder: '#86efac',
    swatchHex: '#16a34a',
    textHex: '#166534',
  },
  {
    key: 'orange',
    label: 'Examinations',
    shortLabel: 'Examinations',
    cellBg: '#ffedd5',
    cellText: '#9a3412',
    cellBorder: '#fdba74',
    swatchHex: '#ea580c',
    textHex: '#9a3412',
  },
  {
    key: 'purple',
    label: 'Special School Events',
    shortLabel: 'Special Events',
    cellBg: '#f3e8ff',
    cellText: '#6b21a8',
    cellBorder: '#d8b4fe',
    swatchHex: '#9333ea',
    textHex: '#6b21a8',
  },
  {
    key: 'grey',
    label: 'Regular School Days',
    shortLabel: 'Regular School Day',
    cellBg: '#f1f5f9',
    cellText: '#334155',
    cellBorder: '#cbd5e1',
    swatchHex: '#cbd5e1',
    textHex: '#475569',
  },
];

export const CALENDAR_COLOR_MAP: Record<CalendarColorKey, CalendarColorLegendItem> =
  CALENDAR_COLOR_LEGEND.reduce(
    (acc, item) => {
      acc[item.key] = item;
      return acc;
    },
    {} as Record<CalendarColorKey, CalendarColorLegendItem>
  );

export const CALENDAR_EVENT_CATEGORIES: Array<{
  category: CalendarEventCategory;
  defaultColor: CalendarColorKey;
  defaultScope: CalendarEventScope;
}> = [
  { category: 'School Opening Day', defaultColor: 'green', defaultScope: 'Common' },
  { category: 'School Closing Day', defaultColor: 'purple', defaultScope: 'Common' },
  { category: 'Admission Dates', defaultColor: 'green', defaultScope: 'Common' },
  { category: 'Orientation Programme', defaultColor: 'green', defaultScope: 'Hostel' },
  { category: 'Parent-Teacher Meeting (PTM)', defaultColor: 'purple', defaultScope: 'Common' },
  { category: 'Examination Dates', defaultColor: 'orange', defaultScope: 'School' },
  { category: 'Result Declaration', defaultColor: 'purple', defaultScope: 'School' },
  { category: 'Annual Function', defaultColor: 'purple', defaultScope: 'Common' },
  { category: 'Sports Day', defaultColor: 'green', defaultScope: 'Common' },
  { category: 'Cultural Programme', defaultColor: 'green', defaultScope: 'Common' },
  { category: 'Debate & Competition', defaultColor: 'green', defaultScope: 'School' },
  { category: 'Workshop / Professional Learning', defaultColor: 'green', defaultScope: 'School' },
  { category: 'National Festival', defaultColor: 'yellow', defaultScope: 'Common' },
  { category: 'Religious & Cultural Holiday', defaultColor: 'yellow', defaultScope: 'Common' },
  { category: 'Summer Vacation', defaultColor: 'yellow', defaultScope: 'Common' },
  { category: 'Winter Vacation', defaultColor: 'yellow', defaultScope: 'Common' },
  { category: 'Bad Weather / Emergency Holiday', defaultColor: 'blue', defaultScope: 'Common' },
  { category: 'Weekly Holiday', defaultColor: 'red', defaultScope: 'Common' },
  { category: 'Hostel Special Event', defaultColor: 'purple', defaultScope: 'Hostel' },
  { category: 'Special School Event', defaultColor: 'purple', defaultScope: 'School' },
];

export interface AcademicCalendarEvent {
  id: string;
  title: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  category: CalendarEventCategory;
  colorKey: CalendarColorKey;
  customHex?: string;
  scope: CalendarEventScope;
  description?: string;
  isVacation?: boolean;
  isNonWorkingHoliday?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AcademicCalendarSession {
  id: string;
  sessionLabel: string; // e.g. "2026-2027"
  startYear: number;
  startMonth: number; // 1..12 (e.g. 4 = April)
  schoolTitle: string;
  reportTitle: string;
  headerNote: string;
  weekStartsOn: CalendarWeekStart;
  holidayRulePreset: CalendarHolidayRulePreset;
  weeklyHolidayDays: number[]; // 0=Sun..6=Sat
  secondSaturdayHoliday: boolean;
  fourthSaturdayHoliday: boolean;
  semester1Start: string; // YYYY-MM-DD
  semester1End: string; // YYYY-MM-DD
  semester2Start: string; // YYYY-MM-DD
  semester2End: string; // YYYY-MM-DD
  events: AcademicCalendarEvent[];
  createdAt?: string;
  updatedAt?: string;
}

export interface AcademicCalendarStats {
  semester1InstructionalDays: number;
  semester2InstructionalDays: number;
  totalInstructionalDays: number;
  totalWorkingDays: number;
  totalHolidays: number;
  weeklyHolidays: number;
  publicAndEmergencyHolidays: number;
  examinationDays: number;
  vacationDays: number;
  activityEventDays: number;
  schoolEventsCount: number;
  hostelEventsCount: number;
  commonEventsCount: number;
}

export interface CalendarMonthDescriptor {
  year: number;
  month: number; // 1..12
  monthName: string;
  shortName: string;
}

export interface CalendarGridCell {
  isoDate: string;
  dayNumber: number;
  inCurrentMonth: boolean;
  dayOfWeek: number; // 0..6
  isWeeklyHoliday: boolean;
  events: AcademicCalendarEvent[];
  primaryColorKey: CalendarColorKey;
  customHex?: string;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function isIsoDateString(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toIsoDate(year: number, month1to12: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(month1to12)}-${pad2(day)}`;
}

export function parseIsoDateParts(iso: string): { year: number; month: number; day: number } | null {
  if (!isIsoDateString(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { year: y, month: m, day: d };
}

export function addDaysIso(iso: string, deltaDays: number): string {
  const parts = parseIsoDateParts(iso);
  if (!parts) return iso;
  const dt = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + deltaDays));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function daysInMonth(year: number, month1to12: number): number {
  return new Date(Date.UTC(year, month1to12, 0)).getUTCDate();
}

export function getDayOfWeekUtc(year: number, month1to12: number, day: number): number {
  return new Date(Date.UTC(year, month1to12 - 1, day)).getUTCDay();
}

export function getSessionMonths(startYear: number, startMonth: number): CalendarMonthDescriptor[] {
  const months: CalendarMonthDescriptor[] = [];
  const safeStartMonth = Math.min(12, Math.max(1, Math.round(startMonth || 4)));
  for (let i = 0; i < 12; i += 1) {
    const zeroBased = safeStartMonth - 1 + i;
    const year = startYear + Math.floor(zeroBased / 12);
    const month = (zeroBased % 12) + 1;
    months.push({
      year,
      month,
      monthName: MONTH_NAMES[month - 1],
      shortName: SHORT_MONTH_NAMES[month - 1],
    });
  }
  return months;
}

export function isDateWeeklyHoliday(
  iso: string,
  session: Pick<
    AcademicCalendarSession,
    'holidayRulePreset' | 'weeklyHolidayDays' | 'secondSaturdayHoliday' | 'fourthSaturdayHoliday'
  >
): boolean {
  const parts = parseIsoDateParts(iso);
  if (!parts) return false;
  const dow = getDayOfWeekUtc(parts.year, parts.month, parts.day);
  if (session.holidayRulePreset === 'sunday_only') {
    return dow === 0;
  }
  if (session.holidayRulePreset === 'saturday_sunday') {
    return dow === 0 || dow === 6;
  }
  if (session.holidayRulePreset === 'sunday_and_2nd_4th_sat') {
    if (dow === 0) return true;
    if (dow === 6) {
      const nthSat = Math.ceil(parts.day / 7);
      return nthSat === 2 || nthSat === 4;
    }
    return false;
  }
  const days = Array.isArray(session.weeklyHolidayDays) ? session.weeklyHolidayDays : [0];
  if (days.includes(dow)) return true;
  if (dow === 6) {
    const nthSat = Math.ceil(parts.day / 7);
    if (session.secondSaturdayHoliday && nthSat === 2) return true;
    if (session.fourthSaturdayHoliday && nthSat === 4) return true;
  }
  return false;
}

export function filterEventsByScope(
  events: AcademicCalendarEvent[],
  scopeFilter: 'All' | CalendarEventScope
): AcademicCalendarEvent[] {
  if (scopeFilter === 'All') return events;
  if (scopeFilter === 'Common') return events.filter((e) => e.scope === 'Common');
  return events.filter((e) => e.scope === scopeFilter || e.scope === 'Common');
}

export function isEventVacationLike(ev: AcademicCalendarEvent): boolean {
  if (ev.isVacation) return true;
  return ev.category === 'Summer Vacation' || ev.category === 'Winter Vacation';
}

export function isEventHolidayLike(ev: AcademicCalendarEvent): boolean {
  if (ev.isNonWorkingHoliday) return true;
  return (
    ev.category === 'National Festival' ||
    ev.category === 'Religious & Cultural Holiday' ||
    ev.category === 'Bad Weather / Emergency Holiday' ||
    ev.category === 'Weekly Holiday' ||
    ev.colorKey === 'red' ||
    ev.colorKey === 'blue' ||
    ev.colorKey === 'yellow'
  );
}

const COLOR_PRIORITY: Record<CalendarColorKey, number> = {
  red: 6,
  blue: 5,
  orange: 4,
  yellow: 3,
  purple: 2,
  green: 1,
  grey: 0,
};

export function resolvePrimaryColorForDate(
  eventsOnDay: AcademicCalendarEvent[],
  isWeeklyHoliday: boolean
): { colorKey: CalendarColorKey; customHex?: string } {
  const explicitRed = eventsOnDay.find((e) => e.colorKey === 'red');
  if (explicitRed) {
    return { colorKey: 'red', customHex: explicitRed.customHex };
  }
  if (isWeeklyHoliday && eventsOnDay.length === 0) {
    return { colorKey: 'red' };
  }
  if (eventsOnDay.length === 0) {
    return { colorKey: 'grey' };
  }
  let best = eventsOnDay[0];
  let bestScore = COLOR_PRIORITY[best.colorKey] ?? 0;
  for (let i = 1; i < eventsOnDay.length; i += 1) {
    const candidate = eventsOnDay[i];
    const score = COLOR_PRIORITY[candidate.colorKey] ?? 0;
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  if (isWeeklyHoliday && bestScore < COLOR_PRIORITY.red && best.colorKey === 'grey') {
    return { colorKey: 'red' };
  }
  return { colorKey: best.colorKey, customHex: best.customHex };
}

export function buildCalendarMonthGrid(
  session: AcademicCalendarSession,
  year: number,
  month1to12: number,
  scopedEvents: AcademicCalendarEvent[]
): CalendarGridCell[] {
  const totalDays = daysInMonth(year, month1to12);
  const firstDow = getDayOfWeekUtc(year, month1to12, 1); // 0=Sun..6=Sat
  const offset =
    session.weekStartsOn === 'monday' ? (firstDow === 0 ? 6 : firstDow - 1) : firstDow;

  const monthStartIso = toIsoDate(year, month1to12, 1);
  const monthEndIso = toIsoDate(year, month1to12, totalDays);
  const monthEvents = scopedEvents.filter(
    (ev) => ev.endDate >= monthStartIso && ev.startDate <= monthEndIso
  );

  const cells: CalendarGridCell[] = [];

  for (let i = 0; i < offset; i += 1) {
    const prevIso = addDaysIso(monthStartIso, i - offset);
    const prevParts = parseIsoDateParts(prevIso)!;
    cells.push({
      isoDate: prevIso,
      dayNumber: prevParts.day,
      inCurrentMonth: false,
      dayOfWeek: getDayOfWeekUtc(prevParts.year, prevParts.month, prevParts.day),
      isWeeklyHoliday: false,
      events: [],
      primaryColorKey: 'grey',
    });
  }

  for (let day = 1; day <= totalDays; day += 1) {
    const iso = toIsoDate(year, month1to12, day);
    const dow = getDayOfWeekUtc(year, month1to12, day);
    const isWeekly = isDateWeeklyHoliday(iso, session);
    const dayEvents = monthEvents.filter((ev) => ev.startDate <= iso && ev.endDate >= iso);
    const { colorKey, customHex } = resolvePrimaryColorForDate(dayEvents, isWeekly);
    cells.push({
      isoDate: iso,
      dayNumber: day,
      inCurrentMonth: true,
      dayOfWeek: dow,
      isWeeklyHoliday: isWeekly,
      events: dayEvents,
      primaryColorKey: colorKey,
      customHex,
    });
  }

  const trailing = (7 - (cells.length % 7)) % 7;
  for (let i = 1; i <= trailing; i += 1) {
    const nextIso = addDaysIso(monthEndIso, i);
    const nextParts = parseIsoDateParts(nextIso)!;
    cells.push({
      isoDate: nextIso,
      dayNumber: nextParts.day,
      inCurrentMonth: false,
      dayOfWeek: getDayOfWeekUtc(nextParts.year, nextParts.month, nextParts.day),
      isWeeklyHoliday: false,
      events: [],
      primaryColorKey: 'grey',
    });
  }

  return cells;
}

export function getEventsForMonth(
  events: AcademicCalendarEvent[],
  year: number,
  month1to12: number
): AcademicCalendarEvent[] {
  const startIso = toIsoDate(year, month1to12, 1);
  const endIso = toIsoDate(year, month1to12, daysInMonth(year, month1to12));
  return events
    .filter((ev) => ev.endDate >= startIso && ev.startDate <= endIso)
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title));
}

export function formatCompactEventDateRange(
  startIso: string,
  endIso: string,
  anchorYear?: number,
  anchorMonth?: number
): string {
  const s = parseIsoDateParts(startIso);
  const e = parseIsoDateParts(endIso);
  if (!s) return startIso;
  const sMon = SHORT_MONTH_NAMES[s.month - 1];
  if (!e || startIso === endIso) {
    return `${sMon} ${s.day}`;
  }
  const eMon = SHORT_MONTH_NAMES[e.month - 1];
  if (s.year === e.year && s.month === e.month) {
    return `${sMon} ${s.day}–${e.day}`;
  }
  if (anchorYear && anchorMonth) {
    // Show clean cross-month span
    return `${sMon} ${s.day} – ${eMon} ${e.day}`;
  }
  return `${sMon} ${s.day} – ${eMon} ${e.day}`;
}

export function computeAcademicCalendarStats(
  session: AcademicCalendarSession,
  scopeFilter: 'All' | CalendarEventScope = 'All'
): AcademicCalendarStats {
  const scopedEvents = filterEventsByScope(session.events, scopeFilter);
  const months = getSessionMonths(session.startYear, session.startMonth);
  const firstMonth = months[0];
  const lastMonth = months[months.length - 1];
  const sessionStart = toIsoDate(firstMonth.year, firstMonth.month, 1);
  const sessionEnd = toIsoDate(lastMonth.year, lastMonth.month, daysInMonth(lastMonth.year, lastMonth.month));

  const s1Start = isIsoDateString(session.semester1Start) ? session.semester1Start : sessionStart;
  const s1End = isIsoDateString(session.semester1End) ? session.semester1End : sessionStart;
  const s2Start = isIsoDateString(session.semester2Start) ? session.semester2Start : sessionEnd;
  const s2End = isIsoDateString(session.semester2End) ? session.semester2End : sessionEnd;

  const evalStart = s1Start < sessionStart ? s1Start : sessionStart;
  const evalEnd = s2End > sessionEnd ? s2End : sessionEnd;

  let semester1InstructionalDays = 0;
  let semester2InstructionalDays = 0;
  let totalWorkingDays = 0;
  let weeklyHolidays = 0;
  let publicAndEmergencyHolidays = 0;
  let examinationDays = 0;
  let vacationDays = 0;
  let activityEventDays = 0;

  let cursor = evalStart;
  let guard = 0;
  while (cursor <= evalEnd && guard < 450) {
    guard += 1;
    const isWeekly = isDateWeeklyHoliday(cursor, session);
    const dayEvents = scopedEvents.filter((ev) => ev.startDate <= cursor && ev.endDate >= cursor);

    const hasExplicitWeekly = dayEvents.some(
      (ev) => ev.category === 'Weekly Holiday' || ev.colorKey === 'red'
    );
    const hasVacation = dayEvents.some((ev) => isEventVacationLike(ev));
    const hasPublicOrWeatherHoliday = dayEvents.some(
      (ev) =>
        ev.category === 'National Festival' ||
        ev.category === 'Religious & Cultural Holiday' ||
        ev.category === 'Bad Weather / Emergency Holiday' ||
        ev.colorKey === 'blue' ||
        (ev.colorKey === 'yellow' && !isEventVacationLike(ev)) ||
        Boolean(ev.isNonWorkingHoliday)
    );
    const hasExam = dayEvents.some(
      (ev) => ev.category === 'Examination Dates' || ev.colorKey === 'orange'
    );
    const hasActivity = dayEvents.some(
      (ev) => ev.colorKey === 'green' || ev.colorKey === 'purple'
    );

    const inSem1 = cursor >= s1Start && cursor <= s1End;
    const inSem2 = cursor >= s2Start && cursor <= s2End;
    const inConfiguredSemester = inSem1 || inSem2;

    if (isWeekly || hasExplicitWeekly) {
      weeklyHolidays += 1;
    } else if (hasVacation) {
      vacationDays += 1;
    } else if (hasPublicOrWeatherHoliday) {
      publicAndEmergencyHolidays += 1;
    } else {
      // Working school day
      if (inConfiguredSemester) {
        totalWorkingDays += 1;
      }
      if (hasExam) {
        examinationDays += 1;
        if (inSem1) semester1InstructionalDays += 1;
        else if (inSem2) semester2InstructionalDays += 1;
      } else {
        if (hasActivity) activityEventDays += 1;
        if (inSem1) semester1InstructionalDays += 1;
        else if (inSem2) semester2InstructionalDays += 1;
      }
    }

    cursor = addDaysIso(cursor, 1);
  }

  return {
    semester1InstructionalDays,
    semester2InstructionalDays,
    totalInstructionalDays: semester1InstructionalDays + semester2InstructionalDays,
    totalWorkingDays,
    totalHolidays: weeklyHolidays + publicAndEmergencyHolidays,
    weeklyHolidays,
    publicAndEmergencyHolidays,
    examinationDays,
    vacationDays,
    activityEventDays,
    schoolEventsCount: session.events.filter((e) => e.scope === 'School').length,
    hostelEventsCount: session.events.filter((e) => e.scope === 'Hostel').length,
    commonEventsCount: session.events.filter((e) => e.scope === 'Common').length,
  };
}

export function generateDefaultCalendarSession(params: {
  sessionLabel: string;
  startYear: number;
  startMonth?: number;
  schoolTitle?: string;
}): AcademicCalendarSession {
  const startYear = Math.min(2100, Math.max(2020, Math.round(params.startYear || 2026)));
  const startMonth = Math.min(12, Math.max(1, Math.round(params.startMonth || 4)));
  const endYear = startMonth === 1 ? startYear : startYear + 1;
  const sessionLabel = params.sessionLabel || `${startYear}-${endYear}`;
  const y1 = startYear;
  const y2 = startYear + 1;

  const months = getSessionMonths(startYear, startMonth);
  const sem1EndIdx = 5; // 6th month of session
  const sem2StartIdx = 6; // 7th month of session
  const s1Start = toIsoDate(months[0].year, months[0].month, 1);
  const s1End = toIsoDate(
    months[sem1EndIdx].year,
    months[sem1EndIdx].month,
    daysInMonth(months[sem1EndIdx].year, months[sem1EndIdx].month)
  );
  const s2Start = toIsoDate(months[sem2StartIdx].year, months[sem2StartIdx].month, 1);
  const s2End = toIsoDate(
    months[11].year,
    months[11].month,
    daysInMonth(months[11].year, months[11].month)
  );

  const mkEvent = (
    suffix: string,
    title: string,
    startDate: string,
    endDate: string,
    category: CalendarEventCategory,
    colorKey: CalendarColorKey,
    scope: CalendarEventScope,
    description: string,
    flags?: { isVacation?: boolean; isNonWorkingHoliday?: boolean }
  ): AcademicCalendarEvent => ({
    id: `cal_${y1}_${suffix}`,
    title,
    startDate,
    endDate,
    category,
    colorKey,
    scope,
    description,
    isVacation: flags?.isVacation,
    isNonWorkingHoliday: flags?.isNonWorkingHoliday,
  });

  const events: AcademicCalendarEvent[] = [
    mkEvent(
      'open',
      'New Session & School Opening Day',
      `${y1}-04-01`,
      `${y1}-04-01`,
      'School Opening Day',
      'green',
      'Common',
      'First day of classes & hostel reporting for the new academic session.'
    ),
    mkEvent(
      'adm_hostel',
      'School & Hostel Admission Drive',
      `${y1}-04-02`,
      `${y1}-04-06`,
      'Admission Dates',
      'green',
      'Common',
      'Document verification, room allotment, and admission onboarding.'
    ),
    mkEvent(
      'orient',
      'Student & Hostel Orientation Programme',
      `${y1}-04-08`,
      `${y1}-04-08`,
      'Orientation Programme',
      'green',
      'Hostel',
      'Campus discipline, hostel rules, safety briefing, and welcome session.'
    ),
    mkEvent(
      'ambedkar',
      'Ambedkar Jayanti Holiday',
      `${y1}-04-14`,
      `${y1}-04-14`,
      'National Festival',
      'yellow',
      'Common',
      'Public Holiday honoring Dr. B. R. Ambedkar.',
      { isNonWorkingHoliday: true }
    ),
    mkEvent(
      'ptm1',
      'Parent-Teacher Meeting (PTM I)',
      `${y1}-04-25`,
      `${y1}-04-25`,
      'Parent-Teacher Meeting (PTM)',
      'purple',
      'Common',
      'First academic progress review and hostel feedback with parents.'
    ),
    mkEvent(
      'workshop1',
      'Faculty Workshop & Assessment Prep',
      `${y1}-05-02`,
      `${y1}-05-02`,
      'Workshop / Professional Learning',
      'green',
      'School',
      'Teaching methodology workshop and co-curricular planning.'
    ),
    mkEvent(
      'debate1',
      'Inter-House Debate & Quiz Competition',
      `${y1}-05-12`,
      `${y1}-05-12`,
      'Debate & Competition',
      'green',
      'School',
      'Oratory, science quiz, and general knowledge contest.'
    ),
    mkEvent(
      'summer',
      'Summer Vacation & Hostel Closing',
      `${y1}-05-20`,
      `${y1}-06-14`,
      'Summer Vacation',
      'yellow',
      'Common',
      'Summer break for School & Hostel students. Hostel closes May 20.',
      { isVacation: true, isNonWorkingHoliday: true }
    ),
    mkEvent(
      'reopen',
      'School & Hostel Re-opening Day',
      `${y1}-06-15`,
      `${y1}-06-15`,
      'School Opening Day',
      'green',
      'Common',
      'Students return to hostel; regular classes resume after summer break.'
    ),
    mkEvent(
      'yoga',
      'International Yoga & Hostel Wellness Day',
      `${y1}-06-21`,
      `${y1}-06-21`,
      'Hostel Special Event',
      'purple',
      'Hostel',
      'Morning Gurukulam yoga camp and annual medical check-up.'
    ),
    mkEvent(
      'weather_jul',
      'Heavy Rain / Weather Advisory Holiday',
      `${y1}-07-18`,
      `${y1}-07-18`,
      'Bad Weather / Emergency Holiday',
      'blue',
      'School',
      'Contingency day-school closure during monsoon advisory.',
      { isNonWorkingHoliday: true }
    ),
    mkEvent(
      'mid_exam',
      'Middle Examination (1st Term)',
      `${y1}-08-03`,
      `${y1}-08-08`,
      'Examination Dates',
      'orange',
      'School',
      'First term periodic assessment across Nursery to Class 10.'
    ),
    mkEvent(
      'ind_day',
      'Independence Day & Cultural Programme',
      `${y1}-08-15`,
      `${y1}-08-15`,
      'National Festival',
      'yellow',
      'Common',
      'Flag hoisting, parade, patriotic cultural showcase, and sweets distribution.',
      { isNonWorkingHoliday: true }
    ),
    mkEvent(
      'rakhi',
      'Raksha Bandhan Holiday',
      `${y1}-08-28`,
      `${y1}-08-28`,
      'Religious & Cultural Holiday',
      'yellow',
      'Common',
      'Festival holiday.',
      { isNonWorkingHoliday: true }
    ),
    mkEvent(
      'teachers_day',
      "Teachers' Day & Cultural Celebration",
      `${y1}-09-05`,
      `${y1}-09-05`,
      'Cultural Programme',
      'green',
      'Common',
      'Student-led tributes, cultural showcase, and hostel special dinner.'
    ),
    mkEvent(
      'ptm2',
      'Parent-Teacher Meeting (PTM II)',
      `${y1}-09-19`,
      `${y1}-09-19`,
      'Parent-Teacher Meeting (PTM)',
      'purple',
      'Common',
      'Pre-Half-Yearly preparedness and attendance review.'
    ),
    mkEvent(
      'gandhi',
      'Gandhi Jayanti',
      `${y1}-10-02`,
      `${y1}-10-02`,
      'National Festival',
      'yellow',
      'Common',
      'National Holiday celebrating Mahatma Gandhi.',
      { isNonWorkingHoliday: true }
    ),
    mkEvent(
      'half_exam',
      'Half Yearly Examination',
      `${y1}-10-08`,
      `${y1}-10-15`,
      'Examination Dates',
      'orange',
      'School',
      'Semester 1 comprehensive written & practical examinations.'
    ),
    mkEvent(
      'dussehra',
      'Dussehra / Puja Break',
      `${y1}-10-19`,
      `${y1}-10-21`,
      'Religious & Cultural Holiday',
      'yellow',
      'Common',
      'Festive holiday for School & Hostel.',
      { isNonWorkingHoliday: true }
    ),
    mkEvent(
      'result1',
      'Half Yearly Result Declaration & PTM',
      `${y1}-10-31`,
      `${y1}-10-31`,
      'Result Declaration',
      'purple',
      'Common',
      'Report card distribution and Term 1 parent interaction.'
    ),
    mkEvent(
      'diwali',
      'Diwali & Chhath Puja Holidays',
      `${y1}-11-08`,
      `${y1}-11-16`,
      'Religious & Cultural Holiday',
      'yellow',
      'Common',
      'Festival holidays including Deepawali, Govardhan Puja & Chhath Puja.',
      { isNonWorkingHoliday: true }
    ),
    mkEvent(
      'childrens_day',
      "Children's Day & Annual Sports Meet",
      `${y1}-11-24`,
      `${y1}-11-25`,
      'Sports Day',
      'green',
      'Common',
      'Track & field athletics, kabaddi, cricket, and prize ceremony.'
    ),
    mkEvent(
      'annual_fn',
      'Annual Function & Hostel Cultural Night',
      `${y1}-12-19`,
      `${y1}-12-19`,
      'Annual Function',
      'purple',
      'Common',
      'Annual Gurukulam cultural showcase, awards, and parents meet.'
    ),
    mkEvent(
      'winter_vac',
      'Winter Vacation & Hostel Short Break',
      `${y1}-12-25`,
      `${y2}-01-03`,
      'Winter Vacation',
      'yellow',
      'Common',
      'Christmas and New Year Winter Break for School & Hostel.',
      { isVacation: true, isNonWorkingHoliday: true }
    ),
    mkEvent(
      'vivekananda',
      'Swami Vivekananda Jayanti (Founder Tribute)',
      `${y2}-01-12`,
      `${y2}-01-12`,
      'Special School Event',
      'purple',
      'Common',
      'National Youth Day & Gurukulam assembly tribute, speech & hostel feast.'
    ),
    mkEvent(
      'makar',
      'Makar Sankranti Holiday',
      `${y2}-01-14`,
      `${y2}-01-14`,
      'Religious & Cultural Holiday',
      'yellow',
      'Common',
      'Harvest festival holiday.',
      { isNonWorkingHoliday: true }
    ),
    mkEvent(
      'rep_day',
      'Republic Day Celebration',
      `${y2}-01-26`,
      `${y2}-01-26`,
      'National Festival',
      'yellow',
      'Common',
      'Flag hoisting, march past, and patriotic programmes.',
      { isNonWorkingHoliday: true }
    ),
    mkEvent(
      'ptm3',
      'Pre-Final PTM & Exam Admit Cards',
      `${y2}-02-13`,
      `${y2}-02-13`,
      'Parent-Teacher Meeting (PTM)',
      'purple',
      'Common',
      'Final revision briefing and clearance verification before annual exams.'
    ),
    mkEvent(
      'science_fair',
      'Science Exhibition & Craft Workshop',
      `${y2}-02-20`,
      `${y2}-02-20`,
      'Workshop / Professional Learning',
      'green',
      'School',
      'Student science models, art showcase, and innovation fair.'
    ),
    mkEvent(
      'final_exam',
      'Final Year Annual Examination',
      `${y2}-03-08`,
      `${y2}-03-18`,
      'Examination Dates',
      'orange',
      'School',
      'Annual final examinations across all classes.'
    ),
    mkEvent(
      'holi',
      'Holi Festival Holiday',
      `${y2}-03-22`,
      `${y2}-03-23`,
      'Religious & Cultural Holiday',
      'yellow',
      'Common',
      'Holi festival holiday.',
      { isNonWorkingHoliday: true }
    ),
    mkEvent(
      'final_result',
      'Final Result Declaration & School Closing Day',
      `${y2}-03-29`,
      `${y2}-03-30`,
      'Result Declaration',
      'purple',
      'Common',
      'Annual Result Cards, Merit Certificates, and Session Closing Day.'
    ),
  ];

  // Ensure every event date fits cleanly inside the configured 12-month session window when startMonth != 4
  return {
    id: `session_${sessionLabel.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
    sessionLabel,
    startYear,
    startMonth,
    schoolTitle: params.schoolTitle || 'S.V.N GURUKULAM RESIDENTIAL SCHOOL',
    reportTitle: 'ANNUAL SCHOOL CALENDAR REPORT',
    headerNote: `This annual report outlines the ${sessionLabel} academic and residential hostel schedule including term instructional days, examinations, parent-teacher meetings, student activities, and gazetted holidays.`,
    weekStartsOn: 'sunday',
    holidayRulePreset: 'sunday_only',
    weeklyHolidayDays: [0],
    secondSaturdayHoliday: false,
    fourthSaturdayHoliday: false,
    semester1Start: s1Start,
    semester1End: s1End,
    semester2Start: s2Start,
    semester2End: s2End,
    events: events.sort((a, b) => a.startDate.localeCompare(b.startDate)),
  };
}

export function buildDefaultAcademicCalendars(schoolTitle?: string): AcademicCalendarSession[] {
  return [
    generateDefaultCalendarSession({
      sessionLabel: '2026-2027',
      startYear: 2026,
      startMonth: 4,
      schoolTitle,
    }),
    generateDefaultCalendarSession({
      sessionLabel: '2027-2028',
      startYear: 2027,
      startMonth: 4,
      schoolTitle,
    }),
  ];
}
