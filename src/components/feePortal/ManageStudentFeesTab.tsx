import React, { useMemo, useState } from 'react';
import { Edit3, Loader2, Save, Search, X } from 'lucide-react';
import { updateStudentFeePlanApi } from '../../services/apiClient';
import {
  feeStatusBadgeClass,
  fmtInr,
  roundMoney,
  type ComputedStudentFeeRow,
} from './feePortalPdf';

interface ManageStudentFeesTabProps {
  rows: ComputedStudentFeeRow[];
  onRefreshData: () => Promise<void>;
  onToast: (kind: 'success' | 'error', message: string) => void;
  onOpenStudentsManager?: () => void;
}

export const ManageStudentFeesTab: React.FC<ManageStudentFeesTabProps> = ({
  rows,
  onRefreshData,
  onToast,
  onOpenStudentsManager,
}) => {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [editingRow, setEditingRow] = useState<ComputedStudentFeeRow | null>(null);
  const [customTotalInput, setCustomTotalInput] = useState('');
  const [discountInput, setDiscountInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [saving, setSaving] = useState(false);

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => set.add(r.className));
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (classFilter !== 'ALL' && r.className !== classFilter) return false;
      if (!q) return true;
      return (
        r.student.name.toLowerCase().includes(q) ||
        (r.student.admissionNo || '').toLowerCase().includes(q) ||
        (r.student.rollNo || '').toLowerCase().includes(q) ||
        r.className.toLowerCase().includes(q)
      );
    });
  }, [rows, search, classFilter]);

  const openEditor = (row: ComputedStudentFeeRow) => {
    setEditingRow(row);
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
      await updateStudentFeePlanApi(editingRow.student.id, {
        customTotalFee,
        discount,
        note: noteInput.trim(),
      });
      await onRefreshData();
      onToast('success', `Updated fee plan for ${editingRow.student.name}.`);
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
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block rounded-2xl bg-white border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <th className="px-4 py-3">Student</th>
                <th className="px-3 py-3">Class / Roll</th>
                <th className="px-3 py-3 text-right">Base Fee</th>
                <th className="px-3 py-3 text-right">Discount</th>
                <th className="px-3 py-3 text-right">Net Total</th>
                <th className="px-3 py-3 text-right">Paid</th>
                <th className="px-3 py-3 text-right">Remaining</th>
                <th className="px-3 py-3 text-center">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-400 text-sm">
                    No matching students found.
                  </td>
                </tr>
              ) : (
                filtered.map((r) => (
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
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-2.5">
        {filtered.map((r) => (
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
            <button
              type="button"
              onClick={() => openEditor(r)}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 py-2 text-xs font-bold text-[#0b245b] cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit Fee Plan
            </button>
          </div>
        ))}
      </div>

      {/* Edit Student Fee Plan Modal */}
      {editingRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSavePlan}
            className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#0b245b] text-white">
              <div>
                <h3 className="font-bold text-sm">Edit Student Fee Plan</h3>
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

            <div className="p-5 space-y-4">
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
