import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  IndianRupee,
  MessageCircle,
  Phone,
  Receipt,
  RefreshCw,
  Search,
  Send,
  User,
} from 'lucide-react';
import type { HostelModuleData } from '../../types/erp';
import type { SchoolSettings } from '../../types/school';
import { todayIsoDate } from '../../types/school';
import {
  addDaysIso,
  buildWhatsAppUrl,
  DEFAULT_HOSTEL_FEE_SETTINGS,
  diffDaysIso,
  formatReadableShortDate,
  formatWhatsAppReminderMessage,
  roundMoney,
  type HostelPaymentMethod,
  type HostelPaymentTransaction,
  type StudentHostelSummary,
} from '../../types/hostelFee';
import {
  collectHostelPaymentApi,
  logHostelReminderApi,
} from '../../services/erpApiClient';
import { AutoMonthlySmsPanel } from '../AutoMonthlySmsPanel';
import { fmtInr, statusBadgeClass } from './hostelUiUtils';

// ============================================================================
// 1. FEE COLLECTION PANEL (PARTIAL & FULL PAYMENTS + AUTO RECEIPT)
// ============================================================================

interface HostelCollectFeeViewProps {
  hostel: HostelModuleData;
  summaries: StudentHostelSummary[];
  selectedStudentId: string;
  onSelectStudent: (studentId: string) => void;
  onReceiptGenerated: (tx: HostelPaymentTransaction, photo?: string, phone?: string) => void;
  onRefreshData: () => Promise<void>;
}

export const HostelCollectFeeView: React.FC<HostelCollectFeeViewProps> = ({
  hostel,
  summaries,
  selectedStudentId,
  onSelectStudent,
  onReceiptGenerated,
  onRefreshData,
}) => {
  const feeSettings = hostel.feeSettings || DEFAULT_HOSTEL_FEE_SETTINGS;
  const enabledMethods =
    feeSettings.enabledPaymentMethods && feeSettings.enabledPaymentMethods.length > 0
      ? feeSettings.enabledPaymentMethods
      : (['Cash', 'UPI', 'Bank Transfer', 'Other'] as HostelPaymentMethod[]);

  const summary = useMemo(
    () => summaries.find((s) => s.studentId === selectedStudentId) || summaries[0] || null,
    [summaries, selectedStudentId]
  );

  const [selectedInstallmentIds, setSelectedInstallmentIds] = useState<string[]>([]);
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayIsoDate());
  const [method, setMethod] = useState<HostelPaymentMethod>(enabledMethods[0] || 'Cash');
  const [transactionRef, setTransactionRef] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const unpaidInstallments = useMemo(
    () => (summary ? summary.installments.filter((i) => i.pendingAmount > 0) : []),
    [summary]
  );

  const toggleInstallment = (id: string) => {
    setSelectedInstallmentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectedSum = useMemo(() => {
    if (selectedInstallmentIds.length === 0) return summary?.totalPending || 0;
    return roundMoney(
      unpaidInstallments
        .filter((i) => selectedInstallmentIds.includes(i.id))
        .reduce((s, i) => s + i.pendingAmount, 0)
    );
  }, [unpaidInstallments, selectedInstallmentIds, summary]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary) return;
    const numericAmt = Number(amount);
    if (!Number.isFinite(numericAmt) || numericAmt <= 0) {
      setError('Enter a valid payment amount greater than ₹0.');
      return;
    }
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      const res = await collectHostelPaymentApi({
        studentId: summary.studentId,
        amount: numericAmt,
        paymentDate,
        method,
        transactionRef: transactionRef.trim(),
        notes: notes.trim(),
        installmentIds: selectedInstallmentIds.length > 0 ? selectedInstallmentIds : undefined,
      });
      await onRefreshData();
      setAmount('');
      setTransactionRef('');
      setNotes('');
      setSelectedInstallmentIds([]);
      setSuccess(
        `Receipt ${res.transaction.receiptNo} generated! Received ${fmtInr(res.transaction.amount)}. Remaining Balance: ${fmtInr(res.transaction.remainingBalance)}.`
      );
      onReceiptGenerated(
        res.transaction,
        summary.profile?.photoDataUrl,
        summary.student?.phone || summary.latestAllocation?.guardianPhone
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to collect payment.');
    } finally {
      setSubmitting(false);
    }
  };

  if (summaries.length === 0 || !summary) {
    return (
      <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center text-sm text-slate-500">
        No hostel students available yet. Admit a hostel student first to collect hostel fees.
      </div>
    );
  }

  const stu = summary.student;
  const alloc = summary.latestAllocation;
  const photo = summary.profile?.photoDataUrl;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: Student Selector, Photo, Balance Breakdown & Unpaid Installments */}
      <div className="lg:col-span-7 space-y-4">
        <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm space-y-4">
          <div>
            <label className="text-xs font-bold uppercase text-slate-500">Select Hostel Student</label>
            <select
              value={summary.studentId}
              onChange={(e) => {
                onSelectStudent(e.target.value);
                setSelectedInstallmentIds([]);
                setAmount('');
                setError('');
                setSuccess('');
              }}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold text-slate-900"
            >
              {summaries.map((s) => (
                <option key={s.studentId} value={s.studentId}>
                  {s.student?.name || s.latestAllocation?.studentName} ({s.student?.admissionNo || '—'}) • Room{' '}
                  {s.latestAllocation?.roomNo || '—'} • Pending: {fmtInr(s.totalPending)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-4 rounded-xl bg-slate-50 border border-slate-200 p-3.5">
            {photo ? (
              <img src={photo} alt={stu?.name || 'Student'} className="h-16 w-16 rounded-xl object-cover border border-slate-200 shrink-0" />
            ) : (
              <div className="h-16 w-16 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[#0B245B] shrink-0">
                <User className="h-8 w-8" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <div className="text-base font-extrabold text-[#0B245B] truncate">{stu?.name || alloc?.studentName}</div>
              <div className="text-xs text-slate-600">
                Adm No: <strong>{stu?.admissionNo || '—'}</strong> • Class: <strong>{stu?.className || alloc?.className}</strong> • Room{' '}
                <strong>{alloc?.roomNo || '—'}</strong>
              </div>
              <div className="flex flex-wrap gap-3 mt-1.5 text-xs">
                <span className="text-amber-800">Previous Pending: <strong>{fmtInr(summary.previousPending)}</strong></span>
                <span className="text-orange-800">Current Cycle: <strong>{fmtInr(summary.currentCyclePending)}</strong></span>
                <span className="text-rose-700 font-extrabold">Total Due: {fmtInr(summary.totalPending)}</span>
              </div>
            </div>
          </div>

          {/* Pending / Partial Monthly Installments */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-bold uppercase text-slate-600">
                Pending Monthly Installments ({unpaidInstallments.length}) — Check to Prioritize or Leave Auto-FIFO
              </h4>
              {selectedSum > 0 && (
                <button
                  type="button"
                  onClick={() => setAmount(String(selectedSum))}
                  className="text-xs font-bold text-emerald-700 hover:underline"
                >
                  Fill Full ({fmtInr(selectedSum)})
                </button>
              )}
            </div>

            {unpaidInstallments.length === 0 ? (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-xs text-emerald-800 font-semibold flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4" />
                All generated monthly installments are fully paid! You can still record an advance payment if needed.
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {unpaidInstallments.map((inst) => {
                  const checked = selectedInstallmentIds.includes(inst.id);
                  return (
                    <label
                      key={inst.id}
                      className={`flex items-center justify-between gap-3 rounded-xl border p-3 cursor-pointer text-xs transition ${
                        checked ? 'border-[#0B245B] bg-blue-50/60' : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleInstallment(inst.id)}
                          className="h-4 w-4 rounded border-slate-300 text-[#0B245B]"
                        />
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 truncate">{inst.monthLabel}</div>
                          <div className="text-[11px] text-slate-500">
                            Due: {formatReadableShortDate(inst.dueDate)} • Fee: {fmtInr(inst.netAmount)} • Paid:{' '}
                            {fmtInr(inst.paidAmount)}
                            {inst.overdueDays > 0 ? ` • ${inst.overdueDays}d overdue` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-extrabold text-rose-700">{fmtInr(inst.pendingAmount)}</div>
                        <span className={`inline-block mt-0.5 rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusBadgeClass(inst.status)}`}>
                          {inst.status}
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right: Collect Payment Form */}
      <form onSubmit={handleSubmit} className="lg:col-span-5 rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-4 h-fit">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <IndianRupee className="h-5 w-5 text-emerald-600" />
          <div>
            <h3 className="text-sm font-extrabold text-[#0B245B]">Collect Hostel Fee Payment</h3>
            <p className="text-[11px] text-slate-500">Supports Full & Partial Payments • Generates Printable Receipt</p>
          </div>
        </div>

        {error && <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs font-semibold text-red-700">{error}</div>}
        {success && <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs font-semibold text-emerald-700">{success}</div>}

        <div className="space-y-3 text-xs">
          <div>
            <label className="font-bold text-slate-700">Amount Received (₹) *</label>
            <input
              type="number"
              min={1}
              step="1"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={`e.g. ${Math.round(selectedSum || summary.monthlyFee || 3000)}`}
              className="mt-1 w-full rounded-xl border-2 border-emerald-500/50 px-3.5 py-2.5 text-base font-extrabold text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
            {Number(amount) > 0 && Number(amount) < summary.totalPending && (
              <p className="text-[11px] text-amber-700 font-semibold mt-1">
                Partial Payment — Remaining {fmtInr(summary.totalPending - Number(amount))} will carry forward in Digital Khata.
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700">Payment Date *</label>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700">Payment Method *</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as HostelPaymentMethod)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold"
              >
                {enabledMethods.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="font-bold text-slate-700">Transaction Reference / UTR / Cheque No</label>
            <input
              value={transactionRef}
              onChange={(e) => setTransactionRef(e.target.value)}
              placeholder="Optional UPI UTR / Bank Ref"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700">Payment Notes</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional remarks for receipt"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-extrabold text-white shadow hover:bg-emerald-700 disabled:opacity-60"
        >
          <Receipt className="h-4 w-4" />
          {submitting ? 'Saving & Generating Receipt...' : 'Confirm Payment & Generate Receipt'}
        </button>
      </form>
    </div>
  );
};

// ============================================================================
// 2. MONTHLY INSTALLMENTS VIEW (ALL STUDENTS' AUTO-GENERATED BILLING CYCLES)
// ============================================================================

interface HostelMonthlyInstallmentsViewProps {
  hostel: HostelModuleData;
  summaries: StudentHostelSummary[];
  syncingBilling: boolean;
  onRunBillingSync: () => Promise<void>;
  onCollectFee: (studentId: string) => void;
}

export const HostelMonthlyInstallmentsView: React.FC<HostelMonthlyInstallmentsViewProps> = ({
  hostel,
  summaries,
  syncingBilling,
  onRunBillingSync,
  onCollectFee,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [monthFilter, setMonthFilter] = useState('');

  const summaryMap = useMemo(() => {
    const m = new Map<string, StudentHostelSummary>();
    summaries.forEach((s) => m.set(s.studentId, s));
    return m;
  }, [summaries]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...(hostel.installments || [])]
      .sort((a, b) => b.periodStart.localeCompare(a.periodStart))
      .filter((inst) => {
        const s = summaryMap.get(inst.studentId);
        const name = (s?.student?.name || s?.latestAllocation?.studentName || '').toLowerCase();
        const adm = (s?.student?.admissionNo || '').toLowerCase();
        if (q && !name.includes(q) && !adm.includes(q) && !inst.monthLabel.toLowerCase().includes(q)) return false;
        if (statusFilter !== 'ALL' && inst.status !== statusFilter) return false;
        if (monthFilter && inst.billingMonthKey !== monthFilter) return false;
        return true;
      });
  }, [hostel.installments, summaryMap, search, statusFilter, monthFilter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white border border-slate-200 p-4 shadow-sm text-xs">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative min-w-[210px] flex-1 max-w-xs">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student or billing period..."
              className="w-full rounded-xl border border-slate-300 pl-8 pr-3 py-2"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2"
          >
            <option value="ALL">All Statuses</option>
            <option value="Paid">Paid</option>
            <option value="Partially Paid">Partially Paid</option>
            <option value="Unpaid">Unpaid</option>
            <option value="Overdue">Overdue</option>
            <option value="Upcoming">Upcoming</option>
          </select>
          <input
            type="month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2"
          />
        </div>
        <button
          type="button"
          onClick={onRunBillingSync}
          disabled={syncingBilling}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B245B] px-3.5 py-2 font-bold text-white hover:bg-[#133378] disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncingBilling ? 'animate-spin' : ''}`} />
          Run Auto-Billing Sync
        </button>
      </div>

      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#0B245B] text-white">
              <tr>
                <th className="px-3 py-2.5 text-left font-bold">Student</th>
                <th className="px-3 py-2.5 text-left font-bold">Billing Period (Admission Cycle)</th>
                <th className="px-3 py-2.5 text-left font-bold">Due Date</th>
                <th className="px-3 py-2.5 text-right font-bold">Net Fee</th>
                <th className="px-3 py-2.5 text-right font-bold">Paid</th>
                <th className="px-3 py-2.5 text-right font-bold">Pending</th>
                <th className="px-3 py-2.5 text-center font-bold">Status</th>
                <th className="px-3 py-2.5 text-right font-bold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    No monthly installments found.
                  </td>
                </tr>
              ) : (
                rows.slice(0, 150).map((inst) => {
                  const s = summaryMap.get(inst.studentId);
                  return (
                    <tr key={inst.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5">
                        <div className="font-bold text-slate-900">
                          {s?.student?.name || s?.latestAllocation?.studentName || inst.studentId}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {s?.student?.admissionNo || '—'} • Room {s?.latestAllocation?.roomNo || '—'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-medium text-slate-800">{inst.monthLabel}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">
                        {formatReadableShortDate(inst.dueDate)}
                        {inst.overdueDays > 0 && (
                          <div className="text-[10px] font-bold text-red-600">{inst.overdueDays}d overdue</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-slate-900">{fmtInr(inst.netAmount)}</td>
                      <td className="px-3 py-2.5 text-right font-bold text-emerald-700">{fmtInr(inst.paidAmount)}</td>
                      <td className="px-3 py-2.5 text-right font-extrabold text-rose-700">{fmtInr(inst.pendingAmount)}</td>
                      <td className="px-3 py-2.5 text-center">
                        <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${statusBadgeClass(inst.status)}`}>
                          {inst.status}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {inst.pendingAmount > 0 ? (
                          <button
                            type="button"
                            onClick={() => onCollectFee(inst.studentId)}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                          >
                            Collect
                          </button>
                        ) : (
                          <span className="text-emerald-600 font-semibold">Settled</span>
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
    </div>
  );
};

// ============================================================================
// 3. DUE & OVERDUE FEES VIEW
// ============================================================================

interface HostelDueOverdueViewProps {
  hostel: HostelModuleData;
  summaries: StudentHostelSummary[];
  onCollectFee: (studentId: string) => void;
  onGoReminder: (studentId: string) => void;
}

export const HostelDueOverdueView: React.FC<HostelDueOverdueViewProps> = ({
  hostel,
  summaries,
  onCollectFee,
  onGoReminder,
}) => {
  const today = todayIsoDate();
  const tomorrow = addDaysIso(today, 1);
  const next7 = addDaysIso(today, 7);
  const [bucket, setBucket] = useState<'overdue' | 'today' | 'tomorrow' | 'upcoming' | 'partial' | 'long_pending'>('overdue');

  const buckets = useMemo(() => {
    const overdue = summaries.filter((s) => s.overdueAmount > 0);
    const dueToday = summaries.filter((s) =>
      s.installments.some((i) => i.pendingAmount > 0 && i.dueDate === today)
    );
    const dueTomorrow = summaries.filter(
      (s) =>
        s.nextFeeDate === tomorrow ||
        s.installments.some((i) => i.pendingAmount > 0 && i.dueDate === tomorrow)
    );
    const upcoming = summaries.filter(
      (s) =>
        s.activeAllocation &&
        s.nextFeeDate !== '—' &&
        s.nextFeeDate >= today &&
        s.nextFeeDate <= next7
    );
    const partial = summaries.filter((s) => s.totalPending > 0 && s.totalPaid > 0);
    const longPending = summaries.filter((s) =>
      s.installments.some((i) => i.pendingAmount > 0 && diffDaysIso(i.dueDate, today) >= 30)
    );
    return { overdue, dueToday, dueTomorrow, upcoming, partial, longPending };
  }, [summaries, today, tomorrow, next7]);

  const activeList =
    bucket === 'overdue'
      ? buckets.overdue
      : bucket === 'today'
        ? buckets.dueToday
        : bucket === 'tomorrow'
          ? buckets.dueTomorrow
          : bucket === 'upcoming'
            ? buckets.upcoming
            : bucket === 'partial'
              ? buckets.partial
              : buckets.longPending;

  const tabs = [
    { id: 'overdue', label: 'Overdue Fees', count: buckets.overdue.length, tone: 'text-red-700' },
    { id: 'today', label: 'Due Today', count: buckets.dueToday.length, tone: 'text-amber-700' },
    { id: 'tomorrow', label: 'Due Tomorrow', count: buckets.dueTomorrow.length, tone: 'text-orange-700' },
    { id: 'upcoming', label: 'Upcoming (7d)', count: buckets.upcoming.length, tone: 'text-blue-700' },
    { id: 'partial', label: 'Partial Payments', count: buckets.partial.length, tone: 'text-amber-800' },
    { id: 'long_pending', label: 'Long Pending (30d+)', count: buckets.longPending.length, tone: 'text-rose-800' },
  ] as const;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setBucket(t.id)}
            className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
              bucket === t.id
                ? 'bg-[#0B245B] text-white border-[#0B245B] shadow'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.label}{' '}
            <span className={`ml-1 rounded-full px-1.5 py-0.5 text-[10px] ${bucket === t.id ? 'bg-white/20 text-white' : 'bg-slate-100 ' + t.tone}`}>
              {t.count}
            </span>
          </button>
        ))}
      </div>

      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 font-bold text-[#0B245B]">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            Grace Period Configured: {hostel.feeSettings?.gracePeriodDays ?? 5} day(s)
          </div>
          <span className="text-slate-500">{activeList.length} student(s) in this category</span>
        </div>

        {activeList.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No students found in this due category.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {activeList.map((s) => (
              <div key={s.studentId} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 text-xs">
                <div className="flex items-center gap-3">
                  {s.profile?.photoDataUrl ? (
                    <img src={s.profile.photoDataUrl} alt={s.student?.name} className="h-11 w-11 rounded-full object-cover border border-slate-200 shrink-0" />
                  ) : (
                    <div className="h-11 w-11 rounded-full bg-rose-50 text-rose-700 flex items-center justify-center font-bold shrink-0">
                      {(s.student?.name || 'ST').slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div className="font-bold text-slate-900 text-sm">
                      {s.student?.name || s.latestAllocation?.studentName}
                    </div>
                    <div className="text-slate-500">
                      {s.student?.admissionNo || '—'} • Room {s.latestAllocation?.roomNo || '—'} • Parent:{' '}
                      {s.student?.phone || s.latestAllocation?.guardianPhone || 'No phone'}
                    </div>
                    <div className="text-[11px] text-rose-700 font-semibold mt-0.5">
                      Total Pending: {fmtInr(s.totalPending)}
                      {s.previousPending > 0 ? ` (Prev: ${fmtInr(s.previousPending)} + Current: ${fmtInr(s.currentCyclePending)})` : ''}
                      {s.maxOverdueDays > 0 ? ` • ${s.maxOverdueDays} day(s) overdue` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onGoReminder(s.studentId)}
                    className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 font-bold text-emerald-800 hover:bg-emerald-100"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Remind
                  </button>
                  <button
                    type="button"
                    onClick={() => onCollectFee(s.studentId)}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-1.5 font-bold text-white hover:bg-emerald-700"
                  >
                    <IndianRupee className="h-3.5 w-3.5" />
                    Collect Fee
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 4. FEE REMINDERS VIEW (WHATSAPP PRE-FILLED + HONEST DELIVERY LOG)
// ============================================================================

interface HostelRemindersViewProps {
  hostel: HostelModuleData;
  summaries: StudentHostelSummary[];
  selectedStudentId: string;
  onSelectStudent: (studentId: string) => void;
  settings: SchoolSettings;
  onRefreshData: () => Promise<void>;
}

export const HostelRemindersView: React.FC<HostelRemindersViewProps> = ({
  hostel,
  summaries,
  selectedStudentId,
  onSelectStudent,
  settings,
  onRefreshData,
}) => {
  const pendingSummaries = useMemo(
    () => summaries.filter((s) => s.totalPending > 0).sort((a, b) => b.totalPending - a.totalPending),
    [summaries]
  );

  const selected = useMemo(
    () =>
      pendingSummaries.find((s) => s.studentId === selectedStudentId) ||
      summaries.find((s) => s.studentId === selectedStudentId) ||
      pendingSummaries[0] ||
      summaries[0] ||
      null,
    [pendingSummaries, summaries, selectedStudentId]
  );

  const template = hostel.feeSettings?.whatsappTemplate || DEFAULT_HOSTEL_FEE_SETTINGS.whatsappTemplate;
  const schoolName = settings.schoolName || 'S.V.N GURUKULAM RESIDENTIAL SCHOOL';

  const defaultMessage = useMemo(() => {
    if (!selected) return '';
    const oldestPending = selected.installments.find((i) => i.pendingAmount > 0);
    return formatWhatsAppReminderMessage(template, {
      studentName: selected.student?.name || selected.latestAllocation?.studentName || 'Student',
      pendingAmount: selected.totalPending,
      feeMonth: oldestPending?.monthLabel || selected.currentBillingPeriod || 'Monthly Hostel Fee',
      dueDate: oldestPending?.dueDate || selected.nextFeeDate || todayIsoDate(),
      schoolName,
    });
  }, [selected, template, schoolName]);

  const [customMessage, setCustomMessage] = useState('');
  const [phoneOverride, setPhoneOverride] = useState('');
  const [logging, setLogging] = useState(false);
  const [notice, setNotice] = useState('');

  const activeMessage = customMessage || defaultMessage;
  const activePhone =
    phoneOverride || selected?.student?.phone || selected?.latestAllocation?.guardianPhone || '';
  const waUrl = buildWhatsAppUrl(activePhone, activeMessage);

  const handleLogReminder = async (channel: 'WhatsApp Web (Manual)' | 'Phone Call' | 'In-Person') => {
    if (!selected) return;
    setLogging(true);
    setNotice('');
    try {
      const oldestPending = selected.installments.find((i) => i.pendingAmount > 0);
      await logHostelReminderApi({
        studentId: selected.studentId,
        phone: activePhone,
        channel,
        pendingAmount: selected.totalPending,
        feeMonth: oldestPending?.monthLabel || selected.currentBillingPeriod || 'Hostel Fee',
        dueDate: oldestPending?.dueDate || todayIsoDate(),
        message: activeMessage,
      });
      await onRefreshData();
      setNotice(
        channel === 'WhatsApp Web (Manual)'
          ? 'Logged as "Opened in WhatsApp (Manual Send)". Please press Send inside WhatsApp.'
          : `Reminder logged (${channel}) in student profile history.`
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to log reminder.');
    } finally {
      setLogging(false);
    }
  };

  return (
    <div className="space-y-6">
      <AutoMonthlySmsPanel
        defaultScope="Hostel"
        schoolName={schoolName}
        onAfterAction={onRefreshData}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-6 rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <MessageCircle className="h-5 w-5 text-emerald-600" />
          <div>
            <h3 className="text-sm font-extrabold text-[#0B245B]">WhatsApp & Parent Fee Reminder Composer</h3>
            <p className="text-[11px] text-slate-500">
              Pre-fills parent WhatsApp message accurately. Status clearly marks manual WhatsApp sends (no fake API claims).
            </p>
          </div>
        </div>

        {notice && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs font-semibold text-amber-900">
            {notice}
          </div>
        )}

        <div className="space-y-3 text-xs">
          <div>
            <label className="font-bold text-slate-700">Select Student with Pending / Upcoming Due</label>
            <select
              value={selected?.studentId || ''}
              onChange={(e) => {
                onSelectStudent(e.target.value);
                setCustomMessage('');
                setPhoneOverride('');
              }}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold"
            >
              {summaries.map((s) => (
                <option key={s.studentId} value={s.studentId}>
                  {s.student?.name || s.latestAllocation?.studentName} — Pending: {fmtInr(s.totalPending)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="font-bold text-slate-700">Parent WhatsApp / Mobile Number</label>
            <input
              value={activePhone}
              onChange={(e) => setPhoneOverride(e.target.value)}
              placeholder="10-digit mobile number"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700">Pre-filled Reminder Message (Editable)</label>
            <textarea
              rows={4}
              value={activeMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {waUrl ? (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => void handleLogReminder('WhatsApp Web (Manual)')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
            >
              <Send className="h-3.5 w-3.5" />
              Open WhatsApp & Log Reminder
            </a>
          ) : (
            <span className="text-xs text-rose-600 font-semibold">Enter a valid parent phone number to open WhatsApp.</span>
          )}
          <button
            type="button"
            disabled={logging || !selected}
            onClick={() => void handleLogReminder('Phone Call')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Phone className="h-3.5 w-3.5" />
            Log Phone Call
          </button>
        </div>
      </div>

      {/* Reminder History Log */}
      <div className="lg:col-span-6 rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-[#0B245B]" />
            <h3 className="text-sm font-extrabold text-[#0B245B]">
              Recent Reminder Log ({(hostel.reminders || []).length})
            </h3>
          </div>
        </div>

        {(hostel.reminders || []).length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">No fee reminders sent/logged yet.</p>
        ) : (
          <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
            {(hostel.reminders || []).slice(0, 50).map((rem) => (
              <div key={rem.id} className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">
                    {rem.studentName} • {fmtInr(rem.pendingAmount)}
                  </span>
                  <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
                    {rem.deliveryStatus}
                  </span>
                </div>
                <p className="text-slate-600 mt-1 line-clamp-2">{rem.message}</p>
                <div className="text-[11px] text-slate-400 mt-1">
                  {rem.channel} ({rem.phone}) • {rem.sentBy} • {rem.sentAt}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
    </div>
  );
};

// ============================================================================
// 5. PAYMENT HISTORY VIEW (IMMUTABLE RECEIPTS ARCHIVE + REPRINT)
// ============================================================================

interface HostelPaymentHistoryViewProps {
  hostel: HostelModuleData;
  summaries: StudentHostelSummary[];
  onOpenReceipt: (tx: HostelPaymentTransaction, photo?: string, phone?: string) => void;
}

export const HostelPaymentHistoryView: React.FC<HostelPaymentHistoryViewProps> = ({
  hostel,
  summaries,
  onOpenReceipt,
}) => {
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const summaryMap = useMemo(() => {
    const m = new Map<string, StudentHostelSummary>();
    summaries.forEach((s) => m.set(s.studentId, s));
    return m;
  }, [summaries]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (hostel.payments || []).filter((p) => {
      if (q && !p.studentName.toLowerCase().includes(q) && !p.receiptNo.toLowerCase().includes(q) && !p.admissionNo.toLowerCase().includes(q)) {
        return false;
      }
      if (methodFilter !== 'ALL' && p.method !== methodFilter) return false;
      if (fromDate && p.paymentDate < fromDate) return false;
      if (toDate && p.paymentDate > toDate) return false;
      return true;
    });
  }, [hostel.payments, search, methodFilter, fromDate, toDate]);

  const totalCollected = roundMoney(filtered.reduce((s, p) => s + p.amount, 0));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white border border-slate-200 p-4 shadow-sm text-xs">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search student, admission no, or receipt no..."
            className="rounded-xl border border-slate-300 px-3 py-2 min-w-[210px] flex-1 max-w-xs"
          />
          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2"
          >
            <option value="ALL">All Methods</option>
            <option value="Cash">Cash</option>
            <option value="UPI">UPI</option>
            <option value="Bank Transfer">Bank Transfer</option>
            <option value="Other">Other</option>
          </select>
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="rounded-xl border border-slate-300 px-2.5 py-2" />
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="rounded-xl border border-slate-300 px-2.5 py-2" />
        </div>
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 font-extrabold text-emerald-800">
          Total Shown: {fmtInr(totalCollected)} ({filtered.length} receipts)
        </div>
      </div>

      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#0B245B] text-white">
              <tr>
                <th className="px-3 py-2.5 text-left font-bold">Receipt No</th>
                <th className="px-3 py-2.5 text-left font-bold">Date</th>
                <th className="px-3 py-2.5 text-left font-bold">Student</th>
                <th className="px-3 py-2.5 text-left font-bold">Method / Ref</th>
                <th className="px-3 py-2.5 text-right font-bold">Amount Paid</th>
                <th className="px-3 py-2.5 text-right font-bold">Balance After</th>
                <th className="px-3 py-2.5 text-left font-bold">Received By</th>
                <th className="px-3 py-2.5 text-right font-bold">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    No hostel fee payments recorded yet.
                  </td>
                </tr>
              ) : (
                filtered.map((tx) => {
                  const s = summaryMap.get(tx.studentId);
                  return (
                    <tr key={tx.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5 font-bold text-[#0B245B] whitespace-nowrap">{tx.receiptNo}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">
                        {formatReadableShortDate(tx.paymentDate)}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-bold text-slate-900">{tx.studentName}</div>
                        <div className="text-[11px] text-slate-500">
                          {tx.admissionNo} • {tx.className} • Room {tx.roomNo}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-800">{tx.method}</div>
                        {tx.transactionRef && <div className="text-[11px] text-slate-500">{tx.transactionRef}</div>}
                      </td>
                      <td className="px-3 py-2.5 text-right font-extrabold text-emerald-700 whitespace-nowrap">
                        {fmtInr(tx.amount)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-slate-700 whitespace-nowrap">
                        {fmtInr(tx.remainingBalance)}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">{tx.receivedBy}</td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenReceipt(
                              tx,
                              s?.profile?.photoDataUrl,
                              s?.student?.phone || s?.latestAllocation?.guardianPhone
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-[#0B245B] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#133378]"
                        >
                          <Receipt className="h-3 w-3" />
                          Reprint
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
