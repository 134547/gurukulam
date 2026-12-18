import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import {
  Calendar,
  CalendarPlus,
  Download,
  Edit3,
  LayoutGrid,
  ListChecks,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  Sliders,
  Trash2,
} from 'lucide-react';
import {
  buildDefaultAcademicCalendars,
  CALENDAR_COLOR_MAP,
  CALENDAR_EVENT_CATEGORIES,
  computeAcademicCalendarStats,
  filterEventsByScope,
  formatCompactEventDateRange,
  type AcademicCalendarEvent,
  type AcademicCalendarSession,
  type CalendarEventScope,
  type CalendarReportLayoutMode,
} from '../types/academicCalendar';
import { hasUserPermission, isSuperDesignation } from '../types/erp';
import type { AuthUser, SchoolSettings } from '../types/school';
import {
  createAcademicCalendarSessionApi,
  deleteAcademicCalendarEventApi,
  fetchAcademicCalendarsApi,
  saveAcademicCalendarEventApi,
  syncPortalExamsToCalendarApi,
  updateAcademicCalendarSessionApi,
} from '../services/erpApiClient';
import { AcademicCalendarReportSheet } from './calendar/AcademicCalendarReportSheet';
import {
  AcademicCalendarConfigModal,
  AcademicCalendarEventModal,
  GenerateCalendarSessionModal,
} from './calendar/AcademicCalendarManagerModal';

interface AcademicCalendarViewProps {
  authUser: AuthUser;
  settings: SchoolSettings;
  initialSessions?: AcademicCalendarSession[];
  onRefreshData: () => Promise<void>;
}

export const AcademicCalendarView: React.FC<AcademicCalendarViewProps> = ({
  authUser,
  settings,
  initialSessions,
  onRefreshData,
}) => {
  const canEdit =
    authUser.role === 'super_admin' ||
    Boolean(authUser.isDirectorOrPrincipal) ||
    isSuperDesignation(authUser.designation) ||
    hasUserPermission(authUser, 'manage_school') ||
    hasUserPermission(authUser, 'manage_exams') ||
    hasUserPermission(authUser, 'manage_hostel') ||
    hasUserPermission(authUser, 'manage_settings');

  const [sessions, setSessions] = useState<AcademicCalendarSession[]>(() =>
    initialSessions && initialSessions.length > 0
      ? initialSessions
      : buildDefaultAcademicCalendars()
  );
  const [selectedSessionId, setSelectedSessionId] = useState<string>(() => {
    const list =
      initialSessions && initialSessions.length > 0
        ? initialSessions
        : buildDefaultAcademicCalendars();
    const matchByDefault = list.find(
      (s) =>
        s.sessionLabel.replace(/\s+/g, '').startsWith((settings.defaultSession || '2026').slice(0, 4))
    );
    return matchByDefault?.id || list[0]?.id || '';
  });

  const [activeSubTab, setActiveSubTab] = useState<'report' | 'events'>('report');
  const [scopeFilter, setScopeFilter] = useState<'All' | CalendarEventScope>('All');
  const [layoutMode, setLayoutMode] = useState<CalendarReportLayoutMode>('a3-full');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [syncingExams, setSyncingExams] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<AcademicCalendarEvent | null>(null);
  const [prefillDate, setPrefillDate] = useState<string | undefined>(undefined);
  const [configModalOpen, setConfigModalOpen] = useState(false);
  const [generateModalOpen, setGenerateModalOpen] = useState(false);

  const page1Ref = useRef<HTMLDivElement | null>(null);
  const page2Ref = useRef<HTMLDivElement | null>(null);
  const singlePageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchAcademicCalendarsApi()
      .then((res) => {
        if (!active || !Array.isArray(res.sessions) || res.sessions.length === 0) return;
        setSessions(res.sessions);
        setSelectedSessionId((prev) =>
          res.sessions.some((s) => s.id === prev) ? prev : res.sessions[0].id
        );
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (initialSessions && initialSessions.length > 0) {
      setSessions(initialSessions);
    }
  }, [initialSessions]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) || sessions[0],
    [sessions, selectedSessionId]
  );

  const stats = useMemo(
    () => computeAcademicCalendarStats(activeSession, scopeFilter),
    [activeSession, scopeFilter]
  );

  const scopedEvents = useMemo(
    () => filterEventsByScope(activeSession.events, scopeFilter),
    [activeSession.events, scopeFilter]
  );

  const filteredTableEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedEvents.filter((ev) => {
      if (categoryFilter !== 'ALL' && ev.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.category.toLowerCase().includes(q) ||
        (ev.description || '').toLowerCase().includes(q) ||
        ev.startDate.includes(q) ||
        ev.scope.toLowerCase().includes(q)
      );
    });
  }, [scopedEvents, searchQuery, categoryFilter]);

  const notify = (type: 'ok' | 'err', text: string) => {
    setBannerMsg({ type, text });
    window.setTimeout(() => {
      setBannerMsg((cur) => (cur?.text === text ? null : cur));
    }, 5000);
  };

  const handleSaveEvent = async (
    payload: Partial<AcademicCalendarEvent> & {
      title: string;
      startDate: string;
      endDate: string;
    }
  ) => {
    setSaving(true);
    try {
      const res = await saveAcademicCalendarEventApi(activeSession.id, payload);
      setSessions(res.sessions);
      notify('ok', `Saved "${res.event.title}" in Session ${res.session.sessionLabel}.`);
      await onRefreshData().catch(() => {});
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEvent = async (eventId: string) => {
    setSaving(true);
    try {
      const res = await deleteAcademicCalendarEventApi(activeSession.id, eventId);
      setSessions(res.sessions);
      notify('ok', 'Removed event from calendar.');
      await onRefreshData().catch(() => {});
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Could not delete event.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveConfig = async (
    payload: Partial<Omit<AcademicCalendarSession, 'id' | 'events'>>
  ) => {
    setSaving(true);
    try {
      const res = await updateAcademicCalendarSessionApi(activeSession.id, payload);
      setSessions(res.sessions);
      notify('ok', `Updated configuration & semester dates for ${res.session.sessionLabel}.`);
      await onRefreshData().catch(() => {});
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCalendar = async () => {
    if (!canEdit || !activeSession) return;
    setSaving(true);
    try {
      const res = await updateAcademicCalendarSessionApi(activeSession.id, {
        schoolTitle: activeSession.schoolTitle,
        reportTitle: activeSession.reportTitle,
        headerNote: activeSession.headerNote,
        weekStartsOn: activeSession.weekStartsOn,
        holidayRulePreset: activeSession.holidayRulePreset,
        weeklyHolidayDays: activeSession.weeklyHolidayDays,
        secondSaturdayHoliday: activeSession.secondSaturdayHoliday,
        fourthSaturdayHoliday: activeSession.fourthSaturdayHoliday,
        semester1Start: activeSession.semester1Start,
        semester1End: activeSession.semester1End,
        semester2Start: activeSession.semester2Start,
        semester2End: activeSession.semester2End,
      });
      setSessions(res.sessions);
      notify('ok', `Saved Academic Calendar (${res.session.sessionLabel}) to server.`);
      await onRefreshData().catch(() => {});
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to save Academic Calendar.');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateSession = async (payload: {
    sessionLabel: string;
    startYear: number;
    startMonth: number;
    templateMode: 'standard' | 'clone' | 'blank';
    cloneFromSessionId?: string;
  }) => {
    setSaving(true);
    try {
      const res = await createAcademicCalendarSessionApi({
        ...payload,
        schoolTitle: activeSession.schoolTitle || 'S.V.N GURUKULAM RESIDENTIAL SCHOOL',
      });
      setSessions(res.sessions);
      setSelectedSessionId(res.session.id);
      notify('ok', `Generated Academic Calendar for Session ${res.session.sessionLabel}.`);
      await onRefreshData().catch(() => {});
    } finally {
      setSaving(false);
    }
  };

  const handleSyncPortalExams = async () => {
    if (!canEdit) return;
    setSyncingExams(true);
    try {
      const res = await syncPortalExamsToCalendarApi(activeSession.id);
      setSessions(res.sessions);
      notify(
        'ok',
        res.addedCount > 0
          ? `Synced ${res.addedCount} examination schedule(s) into ${res.session.sessionLabel}.`
          : `All matching portal examinations are already present in ${res.session.sessionLabel}.`
      );
      await onRefreshData().catch(() => {});
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Failed to sync examination schedules.');
    } finally {
      setSyncingExams(false);
    }
  };

  const handlePrintLandscape = () => {
    if (activeSubTab !== 'report') {
      setActiveSubTab('report');
    }
    document.body.classList.add('print-calendar-landscape');
    const cleanup = () => {
      document.body.classList.remove('print-calendar-landscape');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.setTimeout(() => {
      window.print();
      window.setTimeout(cleanup, 1200);
    }, 120);
  };

  const handleDownloadPdf = async () => {
    if (activeSubTab !== 'report') {
      setActiveSubTab('report');
      await new Promise((r) => setTimeout(r, 120));
    }

    const targets: HTMLDivElement[] =
      layoutMode === 'paired'
        ? ([page1Ref.current, page2Ref.current].filter(Boolean) as HTMLDivElement[])
        : ([singlePageRef.current].filter(Boolean) as HTMLDivElement[]);

    if (targets.length === 0) {
      notify('err', 'Calendar sheet is still rendering. Please try again.');
      return;
    }

    setExportingPdf(true);
    try {
      // Exact A3 Portrait: 11.693" wide x 16.535" tall (297mm x 420mm)
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: [297, 420],
      });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const margin = 5;
      const availW = pageW - margin * 2;
      const availH = pageH - margin * 2;

      for (let i = 0; i < targets.length; i += 1) {
        if (i > 0) doc.addPage([297, 420], 'portrait');
        const el = targets[i];
        el.classList.add('a3-capture-mode');
        let dataUrl = '';
        try {
          await new Promise((r) => setTimeout(r, 40));
          dataUrl = await toPng(el, {
            cacheBust: true,
            pixelRatio: 2,
            backgroundColor: '#ffffff',
          });
        } finally {
          el.classList.remove('a3-capture-mode');
        }
        const imgProps = doc.getImageProperties(dataUrl);
        const ratio = Math.min(availW / imgProps.width, availH / imgProps.height);
        const renderW = imgProps.width * ratio;
        const renderH = imgProps.height * ratio;
        const x = (pageW - renderW) / 2;
        const y = (pageH - renderH) / 2;
        doc.addImage(dataUrl, 'PNG', x, y, renderW, renderH, undefined, 'FAST');
      }

      const fileSlug = `SVN_Gurukulam_Academic_Calendar_${activeSession.sessionLabel.replace(/[^a-zA-Z0-9_-]/g, '_')}_A3_Portrait.pdf`;
      doc.save(fileSlug);
      notify('ok', `Saved A3 Portrait PDF (11.693" × 16.535" · ${fileSlug}).`);
    } catch (err) {
      notify(
        'err',
        err instanceof Error ? err.message : 'PDF generation failed. You can also use Print -> Save as PDF (A3 Portrait).'
      );
    } finally {
      setExportingPdf(false);
    }
  };

  if (!activeSession) {
    return null;
  }

  return (
    <div className="space-y-4">
      {/* Admin Control & Session Toolbar (hidden when printing) */}
      <div className="no-print bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#0f766e]">
              <Calendar className="w-4 h-4 shrink-0" />
              <span>Annual School &amp; Hostel Academic Calendar</span>
              {loading && <span className="text-slate-400 font-medium">· Syncing...</span>}
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-black text-[#0f172a] leading-tight">
              {activeSession.schoolTitle}
            </h2>
            <p className="text-xs text-slate-600">
              Manage school &amp; hostel events, examinations, PTMs, holidays, semester working days, and print or save all 12 months in A3 Portrait (11.693&quot; × 16.535&quot;).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditingEvent(null);
                    setPrefillDate(undefined);
                    setEventModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#0f766e] hover:bg-[#0d5f59] text-white text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  Add Event / Holiday
                </button>
                <button
                  type="button"
                  onClick={() => setGenerateModalOpen(true)}
                  className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-[#15803d] hover:bg-[#116932] text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <CalendarPlus className="w-4 h-4" />
                  New Session
                </button>
                <button
                  type="button"
                  onClick={() => setConfigModalOpen(true)}
                  className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Sliders className="w-4 h-4 text-[#0f766e]" />
                  Terms &amp; Rules
                </button>
                <button
                  type="button"
                  onClick={handleSaveCalendar}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Saving...' : 'Save Calendar'}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handlePrintLandscape}
              className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-4 h-4 text-[#0b245b]" />
              Print (A3)
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={exportingPdf}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <Download className="w-4 h-4 text-[#e5a91f]" />
              {exportingPdf ? 'Saving A3 PDF...' : 'Save PDF (A3)'}
            </button>
          </div>
        </div>

        {/* Filter & Mode Row */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {/* Academic Session Selector */}
            <div className="flex items-center gap-2">
              <label
                htmlFor="cal-session-select"
                className="text-xs font-bold text-slate-600 whitespace-nowrap"
              >
                Session:
              </label>
              <select
                id="cal-session-select"
                value={activeSession.id}
                onChange={(e) => setSelectedSessionId(e.target.value)}
                className="h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs font-extrabold text-[#0f172a] font-mono-num"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.sessionLabel}
                  </option>
                ))}
              </select>
            </div>

            {/* Scope Filter (School / Hostel / Common) */}
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl">
              {(['All', 'School', 'Hostel', 'Common'] as const).map((sc) => {
                const active = scopeFilter === sc;
                const label =
                  sc === 'All'
                    ? 'All (School + Hostel)'
                    : sc === 'School'
                      ? 'School Academic'
                      : sc === 'Hostel'
                        ? 'Hostel Calendar'
                        : 'Common Events';
                return (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => setScopeFilter(sc)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white text-[#0f766e] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Report Layout Mode Toggle */}
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setActiveSubTab('report');
                  setLayoutMode('a3-full');
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  activeSubTab === 'report' && layoutMode === 'a3-full'
                    ? 'bg-white text-[#0f766e] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                All 12 Months (A3 1 Sheet)
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveSubTab('report');
                  setLayoutMode('overview');
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  activeSubTab === 'report' && layoutMode === 'overview'
                    ? 'bg-white text-[#0f766e] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                3×4 Wall Sheet (A3)
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveSubTab('report');
                  setLayoutMode('paired');
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  activeSubTab === 'report' && layoutMode === 'paired'
                    ? 'bg-white text-[#0f766e] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                2-Page Split (6+6)
              </button>
              <button
                type="button"
                onClick={() => setActiveSubTab('events')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  activeSubTab === 'events'
                    ? 'bg-white text-[#0f766e] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ListChecks className="w-3.5 h-3.5" />
                Events Table ({scopedEvents.length})
              </button>
            </div>

            {canEdit && (
              <button
                type="button"
                onClick={handleSyncPortalExams}
                disabled={syncingExams}
                title="Import Examinations from Portal Exam Schedule into this session calendar"
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-orange-200 bg-orange-50 hover:bg-orange-100 text-orange-800 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingExams ? 'animate-spin' : ''}`} />
                {syncingExams ? 'Syncing...' : 'Sync Portal Exams'}
              </button>
            )}
          </div>
        </div>

        {bannerMsg && (
          <div
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border ${
              bannerMsg.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {bannerMsg.text}
          </div>
        )}
      </div>

      {/* Main Content Area: Either Printable Report View or Events Management Table */}
      {activeSubTab === 'report' ? (
        <div className="print-only-container space-y-2">
          {canEdit && (
            <div className="no-print text-xs text-slate-500 px-1 flex flex-wrap items-center justify-between gap-2">
              <span>
                Tip: Click any date cell on the calendar to add an event, or click any listed event to edit/delete it.
              </span>
              <span className="tabular-nums font-semibold text-slate-600">
                School Events: {stats.schoolEventsCount} · Hostel Events: {stats.hostelEventsCount} · Common Events: {stats.commonEventsCount}
              </span>
            </div>
          )}

          <AcademicCalendarReportSheet
            session={activeSession}
            stats={stats}
            scopeFilter={scopeFilter}
            layoutMode={layoutMode}
            canEdit={canEdit}
            page1Ref={page1Ref}
            page2Ref={page2Ref}
            singlePageRef={singlePageRef}
            onSelectDate={(iso, existing) => {
              if (!canEdit) return;
              if (existing.length === 1) {
                setEditingEvent(existing[0]);
                setPrefillDate(undefined);
              } else {
                setEditingEvent(null);
                setPrefillDate(iso);
              }
              setEventModalOpen(true);
            }}
            onSelectEvent={(ev) => {
              if (!canEdit) return;
              setEditingEvent(ev);
              setPrefillDate(undefined);
              setEventModalOpen(true);
            }}
          />

          {/* Bottom Save / Print / Save PDF Bar */}
          <div className="no-print bg-white border border-slate-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-semibold text-slate-600">
              Paper Size:{' '}
              <span className="font-extrabold text-[#0f172a]">
                A3 Portrait (11.693&quot; × 16.535&quot; / 297mm × 420mm)
              </span>{' '}
              · <span className="tabular-nums">All 12 Months ({activeSession.sessionLabel})</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canEdit && (
                <button
                  type="button"
                  onClick={handleSaveCalendar}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Saving...' : 'Save Calendar'}
                </button>
              )}
              <button
                type="button"
                onClick={handlePrintLandscape}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-4 h-4 text-[#0b245b]" />
                Print (A3)
              </button>
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={exportingPdf}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                <Download className="w-4 h-4 text-[#e5a91f]" />
                {exportingPdf ? 'Saving A3 PDF...' : 'Save PDF (A3)'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="no-print bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search event title, date, category, or description..."
                className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#0f766e]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-10 px-3 rounded-xl border border-slate-300 text-xs font-bold bg-white"
              >
                <option value="ALL">All Categories</option>
                {CALENDAR_EVENT_CATEGORIES.map((c) => (
                  <option key={c.category} value={c.category}>
                    {c.category}
                  </option>
                ))}
              </select>

              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingEvent(null);
                    setPrefillDate(undefined);
                    setEventModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#0f766e] hover:bg-[#0d5f59] text-white text-xs font-extrabold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add Event
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                  <th className="py-3 px-4">Date(s)</th>
                  <th className="py-3 px-4">Event / Holiday Title</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Scope</th>
                  <th className="py-3 px-4">Colour Legend</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTableEvents.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-sm text-slate-500">
                      No calendar events match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredTableEvents.map((ev) => {
                    const colorMeta = CALENDAR_COLOR_MAP[ev.colorKey] || CALENDAR_COLOR_MAP.green;
                    return (
                      <tr key={ev.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 font-mono-num text-xs font-bold text-[#0f766e] whitespace-nowrap">
                          <div>{formatCompactEventDateRange(ev.startDate, ev.endDate)}</div>
                          <div className="text-[10px] font-normal text-slate-400">
                            {ev.startDate}
                            {ev.endDate !== ev.startDate ? ` → ${ev.endDate}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900">{ev.title}</div>
                          {ev.description && (
                            <div className="text-xs text-slate-500 line-clamp-1 mt-0.5">
                              {ev.description}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold text-slate-700 whitespace-nowrap">
                          {ev.category}
                        </td>
                        <td className="py-3 px-4 text-xs font-bold text-[#0b245b] whitespace-nowrap">
                          {ev.scope === 'Common' ? 'School + Hostel' : ev.scope}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold text-slate-700 whitespace-nowrap">
                          <span className="inline-flex items-center gap-2">
                            <span
                              className="w-3 h-3 rounded-xs border border-slate-300 shrink-0"
                              style={{ backgroundColor: ev.customHex || colorMeta.swatchHex }}
                            />
                            {colorMeta.shortLabel}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {canEdit ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingEvent(ev);
                                  setPrefillDate(undefined);
                                  setEventModalOpen(true);
                                }}
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                                title="Edit event"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteEvent(ev.id)}
                                className="p-1.5 rounded-lg border border-red-200 hover:bg-red-50 text-red-600 cursor-pointer"
                                title="Delete event"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Read only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Interactive Admin Modals */}
      <AcademicCalendarEventModal
        open={eventModalOpen}
        sessionLabel={activeSession.sessionLabel}
        initialEvent={editingEvent}
        initialDate={prefillDate}
        saving={saving}
        onClose={() => setEventModalOpen(false)}
        onSave={handleSaveEvent}
        onDelete={handleDeleteEvent}
      />

      <AcademicCalendarConfigModal
        open={configModalOpen}
        session={activeSession}
        saving={saving}
        onClose={() => setConfigModalOpen(false)}
        onSave={handleSaveConfig}
      />

      <GenerateCalendarSessionModal
        open={generateModalOpen}
        existingSessions={sessions}
        saving={saving}
        onClose={() => setGenerateModalOpen(false)}
        onGenerate={handleGenerateSession}
      />
    </div>
  );
};
