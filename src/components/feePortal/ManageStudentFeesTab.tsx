import React, { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Edit3,
  FileSpreadsheet,
  Loader2,
  MessageCircle,
  Save,
  Search,
  X,
} from 'lucide-react';
import { updateStudentFeePlanApi } from '../../services/apiClient';
import { saveStudentMonthlyFeeOverrideApi } from '../../services/erpApiClient';
import type { SchoolFeeModuleData } from '../../types/schoolFee';
import { buildWhatsAppUrl } from '../../utils/smsUiHelpers';
import { exportFeeCollectionClassWiseExcel } from '../../utils/classWiseExport';
import {
  feeStatusBadgeClass,
  fmtInr,
  roundMoney,
  type ComputedStudentFeeRow,
} from './feePortalPdf';

interface ManageStudentFeesTabProps {
  rows: ComputedStudentFeeRow[];
  schoolFeeData?: SchoolFeeModuleData;
  schoolName?: string;
  onRefreshData: () => Promise<void>;
  onToast: (kind: 'success' | 'error', message: string) => void;
  onOpenStudentsManager?: () => void;
}

const REMINDER_DAYS = Array.from({ length: 28 }, (_, i) => i + 1);

export const ManageStudentFeesTab: React.FC<ManageStudentFeesTabProps> = ({
  rows,
  schoolFeeData,
  schoolName = 'S.V.N. Gurukulam Residential School',
  onRefreshData,
  onToast,
  onOpenStudentsManager,
}) => {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [editingRow, setEditingRow] = useState<ComputedStudentFeeRow | null>(null);
  const [customMonthlyInput, setCustomMonthlyInput] = useState('');
  const [reminderEnabledInput, setReminderEnabledInput] = useState(true);
  const [reminderDayInput, setReminderDayInput] = useState<string>('');
  const [customTotalInput, setCustomTotalInput] = useState('');
  const [discountInput, setDiscountInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [saving, setSaving] = useState(false);

  const monthlyOverrides = schoolFeeData?.settings?.studentMonthlyOverrides || {};
  const reminderSettings = schoolFeeData?.settings?.studentReminderSettings || {};
  const globalReminderDay = schoolFeeData?.settings?.globalMonthlyReminderDay ?? null;

  const getStudentMonthlyMeta = (r: ComputedStudentFeeRow) => {
    const ov = monthlyOverrides[r.student.id];
    const hasCustomMonthly = ov !== undefined && Number.isFinite(Number(ov));
    const effectiveMonthly = hasCustomMonthly ? roundMoney(Math.max(0, Number(ov))) : r.monthlyFee;
    const remCfg = reminderSettings[r.student.id];
    const reminderEnabled = remCfg ? remCfg.enabled !== false : true;
    const reminderDay =
      remCfg?.dayOfMonth && remCfg.dayOfMonth >= 1 && remCfg.dayOfMonth <= 28
        ? remCfg.dayOfMonth
        : null;
    const effectiveDay = reminderDay ?? globalReminderDay;
    return { hasCustomMonthly, effectiveMonthly, reminderEnabled, reminderDay, effectiveDay };
  };

  const buildParentReminderUrl = (r: ComputedStudentFeeRow) => {
    const phone = (r.student.phone || '').trim();
    if (!phone) return '';
    const meta = getStudentMonthlyMeta(r);
    const parentName = r.student.fatherName || r.student.motherName || 'Parent';
    const amt = r.remainingFee > 0 ? r.remainingFee : meta.effectiveMonthly;
    const msg = `Namaste ${parentName}, ${r.student.name} (${r.className}) ki monthly school fee ${fmtInr(meta.effectiveMonthly)} set hai.${amt > 0 ? ` Pending/Due amount: ${fmtInr(amt)}.` : ''} Kripya samay par jama kar dein. - ${schoolName}`;
    return buildWhatsAppUrl(phone, msg);
  };

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => set.add(r.className));
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [rows]);

  const classCounts = useMemo(() => {
    const map = new Map<string, number>();
    rows.forEach((r) => map.set(r.className, (map.get(r.className) ?? 0) + 1));
    return map;
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (classFilter !== 'ALL' && r.className !== classFilter) return false;
        if (!q) return true;
        return (
          r.student.name.toLowerCase().includes(q) ||
          (r.student.admissionNo || '').toLowerCase().includes(q) ||
          (r.student.rollNo || '').toLowerCase().includes(q) ||
          r.className.toLowerCase().includes(q)
        );
      })
      .sort(
        (a, b) =>
          a.className.localeCompare(b.className, undefined, { numeric: true }) ||
          (a.student.rollNo || '').localeCompare(b.student.rollNo || '', undefined, { numeric: true }) ||
          a.student.name.localeCompare(b.student.name)
      );
  }, [rows, search, classFilter]);

  const groupedFiltered = useMemo(() => {
    const map = new Map<string, ComputedStudentFeeRow[]>();
    for (const r of filtered) {
      const arr = map.get(r.className) ?? [];
      arr.push(r);
      map.set(r.className, arr);
    }
    return Array.from(map.entries()).sort(([a], [b]) =>
      a.localeCompare(b, undefined, { numeric: true })
    );
  }, [filtered]);

  const handleExportExcel = () => {
    if (filtered.length === 0) {
      onToast('error', 'No students available to export.');
      return;
    }
    try {
      const res = exportFeeCollectionClassWiseExcel({
        rows: filtered.map((r) => {
          const meta = getStudentMonthlyMeta(r);
          return {
            admissionNo: r.student.admissionNo || '',
            admissionDate: r.student.admissionDate || '',
            rollNo: r.student.rollNo || '',
            studentName: r.student.name,
            className: r.className,
            fatherName: r.student.fatherName || '',
            phone: r.student.phone || '',
            monthlyFee: meta.effectiveMonthly,
            baseTotalFee: r.baseTotalFee,
            discount: r.discount,
            totalFee: r.totalFee,
            paidFee: r.paidFee,
            remainingFee: r.remainingFee,
            status: r.status,
          };
        }),
        schoolName,
        scopeLabel: classFilter === 'ALL' ? 'All Classes' : classFilter,
      });
      onToast(
        'success',
        `Class-Wise Excel downloaded (${res.totalStudents} students · ${res.classCount} class${res.classCount === 1 ? '' : 'es'}).`
      );
    } catch {
      onToast('error', 'Failed to download Excel file.');
    }
  };

  const openEditor = (row: ComputedStudentFeeRow) => {
    const meta = getStudentMonthlyMeta(row);
    setEditingRow(row);
    setCustomMonthlyInput(meta.hasCustomMonthly ? String(meta.effectiveMonthly) : '');
    setReminderEnabledInput(meta.reminderEnabled);
    setReminderDayInput(meta.reminderDay ? String(meta.reminderDay) : '');
    setCustomTotalInput(
      row.planRecord?.customTotalFee !== null && row.planRecord?.customTotalFee !== undefined
        ? String(row.planRecord.customTotalFee)
        : ''
    );
    setDiscountInput(String(row.discount || 0));
    setNoteInput(row.planRecord?.note || '');
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRow) return;
    setSaving(true);
    try {
      const customTotalFee =
        customTotalInput.trim() === ''
          ? null
          : roundMoney(Math.max(0, Number(customTotalInput) || 0));
      const discount = roundMoney(Math.max(0, Number(discountInput) || 0));
      const customMonthlyFee =
        customMonthlyInput.trim() === ''
          ? null
          : roundMoney(Math.max(0, Number(customMonthlyInput) || 0));
      const parsedDay =
        reminderDayInput.trim() === '' ? null : Math.max(1, Math.min(28, Math.round(Number(reminderDayInput) || 0)));

      await Promise.all([
        updateStudentFeePlanApi(editingRow.student.id, {
          customTotalFee,
          discount,
          note: noteInput.trim(),
        }),
        saveStudentMonthlyFeeOverrideApi(editingRow.student.id, customMonthlyFee, {
          enabled: reminderEnabledInput,
          dayOfMonth: parsedDay,
        }),
      ]);
      await onRefreshData();
      onToast(
        'success',
        `Saved fee & monthly reminder for ${editingRow.student.name}${
          customMonthlyFee !== null ? ` (₹${customMonthlyFee}/month)` : ''
        }.`
      );
      setEditingRow(null);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update student fee plan.');
    } finally {
      setSaving(false);
    }
  };

  const previewBase = useMemo(() => {
    if (!editingRow) return 0;
    if (customTotalInput.trim() !== '') {
      return roundMoney(Math.max(0, Number(customTotalInput) || 0));
    }
    return roundMoney(Math.max(0, Number(editingRow.classConfig?.totalFee ?? 0)));
  }, [editingRow, customTotalInput]);
  const previewDiscount = roundMoney(Math.max(0, Number(discountInput) || 0));
  const previewNet = roundMoney(Math.max(0, previewBase - previewDiscount));
  const previewRemaining = editingRow
    ? roundMoney(Math.max(0, previewNet - editingRow.paidFee))
    : 0;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-xs p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0b245b]">Manage Student Fee Records</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Set custom annual fees, scholarships/discounts, or billing notes for individual students.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold px-3.5 py-2 transition cursor-pointer disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {classFilter === 'ALL' ? 'Class-Wise Excel' : `Excel (${classFilter})`}
            </button>
            {onOpenStudentsManager && (
              <button
                type="button"
                onClick={onOpenStudentsManager}
                className="rounded-xl border border-[#0b245b]/20 bg-blue-50/70 hover:bg-blue-100 text-[#0b245b] text-xs font-bold px-3.5 py-2 transition cursor-pointer shrink-0"
              >
                Add / Edit Students
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search student by name, admission no, or roll no..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0b245b]/25 focus:border-[#0b245b]"
            />
          </div>
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#0b245b]/25"
          >
            <option value="ALL">All Classes</option>
            {classOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {classOptions.length > 0 && (
          <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setClassFilter('ALL')}
              className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-extrabold border transition cursor-pointer ${
                classFilter === 'ALL'
                  ? 'bg-[#0b245b] text-white border-[#0b245b]'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#0b245b]'
              }`}
            >
              All Classes ({rows.length})
            </button>
            {classOptions.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setClassFilter(c)}
                className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-extrabold border transition cursor-pointer ${
                  classFilter === c
                    ? 'bg-[#e5a91f] text-[#0b245b] border-[#d89d18]'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-[#0b245b]'
                }`}
              >
                {c} ({classCounts.get(c) ?? 0})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block rounded-2xl bg-white border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <th className="px-4 py-3">Student</th>
                <th className="px-3 py-3">Class / Roll</th>
                <th className="px-3 py-3 text-right">Monthly Fee</th>
                <th className="px-3 py-3 text-right">Base Fee</th>
                <th className="px-3 py-3 text-right">Discount</th>
                <th className="px-3 py-3 text-right">Net Total</th>
                <th className="px-3 py-3 text-right">Paid</th>
                <th className="px-3 py-3 text-right">Remaining</th>
                <th className="px-3 py-3 text-center">Reminder</th>
                <th className="px-3 py-3 text-center">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-10 text-center text-slate-400 text-sm">
                    No matching students found.
                  </td>
                </tr>
              ) : (
                groupedFiltered.map(([clsName, clsRows]) => {
                  const clsRem = clsRows.reduce((s, r) => s + r.remainingFee, 0);
                  return (
                    <React.Fragment key={clsName}>
                      <tr className="bg-blue-50/80 border-y border-blue-200/80">
                        <td colSpan={11} className="px-4 py-1.5">
                          <div className="flex items-center justify-between text-xs font-black text-[#0b245b]">
                            <span>
                              Class: {clsName} ({clsRows.length} student{clsRows.length === 1 ? '' : 's'})
                            </span>
                            <span className={clsRem > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                              Class Pending: {fmtInr(clsRem)}
                            </span>
                          </div>
                        </td>
                      </tr>
                      {clsRows.map((r) => {
                  const meta = getStudentMonthlyMeta(r);
                  const waUrl = buildParentReminderUrl(r);
                  return (
                    <tr key={r.student.id} className="hover:bg-slate-50/70 transition">
                      <td className="px-4 py-3">
                        <p className="font-bold text-[#0b245b]">{r.student.name}</p>
                        <p className="text-[11px] font-mono text-slate-500">
                          {r.student.admissionNo || 'No Adm No'}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-700">
                        <span className="font-semibold">{r.className}</span>
                        <span className="block text-slate-400">Roll: {r.student.rollNo || '—'}</span>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <span className="font-extrabold text-[#0b245b] tabular-nums">
                          {fmtInr(meta.effectiveMonthly)}
                        </span>
                        <span className={`block text-[10px] font-semibold ${meta.hasCustomMonthly ? 'text-blue-600' : 'text-slate-400'}`}>
                          {meta.hasCustomMonthly ? 'Custom / mo' : 'Class / mo'}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right text-slate-700">
                        {fmtInr(r.baseTotalFee)}
                        {r.planRecord?.customTotalFee !== null &&
                          r.planRecord?.customTotalFee !== undefined && (
                            <span className="block text-[10px] font-semibold text-blue-600">
                              Custom
                            </span>
                          )}
                      </td>
                      <td className="px-3 py-3 text-right text-amber-700 font-medium">
                        {r.discount > 0 ? `-${fmtInr(r.discount)}` : '₹0'}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-slate-900">
                        {fmtInr(r.totalFee)}
                      </td>
                      <td className="px-3 py-3 text-right font-semibold text-emerald-700">
                        {fmtInr(r.paidFee)}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-rose-700">
                        {fmtInr(r.remainingFee)}
                      </td>
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <div className="inline-flex flex-col items-center gap-1">
                          <span
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold border ${
                              meta.reminderEnabled
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-100 text-slate-500 border-slate-200'
                            }`}
                          >
                            {meta.reminderEnabled ? <Bell className="w-2.5 h-2.5" /> : <BellOff className="w-2.5 h-2.5" />}
                            {meta.reminderEnabled
                              ? meta.effectiveDay
                                ? `Day ${meta.effectiveDay}/mo`
                                : 'ON/mo'
                              : 'OFF'}
                          </span>
                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Send fee reminder on WhatsApp"
                              className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 hover:underline"
                            >
                              <MessageCircle className="w-2.5 h-2.5" />
                              WhatsApp
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span
                          className={`inline-block rounded-lg px-2 py-0.5 text-[11px] font-bold ${feeStatusBadgeClass(
                            r.status
                          )}`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openEditor(r)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 hover:border-[#0b245b] hover:bg-[#0b245b] hover:text-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit Plan
                        </button>
                      </td>
                    </tr>
                  );
                })}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Cards (Class-Wise) */}
      <div className="md:hidden space-y-4">
        {groupedFiltered.map(([clsName, clsRows]) => {
          const clsRem = clsRows.reduce((s, r) => s + r.remainingFee, 0);
          return (
            <div key={clsName} className="space-y-2.5">
              <div className="px-3 py-2 rounded-xl bg-[#0b245b] text-white flex items-center justify-between text-xs font-black">
                <span>
                  {clsName} ({clsRows.length})
                </span>
                <span className="text-[#fff1b8]">Pending: {fmtInr(clsRem)}</span>
              </div>
              {clsRows.map((r) => {
                const meta = getStudentMonthlyMeta(r);
                const waUrl = buildParentReminderUrl(r);
                return (
            <div
              key={r.student.id}
              className="rounded-xl bg-white border border-slate-200 p-3.5 shadow-2xs space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-[#0b245b] text-sm">{r.student.name}</p>
                  <p className="text-[11px] text-slate-500">
                    {r.className} · Roll {r.student.rollNo || '—'} · {r.student.admissionNo || 'No Adm'}
                  </p>
                </div>
                <span
                  className={`rounded-lg px-2 py-0.5 text-[10px] font-bold shrink-0 ${feeStatusBadgeClass(
                    r.status
                  )}`}
                >
                  {r.status}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] px-2.5 py-1.5 rounded-lg bg-blue-50/70 border border-blue-100">
                <span className="font-bold text-[#0b245b]">
                  Monthly: {fmtInr(meta.effectiveMonthly)}/mo{' '}
                  <span className="font-semibold text-slate-500">
                    ({meta.hasCustomMonthly ? 'Custom' : 'Class'})
                  </span>
                </span>
                <span
                  className={`inline-flex items-center gap-1 font-bold ${
                    meta.reminderEnabled ? 'text-emerald-700' : 'text-slate-500'
                  }`}
                >
                  {meta.reminderEnabled ? <Bell className="w-3 h-3" /> : <BellOff className="w-3 h-3" />}
                  {meta.reminderEnabled
                    ? meta.effectiveDay
                      ? `Day ${meta.effectiveDay}`
                      : 'Monthly ON'
                    : 'OFF'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center text-xs bg-slate-50 rounded-lg p-2">
                <div>
                  <p className="text-[10px] text-slate-400">Net Fee</p>
                  <p className="font-bold text-slate-900">{fmtInr(r.totalFee)}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Discount</p>
                  <p className="font-bold text-amber-700">{fmtInr(r.discount)}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Remaining</p>
                  <p className="font-bold text-rose-700">{fmtInr(r.remainingFee)}</p>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => openEditor(r)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 py-2 text-xs font-bold text-[#0b245b] cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit Fee / Reminder
                </button>
                {waUrl && (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 text-xs font-bold"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WA
                  </a>
                )}
              </div>
            </div>
          );
              })}
            </div>
          );
        })}
      </div>

      {/* Edit Student Fee Plan Modal */}
      {editingRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-3 sm:p-4">
          <form
            onSubmit={handleSavePlan}
            className="w-full max-w-md max-h-[90dvh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#0b245b] text-white shrink-0">
              <div>
                <h3 className="font-bold text-sm">Edit Student Fee &amp; Monthly Reminder</h3>
                <p className="text-[11px] text-blue-100">
                  {editingRow.student.name} ({editingRow.className})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              {/* Per-Student Monthly Fee (Set Once) + Every Month Parent Reminder */}
              <div className="rounded-xl bg-blue-50/70 border border-blue-200/80 p-3.5 space-y-3">
                <div>
                  <label className="block text-xs font-extrabold text-[#0b245b] mb-1">
                    Monthly Fee (₹ / month) — Ek baar set karein
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    placeholder={`Class default: ${editingRow.monthlyFee}`}
                    value={customMonthlyInput}
                    onChange={(e) => setCustomMonthlyInput(e.target.value)}
                    className="w-full rounded-xl border border-blue-200 bg-white px-3 py-2 text-sm font-bold text-[#0b245b] focus:outline-none focus:ring-2 focus:ring-[#0b245b]/25"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Blank chhodne par class default ({fmtInr(editingRow.monthlyFee)}/mo) lagega. Ek baar save karne par har mahine bill aur reminder me automatically use hoga.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-blue-200/60">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={reminderEnabledInput}
                      onChange={(e) => setReminderEnabledInput(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    Har mahine parent reminder bhejein
                  </label>
                  <select
                    value={reminderDayInput}
                    disabled={!reminderEnabledInput}
                    onChange={(e) => setReminderDayInput(e.target.value)}
                    className="rounded-lg border border-blue-200 bg-white px-2 py-1 text-xs font-bold text-[#0b245b] disabled:opacity-50"
                  >
                    <option value="">
                      {globalReminderDay ? `Default (Day ${globalReminderDay})` : 'Admission date'}
                    </option>
                    {REMINDER_DAYS.map((d) => (
                      <option key={d} value={d}>
                        Har mahine {d} tarikh
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Custom Total Fee (₹) — leave blank to use class default ({fmtInr(editingRow.classConfig?.totalFee ?? 0)})
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  placeholder={String(editingRow.classConfig?.totalFee ?? 0)}
                  value={customTotalInput}
                  onChange={(e) => setCustomTotalInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#0b245b]/25 focus:border-[#0b245b]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Discount / Scholarship (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#0b245b]/25 focus:border-[#0b245b]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Note / Reason (Optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={200}
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="e.g. Sibling concession, scholarship approval..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0b245b]/25"
                />
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 grid grid-cols-3 gap-2 text-center text-xs">
                <div>
                  <p className="text-[10px] text-slate-500">New Net Total</p>
                  <p className="font-extrabold text-[#0b245b] mt-0.5">{fmtInr(previewNet)}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500">Already Paid</p>
                  <p className="font-extrabold text-emerald-700 mt-0.5">
                    {fmtInr(editingRow.paidFee)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500">Remaining</p>
                  <p className="font-extrabold text-rose-700 mt-0.5">{fmtInr(previewRemaining)}</p>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingRow(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b245b] hover:bg-[#103075] text-white px-4 py-2 text-xs font-bold disabled:opacity-60 cursor-pointer"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  Save Fee Plan
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
