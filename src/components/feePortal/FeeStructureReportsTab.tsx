import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Printer,
  Save,
  TrendingUp,
} from 'lucide-react';
import type {
  ClassFeeConfig,
  FeePaymentMode,
  SchoolClass,
  SchoolSettings,
} from '../../types/school';
import { saveClassFeesApi } from '../../services/apiClient';
import {
  downloadFeeCollectionReportPdf,
  exportFeeCsv,
  fmtInr,
  normalizeClassKey,
  roundMoney,
  type ComputedStudentFeeRow,
} from './feePortalPdf';

interface FeeStructureReportsTabProps {
  settings: SchoolSettings;
  logoUrl?: string;
  classes: SchoolClass[];
  classFees: ClassFeeConfig[];
  rows: ComputedStudentFeeRow[];
  onRefreshData: () => Promise<void>;
  onToast: (kind: 'success' | 'error', message: string) => void;
}

interface DraftClassFee {
  className: string;
  monthlyFee: string;
  quarterlyFee: string;
  annualFee: string;
  totalFee: string;
  notes: string;
}

const PAYMENT_MODES: FeePaymentMode[] = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Other'];

export const FeeStructureReportsTab: React.FC<FeeStructureReportsTabProps> = ({
  settings,
  logoUrl,
  classes,
  classFees,
  rows,
  onRefreshData,
  onToast,
}) => {
  const classNames = useMemo(() => {
    const seen = new Map<string, string>();
    classes.forEach((c) => {
      if (c.name) seen.set(normalizeClassKey(c.name), c.name);
    });
    classFees.forEach((c) => {
      if (c.className && !seen.has(normalizeClassKey(c.className))) {
        seen.set(normalizeClassKey(c.className), c.className);
      }
    });
    rows.forEach((r) => {
      if (r.className && !seen.has(normalizeClassKey(r.className))) {
        seen.set(normalizeClassKey(r.className), r.className);
      }
    });
    return Array.from(seen.values()).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true })
    );
  }, [classes, classFees, rows]);

  const initialDrafts = useMemo(() => {
    const map = new Map<string, ClassFeeConfig>();
    classFees.forEach((c) => map.set(normalizeClassKey(c.className), c));
    const obj: Record<string, DraftClassFee> = {};
    classNames.forEach((name) => {
      const existing = map.get(normalizeClassKey(name));
      const m = Number(existing?.monthlyFee ?? 0);
      const q = existing?.quarterlyFee !== undefined ? Number(existing.quarterlyFee) : roundMoney(m * 3);
      const a = Number(existing?.annualFee ?? 0);
      const t = Number(existing?.totalFee ?? roundMoney(m * 12 + a));
      obj[name] = {
        className: name,
        monthlyFee: String(m),
        quarterlyFee: String(q),
        annualFee: String(a),
        totalFee: String(t),
        notes: existing?.notes || '',
      };
    });
    return obj;
  }, [classNames, classFees]);

  const [drafts, setDrafts] = useState<Record<string, DraftClassFee>>(initialDrafts);
  const [savingFees, setSavingFees] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [reportClassFilter, setReportClassFilter] = useState<string>('ALL');

  const getDraft = (name: string): DraftClassFee =>
    drafts[name] ||
    initialDrafts[name] || {
      className: name,
      monthlyFee: '0',
      quarterlyFee: '0',
      annualFee: '0',
      totalFee: '0',
      notes: '',
    };

  const updateDraft = (name: string, field: keyof DraftClassFee, value: string) => {
    setDirty(true);
    setDrafts((prev) => {
      const current = prev[name] || getDraft(name);
      const next: DraftClassFee = { ...current, [field]: value };
      if (field === 'monthlyFee') {
        const m = Math.max(0, Number(value) || 0);
        const a = Math.max(0, Number(next.annualFee) || 0);
        next.quarterlyFee = String(roundMoney(m * 3));
        next.totalFee = String(roundMoney(m * 12 + a));
      } else if (field === 'quarterlyFee') {
        const q = Math.max(0, Number(value) || 0);
        const m = roundMoney(q / 3);
        const a = Math.max(0, Number(next.annualFee) || 0);
        next.monthlyFee = String(m);
        next.totalFee = String(roundMoney(q * 4 + a));
      } else if (field === 'annualFee') {
        const m = Math.max(0, Number(next.monthlyFee) || 0);
        const a = Math.max(0, Number(value) || 0);
        next.totalFee = String(roundMoney(m * 12 + a));
      }
      return { ...prev, [name]: next };
    });
  };

  const handleSaveClassFees = async () => {
    if (classNames.length === 0) {
      onToast('error', 'No classes found to configure.');
      return;
    }
    setSavingFees(true);
    try {
      const items = classNames.map((name) => {
        const d = getDraft(name);
        const monthlyFee = roundMoney(Math.max(0, Number(d.monthlyFee) || 0));
        const annualFee = roundMoney(Math.max(0, Number(d.annualFee) || 0));
        const totalFee = roundMoney(Math.max(0, Number(d.totalFee) || monthlyFee * 12 + annualFee));
        return {
          className: name,
          monthlyFee,
          annualFee,
          totalFee,
          notes: d.notes.trim(),
        };
      });
      await saveClassFeesApi(items);
      await onRefreshData();
      setDirty(false);
      onToast('success', `Saved fee structure for ${items.length} classes.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save class fees.');
    } finally {
      setSavingFees(false);
    }
  };

  const filteredReportRows = useMemo(() => {
    if (reportClassFilter === 'ALL') return rows;
    return rows.filter(
      (r) => normalizeClassKey(r.className) === normalizeClassKey(reportClassFilter)
    );
  }, [rows, reportClassFilter]);

  const reportTotals = useMemo(() => {
    let totalFees = 0;
    let totalPaid = 0;
    let totalPending = 0;
    let totalDiscount = 0;
    let paidCount = 0;
    let partialCount = 0;
    let pendingCount = 0;
    for (const r of filteredReportRows) {
      totalFees += r.totalFee;
      totalPaid += r.paidFee;
      totalPending += r.remainingFee;
      totalDiscount += r.discount;
      if (r.status === 'Paid') paidCount += 1;
      else if (r.status === 'Partial Paid') partialCount += 1;
      else pendingCount += 1;
    }
    return {
      totalFees: roundMoney(totalFees),
      totalPaid: roundMoney(totalPaid),
      totalPending: roundMoney(totalPending),
      totalDiscount: roundMoney(totalDiscount),
      paidCount,
      partialCount,
      pendingCount,
    };
  }, [filteredReportRows]);

  const classBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { className: string; students: number; total: number; paid: number; pending: number }
    >();
    for (const r of rows) {
      const key = normalizeClassKey(r.className);
      const entry = map.get(key) || {
        className: r.className,
        students: 0,
        total: 0,
        paid: 0,
        pending: 0,
      };
      entry.students += 1;
      entry.total = roundMoney(entry.total + r.totalFee);
      entry.paid = roundMoney(entry.paid + r.paidFee);
      entry.pending = roundMoney(entry.pending + r.remainingFee);
      map.set(key, entry);
    }
    return Array.from(map.values()).sort((a, b) =>
      a.className.localeCompare(b.className, undefined, { numeric: true })
    );
  }, [rows]);

  const modeBreakdown = useMemo(() => {
    const map = new Map<FeePaymentMode, { mode: FeePaymentMode; count: number; amount: number }>();
    PAYMENT_MODES.forEach((m) => map.set(m, { mode: m, count: 0, amount: 0 }));
    for (const r of filteredReportRows) {
      for (const p of r.payments) {
        const entry = map.get(p.mode) || { mode: 'Other', count: 0, amount: 0 };
        entry.count += 1;
        entry.amount = roundMoney(entry.amount + (Number(p.amount) || 0));
        map.set(entry.mode, entry);
      }
    }
    return Array.from(map.values());
  }, [filteredReportRows]);

  const handleExportCsv = () => {
    exportFeeCsv(
      `fee_collection_report_${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Admission No',
        'Student Name',
        'Class',
        'Roll No',
        'Base Fee',
        'Discount',
        'Net Total Fees',
        'Paid Fees',
        'Remaining Fees',
        'Status',
      ],
      filteredReportRows.map((r) => [
        r.student.admissionNo || '',
        r.student.name,
        r.className,
        r.student.rollNo || '',
        r.baseTotalFee,
        r.discount,
        r.totalFee,
        r.paidFee,
        r.remainingFee,
        r.status,
      ])
    );
    onToast('success', 'Fee collection CSV exported.');
  };

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      await downloadFeeCollectionReportPdf({
        settings,
        logoUrl,
        title: 'School Fee Collection Report',
        filterLabel: reportClassFilter === 'ALL' ? 'All Classes' : `Class ${reportClassFilter}`,
        rows: filteredReportRows,
      });
      onToast('success', 'Fee collection PDF downloaded.');
    } catch {
      onToast('error', 'Failed to generate PDF report.');
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Class Fee Structure Editor */}
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-[#0b245b]">
              Monthly, Quarterly &amp; Annual Fee Structure
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Set standard class fees. Editing Quarterly automatically adjusts Monthly (÷3) and Total Yearly Fee.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSaveClassFees}
            disabled={savingFees || classNames.length === 0}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0b245b] hover:bg-[#103075] text-white text-xs font-bold px-4 py-2.5 transition disabled:opacity-60 cursor-pointer shrink-0"
          >
            {savingFees ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {savingFees ? 'Saving...' : dirty ? 'Save Changes' : 'Save Fee Structure'}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <th className="px-4 py-3">Class</th>
                <th className="px-3 py-3">Monthly (₹)</th>
                <th className="px-3 py-3">Quarterly (3 Mo) (₹)</th>
                <th className="px-3 py-3">Annual / One-time (₹)</th>
                <th className="px-3 py-3">Total Yearly Fee (₹)</th>
                <th className="px-4 py-3">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {classNames.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">
                    No classes found yet. Add classes in the School Portal to configure fees.
                  </td>
                </tr>
              ) : (
                classNames.map((name) => {
                  const d = getDraft(name);
                  return (
                    <tr key={name} className="hover:bg-slate-50/70 transition">
                      <td className="px-4 py-2.5 font-bold text-[#0b245b] whitespace-nowrap">
                        {name}
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={d.monthlyFee}
                          onChange={(e) => updateDraft(name, 'monthlyFee', e.target.value)}
                          className="w-28 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#0b245b]/25 focus:border-[#0b245b]"
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={d.quarterlyFee}
                          onChange={(e) => updateDraft(name, 'quarterlyFee', e.target.value)}
                          className="w-28 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#0b245b]/25 focus:border-[#0b245b]"
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={d.annualFee}
                          onChange={(e) => updateDraft(name, 'annualFee', e.target.value)}
                          className="w-28 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#0b245b]/25 focus:border-[#0b245b]"
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={d.totalFee}
                          onChange={(e) => updateDraft(name, 'totalFee', e.target.value)}
                          className="w-32 rounded-lg border border-emerald-200 bg-emerald-50/50 px-2.5 py-1.5 text-sm font-bold text-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-400/40"
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <input
                          type="text"
                          maxLength={120}
                          placeholder="Optional note"
                          value={d.notes}
                          onChange={(e) => updateDraft(name, 'notes', e.target.value)}
                          className="w-40 sm:w-48 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#0b245b]/25"
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Fee Collection Reports */}
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-xs p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0b245b] flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
              Fee Collection Reports
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Live summary of total fees, verified collections, discounts, and pending dues.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={reportClassFilter}
              onChange={(e) => setReportClassFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0b245b]/25"
            >
              <option value="ALL">All Classes</option>
              {classNames.map((cn) => (
                <option key={cn} value={cn}>
                  {cn}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={exportingPdf}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b245b] hover:bg-[#103075] text-white text-xs font-bold px-3.5 py-2 transition disabled:opacity-60 cursor-pointer"
            >
              {exportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              Export PDF
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-3.5 py-2 transition cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold px-3.5 py-2 transition cursor-pointer print:hidden"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Fees</p>
            <p className="text-lg font-extrabold text-[#0b245b] mt-1">{fmtInr(reportTotals.totalFees)}</p>
            <p className="text-[11px] text-slate-500 mt-0.5">{filteredReportRows.length} students</p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Collected</p>
            <p className="text-lg font-extrabold text-emerald-700 mt-1">{fmtInr(reportTotals.totalPaid)}</p>
            <p className="text-[11px] text-emerald-700/80 mt-0.5 inline-flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" /> {reportTotals.paidCount} fully paid
            </p>
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700">Pending Dues</p>
            <p className="text-lg font-extrabold text-rose-700 mt-1">{fmtInr(reportTotals.totalPending)}</p>
            <p className="text-[11px] text-rose-700/80 mt-0.5">
              {reportTotals.partialCount} partial · {reportTotals.pendingCount} pending
            </p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">Discounts Given</p>
            <p className="text-lg font-extrabold text-amber-900 mt-1">{fmtInr(reportTotals.totalDiscount)}</p>
            <p className="text-[11px] text-amber-800/80 mt-0.5">
              {reportTotals.totalFees > 0
                ? `${Math.round((reportTotals.totalPaid / reportTotals.totalFees) * 100)}% collected`
                : 'No fees billed yet'}
            </p>
          </div>
        </div>

        {/* Breakdowns */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
              Class-Wise Collection Breakdown
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-[10px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100">
                    <th className="px-4 py-2">Class</th>
                    <th className="px-3 py-2">Students</th>
                    <th className="px-3 py-2 text-right">Total</th>
                    <th className="px-3 py-2 text-right">Collected</th>
                    <th className="px-4 py-2 text-right">Pending</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {classBreakdown.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                        No student fee records yet.
                      </td>
                    </tr>
                  ) : (
                    classBreakdown.map((c) => (
                      <tr key={c.className} className="hover:bg-slate-50">
                        <td className="px-4 py-2 font-bold text-[#0b245b]">{c.className}</td>
                        <td className="px-3 py-2 text-slate-600">{c.students}</td>
                        <td className="px-3 py-2 text-right font-medium text-slate-700">{fmtInr(c.total)}</td>
                        <td className="px-3 py-2 text-right font-bold text-emerald-700">{fmtInr(c.paid)}</td>
                        <td className="px-4 py-2 text-right font-bold text-rose-700">{fmtInr(c.pending)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
              Collection by Payment Method
            </div>
            <div className="divide-y divide-slate-100">
              {modeBreakdown.map((m) => (
                <div key={m.mode} className="flex items-center justify-between px-4 py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-slate-800">{m.mode}</p>
                    <p className="text-[10px] text-slate-400">{m.count} transactions</p>
                  </div>
                  <p className="font-bold text-[#0b245b]">{fmtInr(m.amount)}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
