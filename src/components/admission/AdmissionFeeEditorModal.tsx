import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bus,
  CheckCircle2,
  Home,
  IndianRupee,
  Percent,
  Plus,
  Receipt,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  computeAdmissionFeeBreakdown,
  recalcAdmissionFeeBreakdown,
  type AdmissionFeeLineItem,
  type AdmissionPaymentMode,
  type OnlineAdmissionRecord,
  type OnlineAdmissionType,
  type PublicAdmissionFeeCatalog,
} from '../../types/onlineAdmission';
import { updateOnlineAdmissionFeeApi } from '../../services/erpApiClient';

interface AdmissionFeeEditorModalProps {
  application: OnlineAdmissionRecord;
  feeCatalog?: PublicAdmissionFeeCatalog | null;
  onClose: () => void;
  onSaved: (updated: OnlineAdmissionRecord) => void;
}

const PAYMENT_MODES: AdmissionPaymentMode[] = [
  'Cash',
  'UPI',
  'Bank Transfer',
  'Cheque',
  'Card',
  'Other',
];

const QUICK_FEE_PRESETS: Array<{
  label: string;
  amount: number;
  frequency: 'One-Time' | 'Monthly' | 'Annual';
  note: string;
}> = [
  { label: 'Form & Prospectus Fee', amount: 200, frequency: 'One-Time', note: 'Admission form charge' },
  { label: 'ID Card & School Diary', amount: 300, frequency: 'One-Time', note: 'Student & Parent ID' },
  { label: 'Books & Notebook Set', amount: 1500, frequency: 'One-Time', note: 'As per class list' },
  { label: 'School Uniform / Dress', amount: 1200, frequency: 'One-Time', note: 'Complete set' },
  { label: 'Examination Fee', amount: 500, frequency: 'Annual', note: 'Annual exam charge' },
  { label: 'Caution Money (Refundable)', amount: 1000, frequency: 'One-Time', note: 'Refundable on TC' },
  { label: 'Hostel Bedding & Kit', amount: 1500, frequency: 'One-Time', note: 'Residential kit' },
];

const DISCOUNT_REASONS = [
  'Sibling Concession',
  'Merit Scholarship',
  'Staff Ward',
  'Financial Support',
  'Principal Approval',
];

const FREQ_STYLES: Record<string, string> = {
  'One-Time': 'bg-[#0b245b]/10 text-[#0b245b] border-[#0b245b]/20',
  Monthly: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Annual: 'bg-amber-50 text-amber-800 border-amber-200',
};

export const AdmissionFeeEditorModal: React.FC<AdmissionFeeEditorModalProps> = ({
  application,
  feeCatalog,
  onClose,
  onSaved,
}) => {
  const initialSnapshot = useMemo(() => {
    if (application.feeSnapshot) {
      return application.feeSnapshot;
    }
    if (feeCatalog) {
      return computeAdmissionFeeBreakdown(
        feeCatalog,
        application.classApplying,
        application.admissionType,
        Boolean(application.transportRequired)
      );
    }
    return recalcAdmissionFeeBreakdown({
      className: application.classApplying,
      admissionType: application.admissionType,
      transportRequired: Boolean(application.transportRequired),
      schoolAdmissionFee: 0,
      schoolMonthlyFee: 0,
      schoolAnnualFee: 0,
      hostelAdmissionFee: 0,
      hostelMonthlyFee: 0,
      transportMonthlyFee: 0,
      mandatoryItems: [
        {
          label: `Monthly Tuition Fee (${application.classApplying || 'Class'})`,
          amount: 0,
          frequency: 'Monthly',
          note: 'First month fee at admission',
        },
      ],
      optionalItems: [],
      discountAmount: 0,
      paidAtAdmission: 0,
    });
  }, [application, feeCatalog]);

  const [admissionType, setAdmissionType] = useState<OnlineAdmissionType>(
    initialSnapshot.admissionType || application.admissionType
  );
  const [transportRequired, setTransportRequired] = useState<boolean>(
    Boolean(initialSnapshot.transportRequired ?? application.transportRequired)
  );
  const [mandatoryItems, setMandatoryItems] = useState<AdmissionFeeLineItem[]>(() =>
    initialSnapshot.mandatoryItems.length > 0
      ? initialSnapshot.mandatoryItems.map((i) => ({ ...i }))
      : [
          {
            label: `Monthly Tuition Fee (${application.classApplying || 'Class'})`,
            amount: 0,
            frequency: 'Monthly',
            note: 'First month fee at admission',
          },
        ]
  );
  const [optionalItems, setOptionalItems] = useState<AdmissionFeeLineItem[]>(() =>
    (initialSnapshot.optionalItems || []).map((i) => ({ ...i }))
  );
  const [showOptional, setShowOptional] = useState<boolean>(
    (initialSnapshot.optionalItems || []).length > 0
  );

  const [discountAmount, setDiscountAmount] = useState<number>(
    Math.max(0, Number(initialSnapshot.discountAmount) || 0)
  );
  const [discountReason, setDiscountReason] = useState<string>(
    initialSnapshot.discountReason || ''
  );
  const [paidAtAdmission, setPaidAtAdmission] = useState<number>(
    Math.max(0, Number(initialSnapshot.paidAtAdmission) || 0)
  );
  const [paymentMode, setPaymentMode] = useState<AdmissionPaymentMode>(
    initialSnapshot.paymentMode || 'Cash'
  );
  const [paymentDate, setPaymentDate] = useState<string>(
    initialSnapshot.paymentDate || new Date().toISOString().slice(0, 10)
  );
  const [receiptNo, setReceiptNo] = useState<string>(initialSnapshot.receiptNo || '');
  const [feeNote, setFeeNote] = useState<string>(initialSnapshot.feeNote || '');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const liveCalc = useMemo(
    () =>
      recalcAdmissionFeeBreakdown({
        className: application.classApplying,
        admissionType,
        transportRequired,
        schoolAdmissionFee: initialSnapshot.schoolAdmissionFee || 0,
        schoolMonthlyFee: initialSnapshot.schoolMonthlyFee || 0,
        schoolAnnualFee: initialSnapshot.schoolAnnualFee || 0,
        hostelAdmissionFee: initialSnapshot.hostelAdmissionFee || 0,
        hostelMonthlyFee: initialSnapshot.hostelMonthlyFee || 0,
        transportMonthlyFee: initialSnapshot.transportMonthlyFee || 0,
        mandatoryItems,
        optionalItems,
        discountAmount,
        discountReason,
        paidAtAdmission,
        paymentMode,
        paymentDate,
        receiptNo,
        feeNote,
      }),
    [
      application.classApplying,
      admissionType,
      transportRequired,
      initialSnapshot,
      mandatoryItems,
      optionalItems,
      discountAmount,
      discountReason,
      paidAtAdmission,
      paymentMode,
      paymentDate,
      receiptNo,
      feeNote,
    ]
  );

  const oneTimeSubtotal = useMemo(
    () =>
      liveCalc.mandatoryItems
        .filter((i) => i.frequency === 'One-Time' || i.frequency === 'Annual')
        .reduce((s, i) => s + i.amount, 0),
    [liveCalc.mandatoryItems]
  );

  const updateMandatoryItem = (idx: number, patch: Partial<AdmissionFeeLineItem>) => {
    setMandatoryItems((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const removeMandatoryItem = (idx: number) => {
    setMandatoryItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const addMandatoryItem = (preset?: {
    label: string;
    amount: number;
    frequency: 'One-Time' | 'Monthly' | 'Annual';
    note?: string;
  }) => {
    setMandatoryItems((prev) => [
      ...prev,
      preset
        ? { ...preset }
        : { label: '', amount: 0, frequency: 'One-Time', note: '' },
    ]);
  };

  const updateOptionalItem = (idx: number, patch: Partial<AdmissionFeeLineItem>) => {
    setOptionalItems((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const handleResetToDefault = (
    nextType: OnlineAdmissionType = admissionType,
    nextTransport: boolean = transportRequired
  ) => {
    if (!feeCatalog) return;
    const fresh = computeAdmissionFeeBreakdown(
      feeCatalog,
      application.classApplying,
      nextType,
      nextTransport
    );
    setMandatoryItems(fresh.mandatoryItems.map((i) => ({ ...i })));
    setOptionalItems(fresh.optionalItems.map((i) => ({ ...i })));
    setDiscountAmount(0);
    setDiscountReason('');
    if (fresh.feeNote) setFeeNote(fresh.feeNote);
  };

  const handleApplyDiscountPercent = (pct: number) => {
    const subtotal = liveCalc.subtotalAtAdmission || 0;
    setDiscountAmount(Math.round((subtotal * pct) / 100));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanedMandatory = mandatoryItems.filter((i) => i.label.trim().length > 0);
    if (cleanedMandatory.length === 0) {
      setError('Please add at least one fee item with a valid name.');
      return;
    }
    setSaving(true);
    try {
      const res = await updateOnlineAdmissionFeeApi(application.id, {
        admissionType,
        transportRequired,
        mandatoryItems: cleanedMandatory,
        optionalItems: optionalItems.filter((i) => i.label.trim().length > 0),
        discountAmount,
        discountReason: discountReason.trim(),
        paidAtAdmission,
        paymentMode: paidAtAdmission > 0 ? paymentMode : undefined,
        paymentDate: paidAtAdmission > 0 ? paymentDate : undefined,
        receiptNo: receiptNo.trim(),
        feeNote: feeNote.trim(),
      });
      onSaved(res.application);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save admission fee.');
    } finally {
      setSaving(false);
    }
  };

  const subtotal = liveCalc.subtotalAtAdmission ?? 0;
  const totalPayable = liveCalc.totalPayableAtAdmission;
  const balanceDue = liveCalc.balanceDue ?? totalPayable;
  const isPaidFull = totalPayable > 0 && balanceDue === 0;
  const isPartial = paidAtAdmission > 0 && balanceDue > 0;
  const paidPercent =
    totalPayable > 0 ? Math.min(100, Math.round((paidAtAdmission / totalPayable) * 100)) : 0;

  return (
    <div className="fixed inset-0 z-50 bg-[#071940]/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <form
        onSubmit={handleSave}
        className="w-full max-w-5xl max-h-[94vh] flex flex-col rounded-2xl bg-[#f8fafc] border border-slate-200 shadow-2xl overflow-hidden"
      >
        {/* Top Navy Header */}
        <div className="bg-gradient-to-r from-[#081b45] via-[#0b245b] to-[#123783] text-white px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 shrink-0 border-b-2 border-[#e5a91f]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#e5a91f] text-[#0b245b] flex items-center justify-center shrink-0 shadow-sm">
              <IndianRupee className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm sm:text-base font-black tracking-tight truncate">
                  Edit Admission Fee &amp; Payment
                </h3>
                <span className="font-mono-num text-[10px] font-black bg-white/15 border border-white/25 text-[#fff1b8] px-2 py-0.5 rounded-full">
                  {application.regNo}
                </span>
              </div>
              <p className="text-[11px] text-white/80 truncate">
                {application.studentName} • Class {application.classApplying} • Father:{' '}
                {application.fatherName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
            aria-label="Close fee editor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4 svn-security-paper-card">
          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-center gap-2 text-xs font-semibold text-rose-800">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Type & Transport Toggle Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 shadow-2xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
                Mode:
              </span>
              {(['School Only', 'Hostel + School'] as OnlineAdmissionType[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setAdmissionType(mode)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold border cursor-pointer transition-colors ${
                    admissionType === mode
                      ? mode === 'Hostel + School'
                        ? 'bg-purple-700 text-white border-purple-700'
                        : 'bg-[#0b245b] text-white border-[#0b245b]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {mode === 'Hostel + School' && <Home className="w-3 h-3" />}
                  {mode}
                </button>
              ))}
              <label className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold border border-slate-200 bg-slate-50 text-slate-800 cursor-pointer hover:bg-slate-100">
                <input
                  type="checkbox"
                  checked={transportRequired}
                  onChange={(e) => setTransportRequired(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <Bus className="w-3 h-3 text-emerald-700" />
                Transport / Bus
              </label>
            </div>

            {feeCatalog && (
              <button
                type="button"
                onClick={() => handleResetToDefault(admissionType, transportRequired)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                title="Reload default class, hostel & transport fees from settings"
              >
                <RotateCcw className="w-3 h-3 text-[#0b245b]" />
                Load Default Class Fee
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* LEFT: Editable Line Items */}
            <div className="lg:col-span-7 space-y-4">
              {/* Mandatory Items Card */}
              <div className="rounded-2xl bg-white border border-slate-200 shadow-2xs overflow-hidden">
                <div className="px-4 py-2.5 bg-gradient-to-r from-[#0b245b] to-[#173982] text-white flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-black tracking-wide uppercase">
                      Admission Fee Breakdown ({mandatoryItems.length} items)
                    </div>
                    <div className="text-[10px] text-white/75">
                      Har fee head ka naam, type ya amount seedha edit karein
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => addMandatoryItem()}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#e5a91f] text-[#0b245b] px-2.5 py-1 text-[11px] font-black hover:bg-[#f0b936] cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Row
                  </button>
                </div>

                <div className="p-3 space-y-2">
                  {mandatoryItems.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                      No fee items yet. Click <strong>Add Row</strong> or use quick presets below.
                    </div>
                  ) : (
                    mandatoryItems.map((item, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2 hover:border-[#0b245b]/30 transition-colors"
                      >
                        <div className="grid grid-cols-12 gap-2 items-center">
                          <div className="col-span-12 sm:col-span-6">
                            <input
                              type="text"
                              value={item.label}
                              onChange={(e) => updateMandatoryItem(idx, { label: e.target.value })}
                              placeholder="Fee head name (e.g. Tuition Fee)"
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0b245b]/20 focus:border-[#0b245b]"
                            />
                          </div>
                          <div className="col-span-5 sm:col-span-3">
                            <select
                              value={item.frequency}
                              onChange={(e) =>
                                updateMandatoryItem(idx, {
                                  frequency: e.target.value as 'One-Time' | 'Monthly' | 'Annual',
                                })
                              }
                              className={`w-full rounded-lg border px-2 py-1.5 text-[11px] font-bold focus:outline-none ${
                                FREQ_STYLES[item.frequency] || 'bg-white border-slate-300'
                              }`}
                            >
                              <option value="One-Time">One-Time</option>
                              <option value="Monthly">Monthly</option>
                              <option value="Annual">Annual</option>
                            </select>
                          </div>
                          <div className="col-span-5 sm:col-span-2 relative">
                            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] font-black text-slate-400">
                              ₹
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={500000}
                              value={item.amount}
                              onChange={(e) =>
                                updateMandatoryItem(idx, {
                                  amount: Math.max(0, Math.round(Number(e.target.value) || 0)),
                                })
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white pl-5 pr-2 py-1.5 text-xs font-mono-num font-black text-right text-[#0b245b] focus:outline-none focus:ring-2 focus:ring-[#0b245b]/20 focus:border-[#0b245b]"
                            />
                          </div>
                          <div className="col-span-2 sm:col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => removeMandatoryItem(idx)}
                              disabled={mandatoryItems.length === 1}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 cursor-pointer"
                              title="Remove row"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <input
                          type="text"
                          value={item.note || ''}
                          onChange={(e) => updateMandatoryItem(idx, { note: e.target.value })}
                          placeholder="Short remark (optional, e.g. First month fee)"
                          className="w-full rounded-lg border border-transparent bg-white/80 hover:border-slate-200 focus:border-[#0b245b]/40 px-2.5 py-1 text-[11px] text-slate-600 focus:outline-none"
                        />
                      </div>
                    ))
                  )}

                  {/* Quick Preset Chips */}
                  <div className="pt-2 border-t border-slate-100">
                    <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mb-1.5 flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-[#e5a91f]" />
                      Quick Add Common Charges
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_FEE_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => addMandatoryItem(preset)}
                          className="rounded-lg border border-slate-200 bg-white hover:bg-[#0b245b] hover:text-white hover:border-[#0b245b] px-2 py-1 text-[10px] font-bold text-slate-700 transition-colors cursor-pointer"
                        >
                          + {preset.label} (₹{preset.amount})
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Optional / External Items Collapsible */}
              <div className="rounded-2xl bg-white border border-slate-200 shadow-2xs overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowOptional((v) => !v)}
                  className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-bold text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  <span>
                    Optional / External Items ({optionalItems.length}) — Books, Dress, Stationery
                  </span>
                  <span className="font-mono-num text-[11px] font-black text-slate-500">
                    {showOptional ? 'Hide' : 'Edit'}
                  </span>
                </button>
                {showOptional && (
                  <div className="px-3 pb-3 pt-1 border-t border-slate-100 space-y-2">
                    {optionalItems.map((opt, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                        <input
                          type="text"
                          value={opt.label}
                          onChange={(e) => updateOptionalItem(idx, { label: e.target.value })}
                          placeholder="Item name"
                          className="col-span-7 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                        />
                        <div className="col-span-4 relative">
                          <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400">
                            ₹
                          </span>
                          <input
                            type="number"
                            min={0}
                            value={opt.amount}
                            onChange={(e) =>
                              updateOptionalItem(idx, {
                                amount: Math.max(0, Math.round(Number(e.target.value) || 0)),
                              })
                            }
                            className="w-full rounded-lg border border-slate-300 pl-5 pr-2 py-1.5 text-xs font-mono-num font-bold text-right"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => setOptionalItems((prev) => prev.filter((_, i) => i !== idx))}
                          className="col-span-1 p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer flex justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        setOptionalItems((prev) => [
                          ...prev,
                          { label: '', amount: 0, frequency: 'Optional', note: 'As per requirement' },
                        ])
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Add Optional Item
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT: Live Total Card + Discount + Payment Entry */}
            <div className="lg:col-span-5 space-y-3.5 lg:sticky lg:top-0">
              {/* Hero Summary Card */}
              <div className="rounded-2xl bg-gradient-to-br from-[#071940] via-[#0b245b] to-[#133883] text-white p-4 sm:p-5 shadow-lg border border-[#e5a91f]/40 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase tracking-widest text-[#fff1b8]">
                    Total Payable at Admission
                  </span>
                  {isPaidFull ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/25 border border-emerald-300/50 text-emerald-200 px-2 py-0.5 text-[10px] font-black">
                      <CheckCircle2 className="w-3 h-3" /> PAID
                    </span>
                  ) : isPartial ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/25 border border-amber-300/50 text-amber-200 px-2 py-0.5 text-[10px] font-black">
                      PARTIAL
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/10 border border-white/20 text-white/85 px-2 py-0.5 text-[10px] font-black">
                      DUE
                    </span>
                  )}
                </div>

                <div className="font-mono-num text-3xl sm:text-4xl font-black text-[#e5a91f] tracking-tight leading-none">
                  ₹{totalPayable.toLocaleString('en-IN')}
                </div>

                {/* Progress Bar */}
                {totalPayable > 0 && (
                  <div className="space-y-1">
                    <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isPaidFull ? 'bg-emerald-400' : 'bg-[#e5a91f]'
                        }`}
                        style={{ width: `${paidPercent}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[10px] font-bold text-white/75">
                      <span>{paidPercent}% Received</span>
                      <span className="font-mono-num">
                        Balance: ₹{balanceDue.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>
                )}

                <div className="pt-2.5 border-t border-white/15 space-y-1.5 text-[11px]">
                  <div className="flex justify-between text-white/80">
                    <span>Subtotal (Gross Fees)</span>
                    <span className="font-mono-num font-bold text-white">
                      ₹{subtotal.toLocaleString('en-IN')}
                    </span>
                  </div>
                  {(liveCalc.discountAmount || 0) > 0 && (
                    <div className="flex justify-between text-emerald-300">
                      <span>Concession / Discount</span>
                      <span className="font-mono-num font-bold">
                        - ₹{(liveCalc.discountAmount || 0).toLocaleString('en-IN')}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-white/80">
                    <span>Paid at Admission</span>
                    <span className="font-mono-num font-bold text-emerald-300">
                      ₹{paidAtAdmission.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-white/10 text-xs font-black">
                    <span>Balance Remaining</span>
                    <span
                      className={`font-mono-num ${
                        balanceDue > 0 ? 'text-amber-300' : 'text-emerald-300'
                      }`}
                    >
                      ₹{balanceDue.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="rounded-lg bg-white/10 px-2.5 py-1.5">
                    <div className="text-[9px] uppercase text-white/70 font-bold">One-Time / Annual</div>
                    <div className="font-mono-num text-xs font-black text-white">
                      ₹{oneTimeSubtotal.toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white/10 px-2.5 py-1.5">
                    <div className="text-[9px] uppercase text-white/70 font-bold">Next Monthly</div>
                    <div className="font-mono-num text-xs font-black text-white">
                      ₹{liveCalc.recurringMonthlyTotal.toLocaleString('en-IN')}/mo
                    </div>
                  </div>
                </div>
              </div>

              {/* Discount / Concession Card */}
              <div className="rounded-2xl bg-white border border-slate-200 p-3.5 space-y-2.5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-black text-[#0b245b] flex items-center gap-1.5">
                    <Percent className="w-3.5 h-3.5 text-emerald-600" />
                    Discount / Concession
                  </div>
                  {discountAmount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setDiscountAmount(0);
                        setDiscountReason('');
                      }}
                      className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-5 relative">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-black text-slate-400">
                      ₹
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={subtotal}
                      value={discountAmount}
                      onChange={(e) =>
                        setDiscountAmount(Math.max(0, Math.round(Number(e.target.value) || 0)))
                      }
                      className="w-full rounded-xl border border-slate-300 pl-6 pr-2.5 py-2 text-xs font-mono-num font-black text-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                    />
                  </div>
                  <div className="col-span-7 flex flex-wrap gap-1 items-center">
                    {[5, 10, 20, 50, 100].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => handleApplyDiscountPercent(pct)}
                        className="rounded-lg bg-emerald-50 hover:bg-emerald-600 hover:text-white border border-emerald-200 text-emerald-800 px-1.5 py-1 text-[10px] font-black cursor-pointer transition-colors"
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                </div>

                <input
                  type="text"
                  value={discountReason}
                  onChange={(e) => setDiscountReason(e.target.value)}
                  placeholder="Concession reason (optional)"
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                />
                <div className="flex flex-wrap gap-1">
                  {DISCOUNT_REASONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setDiscountReason(r)}
                      className="rounded-md bg-slate-100 hover:bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700 cursor-pointer"
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              {/* Payment Received Card */}
              <div className="rounded-2xl bg-white border border-slate-200 p-3.5 space-y-2.5 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-black text-[#0b245b] flex items-center gap-1.5">
                    <Receipt className="w-3.5 h-3.5 text-[#e5a91f]" />
                    Payment Received at Admission
                  </div>
                  <button
                    type="button"
                    onClick={() => setPaidAtAdmission(totalPayable)}
                    className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-1 text-[10px] font-black cursor-pointer"
                  >
                    Mark Full Paid
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                      Amount Paid (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={500000}
                      value={paidAtAdmission}
                      onChange={(e) =>
                        setPaidAtAdmission(Math.max(0, Math.round(Number(e.target.value) || 0)))
                      }
                      className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 font-mono-num font-black text-[#0b245b]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                      Payment Mode
                    </label>
                    <select
                      value={paymentMode}
                      onChange={(e) => setPaymentMode(e.target.value as AdmissionPaymentMode)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 font-bold text-slate-800"
                    >
                      {PAYMENT_MODES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                      Payment Date
                    </label>
                    <input
                      type="date"
                      value={paymentDate}
                      onChange={(e) => setPaymentDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                      Receipt No.
                    </label>
                    <input
                      type="text"
                      value={receiptNo}
                      onChange={(e) => setReceiptNo(e.target.value)}
                      placeholder="e.g. ADM-045"
                      className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 font-mono-num font-bold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                    Fee Note (Printed on Form)
                  </label>
                  <textarea
                    rows={2}
                    value={feeNote}
                    onChange={(e) => setFeeNote(e.target.value)}
                    placeholder="Payment terms, installment promise, or verification note..."
                    className="w-full rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="bg-white border-t border-slate-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <span>
              Payable:{' '}
              <strong className="font-mono-num text-[#0b245b]">
                ₹{totalPayable.toLocaleString('en-IN')}
              </strong>
            </span>
            <span>
              Paid:{' '}
              <strong className="font-mono-num text-emerald-700">
                ₹{paidAtAdmission.toLocaleString('en-IN')}
              </strong>
            </span>
            <span>
              Due:{' '}
              <strong
                className={`font-mono-num ${balanceDue > 0 ? 'text-rose-700' : 'text-emerald-700'}`}
              >
                ₹{balanceDue.toLocaleString('en-IN')}
              </strong>
            </span>
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white px-5 py-2 text-xs font-black shadow-sm disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 text-[#e5a91f]" />
              {saving ? 'Saving...' : 'Save Fee Details'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
