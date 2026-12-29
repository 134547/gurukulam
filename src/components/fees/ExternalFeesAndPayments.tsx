import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  IndianRupee,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { FeePaymentMode, StudentRecord } from '../../types/school';
import { todayIsoDate } from '../../types/school';
import type {
  SchoolExternalFeeBill,
  SchoolFeeBillKind,
  SchoolFeeModuleData,
  SchoolFeePaymentRecord,
  SchoolPaymentStatus,
} from '../../types/schoolFee';
import { billStatusBadgeClass, downloadCsvFile, fmtFeeDate, fmtInr2 } from './schoolFeeUtils';

const PAYMENT_MODES: FeePaymentMode[] = ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Other'];

// =========================================================================
// 1. EXTERNAL FEES VIEW (Matches Screenshot 4)
// =========================================================================

interface ExternalFeesViewProps {
  students: StudentRecord[];
  schoolFees: SchoolFeeModuleData;
  initialStudentIdForNew?: string;
  onClearInitialNew?: () => void;
  onCreateExternalFee: (payload: {
    studentId: string;
    date: string;
    session: string;
    items: Array<{ name: string; amount: number; quantity?: number }>;
    notes?: string;
  }) => Promise<void>;
  onUpdateExternalFee: (
    id: string,
    payload: {
      date?: string;
      session?: string;
      items: Array<{ name: string; amount: number; quantity?: number }>;
      notes?: string;
    }
  ) => Promise<void>;
  onDeleteExternalFee: (id: string) => Promise<void>;
  onOpenPayBill: (kind: SchoolFeeBillKind, billId: string) => void;
  onOpenBillDetail: (kind: SchoolFeeBillKind, billId: string) => void;
}

interface DraftExtItem {
  name: string;
  amount: string;
  quantity: string;
}

export const ExternalFeesView: React.FC<ExternalFeesViewProps> = ({
  students,
  schoolFees,
  initialStudentIdForNew,
  onClearInitialNew,
  onCreateExternalFee,
  onUpdateExternalFee,
  onDeleteExternalFee,
  onOpenPayBill,
  onOpenBillDetail,
}) => {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(Boolean(initialStudentIdForNew));
  const [editingBill, setEditingBill] = useState<SchoolExternalFeeBill | null>(null);
  const [studentId, setStudentId] = useState(initialStudentIdForNew || students[0]?.id || '');
  const [studentSearch, setStudentSearch] = useState('');
  const [date, setDate] = useState(todayIsoDate());
  const [session, setSession] = useState(schoolFees.settings.defaultSession || '2026–27');
  const [items, setItems] = useState<DraftExtItem[]>([{ name: '', amount: '', quantity: '1' }]);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const openNewModal = (presetStudentId?: string) => {
    setEditingBill(null);
    setStudentId(presetStudentId || students[0]?.id || '');
    setStudentSearch('');
    setDate(todayIsoDate());
    setSession(schoolFees.settings.defaultSession || '2026–27');
    setItems([{ name: '', amount: '', quantity: '1' }]);
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (bill: SchoolExternalFeeBill) => {
    setEditingBill(bill);
    setStudentId(bill.studentId);
    setDate(bill.date);
    setSession(bill.session);
    setItems(
      bill.items.length > 0
        ? bill.items.map((it) => ({
            name: it.name,
            amount: String(it.amount),
            quantity: String(it.quantity || 1),
          }))
        : [{ name: bill.itemsSummary, amount: String(bill.totalAmount), quantity: '1' }]
    );
    setNotes(bill.notes || '');
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingBill(null);
    onClearInitialNew?.();
  };

  const filteredBills = useMemo(() => {
    const q = search.trim().toLowerCase();
    return schoolFees.externalBills.filter((b) => {
      if (!q) return true;
      return `${b.billNo} ${b.studentName} ${b.admissionNo} ${b.className} ${b.itemsSummary}`
        .toLowerCase()
        .includes(q);
    });
  }, [schoolFees.externalBills, search]);

  const kpi = useMemo(() => {
    const totalBilled = schoolFees.externalBills.reduce((s, b) => s + b.totalAmount, 0);
    const collected = schoolFees.externalBills.reduce((s, b) => s + b.paidAmount, 0);
    const balanceDue = schoolFees.externalBills.reduce((s, b) => s + b.balanceAmount, 0);
    return { totalBilled, collected, balanceDue };
  }, [schoolFees.externalBills]);

  const modalTotal = useMemo(
    () =>
      items.reduce(
        (sum, it) =>
          sum + Math.max(0, Number(it.amount) || 0) * Math.max(1, Math.round(Number(it.quantity) || 1)),
        0
      ),
    [items]
  );

  const modalStudentChoices = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return students.filter((s) =>
      !q ? true : `${s.name} ${s.admissionNo} ${s.rollNo} ${s.className}`.toLowerCase().includes(q)
    );
  }, [students, studentSearch]);

  const addPresetChip = (preset: { name: string; defaultAmount: number }) => {
    setItems((prev) => {
      if (prev.length === 1 && !prev[0].name.trim() && !prev[0].amount.trim()) {
        return [{ name: preset.name, amount: String(preset.defaultAmount), quantity: '1' }];
      }
      return [...prev, { name: preset.name, amount: String(preset.defaultAmount), quantity: '1' }];
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = items
      .map((it) => ({
        name: it.name.trim(),
        amount: Math.max(0, Number(it.amount) || 0),
        quantity: Math.max(1, Math.round(Number(it.quantity) || 1)),
      }))
      .filter((it) => it.name && it.amount > 0);
    if (cleaned.length === 0) return;

    setSaving(true);
    try {
      if (editingBill) {
        await onUpdateExternalFee(editingBill.id, { date, session, items: cleaned, notes });
      } else {
        await onCreateExternalFee({ studentId, date, session, items: cleaned, notes });
      }
      closeModal();
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    downloadCsvFile(
      `External_Fees_${todayIsoDate()}.csv`,
      ['Bill No', 'Date', 'Student', 'Admission No', 'Class', 'Items', 'Total', 'Paid', 'Balance', 'Status'],
      filteredBills.map((b) => [
        b.billNo,
        b.date,
        b.studentName,
        b.admissionNo,
        b.className,
        b.itemsSummary,
        b.totalAmount,
        b.paidAmount,
        b.balanceAmount,
        b.status,
      ])
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-black text-[#0b245b]">External Fees</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Extra charges like dress, books and stationery — billed separately from monthly fees
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#0b245b] text-xs font-bold text-slate-700 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / Save PDF
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#0b245b] text-xs font-bold text-slate-700 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download CSV
          </button>
          <button
            type="button"
            onClick={() => openNewModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New external fee
          </button>
        </div>
      </div>

      {/* 3 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Billed</div>
          <div className="mt-1.5 text-2xl font-black text-[#0b245b] tabular-nums">
            {fmtInr2(kpi.totalBilled)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Collected</div>
          <div className="mt-1.5 text-2xl font-black text-emerald-600 tabular-nums">
            {fmtInr2(kpi.collected)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Balance Due</div>
          <div className="mt-1.5 text-2xl font-black text-rose-600 tabular-nums">
            {fmtInr2(kpi.balanceDue)}
          </div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="relative max-w-sm">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search student, admission no, bill no..."
          className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm focus:outline-none focus:border-[#0b245b]"
        />
      </div>

      {/* External Fees Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                <th className="py-3 px-4">Bill No</th>
                <th className="py-3 px-3">Date</th>
                <th className="py-3 px-3">Student</th>
                <th className="py-3 px-3">Items</th>
                <th className="py-3 px-3 text-right">Total</th>
                <th className="py-3 px-3 text-right">Paid</th>
                <th className="py-3 px-3 text-right">Balance</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredBills.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    No external fee bills recorded yet. Click &ldquo;+ New external fee&rdquo; to add dress, books, exam fee, or stationery charges.
                  </td>
                </tr>
              ) : (
                filteredBills.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => onOpenBillDetail('external', b.id)}
                        className="font-bold text-[#0b245b] hover:underline cursor-pointer"
                      >
                        {b.billNo}
                      </button>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-slate-600">{fmtFeeDate(b.date)}</td>
                    <td className="py-3 px-3">
                      <div className="font-bold text-[#0f1b33] uppercase">{b.studentName}</div>
                      <div className="text-[11px] text-slate-500">
                        {b.admissionNo || '—'} · {b.className}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-700">{b.itemsSummary}</td>
                    <td className="py-3 px-3 text-right tabular-nums font-semibold">
                      {fmtInr2(b.totalAmount)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-emerald-700 font-semibold">
                      {fmtInr2(b.paidAmount)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-bold text-[#0f1b33]">
                      {fmtInr2(b.balanceAmount)}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold ${billStatusBadgeClass(
                          b.status
                        )}`}
                      >
                        {b.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {b.balanceAmount > 0 && (
                          <button
                            type="button"
                            onClick={() => onOpenPayBill('external', b.id)}
                            className="px-2.5 py-1 rounded-lg bg-[#0b245b] text-white text-[11px] font-bold cursor-pointer"
                          >
                            Pay
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(b)}
                          title="Edit external fee"
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 hover:text-[#0b245b] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {b.paidAmount === 0 && (
                          <button
                            type="button"
                            onClick={() => onDeleteExternalFee(b.id)}
                            title="Delete unpaid external fee"
                            className="p-1.5 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit External Fee Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="bg-white rounded-2xl max-w-xl w-full shadow-xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col"
          >
            <div className="px-5 py-4 bg-[#0b245b] text-white flex items-center justify-between">
              <div className="font-display font-black text-base">
                {editingBill ? `Edit External Fee (${editingBill.billNo})` : 'New External Fee Bill'}
              </div>
              <button type="button" onClick={closeModal} className="p-1 rounded-lg hover:bg-white/15 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {!editingBill && (
                <div className="space-y-2">
                  <label className="block font-bold text-slate-600">Select Student *</label>
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Quick filter student..."
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-200 text-xs"
                  />
                  <select
                    required
                    value={studentId}
                    onChange={(e) => setStudentId(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white font-semibold"
                  >
                    {modalStudentChoices.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} — {s.className} (Adm: {s.admissionNo || s.rollNo || '—'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Bill Date</label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Session</label>
                  <input
                    type="text"
                    value={session}
                    onChange={(e) => setSession(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200"
                  />
                </div>
              </div>

              {/* Quick Presets */}
              <div className="space-y-1.5">
                <div className="font-bold text-slate-600">Quick Add Items</div>
                <div className="flex flex-wrap gap-1.5">
                  {schoolFees.settings.externalFeePresets.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => addPresetChip(preset)}
                      className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-[#0b245b] hover:text-white text-[11px] font-bold text-slate-700 transition-colors cursor-pointer"
                    >
                      + {preset.name} (₹{preset.defaultAmount})
                    </button>
                  ))}
                </div>
              </div>

              {/* Items List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-600">Fee Items *</span>
                  <button
                    type="button"
                    onClick={() => setItems((prev) => [...prev, { name: '', amount: '', quantity: '1' }])}
                    className="text-[#0b245b] font-bold hover:underline cursor-pointer"
                  >
                    + Add row
                  </button>
                </div>
                {items.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-[1.5fr_0.8fr_0.5fr_auto] gap-2 items-center">
                    <input
                      type="text"
                      required
                      placeholder="Item (e.g. School Dress, Books)"
                      value={row.name}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, name: e.target.value } : it))
                        )
                      }
                      className="h-9 px-3 rounded-xl border border-slate-200"
                    />
                    <input
                      type="number"
                      required
                      min={1}
                      step="any"
                      placeholder="Amount (₹)"
                      value={row.amount}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, amount: e.target.value } : it))
                        )
                      }
                      className="h-9 px-3 rounded-xl border border-slate-200 text-right font-bold"
                    />
                    <input
                      type="number"
                      min={1}
                      max={50}
                      placeholder="Qty"
                      value={row.quantity}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, quantity: e.target.value } : it))
                        )
                      }
                      className="h-9 px-2 rounded-xl border border-slate-200 text-center"
                    />
                    <button
                      type="button"
                      disabled={items.length === 1}
                      onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1">Remarks (Optional)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional note..."
                  className="w-full h-9 px-3 rounded-xl border border-slate-200"
                />
              </div>

              <div className="rounded-xl bg-[#eef1f6] px-4 py-3 flex items-center justify-between">
                <span className="font-bold text-slate-600">Total External Fee</span>
                <span className="text-lg font-black text-[#0b245b] tabular-nums">{fmtInr2(modalTotal)}</span>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={closeModal}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || modalTotal <= 0}
                className="px-5 py-2 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Saving...' : editingBill ? 'Update External Fee' : 'Create External Fee'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// =========================================================================
// 2. RECORD PAYMENTS VIEW
// =========================================================================

interface RecordPaymentsViewProps {
  students: StudentRecord[];
  schoolFees: SchoolFeeModuleData;
  preselectedBill?: { kind: SchoolFeeBillKind; billId: string } | null;
  onClearPreselected?: () => void;
  onRecordPayment: (payload: {
    billKind: SchoolFeeBillKind;
    billId: string;
    amount: number;
    date: string;
    method: FeePaymentMode;
    reference?: string;
    notes?: string;
    verified?: boolean;
  }) => Promise<SchoolFeePaymentRecord>;
  onOpenReceipt: (payment: SchoolFeePaymentRecord) => void;
}

export const RecordPaymentsView: React.FC<RecordPaymentsViewProps> = ({
  students,
  schoolFees,
  preselectedBill,
  onClearPreselected,
  onRecordPayment,
  onOpenReceipt,
}) => {
  const initialBillInfo = useMemo(() => {
    if (!preselectedBill) return null;
    if (preselectedBill.kind === 'monthly') {
      const b = schoolFees.monthlyBills.find((x) => x.id === preselectedBill.billId);
      return b ? { studentId: b.studentId, kind: 'monthly' as const, billId: b.id, remaining: b.remainingBalance } : null;
    }
    const b = schoolFees.externalBills.find((x) => x.id === preselectedBill.billId);
    return b ? { studentId: b.studentId, kind: 'external' as const, billId: b.id, remaining: b.balanceAmount } : null;
  }, [preselectedBill, schoolFees]);

  const [studentQuery, setStudentQuery] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState(
    initialBillInfo?.studentId || students[0]?.id || ''
  );
  const [billKind, setBillKind] = useState<SchoolFeeBillKind>(initialBillInfo?.kind || 'monthly');
  const [selectedBillId, setSelectedBillId] = useState(initialBillInfo?.billId || '');
  const [amount, setAmount] = useState(initialBillInfo ? String(initialBillInfo.remaining) : '');
  const [date, setDate] = useState(todayIsoDate());
  const [method, setMethod] = useState<FeePaymentMode>('Cash');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [verified, setVerified] = useState(false);
  const [saving, setSaving] = useState(false);

  const studentChoices = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    return students.filter((s) =>
      !q ? true : `${s.name} ${s.admissionNo} ${s.rollNo} ${s.className}`.toLowerCase().includes(q)
    );
  }, [students, studentQuery]);

  const unpaidMonthly = useMemo(
    () => schoolFees.monthlyBills.filter((b) => b.studentId === selectedStudentId && b.remainingBalance > 0),
    [schoolFees.monthlyBills, selectedStudentId]
  );

  const unpaidExternal = useMemo(
    () => schoolFees.externalBills.filter((b) => b.studentId === selectedStudentId && b.balanceAmount > 0),
    [schoolFees.externalBills, selectedStudentId]
  );

  const activeBill = useMemo(() => {
    if (billKind === 'monthly') {
      return unpaidMonthly.find((b) => b.id === selectedBillId) || unpaidMonthly[0] || null;
    }
    return unpaidExternal.find((b) => b.id === selectedBillId) || unpaidExternal[0] || null;
  }, [billKind, selectedBillId, unpaidMonthly, unpaidExternal]);

  const activeRemaining = activeBill
    ? 'remainingBalance' in activeBill
      ? activeBill.remainingBalance
      : activeBill.balanceAmount
    : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBill || !verified) return;
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    setSaving(true);
    try {
      const payment = await onRecordPayment({
        billKind,
        billId: activeBill.id,
        amount: amt,
        date,
        method,
        reference: reference.trim(),
        notes: notes.trim(),
        verified: true,
      });
      setAmount('');
      setReference('');
      setNotes('');
      setVerified(false);
      onClearPreselected?.();
      onOpenReceipt(payment);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-xl sm:text-2xl font-black text-[#0b245b]">Record Payments</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Payments for Monthly Fee and External Fee are recorded separately against their own bills with automatic receipts.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.1fr_1fr] gap-5 items-start">
        {/* Left: Student & Unpaid Bills Picker */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-2xs">
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-600">1. Choose Student</label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
                placeholder="Search student by name, adm no, class..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs"
              />
            </div>
            <select
              value={selectedStudentId}
              onChange={(e) => {
                setSelectedStudentId(e.target.value);
                setSelectedBillId('');
                setAmount('');
              }}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-bold text-[#0f1b33]"
            >
              {studentChoices.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} — {s.className} (Adm: {s.admissionNo || s.rollNo || '—'})
                </option>
              ))}
            </select>
          </div>

          {/* Unpaid Monthly Bills */}
          <div className="space-y-2">
            <div className="text-xs font-extrabold text-[#0b245b]">
              Unpaid Monthly Fee Bills ({unpaidMonthly.length})
            </div>
            {unpaidMonthly.length === 0 ? (
              <div className="text-xs text-slate-400 bg-slate-50 rounded-xl p-3 border border-dashed border-slate-200">
                All monthly bills are paid (or no monthly bill generated yet).
              </div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {unpaidMonthly.map((b) => {
                  const selected = billKind === 'monthly' && activeBill?.id === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setBillKind('monthly');
                        setSelectedBillId(b.id);
                        setAmount(String(b.remainingBalance));
                      }}
                      className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#0b245b] text-white border-[#0b245b]'
                          : 'bg-slate-50/70 hover:bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold">{b.month} ({b.session})</span>
                        <span className="text-xs font-black tabular-nums">{fmtInr2(b.remainingBalance)}</span>
                      </div>
                      <div className={`text-[11px] mt-0.5 ${selected ? 'text-blue-200' : 'text-slate-500'}`}>
                        {b.billNo} · Paid: {fmtInr2(b.amountPaid)} of {fmtInr2(b.totalAmountDue)}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Unpaid External Bills */}
          <div className="space-y-2">
            <div className="text-xs font-extrabold text-[#0b245b]">
              Unpaid External Fee Bills ({unpaidExternal.length})
            </div>
            {unpaidExternal.length === 0 ? (
              <div className="text-xs text-slate-400 bg-slate-50 rounded-xl p-3 border border-dashed border-slate-200">
                No unpaid external fee items for this student.
              </div>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {unpaidExternal.map((b) => {
                  const selected = billKind === 'external' && activeBill?.id === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setBillKind('external');
                        setSelectedBillId(b.id);
                        setAmount(String(b.balanceAmount));
                      }}
                      className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#0b245b] text-white border-[#0b245b]'
                          : 'bg-slate-50/70 hover:bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold">{b.itemsSummary}</span>
                        <span className="text-xs font-black tabular-nums">{fmtInr2(b.balanceAmount)}</span>
                      </div>
                      <div className={`text-[11px] mt-0.5 ${selected ? 'text-blue-200' : 'text-slate-500'}`}>
                        {b.billNo} · {fmtFeeDate(b.date)} · Paid: {fmtInr2(b.paidAmount)}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Payment Entry Form */}
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-2xs text-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="font-display text-base font-black text-[#0b245b]">2. Payment Details</div>
            {activeBill && (
              <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
                Balance: {fmtInr2(activeRemaining)}
              </span>
            )}
          </div>

          {!activeBill ? (
            <div className="py-10 text-center text-slate-400">
              Select an unpaid Monthly Fee Bill or External Fee Bill on the left to record payment.
            </div>
          ) : (
            <>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
                <div className="text-[11px] text-slate-500 uppercase font-bold">
                  {billKind === 'monthly' ? 'Monthly Fee Bill' : 'External Fee Bill'}
                </div>
                <div className="font-black text-[#0f1b33]">
                  {activeBill.studentName} · {activeBill.billNo}
                </div>
                <div className="text-slate-600">
                  {'month' in activeBill ? `${activeBill.month} (${activeBill.session})` : activeBill.itemsSummary}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Amount to Pay (₹) *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={activeRemaining}
                    step="any"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder={String(activeRemaining)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 font-black text-sm text-[#0b245b]"
                  />
                  <button
                    type="button"
                    onClick={() => setAmount(String(activeRemaining))}
                    className="mt-1 text-[11px] font-bold text-[#0b245b] hover:underline cursor-pointer"
                  >
                    Fill full balance ({fmtInr2(activeRemaining)})
                  </button>
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Payment Date *</label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Payment Method</label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value as FeePaymentMode)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white font-semibold"
                  >
                    {PAYMENT_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Reference / UTR No.</label>
                  <input
                    type="text"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    placeholder={method === 'Cash' ? 'Optional' : 'UPI / Bank Ref No.'}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-600 mb-1">Notes (Optional)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional payment remarks..."
                  className="w-full h-10 px-3 rounded-xl border border-slate-200"
                />
              </div>

              {Number(amount) > 0 && (
                <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 flex items-center justify-between text-xs font-bold text-[#0b245b]">
                  <span>Remaining Balance After Payment</span>
                  <span className="font-black tabular-nums">
                    {fmtInr2(Math.max(0, activeRemaining - Math.max(0, Number(amount) || 0)))}
                  </span>
                </div>
              )}

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/80 border border-amber-200 text-[11px] font-semibold text-amber-950 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={verified}
                  onChange={(e) => setVerified(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#0b245b] rounded"
                />
                <span>
                  I verify that this payment of{' '}
                  <strong>{Number(amount) > 0 ? fmtInr2(Number(amount)) : '₹0'}</strong> via{' '}
                  <strong>{method}</strong> has actually been received and matched before marking it
                  successful.
                </span>
              </label>

              <button
                type="submit"
                disabled={saving || !verified}
                className="w-full h-11 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4 text-[#e5a91f]" />
                {saving ? 'Recording Payment...' : 'Confirm Verified Payment & Generate Receipt'}
              </button>
            </>
          )}
        </form>
      </div>
    </div>
  );
};

// =========================================================================
// 3. PAYMENT HISTORY VIEW (Matches Screenshot 5)
// =========================================================================

interface PaymentHistoryViewProps {
  schoolFees: SchoolFeeModuleData;
  orderedClasses: string[];
  onOpenReceipt: (payment: SchoolFeePaymentRecord) => void;
  onVoidPayment: (paymentId: string, reason: string) => Promise<void>;
}

export const PaymentHistoryView: React.FC<PaymentHistoryViewProps> = ({
  schoolFees,
  orderedClasses,
  onOpenReceipt,
  onVoidPayment,
}) => {
  const [search, setSearch] = useState('');
  const [sessionFilter, setSessionFilter] = useState('ALL');
  const [classFilter, setClassFilter] = useState('ALL');
  const [methodFilter, setMethodFilter] = useState<'ALL' | FeePaymentMode>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | SchoolPaymentStatus>('ALL');

  const [voidTarget, setVoidTarget] = useState<SchoolFeePaymentRecord | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voiding, setVoiding] = useState(false);

  const sessions = useMemo(() => {
    const s = new Set<string>([schoolFees.settings.defaultSession]);
    schoolFees.payments.forEach((p) => p.session && s.add(p.session));
    return Array.from(s);
  }, [schoolFees.payments, schoolFees.settings.defaultSession]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return schoolFees.payments.filter((p) => {
      if (sessionFilter !== 'ALL' && p.session !== sessionFilter) return false;
      if (classFilter !== 'ALL' && p.className !== classFilter) return false;
      if (methodFilter !== 'ALL' && p.method !== methodFilter) return false;
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (q) {
        const hay = `${p.studentName} ${p.admissionNo} ${p.receiptNo} ${p.billNo} ${p.monthsLabel} ${p.reference}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [schoolFees.payments, search, sessionFilter, classFilter, methodFilter, statusFilter]);

  const confirmedSum = useMemo(
    () => filtered.filter((p) => p.status === 'Confirmed').reduce((s, p) => s + p.amount, 0),
    [filtered]
  );

  const handleExportCsv = () => {
    downloadCsvFile(
      `Payment_History_${todayIsoDate()}.csv`,
      ['Date', 'Receipt', 'Student', 'Admission No', 'Class', 'Type', 'Bill No', 'Months / Items', 'Method', 'Reference', 'Amount', 'Status'],
      filtered.map((p) => [
        p.date,
        p.receiptNo,
        p.studentName,
        p.admissionNo,
        p.className,
        p.billKind === 'monthly' ? 'Monthly Fee' : 'External Fee',
        p.billNo,
        p.monthsLabel,
        p.method,
        p.reference || '—',
        p.amount,
        p.status,
      ])
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-black text-[#0b245b]">Payment History</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            All recorded transactions, including verification of UPI and bank payments · Confirmed total:{' '}
            <strong className="text-emerald-700">{fmtInr2(confirmedSum)}</strong>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#0b245b] text-xs font-bold text-slate-700 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / Save PDF
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#0b245b] text-xs font-bold text-slate-700 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download CSV
          </button>
        </div>
      </div>

      {/* 5-Filter Bar (Matches Screenshot 5) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div>
          <label className="block text-[11px] font-bold text-slate-500 mb-1">Search</label>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Name / adm / receipt"
            className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:border-[#0b245b]"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-500 mb-1">Session</label>
          <select
            value={sessionFilter}
            onChange={(e) => setSessionFilter(e.target.value)}
            className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
          >
            <option value="ALL">All</option>
            {sessions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-500 mb-1">Class</label>
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
          >
            <option value="ALL">All</option>
            {orderedClasses.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-500 mb-1">Method</label>
          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value as 'ALL' | FeePaymentMode)}
            className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
          >
            <option value="ALL">All</option>
            {PAYMENT_MODES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-500 mb-1">Status</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | SchoolPaymentStatus)}
            className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
          >
            <option value="ALL">All</option>
            <option value="Confirmed">Confirmed</option>
            <option value="Void">Void</option>
          </select>
        </div>
      </div>

      {/* Transactions Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[880px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500">
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-3">Receipt</th>
                <th className="py-3 px-3">Student</th>
                <th className="py-3 px-3">Bill / Months</th>
                <th className="py-3 px-3">Method</th>
                <th className="py-3 px-3">Reference</th>
                <th className="py-3 px-3 text-right">Amount</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-400">
                    No payment transactions match the selected filters.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 whitespace-nowrap text-slate-700">{fmtFeeDate(p.date)}</td>
                    <td className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(p)}
                        className="font-bold text-[#0b245b] hover:underline text-left cursor-pointer"
                      >
                        {p.receiptNo}
                      </button>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-bold text-[#0f1b33] uppercase">{p.studentName}</div>
                      <div className="text-[11px] text-slate-500">
                        {p.admissionNo || '—'} · {p.className}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-slate-800">{p.billNo}</div>
                      <div className="text-[11px] text-slate-500">{p.monthsLabel}</div>
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-700">{p.method}</td>
                    <td className="py-3 px-3 text-slate-500">{p.reference || '—'}</td>
                    <td className="py-3 px-3 text-right font-extrabold text-[#0f1b33] tabular-nums">
                      {fmtInr2(p.amount)}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          p.status === 'Confirmed'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-100 text-slate-500 border border-slate-200 line-through'
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {p.status === 'Confirmed' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setVoidTarget(p);
                            setVoidReason('');
                          }}
                          className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                        >
                          Void
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">Voided</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Void Confirmation Modal */}
      {voidTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-black text-rose-700">Void Payment Receipt?</h3>
              <button type="button" onClick={() => setVoidTarget(null)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Voiding receipt <strong>{voidTarget.receiptNo}</strong> ({fmtInr2(voidTarget.amount)} for{' '}
              <strong>{voidTarget.studentName}</strong>) will reverse the paid amount on bill{' '}
              <strong>{voidTarget.billNo}</strong> and keep a permanent audit trail.
            </p>
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">Reason for Voiding</label>
              <input
                type="text"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="e.g. Duplicate entry / wrong amount"
                className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={voiding}
                onClick={async () => {
                  setVoiding(true);
                  try {
                    await onVoidPayment(voidTarget.id, voidReason.trim() || 'Voided by administrator');
                    setVoidTarget(null);
                  } finally {
                    setVoiding(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {voiding ? 'Voiding...' : 'Confirm Void'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
