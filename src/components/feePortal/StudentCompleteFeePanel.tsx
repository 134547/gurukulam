import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BedDouble,
  CalendarClock,
  CheckCircle2,
  Clock,
  GraduationCap,
  History,
  IndianRupee,
  Loader2,
  Printer,
  Receipt,
  School,
  Wallet,
  X,
} from 'lucide-react';
import type { SchoolSettings } from '../../types/school';
import { SCHOOL_EMBLEM_URL } from '../../types/school';
import type { HostelPaymentTransaction } from '../../types/hostelFee';
import {
  filterFeeHistoryItems,
  type CompletePaymentTransaction,
  type CompleteStudentFeeSummary,
  type FeeHistoryFilter,
} from '../../utils/completeStudentFeeSummary';
import { formatMonthsBadgeLabel } from '../../utils/admissionFeeCalc';
import { fmtFeePortalDate, fmtInr } from './feePortalPdf';

const HISTORY_FILTERS: Array<{ id: FeeHistoryFilter; label: string }> = [
  { id: 'all', label: 'All-Time History' },
  { id: 'current-session', label: 'Current Session' },
  { id: 'previous-sessions', label: 'Previous Sessions' },
  { id: 'school', label: 'School Fees' },
  { id: 'hostel', label: 'Hostel Fees' },
  { id: 'payments', label: 'Payment History' },
  { id: 'outstanding', label: 'Outstanding Dues' },
];

function statusTone(status: string): string {
  const s = status.toLowerCase();
  if (s === 'paid' || s === 'confirmed' || s === 'applied') {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  }
  if (s === 'partial paid' || s === 'partially paid' || s === 'adjustment') {
    return 'bg-amber-50 text-amber-800 border-amber-200';
  }
  if (s === 'overdue' || s === 'void' || s === 'reversed / void' || s === 'pending' || s === 'unbilled due') {
    return 'bg-rose-50 text-rose-700 border-rose-200';
  }
  return 'bg-slate-100 text-slate-600 border-slate-200';
}

interface StudentCompleteFeeSummaryCardsProps {
  summary: CompleteStudentFeeSummary;
  syncing?: boolean;
  fetchError?: string | null;
  onRetrySync?: () => void;
}

export const StudentCompleteFeeSummaryCards: React.FC<StudentCompleteFeeSummaryCardsProps> = ({
  summary,
  syncing = false,
  fetchError = null,
  onRetrySync,
}) => {
  const monthsLabel = formatMonthsBadgeLabel(
    summary.completedMonthsCount,
    Boolean(summary.effectiveAdmissionDate),
    summary.runningMonthNumber
  );

  return (
    <div className="space-y-3">
      {/* Selected Student Header */}
      <div className="rounded-2xl bg-gradient-to-r from-[#071940] via-[#0b245b] to-[#1a3f8f] border-b-2 border-[#e5a91f] text-white p-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#fff1b8]">
              <GraduationCap className="w-3 h-3" />
              Selected Student
            </span>
            {syncing && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-100">
                <Loader2 className="w-3 h-3 animate-spin" />
                Syncing live DB...
              </span>
            )}
          </div>
          <h3 className="text-lg sm:text-xl font-black leading-tight truncate">
            {summary.studentName}
          </h3>
          <p className="text-[11px] text-blue-100">
            {summary.className} · Roll {summary.rollNo || '—'} · Adm:{' '}
            <span className="font-mono font-bold text-white">{summary.admissionNo || '—'}</span>
            {summary.fatherName ? ` · Father: ${summary.fatherName}` : ''}
            {summary.phone ? ` · ${summary.phone}` : ''}
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
            <span className="inline-flex items-center gap-1 rounded-lg bg-white/10 border border-white/20 px-2 py-0.5 font-semibold">
              <CalendarClock className="w-3 h-3 text-[#e5a91f]" />
              Adm: {summary.effectiveAdmissionDate ? fmtFeePortalDate(summary.effectiveAdmissionDate) : 'Not Set'}
            </span>
            <span className="rounded-lg bg-[#e5a91f] text-[#0b245b] px-2 py-0.5 font-extrabold">
              {monthsLabel}
            </span>
            <span className="rounded-lg bg-white/10 border border-white/20 px-2 py-0.5 font-semibold text-blue-100">
              Session {summary.currentSession}
            </span>
          </div>
        </div>

        <span
          className={`rounded-xl px-3 py-1.5 text-xs font-black border shrink-0 ${
            summary.grandTotal.status === 'Paid'
              ? 'bg-emerald-500/20 text-emerald-100 border-emerald-300/40'
              : summary.grandTotal.status === 'Partial Paid'
                ? 'bg-amber-400/20 text-amber-100 border-amber-300/40'
                : 'bg-rose-500/25 text-rose-100 border-rose-300/40'
          }`}
        >
          {summary.grandTotal.status}
        </span>
      </div>

      {fetchError && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>Live server refresh warning: {fetchError}. Showing cached database records.</span>
          </span>
          {onRetrySync && (
            <button
              type="button"
              disabled={syncing}
              onClick={onRetrySync}
              className="rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white px-2.5 py-1 text-[11px] font-bold cursor-pointer shrink-0"
            >
              {syncing ? 'Retrying...' : 'Retry Live Sync'}
            </button>
          )}
        </div>
      )}

      {!summary.dataAvailable && (
        <div className="rounded-xl bg-slate-50 border border-dashed border-slate-300 px-4 py-3 text-xs text-slate-600 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-slate-400 mt-0.5" />
          <div>
            <p className="font-bold text-slate-800">Setup Needed — No Fee Plan or Bills Configured Yet</p>
            <p className="mt-0.5">{summary.dataSourceNote}</p>
          </div>
        </div>
      )}

      {summary.dataAvailable && summary.dataSourceNote && (
        <div className="rounded-xl bg-blue-50/80 border border-blue-200 px-3 py-2 text-[11px] font-semibold text-[#0b245b]">
          {summary.dataSourceNote}
        </div>
      )}

      {/* 3 Independent Summary Cards: School | Hostel | Combined Grand Total */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* SCHOOL FEE SUMMARY */}
        <div className="rounded-2xl bg-white border border-slate-200 shadow-2xs p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-black text-[#0b245b]">
              <School className="w-4 h-4 text-[#0b245b]" />
              School Fee Summary
            </span>
            <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${statusTone(summary.school.status)}`}>
              {summary.school.status}
            </span>
          </div>
          <div className="space-y-1.5 text-xs tabular-nums">
            <div className="flex justify-between">
              <span className="text-slate-500">Generated (Since Adm)</span>
              <span className="font-extrabold text-slate-900">{fmtInr(summary.school.totalFees)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-emerald-700">Total Paid</span>
              <span className="font-extrabold text-emerald-700">{fmtInr(summary.school.totalPaid)}</span>
            </div>
            <div className="flex justify-between pt-1.5 border-t border-slate-100">
              <span className={summary.school.advanceCredit > 0 ? 'font-bold text-indigo-700' : 'font-bold text-rose-700'}>
                {summary.school.advanceCredit > 0 ? 'Advance Credit' : 'Remaining Balance'}
              </span>
              <span className={summary.school.advanceCredit > 0 ? 'font-black text-indigo-700' : 'font-black text-rose-700'}>
                {fmtInr(summary.school.advanceCredit > 0 ? summary.school.advanceCredit : summary.school.remainingBalance)}
              </span>
            </div>
          </div>
          <div className="text-[10px] text-slate-500 leading-snug bg-slate-50 rounded-lg px-2.5 py-1.5">
            {summary.school.monthlyRate > 0 ? (
              <span>
                {summary.school.completedMonthsCount} mo × {fmtInr(summary.school.monthlyRate)} ={' '}
                {fmtInr(summary.school.accruedMonthlyFromAdmission)}
              </span>
            ) : (
              <span>Monthly rate not set</span>
            )}
            {summary.school.externalFeesTotal > 0 && ` · Ext: ${fmtInr(summary.school.externalFeesTotal)}`}
            {summary.school.discountTotal > 0 && ` · Disc: -${fmtInr(summary.school.discountTotal)}`}
          </div>
        </div>

        {/* HOSTEL FEE SUMMARY */}
        <div className="rounded-2xl bg-white border border-slate-200 shadow-2xs p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-black text-[#0b245b]">
              <BedDouble className="w-4 h-4 text-amber-600" />
              Hostel Fee Summary
            </span>
            <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${statusTone(summary.hostel.status)}`}>
              {summary.hostel.status}
            </span>
          </div>
          {summary.hostel.hasRecords ? (
            <>
              <div className="space-y-1.5 text-xs tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-500">Generated (Since Adm)</span>
                  <span className="font-extrabold text-slate-900">{fmtInr(summary.hostel.totalFees)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-emerald-700">Total Paid</span>
                  <span className="font-extrabold text-emerald-700">{fmtInr(summary.hostel.totalPaid)}</span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-slate-100">
                  <span className={summary.hostel.advanceCredit > 0 ? 'font-bold text-indigo-700' : 'font-bold text-rose-700'}>
                    {summary.hostel.advanceCredit > 0 ? 'Advance Credit' : 'Remaining Balance'}
                  </span>
                  <span className={summary.hostel.advanceCredit > 0 ? 'font-black text-indigo-700' : 'font-black text-rose-700'}>
                    {fmtInr(summary.hostel.advanceCredit > 0 ? summary.hostel.advanceCredit : summary.hostel.remainingBalance)}
                  </span>
                </div>
              </div>
              <div className="text-[10px] text-slate-500 leading-snug bg-amber-50/70 rounded-lg px-2.5 py-1.5">
                {summary.hostel.roomNo ? `Room ${summary.hostel.roomNo}` : 'Hostel'} ·{' '}
                {fmtInr(summary.hostel.monthlyRate)}/mo
                {summary.hostel.admittedOn ? ` · Adm ${fmtFeePortalDate(summary.hostel.admittedOn)}` : ''}
                {summary.hostel.overdueAmount > 0 && (
                  <span className="text-rose-700 font-bold">
                    {' '}
                    · Overdue: {fmtInr(summary.hostel.overdueAmount)}
                  </span>
                )}
              </div>
            </>
          ) : (
            <div className="py-5 text-center text-[11px] text-slate-400">
              No hostel allocation or hostel fee record for this student.
            </div>
          )}
        </div>

        {/* COMBINED GRAND TOTAL */}
        <div className="rounded-2xl bg-[#0b245b] text-white border border-[#081b44] shadow-sm p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 border-b border-white/15 pb-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-black text-[#fff1b8]">
              <IndianRupee className="w-4 h-4 text-[#e5a91f]" />
              Combined Grand Total
            </span>
            <span className="text-[10px] font-bold text-blue-200">School + Hostel</span>
          </div>
          <div className="space-y-1.5 text-xs tabular-nums">
            <div className="flex justify-between">
              <span className="text-blue-200">Total Fees Generated</span>
              <span className="font-black text-white">{fmtInr(summary.grandTotal.totalFees)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-emerald-300">Total Paid (All-Time)</span>
              <span className="font-black text-emerald-300">{fmtInr(summary.grandTotal.totalPaid)}</span>
            </div>
            <div className="flex justify-between pt-1.5 border-t border-white/15">
              <span className="font-bold text-[#fff1b8]">Outstanding Balance</span>
              <span className="text-base font-black text-[#e5a91f]">
                {fmtInr(summary.grandTotal.remainingBalance)}
              </span>
            </div>
          </div>
          <div className="text-[10px] text-blue-200/90 bg-white/10 rounded-lg px-2.5 py-1.5">
            {summary.payments.filter((p) => p.status === 'Confirmed').length} confirmed payment(s) ·{' '}
            {summary.sessions.length} session(s)
            {summary.grandTotal.advanceCredit > 0 && (
              <span className="text-emerald-300 font-bold">
                {' '}
                · Adv: {fmtInr(summary.grandTotal.advanceCredit)}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface StudentAllTimeHistoryPanelProps {
  summary: CompleteStudentFeeSummary;
  onOpenReceipt: (tx: CompletePaymentTransaction) => void;
}

export const StudentAllTimeHistoryPanel: React.FC<StudentAllTimeHistoryPanelProps> = ({
  summary,
  onOpenReceipt,
}) => {
  const [filter, setFilter] = useState<FeeHistoryFilter>('all');

  const filteredHistory = useMemo(
    () => filterFeeHistoryItems(summary.history, filter),
    [summary.history, filter]
  );

  const filterCounts = useMemo(() => {
    const map: Record<FeeHistoryFilter, number> = {
      all: summary.history.length,
      'current-session': summary.history.filter((i) => i.isCurrentSession).length,
      'previous-sessions': summary.history.filter((i) => !i.isCurrentSession).length,
      school: summary.history.filter((i) => i.category === 'School').length,
      hostel: summary.history.filter((i) => i.category === 'Hostel').length,
      payments: summary.history.filter((i) => i.entryType === 'Payment' || i.entryType === 'Reversed / Void').length,
      outstanding: summary.history.filter((i) => i.isOutstanding).length,
    };
    return map;
  }, [summary.history]);

  const txMap = useMemo(() => {
    const m = new Map<string, CompletePaymentTransaction>();
    summary.payments.forEach((p) => m.set(p.id, p));
    return m;
  }, [summary.payments]);

  return (
    <div className="space-y-4">
      {/* 1. Complete All-Time Fee History with 7 Filters */}
      <div className="rounded-2xl bg-white border border-slate-200 shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-[#0b245b] inline-flex items-center gap-1.5">
                <History className="w-4 h-4 text-[#e5a91f]" />
                Complete All-Time Fee History (Admission Till Today)
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Includes all academic sessions, monthly fees, hostel cycles, discounts, adjustments, payments &amp; reversals.
              </p>
            </div>
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">
              {filteredHistory.length} record(s)
            </span>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {HISTORY_FILTERS.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                    active
                      ? 'bg-[#0b245b] text-white border-[#0b245b]'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-[#0b245b]'
                  }`}
                >
                  {f.label} ({filterCounts[f.id]})
                </button>
              );
            })}
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            No history records match the selected filter.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
            <table className="w-full text-xs text-left border-collapse min-w-[680px]">
              <thead className="bg-slate-50 sticky top-0 text-[10px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">Date &amp; Session</th>
                  <th className="py-2.5 px-2.5">Category</th>
                  <th className="py-2.5 px-2.5">Details / Period</th>
                  <th className="py-2.5 px-2.5 text-right">Fee / Charge</th>
                  <th className="py-2.5 px-2.5 text-right">Paid / Credit</th>
                  <th className="py-2.5 px-2.5 text-right">Balance</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredHistory.map((item) => {
                  const linkedTx = item.paymentId ? txMap.get(item.paymentId) : undefined;
                  return (
                    <tr
                      key={item.id}
                      className={
                        item.entryType === 'Payment'
                          ? 'bg-emerald-50/30 hover:bg-emerald-50/60'
                          : item.entryType === 'Reversed / Void'
                            ? 'bg-rose-50/40'
                            : 'hover:bg-slate-50/80'
                      }
                    >
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-bold text-slate-800">{fmtFeePortalDate(item.date)}</div>
                        <div className="text-[10px] text-slate-500">
                          {item.session}
                          {item.isCurrentSession ? ' (Current)' : ' (Previous)'}
                        </div>
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap">
                        <span
                          className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-extrabold border ${
                            item.category === 'Hostel'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-blue-50 text-[#0b245b] border-blue-200'
                          }`}
                        >
                          {item.category}
                        </span>
                        <div className="text-[10px] text-slate-400 mt-0.5">{item.entryType}</div>
                      </td>
                      <td className="py-2.5 px-2.5">
                        <div className="font-bold text-slate-900">{item.title}</div>
                        <div className="text-[10px] text-slate-500">
                          {item.reference}
                          {item.method ? ` · ${item.method}` : ''}
                          {item.collectedBy ? ` · By ${item.collectedBy}` : ''}
                        </div>
                        {item.notes && (
                          <div className="text-[10px] italic text-slate-600 mt-0.5">{item.notes}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-bold tabular-nums whitespace-nowrap text-slate-900">
                        {item.debit > 0 ? fmtInr(item.debit) : '—'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-bold tabular-nums whitespace-nowrap text-emerald-700">
                        {item.credit > 0 ? fmtInr(item.credit) : item.paidAmount && item.paidAmount > 0 ? fmtInr(item.paidAmount) : '—'}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-black tabular-nums whitespace-nowrap">
                        {item.remainingAmount !== undefined ? (
                          <span className={item.remainingAmount > 0 ? 'text-rose-600' : 'text-emerald-700'}>
                            {fmtInr(item.remainingAmount)}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <div className="inline-flex flex-col items-center gap-1">
                          <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${statusTone(item.status)}`}>
                            {item.status}
                          </span>
                          {linkedTx && (
                            <button
                              type="button"
                              onClick={() => onOpenReceipt(linkedTx)}
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-[#0b245b] hover:underline cursor-pointer"
                            >
                              <Receipt className="w-3 h-3" />
                              Receipt
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 2. Detailed All-Time Payment Transaction History & Receipts */}
      <div className="rounded-2xl bg-white border border-slate-200 shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-[#0b245b] inline-flex items-center gap-1.5">
              <Wallet className="w-4 h-4 text-emerald-600" />
              Payment Transaction History &amp; Receipts
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Every verified School &amp; Hostel payment ever received — previous payments are preserved permanently.
            </p>
          </div>
          <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-extrabold text-emerald-800">
            {summary.payments.filter((p) => p.status === 'Confirmed').length} confirmed ·{' '}
            {fmtInr(summary.grandTotal.totalPaid)}
          </span>
        </div>

        {summary.payments.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            No payment transactions recorded yet for {summary.studentName}.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse min-w-[780px]">
                <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Date &amp; Time</th>
                    <th className="py-2.5 px-2.5">Receipt No</th>
                    <th className="py-2.5 px-2.5">Category &amp; Session</th>
                    <th className="py-2.5 px-2.5">Period / Method / UTR</th>
                    <th className="py-2.5 px-2.5 text-right">Amount</th>
                    <th className="py-2.5 px-2.5">Collected By</th>
                    <th className="py-2.5 px-2.5 text-center">Status</th>
                    <th className="py-2.5 px-3 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summary.payments.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-bold text-slate-800">{fmtFeePortalDate(tx.date)}</div>
                        <div className="text-[10px] text-slate-400">{tx.recordedAt}</div>
                      </td>
                      <td className="py-2.5 px-2.5 font-mono text-[11px] font-bold text-[#0b245b] whitespace-nowrap">
                        {tx.receiptNo}
                      </td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap">
                        <span
                          className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-extrabold border ${
                            tx.category === 'Hostel'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-blue-50 text-[#0b245b] border-blue-200'
                          }`}
                        >
                          {tx.category}
                        </span>
                        <div className="text-[10px] text-slate-500 mt-0.5">{tx.session}</div>
                      </td>
                      <td className="py-2.5 px-2.5">
                        <div className="font-bold text-slate-900">{tx.periodLabel}</div>
                        <div className="text-[10px] text-slate-500">
                          {tx.method}
                          {tx.reference ? ` · Ref/UTR: ${tx.reference}` : ''}
                        </div>
                        {tx.notes && <div className="text-[10px] italic text-slate-500">{tx.notes}</div>}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-black tabular-nums text-emerald-700 whitespace-nowrap">
                        {fmtInr(tx.amount)}
                      </td>
                      <td className="py-2.5 px-2.5 text-slate-600 whitespace-nowrap">
                        {tx.collectedBy || 'Admin'}
                      </td>
                      <td className="py-2.5 px-2.5 text-center whitespace-nowrap">
                        <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${statusTone(tx.status)}`}>
                          {tx.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(tx)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#0b245b] hover:bg-[#081b45] text-white text-[10px] font-bold px-2.5 py-1.5 cursor-pointer"
                        >
                          <Printer className="w-3 h-3" />
                          View / Print
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {summary.payments.map((tx) => (
                <div key={tx.id} className="p-3.5 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold border ${
                            tx.category === 'Hostel'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-blue-50 text-[#0b245b] border-blue-200'
                          }`}
                        >
                          {tx.category}
                        </span>
                        <span className="font-mono font-bold text-[#0b245b] text-[11px] truncate">
                          {tx.receiptNo}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5 font-semibold">{tx.periodLabel}</p>
                      <p className="text-[10px] text-slate-400">
                        {fmtFeePortalDate(tx.date)} · {tx.session} · {tx.method}
                        {tx.reference ? ` · ${tx.reference}` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-black text-emerald-700 text-sm tabular-nums">{fmtInr(tx.amount)}</p>
                      <span className={`inline-block mt-0.5 rounded border px-1.5 py-0.5 text-[9px] font-bold ${statusTone(tx.status)}`}>
                        {tx.status}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[10px] text-slate-500">By: {tx.collectedBy || 'Admin'}</span>
                    <button
                      type="button"
                      onClick={() => onOpenReceipt(tx)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0b245b] text-white text-[10px] font-bold px-2.5 py-1.5 cursor-pointer"
                    >
                      <Printer className="w-3 h-3" />
                      View / Print Receipt
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

interface HostelReceiptModalProps {
  settings: SchoolSettings;
  payment: HostelPaymentTransaction;
  onClose: () => void;
}

export const HostelReceiptModal: React.FC<HostelReceiptModalProps> = ({
  settings,
  payment,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto print:bg-white print:p-0">
      <div className="w-full max-w-xl rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden print:shadow-none">
        <div className="flex items-center justify-between gap-3 px-4 py-3 bg-[#0b245b] text-white print:hidden">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#e5a91f]" />
            <span className="text-sm font-bold">Official Hostel Fee Receipt</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#e5a91f] text-[#0b245b] font-bold text-xs px-3 py-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Receipt
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-6">
          <div className="rounded-xl border-2 border-[#0b245b] p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-200">
              <img
                src={SCHOOL_EMBLEM_URL}
                alt="School Logo"
                className="w-12 h-12 rounded-xl object-contain border border-slate-200 bg-white p-1 shrink-0"
              />
              <div>
                <h2 className="text-base sm:text-lg font-black text-[#0b245b]">
                  {settings.schoolName || 'S.V.N. Gurukulam Residential School'}
                </h2>
                <p className="text-[11px] font-bold text-amber-700 uppercase tracking-wider">
                  Hostel Fee Payment Receipt
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Receipt No</span>
                <span className="font-mono font-black text-[#0b245b]">{payment.receiptNo}</span>
              </div>
              <div className="text-right">
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Date</span>
                <span className="font-bold text-slate-800">{fmtFeePortalDate(payment.paymentDate)}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Student</span>
                <span className="font-black text-slate-900">{payment.studentName}</span>
                <span className="block text-[11px] text-slate-500">
                  {payment.className} · Adm: {payment.admissionNo || '—'} · Room {payment.roomNo || '—'}
                </span>
              </div>
              <div className="text-right">
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Method &amp; Ref</span>
                <span className="font-bold text-slate-800">{payment.method}</span>
                {payment.transactionRef && (
                  <span className="block font-mono text-[10px] text-slate-500">{payment.transactionRef}</span>
                )}
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5 text-xs tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-600">Previous Outstanding</span>
                <span className="font-bold">{fmtInr(payment.previousOutstanding)}</span>
              </div>
              <div className="flex justify-between text-emerald-700 font-black text-sm">
                <span>Amount Received</span>
                <span>{fmtInr(payment.amount)}</span>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-slate-200 text-rose-700 font-bold">
                <span>Remaining Balance After</span>
                <span>{fmtInr(payment.remainingBalance)}</span>
              </div>
            </div>

            {payment.allocations && payment.allocations.length > 0 && (
              <div className="text-[11px] text-slate-600">
                <span className="font-bold text-slate-700">Allocated Periods:</span>{' '}
                {payment.allocations.map((a) => `${a.monthLabel} (${fmtInr(a.amountAllocated)})`).join(', ')}
              </div>
            )}

            <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100">
              <span>Collected by: <strong className="text-slate-700">{payment.receivedBy || 'Admin'}</strong></span>
              <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                <Clock className="w-3 h-3" />
                Verified Receipt
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
