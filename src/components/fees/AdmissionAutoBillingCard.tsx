import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  CalendarClock,
  Check,
  CheckCircle2,
  Edit3,
  FileSpreadsheet,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  fetchAdmissionBillingOverviewApi,
  runAdmissionBillingNowApi,
  saveSchoolFeeSettingsApi,
  saveStudentAdmissionDateApi,
  saveStudentMonthlyFeeOverrideApi,
  type AdmissionBillingOverview,
  type AdmissionBillingStudentSchedule,
} from '../../services/erpApiClient';
import { buildWhatsAppUrl, fmtDateShortOrDash } from '../../utils/smsUiHelpers';
import { exportAdmissionFeeScheduleExcel } from '../../utils/classWiseExport';
import { formatMonthsBadgeLabel } from '../../utils/admissionFeeCalc';

interface AdmissionAutoBillingCardProps {
  schoolName?: string;
  onDataUpdated?: () => Promise<void> | void;
  onOpenStudentLedger?: (studentId: string) => void;
}

type ScheduleFilter = 'all' | 'due' | 'upcoming' | 'missing';

function fmtInr(val: number): string {
  const safe = Number.isFinite(val) ? val : 0;
  return `₹${Math.round(safe).toLocaleString('en-IN')}`;
}

export const AdmissionAutoBillingCard: React.FC<AdmissionAutoBillingCardProps> = ({
  schoolName = 'S.V.N. Gurukulam Residential School',
  onDataUpdated,
  onOpenStudentLedger,
}) => {
  const [overview, setOverview] = useState<AdmissionBillingOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [togglingGlobal, setTogglingGlobal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [filter, setFilter] = useState<ScheduleFilter>('all');
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [showAllRows, setShowAllRows] = useState(false);

  // Inline editors
  const [editingDateId, setEditingDateId] = useState<string | null>(null);
  const [dateDraft, setDateDraft] = useState('');
  const [editingRateId, setEditingRateId] = useState<string | null>(null);
  const [rateDraft, setRateDraft] = useState('');
  const [savingStudentId, setSavingStudentId] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdmissionBillingOverviewApi();
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admission-date auto billing schedule.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleToggleAutoBilling = async () => {
    if (!overview || togglingGlobal) return;
    setTogglingGlobal(true);
    setError(null);
    setNotice(null);
    try {
      const nextVal = !overview.autoMonthlyBillingEnabled;
      await saveSchoolFeeSettingsApi({ autoMonthlyBillingEnabled: nextVal });
      await loadOverview();
      if (onDataUpdated) await onDataUpdated();
      setNotice(
        nextVal
          ? 'Admission-date auto monthly fee add turned ON. Every student will be billed on their exact admission day each month.'
          : 'Admission-date auto monthly fee add paused.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update auto-billing toggle.');
    } finally {
      setTogglingGlobal(false);
    }
  };

  const handleRunNow = async () => {
    if (running) return;
    setRunning(true);
    setError(null);
    setNotice(null);
    try {
      const res = await runAdmissionBillingNowApi(true);
      setOverview(res.overview);
      if (onDataUpdated) await onDataUpdated();
      const smsMsg = res.smsSummary
        ? res.smsSummary.sentCount > 0
          ? ` · ${res.smsSummary.sentCount} SMS sent to fathers`
          : res.smsSummary.failedCount > 0
            ? ` · ${res.smsSummary.failedCount} SMS failed (check SMS Gateway)`
            : res.smsSummary.queuedCount > 0
              ? ` · ${res.smsSummary.queuedCount} SMS queued`
              : ''
        : '';
      setNotice(
        res.createdCount > 0
          ? `${res.createdCount} admission-date monthly bill(s) added automatically${smsMsg}.`
          : `All admission-date monthly fees are already up to date${smsMsg}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run admission-date auto billing.');
    } finally {
      setRunning(false);
    }
  };

  const handleSaveAdmissionDate = async (studentId: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateDraft)) {
      setError('Please pick a valid admission date.');
      return;
    }
    setSavingStudentId(studentId);
    setError(null);
    setNotice(null);
    try {
      const res = await saveStudentAdmissionDateApi(studentId, dateDraft);
      setOverview(res.overview);
      setEditingDateId(null);
      if (onDataUpdated) await onDataUpdated();
      const day = Number(dateDraft.slice(8, 10));
      setNotice(
        `Admission date saved as ${fmtDateShortOrDash(dateDraft)}. Monthly fee will auto-add on day ${day} every month.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save admission date.');
    } finally {
      setSavingStudentId(null);
    }
  };

  const handleSaveMonthlyRate = async (studentId: string) => {
    setSavingStudentId(studentId);
    setError(null);
    setNotice(null);
    try {
      const trimmed = rateDraft.trim();
      const nextVal = trimmed === '' ? null : Math.max(0, Math.round(Number(trimmed) || 0));
      await saveStudentMonthlyFeeOverrideApi(studentId, nextVal);
      await loadOverview();
      setEditingRateId(null);
      if (onDataUpdated) await onDataUpdated();
      setNotice(
        nextVal === null
          ? 'Monthly fee reset to class default.'
          : `Monthly fee saved as ₹${nextVal}/month (used automatically every month).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save student monthly fee.');
    } finally {
      setSavingStudentId(null);
    }
  };

  const handleToggleStudentReminder = async (row: AdmissionBillingStudentSchedule) => {
    setSavingStudentId(row.studentId);
    setError(null);
    try {
      await saveStudentMonthlyFeeOverrideApi(row.studentId, undefined, {
        enabled: !row.reminderEnabled,
      });
      await loadOverview();
      if (onDataUpdated) await onDataUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update reminder preference.');
    } finally {
      setSavingStudentId(null);
    }
  };

  const availableClasses = useMemo(() => {
    const set = new Set<string>();
    for (const s of overview?.schedules || []) {
      const cls = (s.className || '').trim();
      if (cls) set.add(cls);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [overview]);

  const filteredRows = useMemo(() => {
    const list = overview?.schedules || [];
    const q = search.trim().toLowerCase();
    return list.filter((s) => {
      if (classFilter !== 'ALL' && (s.className || '').trim() !== classFilter) return false;
      if (filter === 'due' && s.dueCyclesCount <= 0) return false;
      if (filter === 'upcoming' && !s.isUpcoming7Days) return false;
      if (filter === 'missing' && s.admissionDate) return false;
      if (!q) return true;
      return `${s.studentName} ${s.className} ${s.admissionNo} ${s.fatherName} ${s.phone}`
        .toLowerCase()
        .includes(q);
    });
  }, [overview, classFilter, filter, search]);

  const classCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of overview?.schedules || []) {
      const cls = (s.className || 'Unassigned').trim() || 'Unassigned';
      map.set(cls, (map.get(cls) ?? 0) + 1);
    }
    return map;
  }, [overview]);

  const displayedRows =
    classFilter !== 'ALL' || showAllRows ? filteredRows : filteredRows.slice(0, 30);

  const groupedDisplayedRows = useMemo(() => {
    const map = new Map<string, AdmissionBillingStudentSchedule[]>();
    for (const row of displayedRows) {
      const cls = (row.className || 'Unassigned').trim() || 'Unassigned';
      const arr = map.get(cls) ?? [];
      arr.push(row);
      map.set(cls, arr);
    }
    return Array.from(map.entries()).sort(([a], [b]) =>
      a.localeCompare(b, undefined, { numeric: true })
    );
  }, [displayedRows]);

  const exportScopeLabel =
    classFilter !== 'ALL'
      ? classFilter
      : filter !== 'all'
        ? `All_Classes_${filter}`
        : 'All Classes';

  const handleExportExcel = () => {
    if (filteredRows.length === 0) {
      setError('No students available to export for the selected class/filter.');
      return;
    }
    setError(null);
    try {
      const res = exportAdmissionFeeScheduleExcel({
        schedules: filteredRows,
        schoolName,
        scopeLabel: exportScopeLabel,
      });
      setNotice(
        `Class-wise Excel downloaded (${res.totalStudents} students · ${res.classCount} class${res.classCount === 1 ? '' : 'es'} · ${res.fileName}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export Excel file.');
    }
  };

  const scopeStats = useMemo(() => {
    const scopeList =
      classFilter === 'ALL'
        ? overview?.schedules || []
        : (overview?.schedules || []).filter((s) => (s.className || '').trim() === classFilter);
    return {
      studentCount: scopeList.length,
      totalFeeSinceAdmission: scopeList.reduce((sum, s) => sum + (s.totalFeeSinceAdmission || 0), 0),
      totalPaid: scopeList.reduce((sum, s) => sum + (s.totalPaidAmount || 0), 0),
      totalCalculatedPending: scopeList.reduce(
        (sum, s) => sum + (s.calculatedPendingSinceAdmission || 0),
        0
      ),
      totalMonthsSum: scopeList.reduce((sum, s) => sum + (s.completedMonthsCount || 0), 0),
      dueNowBillsCount: scopeList.reduce((sum, s) => sum + (s.dueCyclesCount || 0), 0),
      dueNowAmount: scopeList.reduce((sum, s) => sum + (s.dueCyclesAmount || 0), 0),
    };
  }, [overview, classFilter]);

  const buildFatherWhatsApp = (row: AdmissionBillingStudentSchedule) => {
    if (!row.phone) return '';
    const father = row.fatherName || 'Parent';
    const dayTxt = row.billingDayOfMonth ? `${row.billingDayOfMonth} tarikh` : 'monthly date';
    const monthsLine =
      row.completedMonthsCount > 0
        ? ` Admission (${fmtDateShortOrDash(row.admissionDate)}) se ab tak ${row.completedMonthsCount} month${row.completedMonthsCount === 1 ? '' : 's'} = ${fmtInr(row.totalFeeSinceAdmission)} total fee bani hai (Jama: ${fmtInr(row.totalPaidAmount)}).`
        : '';
    const dueAmt =
      row.totalPendingBalance > 0
        ? row.totalPendingBalance
        : row.calculatedPendingSinceAdmission > 0
          ? row.calculatedPendingSinceAdmission
          : row.monthlyRate;
    const msg = `Namaste ${father}, ${row.studentName} (${row.className}) ki monthly fee ${fmtInr(row.monthlyRate)} har mahine ${dayTxt} ko add hoti hai.${monthsLine}${dueAmt > 0 ? ` Pending/Due amount: ${fmtInr(dueAmt)}.` : ''} Kripya samay par jama kar dein. - ${schoolName}`;
    return buildWhatsAppUrl(row.phone, msg);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
      {/* Header */}
      <div className="px-4 sm:px-5 py-4 border-b border-slate-100 bg-gradient-to-r from-[#0b245b] via-[#0e2d70] to-[#133889] text-white flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <CalendarClock className="w-4 h-4 text-[#e5a91f] shrink-0" />
            <h3 className="font-display text-sm sm:text-base font-black">
              Admission-Date Auto Monthly Fee &amp; Father SMS
            </h3>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                overview?.autoMonthlyBillingEnabled !== false
                  ? 'bg-emerald-400/20 text-emerald-100 border border-emerald-300/40'
                  : 'bg-slate-400/20 text-slate-200 border border-slate-300/30'
              }`}
            >
              {overview?.autoMonthlyBillingEnabled !== false ? 'Auto ON' : 'Paused'}
            </span>
          </div>
          <p className="text-[11px] text-blue-100/90 mt-1">
            Jis tarikh ko student ka admission hua (jaise 25 tarikh), har mahine usi tarikh ko set ki hui fee automatically add hogi aur father ke mobile par SMS reminder jayega.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={togglingGlobal || !overview}
            onClick={handleToggleAutoBilling}
            className={`px-3 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer disabled:opacity-60 ${
              overview?.autoMonthlyBillingEnabled !== false
                ? 'bg-white/10 hover:bg-white/20 border-white/25 text-white'
                : 'bg-emerald-500 hover:bg-emerald-600 border-emerald-400 text-white'
            }`}
          >
            {overview?.autoMonthlyBillingEnabled !== false ? 'Pause Auto-Add' : 'Enable Auto-Add'}
          </button>
          <button
            type="button"
            disabled={running}
            onClick={handleRunNow}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#e5a91f] hover:bg-[#d89d18] text-[#0b245b] text-xs font-black shadow-xs cursor-pointer disabled:opacity-60"
          >
            {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {running ? 'Syncing...' : 'Sync Fees & Send SMS Now'}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadOverview()}
            title="Refresh schedule"
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Inline Feedback */}
      {(error || notice) && (
        <div
          className={`px-4 sm:px-5 py-2.5 text-xs font-bold flex items-center justify-between gap-2 border-b ${
            error
              ? 'bg-rose-50 text-rose-800 border-rose-200'
              : 'bg-emerald-50 text-emerald-900 border-emerald-200'
          }`}
        >
          <span className="flex items-center gap-1.5">
            {!error && <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />}
            {error || notice}
          </span>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setNotice(null);
            }}
            className="p-0.5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="p-4 border-b border-slate-100 space-y-3">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div className="rounded-xl bg-[#0b245b] text-white border border-[#0b245b] px-3 py-2.5 col-span-2 lg:col-span-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#fff1b8]">
              Ab Tak Total Fee ({classFilter === 'ALL' ? 'All' : classFilter})
            </div>
            <div className="text-lg font-black text-[#e5a91f] tabular-nums mt-0.5">
              {fmtInr(scopeStats.totalFeeSinceAdmission)}
            </div>
            <div className="text-[10px] text-blue-100/85">
              {scopeStats.totalMonthsSum} total mo · {scopeStats.studentCount} students
            </div>
          </div>

          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
              Kul Jama (Paid)
            </div>
            <div className="text-lg font-black text-emerald-800 tabular-nums mt-0.5">
              {fmtInr(scopeStats.totalPaid)}
            </div>
            <div className="text-[10px] text-emerald-700/80">Confirmed received</div>
          </div>

          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700">
              Ab Tak Baki (Due)
            </div>
            <div className="text-lg font-black text-rose-800 tabular-nums mt-0.5">
              {fmtInr(scopeStats.totalCalculatedPending)}
            </div>
            <div className="text-[10px] text-rose-700/80">Total Fee − Jama</div>
          </div>

          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
              Due To Auto-Add
            </div>
            <div className="text-lg font-black text-amber-900 tabular-nums mt-0.5">
              {scopeStats.dueNowBillsCount}
              <span className="text-[11px] font-bold text-amber-700 ml-1.5">
                ({fmtInr(scopeStats.dueNowAmount)})
              </span>
            </div>
            <div className="text-[10px] text-amber-700/80">Unbilled cycles</div>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Active Schedules
            </div>
            <div className="text-lg font-black text-[#0b245b] tabular-nums mt-0.5">
              {overview?.stats.scheduledStudents ?? 0}
              <span className="text-[11px] font-semibold text-slate-500 ml-1">
                / {overview?.stats.totalActiveStudents ?? 0}
              </span>
            </div>
            <div className="text-[10px] text-slate-500">
              {overview?.stats.upcoming7DaysCount ?? 0} in next 7 days
            </div>
          </div>
        </div>

        <div className="text-[11px] text-slate-600 bg-blue-50/60 border border-blue-100 rounded-lg px-3 py-1.5">
          <strong className="text-[#0b245b]">Hisab Formula:</strong> Admission date ke baad har monthly tarikh poori hone par 1 month count hota hai (jaise 25 Aug admission → 30 Dec tak <strong>4 Months × Monthly Fee</strong>). Total Fee − Jama = Baki.
        </div>

        {/* Last Run Info + Filter Bar + Class-Wise Download */}
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${overview?.stats.totalActiveStudents ?? 0})` },
                  { id: 'due', label: `Due Now (${overview?.stats.dueNowStudentsCount ?? 0})` },
                  { id: 'upcoming', label: `Next 7 Days (${overview?.stats.upcoming7DaysCount ?? 0})` },
                  { id: 'missing', label: `No Date (${overview?.stats.missingAdmissionDateCount ?? 0})` },
                ] as Array<{ id: ScheduleFilter; label: string }>
              ).map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setFilter(btn.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                    filter === btn.id
                      ? 'bg-[#0b245b] text-white border-[#0b245b]'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-[#0b245b]'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                aria-label="Filter by class"
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 focus:outline-none focus:border-[#0b245b] cursor-pointer"
              >
                <option value="ALL">All Classes ({availableClasses.length})</option>
                {availableClasses.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>

              <div className="relative flex-1 sm:w-52">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search student / father..."
                  className="w-full h-8 pl-8 pr-3 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-[#0b245b]"
                />
              </div>

              <button
                type="button"
                onClick={handleExportExcel}
                disabled={filteredRows.length === 0}
                title="Download class-wise student fee & admission date details as Excel (.xlsx)"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 h-8 px-3.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-extrabold transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                {classFilter !== 'ALL' ? `Excel (${classFilter})` : 'Class-Wise Excel'}
              </button>
            </div>
          </div>

          {/* Class-Wise Quick Pills */}
          {availableClasses.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 pt-1 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setClassFilter('ALL')}
                className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-extrabold border transition cursor-pointer ${
                  classFilter === 'ALL'
                    ? 'bg-[#0b245b] text-white border-[#0b245b]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#0b245b]'
                }`}
              >
                All Classes ({overview?.stats.totalActiveStudents ?? 0})
              </button>
              {availableClasses.map((cls) => (
                <button
                  key={cls}
                  type="button"
                  onClick={() => setClassFilter(cls)}
                  className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-extrabold border transition cursor-pointer ${
                    classFilter === cls
                      ? 'bg-[#e5a91f] text-[#0b245b] border-[#d89d18]'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-[#0b245b]'
                  }`}
                >
                  {cls} ({classCounts.get(cls) ?? 0})
                </button>
              ))}
            </div>
          )}
        </div>

        {overview?.lastAutoBillingSummary && (
          <div className="text-[11px] text-slate-500">
            Last auto-check: <strong className="text-slate-700">{overview.lastAutoBillingSummary}</strong>
            {overview.lastAutoBillingRunAt ? ` · ${overview.lastAutoBillingRunAt}` : ''}
          </div>
        )}
      </div>

      {/* Content */}
      {loading && !overview ? (
        <div className="p-8 text-center text-xs font-semibold text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0b245b]" />
          Loading admission-date billing schedule...
        </div>
      ) : displayedRows.length === 0 ? (
        <div className="p-8 text-center text-xs font-semibold text-slate-400">
          No students match this filter.
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[1060px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-4">Student &amp; Father</th>
                  <th className="py-2.5 px-3">Admission Date</th>
                  <th className="py-2.5 px-3 text-center">Months (Adm Se)</th>
                  <th className="py-2.5 px-3 text-right">Monthly Rate</th>
                  <th className="py-2.5 px-3 text-right">Total Fee (Ab Tak)</th>
                  <th className="py-2.5 px-3">Next Auto-Add</th>
                  <th className="py-2.5 px-3 text-right">Pending Due</th>
                  <th className="py-2.5 px-4 text-right">Reminder &amp; Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {groupedDisplayedRows.map(([clsName, clsRows]) => {
                  const clsPending = clsRows.reduce(
                    (s, r) =>
                      s +
                      (r.admissionDate && r.monthlyRate > 0
                        ? r.calculatedPendingSinceAdmission
                        : r.totalPendingBalance),
                    0
                  );
                  const clsTotalAccrued = clsRows.reduce((s, r) => s + (r.totalFeeSinceAdmission || 0), 0);
                  const clsTotalPaid = clsRows.reduce((s, r) => s + (r.totalPaidAmount || 0), 0);
                  return (
                    <React.Fragment key={clsName}>
                      <tr className="bg-blue-50/80 border-y border-blue-200/80">
                        <td colSpan={8} className="py-1.5 px-4">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-black text-[#0b245b]">
                            <span>
                              Class: {clsName}{' '}
                              <span className="font-semibold text-slate-600">
                                ({clsRows.length} student{clsRows.length === 1 ? '' : 's'})
                              </span>
                            </span>
                            <div className="flex flex-wrap items-center gap-3 tabular-nums">
                              <span className="text-[#0b245b]">
                                Ab Tak Total: {fmtInr(clsTotalAccrued)}
                              </span>
                              <span className="text-emerald-700">
                                Jama: {fmtInr(clsTotalPaid)}
                              </span>
                              <span className={clsPending > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                                Pending: {fmtInr(clsPending)}
                              </span>
                            </div>
                          </div>
                        </td>
                      </tr>
                      {clsRows.map((row) => {
                  const isEditingDate = editingDateId === row.studentId;
                  const isEditingRate = editingRateId === row.studentId;
                  const waUrl = buildFatherWhatsApp(row);
                  const monthsLabel = formatMonthsBadgeLabel(
                    row.completedMonthsCount || 0,
                    Boolean(row.admissionDate),
                    row.runningMonthNumber || 0
                  );
                  return (
                    <tr key={row.studentId} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          onClick={() => onOpenStudentLedger?.(row.studentId)}
                          className="font-black text-[#0b245b] hover:underline uppercase text-left cursor-pointer"
                        >
                          {row.studentName}
                        </button>
                        <div className="text-[11px] text-slate-500">
                          {row.className} · {row.fatherName || 'Father'}
                          {row.phone ? ` · ${row.phone}` : ''}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {isEditingDate ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="date"
                              value={dateDraft}
                              onChange={(e) => setDateDraft(e.target.value)}
                              className="h-7 px-2 rounded-lg border border-[#0b245b] text-[11px] font-bold"
                            />
                            <button
                              type="button"
                              disabled={savingStudentId === row.studentId}
                              onClick={() => void handleSaveAdmissionDate(row.studentId)}
                              className="p-1.5 rounded-md bg-[#0b245b] hover:bg-[#081b45] text-white cursor-pointer disabled:opacity-60"
                              title="Save admission date"
                            >
                              {savingStudentId === row.studentId ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Check className="w-3 h-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingDateId(null)}
                              className="p-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                              title="Cancel"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : row.admissionDate ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="font-semibold text-slate-800">
                              {fmtDateShortOrDash(row.admissionDate)}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDateId(row.studentId);
                                setDateDraft(row.admissionDate || overview?.asOfIso || '');
                              }}
                              title="Edit admission date"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-200 bg-white hover:bg-blue-50 hover:border-[#0b245b] text-[10px] font-bold text-[#0b245b] transition cursor-pointer"
                            >
                              <Edit3 className="w-2.5 h-2.5" />
                              Edit
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDateId(row.studentId);
                              setDateDraft(overview?.asOfIso || '');
                            }}
                            title="Add admission date"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-extrabold transition cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            Add Date
                          </button>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        {row.admissionDate ? (
                          <div className="inline-flex flex-col items-center">
                            <span className="inline-block px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-[#0b245b] font-extrabold text-[11px]">
                              {monthsLabel}
                            </span>
                            <span className="text-[10px] text-slate-500 mt-0.5">
                              Day {row.billingDayOfMonth} / mo
                            </span>
                          </div>
                        ) : (
                          <span className="text-[11px] text-rose-500 font-semibold">Set Date</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {isEditingRate ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              min={0}
                              value={rateDraft}
                              onChange={(e) => setRateDraft(e.target.value)}
                              className="w-20 h-7 px-2 rounded-lg border border-[#0b245b] text-right font-bold text-[11px]"
                            />
                            <button
                              type="button"
                              disabled={savingStudentId === row.studentId}
                              onClick={() => void handleSaveMonthlyRate(row.studentId)}
                              className="p-1 rounded-md bg-[#0b245b] text-white cursor-pointer"
                              title="Save monthly fee"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRateId(null)}
                              className="p-1 rounded-md bg-slate-100 text-slate-600 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex flex-col items-end">
                            <div className="inline-flex items-center gap-1">
                              <span className="font-extrabold text-[#0b245b] tabular-nums">
                                {fmtInr(row.monthlyRate)}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRateId(row.studentId);
                                  setRateDraft(String(row.monthlyRate));
                                }}
                                title="Edit student monthly rate"
                                className="text-slate-400 hover:text-[#0b245b] cursor-pointer"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                            </div>
                            <span className={`text-[10px] font-semibold ${row.isCustomMonthlyRate ? 'text-blue-600' : 'text-slate-400'}`}>
                              {row.isCustomMonthlyRate ? 'Custom' : 'Class'}
                            </span>
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-right whitespace-nowrap tabular-nums">
                        {row.admissionDate && row.monthlyRate > 0 ? (
                          <div className="inline-flex flex-col items-end">
                            <span className="font-black text-[#0b245b] text-[12px]">
                              {fmtInr(row.totalFeeSinceAdmission)}
                            </span>
                            <span className="text-[10px] text-slate-500">
                              {row.completedMonthsCount} × {fmtInr(row.monthlyRate)}
                            </span>
                            {row.totalPaidAmount > 0 && (
                              <span className="text-[10px] font-bold text-emerald-700">
                                Jama: {fmtInr(row.totalPaidAmount)}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {row.dueCyclesCount > 0 ? (
                          <span className="inline-block px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-200 font-extrabold text-[10px]">
                            Due Now ({row.dueCyclesCount}) · {fmtInr(row.dueCyclesAmount)}
                          </span>
                        ) : row.nextBillingDate ? (
                          <div>
                            <div className="font-semibold text-slate-800">
                              {fmtDateShortOrDash(row.nextBillingDate)}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              in {row.daysUntilNextBilling} day(s)
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-right font-black tabular-nums whitespace-nowrap">
                        {(() => {
                          const hasAdmPlan = Boolean(row.admissionDate) && row.monthlyRate > 0;
                          const primaryDue = hasAdmPlan
                            ? row.calculatedPendingSinceAdmission
                            : row.totalPendingBalance;
                          const showBilledDiff =
                            hasAdmPlan &&
                            Math.round(row.totalPendingBalance) !== Math.round(primaryDue);
                          return (
                            <div className="inline-flex flex-col items-end">
                              <span className={primaryDue > 0 ? 'text-rose-600' : 'text-emerald-700'}>
                                {fmtInr(primaryDue)}
                              </span>
                              {showBilledDiff && (
                                <span className="text-[10px] font-semibold text-slate-500">
                                  Billed Due: {fmtInr(row.totalPendingBalance)}
                                </span>
                              )}
                              {row.calculatedAdvanceAmount > 0 && primaryDue === 0 && (
                                <span className="text-[10px] font-bold text-emerald-600">
                                  Adv: {fmtInr(row.calculatedAdvanceAmount)}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={savingStudentId === row.studentId}
                            onClick={() => void handleToggleStudentReminder(row)}
                            title="Toggle automatic monthly father SMS"
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                              row.reminderEnabled
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                : 'bg-slate-100 border-slate-200 text-slate-500'
                            }`}
                          >
                            {row.reminderEnabled ? <Bell className="w-3 h-3" /> : <BellOff className="w-3 h-3" />}
                            {row.reminderEnabled ? 'SMS ON' : 'OFF'}
                          </button>
                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Send WhatsApp reminder to father"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold"
                            >
                              <MessageCircle className="w-3 h-3" />
                              WA
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List (Class-Wise) */}
          <div className="md:hidden divide-y divide-slate-100">
            {groupedDisplayedRows.map(([clsName, clsRows]) => {
              const clsPending = clsRows.reduce(
                (s, r) =>
                  s +
                  (r.admissionDate && r.monthlyRate > 0
                    ? r.calculatedPendingSinceAdmission
                    : r.totalPendingBalance),
                0
              );
              const clsTotalAccrued = clsRows.reduce((s, r) => s + (r.totalFeeSinceAdmission || 0), 0);
              return (
                <div key={clsName}>
                  <div className="px-3.5 py-2 bg-blue-50 border-y border-blue-200/80 flex flex-wrap items-center justify-between gap-1 text-[11px] font-black text-[#0b245b]">
                    <span>
                      {clsName} ({clsRows.length})
                    </span>
                    <div className="flex items-center gap-2.5 tabular-nums">
                      <span className="text-[#0b245b]">Total: {fmtInr(clsTotalAccrued)}</span>
                      <span className={clsPending > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                        Due: {fmtInr(clsPending)}
                      </span>
                    </div>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {clsRows.map((row) => {
                      const waUrl = buildFatherWhatsApp(row);
                      const isEditingDate = editingDateId === row.studentId;
                      const monthsLabel = formatMonthsBadgeLabel(
                        row.completedMonthsCount || 0,
                        Boolean(row.admissionDate),
                        row.runningMonthNumber || 0
                      );
                      return (
                <div key={row.studentId} className="p-3.5 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-black text-[#0b245b] uppercase truncate">
                        {row.studentName}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {row.className} · {row.fatherName || 'Father'} {row.phone ? `· ${row.phone}` : ''}
                      </div>
                    </div>
                    {row.admissionDate && (
                      <span className="shrink-0 px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-[#0b245b] font-extrabold text-[10px]">
                        {monthsLabel}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2 text-center">
                    <div>
                      <div className="text-[10px] text-slate-400">Adm Date</div>
                      <div className="font-bold text-slate-800">
                        {row.admissionDate ? fmtDateShortOrDash(row.admissionDate) : 'Not Set'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Monthly</div>
                      <div className="font-extrabold text-[#0b245b]">{fmtInr(row.monthlyRate)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Pending Due</div>
                      {(() => {
                        const hasAdmPlan = Boolean(row.admissionDate) && row.monthlyRate > 0;
                        const primaryDue = hasAdmPlan
                          ? row.calculatedPendingSinceAdmission
                          : row.totalPendingBalance;
                        return (
                          <div className={`font-black ${primaryDue > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                            {fmtInr(primaryDue)}
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  {row.admissionDate && row.monthlyRate > 0 && (
                    <div className="grid grid-cols-3 gap-2 rounded-lg bg-blue-50/70 border border-blue-100 px-2 py-1.5 text-center tabular-nums">
                      <div>
                        <div className="text-[10px] text-slate-500">Total (Ab Tak)</div>
                        <div className="font-black text-[#0b245b]">{fmtInr(row.totalFeeSinceAdmission)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Jama</div>
                        <div className="font-extrabold text-emerald-700">{fmtInr(row.totalPaidAmount)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">
                          {Math.round(row.totalPendingBalance) !== Math.round(row.calculatedPendingSinceAdmission)
                            ? 'Billed Due'
                            : 'Advance'}
                        </div>
                        <div className="font-black text-slate-700">
                          {Math.round(row.totalPendingBalance) !== Math.round(row.calculatedPendingSinceAdmission)
                            ? fmtInr(row.totalPendingBalance)
                            : fmtInr(row.calculatedAdvanceAmount || 0)}
                        </div>
                      </div>
                    </div>
                  )}

                  {isEditingDate && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="date"
                        value={dateDraft}
                        onChange={(e) => setDateDraft(e.target.value)}
                        className="flex-1 h-8 px-2 rounded-lg border border-[#0b245b] text-xs font-bold"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveAdmissionDate(row.studentId)}
                        className="h-8 px-3 rounded-lg bg-[#0b245b] text-white text-xs font-bold"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingDateId(null)}
                        className="h-8 px-2 rounded-lg bg-slate-100 text-slate-600 text-xs font-bold"
                      >
                        Cancel
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold text-slate-500">
                      {row.dueCyclesCount > 0
                        ? `Due Now: ${row.dueCyclesCount} bill (${fmtInr(row.dueCyclesAmount)})`
                        : row.nextBillingDate
                          ? `Next: ${fmtDateShortOrDash(row.nextBillingDate)}`
                          : 'Set admission date'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingDateId(row.studentId);
                          setDateDraft(row.admissionDate || overview?.asOfIso || '');
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10px] font-extrabold cursor-pointer ${
                          row.admissionDate
                            ? 'border-blue-200 bg-blue-50 text-[#0b245b]'
                            : 'border-amber-300 bg-amber-100 text-amber-900'
                        }`}
                      >
                        {row.admissionDate ? (
                          <>
                            <Edit3 className="w-2.5 h-2.5" />
                            Edit Date
                          </>
                        ) : (
                          <>
                            <Plus className="w-3 h-3" />
                            Add Date
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleStudentReminder(row)}
                        className={`px-2 py-1 rounded-lg border text-[10px] font-bold ${
                          row.reminderEnabled
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-slate-100 border-slate-200 text-slate-500'
                        }`}
                      >
                        {row.reminderEnabled ? 'SMS ON' : 'OFF'}
                      </button>
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-bold"
                        >
                          <MessageCircle className="w-3 h-3" />
                          WA
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
                  </div>
                </div>
              );
            })}
          </div>

          {classFilter === 'ALL' && filteredRows.length > 30 && (
            <div className="px-4 py-2.5 border-t border-slate-100 text-center">
              <button
                type="button"
                onClick={() => setShowAllRows((v) => !v)}
                className="text-xs font-bold text-[#0b245b] hover:underline cursor-pointer"
              >
                {showAllRows ? 'Show Less' : `Show All ${filteredRows.length} Students`}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
