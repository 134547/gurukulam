import React, { useEffect, useState } from 'react';
import { CalendarPlus, Sliders, Trash2, X } from 'lucide-react';
import {
  CALENDAR_COLOR_LEGEND,
  CALENDAR_EVENT_CATEGORIES,
  type AcademicCalendarEvent,
  type AcademicCalendarSession,
  type CalendarColorKey,
  type CalendarEventCategory,
  type CalendarEventScope,
  type CalendarHolidayRulePreset,
  type CalendarWeekStart,
} from '../../types/academicCalendar';

interface EventEditorModalProps {
  open: boolean;
  sessionLabel: string;
  initialEvent: AcademicCalendarEvent | null;
  initialDate?: string;
  saving: boolean;
  onClose: () => void;
  onSave: (payload: Partial<AcademicCalendarEvent> & {
    title: string;
    startDate: string;
    endDate: string;
  }) => Promise<void>;
  onDelete?: (eventId: string) => Promise<void>;
}

export const AcademicCalendarEventModal: React.FC<EventEditorModalProps> = ({
  open,
  sessionLabel,
  initialEvent,
  initialDate,
  saving,
  onClose,
  onSave,
  onDelete,
}) => {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<CalendarEventCategory>('Special School Event');
  const [scope, setScope] = useState<CalendarEventScope>('Common');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [colorKey, setColorKey] = useState<CalendarColorKey>('green');
  const [customHex, setCustomHex] = useState('');
  const [description, setDescription] = useState('');
  const [isVacation, setIsVacation] = useState(false);
  const [isNonWorkingHoliday, setIsNonWorkingHoliday] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (initialEvent) {
      setTitle(initialEvent.title);
      setCategory(initialEvent.category);
      setScope(initialEvent.scope);
      setStartDate(initialEvent.startDate);
      setEndDate(initialEvent.endDate);
      setColorKey(initialEvent.colorKey);
      setCustomHex(initialEvent.customHex || '');
      setDescription(initialEvent.description || '');
      setIsVacation(Boolean(initialEvent.isVacation));
      setIsNonWorkingHoliday(Boolean(initialEvent.isNonWorkingHoliday));
    } else {
      const d = initialDate || new Date().toISOString().slice(0, 10);
      setTitle('');
      setCategory('Special School Event');
      setScope('Common');
      setStartDate(d);
      setEndDate(d);
      setColorKey('purple');
      setCustomHex('');
      setDescription('');
      setIsVacation(false);
      setIsNonWorkingHoliday(false);
    }
  }, [open, initialEvent, initialDate]);

  if (!open) return null;

  const handleCategoryChange = (nextCat: CalendarEventCategory) => {
    setCategory(nextCat);
    if (!initialEvent) {
      const meta = CALENDAR_EVENT_CATEGORIES.find((c) => c.category === nextCat);
      if (meta) {
        setColorKey(meta.defaultColor);
        setScope(meta.defaultScope);
        setIsVacation(nextCat === 'Summer Vacation' || nextCat === 'Winter Vacation');
        setIsNonWorkingHoliday(
          meta.defaultColor === 'red' ||
            meta.defaultColor === 'blue' ||
            meta.defaultColor === 'yellow'
        );
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter an event title.');
      return;
    }
    if (!startDate) {
      setError('Please select a start date.');
      return;
    }
    const finalEnd = endDate && endDate >= startDate ? endDate : startDate;
    setError(null);
    try {
      await onSave({
        id: initialEvent?.id,
        title: title.trim(),
        startDate,
        endDate: finalEnd,
        category,
        colorKey,
        customHex: /^#[0-9a-fA-F]{6}$/.test(customHex.trim()) ? customHex.trim() : undefined,
        scope,
        description: description.trim(),
        isVacation,
        isNonWorkingHoliday,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save calendar event.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-[#0f766e] text-white flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold text-teal-100">Session {sessionLabel}</div>
            <h3 className="font-display text-lg font-black">
              {initialEvent ? 'Edit Calendar Event' : 'Add Calendar Event / Holiday'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Event / Holiday Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Parent-Teacher Meeting (PTM) / Annual Sports Day"
              className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0f766e]"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value as CalendarEventCategory)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:border-[#0f766e]"
              >
                {CALENDAR_EVENT_CATEGORIES.map((c) => (
                  <option key={c.category} value={c.category}>
                    {c.category}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Calendar Scope (School / Hostel)
              </label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as CalendarEventScope)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:border-[#0f766e]"
              >
                <option value="Common">Common (School + Hostel)</option>
                <option value="School">School Academic Only</option>
                <option value="Hostel">Hostel Calendar Only</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  if (!endDate || endDate < e.target.value) setEndDate(e.target.value);
                }}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono-num focus:outline-none focus:border-[#0f766e]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                End Date (Same for 1-Day Event)
              </label>
              <input
                type="date"
                value={endDate}
                min={startDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono-num focus:outline-none focus:border-[#0f766e]"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Calendar Highlight Colour
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {CALENDAR_COLOR_LEGEND.map((c) => {
                const selected = colorKey === c.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => {
                      setColorKey(c.key);
                      setCustomHex('');
                    }}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left text-xs font-semibold transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#0f766e] bg-teal-50/70 text-[#0f172a]'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-xs border border-slate-400/50 shrink-0"
                      style={{ backgroundColor: c.swatchHex }}
                    />
                    <span className="truncate">{c.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 flex items-center gap-3">
              <label className="text-xs font-semibold text-slate-600 whitespace-nowrap">
                Custom Accent Color (Optional):
              </label>
              <input
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(customHex) ? customHex : '#0f766e'}
                onChange={(e) => setCustomHex(e.target.value)}
                className="w-9 h-8 rounded border border-slate-300 cursor-pointer bg-white"
              />
              {customHex && (
                <button
                  type="button"
                  onClick={() => setCustomHex('')}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Clear custom ({customHex})
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                checked={isNonWorkingHoliday}
                onChange={(e) => setIsNonWorkingHoliday(e.target.checked)}
                className="w-4 h-4 accent-[#0f766e]"
              />
              <span className="text-xs font-semibold text-slate-700">
                Non-Working Holiday (Exclude from Working Days)
              </span>
            </label>
            <label className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                checked={isVacation}
                onChange={(e) => setIsVacation(e.target.checked)}
                className="w-4 h-4 accent-[#0f766e]"
              />
              <span className="text-xs font-semibold text-slate-700">
                Count in Vacation Days Summary
              </span>
            </label>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Description / Notes
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Timings, reporting instructions for hostel boarders, or notice details..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0f766e]"
            />
          </div>

          <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-3">
            {initialEvent && onDelete ? (
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  await onDelete(initialEvent.id);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-200 text-red-700 hover:bg-red-50 text-xs font-bold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Event
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-[#0f766e] hover:bg-[#0d5f59] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Saving...' : initialEvent ? 'Save Changes' : 'Add Event'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

interface ConfigModalProps {
  open: boolean;
  session: AcademicCalendarSession;
  saving: boolean;
  onClose: () => void;
  onSave: (payload: Partial<Omit<AcademicCalendarSession, 'id' | 'events'>>) => Promise<void>;
}

const WEEKDAY_NAMES = [
  { day: 0, label: 'Sun' },
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
];

export const AcademicCalendarConfigModal: React.FC<ConfigModalProps> = ({
  open,
  session,
  saving,
  onClose,
  onSave,
}) => {
  const [schoolTitle, setSchoolTitle] = useState(session.schoolTitle);
  const [reportTitle, setReportTitle] = useState(session.reportTitle);
  const [headerNote, setHeaderNote] = useState(session.headerNote);
  const [startMonth, setStartMonth] = useState(session.startMonth);
  const [weekStartsOn, setWeekStartsOn] = useState<CalendarWeekStart>(session.weekStartsOn);
  const [holidayRulePreset, setHolidayRulePreset] = useState<CalendarHolidayRulePreset>(
    session.holidayRulePreset
  );
  const [weeklyHolidayDays, setWeeklyHolidayDays] = useState<number[]>(session.weeklyHolidayDays);
  const [secondSat, setSecondSat] = useState(session.secondSaturdayHoliday);
  const [fourthSat, setFourthSat] = useState(session.fourthSaturdayHoliday);
  const [semester1Start, setSemester1Start] = useState(session.semester1Start);
  const [semester1End, setSemester1End] = useState(session.semester1End);
  const [semester2Start, setSemester2Start] = useState(session.semester2Start);
  const [semester2End, setSemester2End] = useState(session.semester2End);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSchoolTitle(session.schoolTitle);
    setReportTitle(session.reportTitle);
    setHeaderNote(session.headerNote);
    setStartMonth(session.startMonth);
    setWeekStartsOn(session.weekStartsOn);
    setHolidayRulePreset(session.holidayRulePreset);
    setWeeklyHolidayDays(session.weeklyHolidayDays || [0]);
    setSecondSat(session.secondSaturdayHoliday);
    setFourthSat(session.fourthSaturdayHoliday);
    setSemester1Start(session.semester1Start);
    setSemester1End(session.semester1End);
    setSemester2Start(session.semester2Start);
    setSemester2End(session.semester2End);
  }, [open, session]);

  if (!open) return null;

  const toggleWeekday = (d: number) => {
    setWeeklyHolidayDays((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolTitle.trim()) {
      setError('School header title is required.');
      return;
    }
    try {
      await onSave({
        schoolTitle: schoolTitle.trim(),
        reportTitle: reportTitle.trim() || 'ANNUAL SCHOOL CALENDAR REPORT',
        headerNote: headerNote.trim(),
        startMonth,
        weekStartsOn,
        holidayRulePreset,
        weeklyHolidayDays: weeklyHolidayDays.length > 0 ? weeklyHolidayDays : [0],
        secondSaturdayHoliday: secondSat,
        fourthSaturdayHoliday: fourthSat,
        semester1Start,
        semester1End,
        semester2Start,
        semester2End,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save calendar settings.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-[#0f766e] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-5 h-5 text-teal-100" />
            <div>
              <div className="text-[11px] font-bold text-teal-100">
                Calendar Configuration · {session.sessionLabel}
              </div>
              <h3 className="font-display text-lg font-black">
                Semester Dates, Working Days &amp; Header Layout
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                School Name in Calendar Header
              </label>
              <input
                type="text"
                value={schoolTitle}
                onChange={(e) => setSchoolTitle(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0f766e]"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Report Heading Title
              </label>
              <input
                type="text"
                value={reportTitle}
                onChange={(e) => setReportTitle(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0f766e]"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Header Introductory Note
            </label>
            <textarea
              rows={2}
              value={headerNote}
              onChange={(e) => setHeaderNote(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0f766e]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Session Starting Month
              </label>
              <select
                value={startMonth}
                onChange={(e) => setStartMonth(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:border-[#0f766e]"
              >
                <option value={4}>April (April – March)</option>
                <option value={6}>June (June – May)</option>
                <option value={7}>July (July – June)</option>
                <option value={8}>August (August – July)</option>
                <option value={1}>January (Jan – Dec)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Calendar Week Format
              </label>
              <select
                value={weekStartsOn}
                onChange={(e) => setWeekStartsOn(e.target.value as CalendarWeekStart)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:border-[#0f766e]"
              >
                <option value="sunday">Sunday to Saturday (Su–Sa)</option>
                <option value="monday">Monday to Sunday (Mo–Su)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Weekly Holiday Rule
              </label>
              <select
                value={holidayRulePreset}
                onChange={(e) =>
                  setHolidayRulePreset(e.target.value as CalendarHolidayRulePreset)
                }
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:border-[#0f766e]"
              >
                <option value="sunday_only">Sunday Only (6-Day Week)</option>
                <option value="sunday_and_2nd_4th_sat">Sunday + 2nd &amp; 4th Saturday</option>
                <option value="saturday_sunday">Saturday &amp; Sunday (5-Day Week)</option>
                <option value="custom">Custom Weekly Off Days</option>
              </select>
            </div>
          </div>

          {holidayRulePreset === 'custom' && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="text-xs font-bold text-slate-700">
                Select Weekly Off Days (Highlighted Red):
              </div>
              <div className="flex flex-wrap gap-2">
                {WEEKDAY_NAMES.map((w) => {
                  const checked = weeklyHolidayDays.includes(w.day);
                  return (
                    <button
                      key={w.day}
                      type="button"
                      onClick={() => toggleWeekday(w.day)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                        checked
                          ? 'bg-red-600 text-white border-red-600'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      {w.label}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={secondSat}
                    onChange={(e) => setSecondSat(e.target.checked)}
                    className="accent-[#0f766e]"
                  />
                  2nd Saturday Off
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={fourthSat}
                    onChange={(e) => setFourthSat(e.target.checked)}
                    className="accent-[#0f766e]"
                  />
                  4th Saturday Off
                </label>
              </div>
            </div>
          )}

          <div className="p-3.5 rounded-xl bg-teal-50/50 border border-teal-200 space-y-3">
            <div className="text-xs font-extrabold text-[#0f766e]">
              Semester Start &amp; End Dates (Used for Instructional Days Auto-Calculation)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  First Semester Start
                </label>
                <input
                  type="date"
                  value={semester1Start}
                  onChange={(e) => setSemester1Start(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono-num bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  First Semester End
                </label>
                <input
                  type="date"
                  value={semester1End}
                  onChange={(e) => setSemester1End(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono-num bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Second Semester Start
                </label>
                <input
                  type="date"
                  value={semester2Start}
                  onChange={(e) => setSemester2Start(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono-num bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Second Semester End
                </label>
                <input
                  type="date"
                  value={semester2End}
                  onChange={(e) => setSemester2End(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono-num bg-white"
                />
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-[#0f766e] hover:bg-[#0d5f59] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Configuration'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface GenerateSessionModalProps {
  open: boolean;
  existingSessions: AcademicCalendarSession[];
  saving: boolean;
  onClose: () => void;
  onGenerate: (payload: {
    sessionLabel: string;
    startYear: number;
    startMonth: number;
    templateMode: 'standard' | 'clone' | 'blank';
    cloneFromSessionId?: string;
  }) => Promise<void>;
}

export const GenerateCalendarSessionModal: React.FC<GenerateSessionModalProps> = ({
  open,
  existingSessions,
  saving,
  onClose,
  onGenerate,
}) => {
  const maxYear =
    existingSessions.reduce((acc, s) => Math.max(acc, s.startYear), 2027) + 1;
  const [startYear, setStartYear] = useState(maxYear);
  const [startMonth, setStartMonth] = useState(4);
  const [sessionLabel, setSessionLabel] = useState(`${maxYear}-${maxYear + 1}`);
  const [templateMode, setTemplateMode] = useState<'standard' | 'clone' | 'blank'>('standard');
  const [cloneFromId, setCloneFromId] = useState(existingSessions[0]?.id || '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const nextY = existingSessions.reduce((acc, s) => Math.max(acc, s.startYear), 2027) + 1;
    setStartYear(nextY);
    setStartMonth(4);
    setSessionLabel(`${nextY}-${nextY + 1}`);
    setTemplateMode('standard');
    setCloneFromId(existingSessions[existingSessions.length - 1]?.id || '');
    setError(null);
  }, [open, existingSessions]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionLabel.trim()) {
      setError('Session label is required.');
      return;
    }
    setError(null);
    try {
      await onGenerate({
        sessionLabel: sessionLabel.trim(),
        startYear,
        startMonth,
        templateMode,
        cloneFromSessionId: templateMode === 'clone' ? cloneFromId : undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate session calendar.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-[#15803d] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CalendarPlus className="w-5 h-5 text-emerald-100" />
            <div>
              <div className="text-[11px] font-bold text-emerald-100">
                Preserve All Prior Sessions
              </div>
              <h3 className="font-display text-lg font-black">
                Generate New Academic Session Calendar
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Start Year</label>
              <input
                type="number"
                min={2020}
                max={2099}
                value={startYear}
                onChange={(e) => {
                  const y = Number(e.target.value) || 2028;
                  setStartYear(y);
                  setSessionLabel(startMonth === 1 ? `${y}` : `${y}-${y + 1}`);
                }}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono-num"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Session Start Month
              </label>
              <select
                value={startMonth}
                onChange={(e) => {
                  const m = Number(e.target.value);
                  setStartMonth(m);
                  setSessionLabel(m === 1 ? `${startYear}` : `${startYear}-${startYear + 1}`);
                }}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value={4}>April (Apr – Mar)</option>
                <option value={6}>June (Jun – May)</option>
                <option value={7}>July (Jul – Jun)</option>
                <option value={8}>August (Aug – Jul)</option>
                <option value={1}>January (Jan – Dec)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Academic Session Label (e.g. 2028-2029)
            </label>
            <input
              type="text"
              value={sessionLabel}
              onChange={(e) => setSessionLabel(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono-num"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Initial Calendar Events Template
            </label>
            <div className="space-y-2">
              <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
                <input
                  type="radio"
                  name="templateMode"
                  checked={templateMode === 'standard'}
                  onChange={() => setTemplateMode('standard')}
                  className="mt-0.5 accent-[#15803d]"
                />
                <div className="text-xs">
                  <div className="font-bold text-slate-900">
                    Standard S.V.N Gurukulam School &amp; Hostel Events
                  </div>
                  <div className="text-slate-500">
                    Pre-fills admissions, PTMs, exams, national festivals, vacations, and hostel programmes.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
                <input
                  type="radio"
                  name="templateMode"
                  checked={templateMode === 'clone'}
                  onChange={() => setTemplateMode('clone')}
                  className="mt-0.5 accent-[#15803d]"
                />
                <div className="text-xs flex-1">
                  <div className="font-bold text-slate-900">
                    Copy &amp; Shift From Existing Session
                  </div>
                  <div className="text-slate-500 mb-1.5">
                    Duplicates events from another saved session into {sessionLabel}.
                  </div>
                  {templateMode === 'clone' && (
                    <select
                      value={cloneFromId}
                      onChange={(e) => setCloneFromId(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      {existingSessions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.sessionLabel} ({s.events.length} events)
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </label>

              <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
                <input
                  type="radio"
                  name="templateMode"
                  checked={templateMode === 'blank'}
                  onChange={() => setTemplateMode('blank')}
                  className="mt-0.5 accent-[#15803d]"
                />
                <div className="text-xs">
                  <div className="font-bold text-slate-900">Blank Annual Calendar</div>
                  <div className="text-slate-500">
                    Starts with only weekly holidays so you can enter every date manually.
                  </div>
                </div>
              </label>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-[#15803d] hover:bg-[#116932] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Generating...' : 'Generate Session Calendar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
