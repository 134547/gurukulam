import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Loader2,
  MessageCircle,
  Minus,
  Phone,
  Send,
  X,
} from 'lucide-react';
import { todayIsoDate } from '../../types/school';
import {
  createSchoolExternalFeeApi,
  runAutoMonthlySmsApi,
  sendManualFeeSmsApi,
  type AutoSmsOverviewResponse,
} from '../../services/erpApiClient';
import { buildWhatsAppUrl } from '../../utils/smsUiHelpers';

function fmtInr(v: number): string {
  const n = Number.isFinite(v) ? Math.round(v) : 0;
  return `₹${n.toLocaleString('en-IN')}`;
}

const QUICK_CHARGE_PRESETS = [
  'Tuition / Extra Fee',
  'Uniform Fee',
  'Books & Copy',
  'Exam Fee',
  'Transport Fee',
  'Late Fine',
  'Admission / Annual Fee',
];

export interface KhataBillTarget {
  studentId: string;
  studentName: string;
  className: string;
  fatherName?: string;
  phone?: string;
  currentBalanceDue: number;
}

interface KhataGiveBillModalProps {
  target: KhataBillTarget;
  session: string;
  schoolName: string;
  smsConfigured: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string, whatsappUrl?: string) => void;
}

export const KhataGiveBillModal: React.FC<KhataGiveBillModalProps> = ({
  target,
  session,
  schoolName,
  smsConfigured,
  onClose,
  onSaved,
  onNotify,
}) => {
  const [itemName, setItemName] = useState('Tuition / Extra Fee');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIsoDate());
  const [notes, setNotes] = useState('');
  const [sendSms, setSendSms] = useState(Boolean(target.phone && smsConfigured));
  const [saving, setSaving] = useState(false);

  const parsedAmt = Math.max(0, Math.round(Number(amount) || 0));
  const projectedBalance = Math.max(0, target.currentBalanceDue + parsedAmt);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanItem = itemName.trim();
    if (!cleanItem) {
      onNotify('error', 'Please enter a bill / charge item name.');
      return;
    }
    if (parsedAmt <= 0) {
      onNotify('error', 'Please enter an amount greater than ₹0.');
      return;
    }
    setSaving(true);
    try {
      const res = await createSchoolExternalFeeApi({
        studentId: target.studentId,
        date,
        session,
        items: [{ name: cleanItem, amount: parsedAmt, quantity: 1 }],
        notes: notes.trim(),
      });
      await onSaved();

      const msgText = `Namaste ${target.fatherName || 'Parent'}, ${target.studentName} (${target.className}) ke Khata me naya bill juda hai:\nItem: ${cleanItem}\nAmount: ${fmtInr(parsedAmt)}\nBill No: ${res.bill.billNo}\nAb Kul Baki: ${fmtInr(projectedBalance)}\n- ${schoolName}`;
      const waUrl = target.phone ? buildWhatsAppUrl(target.phone, msgText) : undefined;

      if (sendSms && target.phone) {
        try {
          const smsRes = await sendManualFeeSmsApi({
            studentId: target.studentId,
            scope: 'School',
            phoneOverride: target.phone,
            message: msgText,
            dueAmount: projectedBalance,
          });
          const status = smsRes.log.deliveryStatus;
          onNotify(
            'success',
            `Bill ${fmtInr(parsedAmt)} saved (${res.bill.billNo}) · SMS ${status}.`,
            waUrl
          );
        } catch (smsErr) {
          onNotify(
            'success',
            `Bill ${fmtInr(parsedAmt)} saved (${res.bill.billNo}). SMS bhejne me dikkat: ${
              smsErr instanceof Error ? smsErr.message : 'failed'
            }. WhatsApp se bhej sakte hain.`,
            waUrl
          );
        }
      } else {
        onNotify('success', `Bill ${fmtInr(parsedAmt)} (${cleanItem}) Khata me jud gaya.`, waUrl);
      }
      onClose();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to create bill.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-[#071940]/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[94dvh] flex flex-col"
      >
        <div className="px-5 py-3.5 bg-gradient-to-r from-rose-700 to-rose-600 text-white flex items-center justify-between gap-2 shrink-0">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-rose-100">
              KhataBook Entry — You Gave (Bill / Charge)
            </div>
            <h3 className="text-sm sm:text-base font-black">
              {target.studentName} ({target.className})
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-full hover:bg-white/20 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto flex-1 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1.5">
              Quick Charge Type
            </label>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_CHARGE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setItemName(preset)}
                  className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold border transition cursor-pointer ${
                    itemName === preset
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-rose-400'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Charge / Bill Details *
            </label>
            <input
              type="text"
              required
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="e.g. Uniform, Books, Exam Fee, Fine..."
              className="w-full h-9 px-3 rounded-xl border border-slate-300 text-xs font-semibold focus:outline-none focus:border-rose-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Bill Amount (₹) *
              </label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Enter amount"
                className="w-full h-10 px-3 rounded-xl border border-rose-400 text-sm font-black text-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-400/30"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Date *</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-bold"
              />
            </div>
          </div>

          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Remark / Bill Note (Optional)..."
            className="w-full h-9 px-3 rounded-xl border border-slate-200 text-xs"
          />

          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 grid grid-cols-3 gap-2 text-center tabular-nums">
            <div>
              <div className="text-[10px] font-bold text-slate-500">Current Baki</div>
              <div className="font-black text-slate-800">{fmtInr(target.currentBalanceDue)}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold text-rose-700">+ Naya Bill</div>
              <div className="font-black text-rose-700">{fmtInr(parsedAmt)}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold text-rose-800">Naya Kul Baki</div>
              <div className="font-black text-rose-800">{fmtInr(projectedBalance)}</div>
            </div>
          </div>

          {target.phone ? (
            <label className="flex items-center gap-2 rounded-xl bg-sky-50 border border-sky-200 px-3 py-2 cursor-pointer text-[11px] font-bold text-sky-900">
              <input
                type="checkbox"
                checked={sendSms}
                onChange={(e) => setSendSms(e.target.checked)}
                className="w-4 h-4 accent-[#0b245b] shrink-0"
              />
              <span className="flex items-center gap-1.5 flex-wrap">
                <Send className="w-3.5 h-3.5" />
                Save hote hi SMS bhejein ({target.phone})
                {!smsConfigured && (
                  <span className="text-[10px] font-semibold text-amber-700">
                    (Queue / WA fallback)
                  </span>
                )}
              </span>
            </label>
          ) : (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900 font-semibold">
              Phone number missing — student profile me phone number add karein SMS/WhatsApp ke liye.
            </div>
          )}
        </div>

        <div className="px-4 sm:px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || parsedAmt <= 0}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Minus className="w-3.5 h-3.5" />}
            {saving ? 'Saving...' : 'Save Bill (You Gave)'}
          </button>
        </div>
      </form>
    </div>
  );
};

export interface KhataBulkDueStudent {
  studentId: string;
  studentName: string;
  className: string;
  fatherName?: string;
  phone?: string;
  balanceDue: number;
  totalBilled: number;
  totalPaid: number;
  whatsappUrl: string;
}

interface KhataBulkReminderModalProps {
  scopeLabel: string;
  schoolName: string;
  dueStudents: KhataBulkDueStudent[];
  smsOverview: AutoSmsOverviewResponse | null;
  onClose: () => void;
  onAfterSend: () => Promise<void>;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const KhataBulkReminderModal: React.FC<KhataBulkReminderModalProps> = ({
  scopeLabel,
  schoolName,
  dueStudents,
  smsOverview,
  onClose,
  onAfterSend,
  onNotify,
}) => {
  const withPhone = dueStudents.filter((s) => Boolean(s.phone && s.phone.trim()));
  const withoutPhone = dueStudents.length - withPhone.length;
  const [sendingBulk, setSendingBulk] = useState(false);
  const [sendingAuto, setSendingAuto] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; ok: number; fail: number } | null>(null);
  const [sentIds, setSentIds] = useState<Record<string, string>>({});

  const gw = smsOverview?.gatewayStatus;

  const handleRunAutoMonthly = async () => {
    setSendingAuto(true);
    try {
      const res = await runAutoMonthlySmsApi();
      await onAfterSend();
      onNotify(
        'success',
        `Auto-SMS run complete: ${res.sentCount} sent, ${res.queuedCount} queued, ${res.failedCount} failed, ${res.skippedCount} skipped.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Auto-SMS run failed.');
    } finally {
      setSendingAuto(false);
    }
  };

  const handleSendClassBulkSms = async () => {
    if (withPhone.length === 0) {
      onNotify('error', 'No due students in this view have a phone number.');
      return;
    }
    setSendingBulk(true);
    setProgress({ done: 0, total: withPhone.length, ok: 0, fail: 0 });
    let ok = 0;
    let fail = 0;
    const statusMap: Record<string, string> = {};

    for (let i = 0; i < withPhone.length; i += 1) {
      const s = withPhone[i];
      const msg = `Namaste ${s.fatherName || 'Parent'}, ${s.studentName} (${s.className}) ki school fee baki hai.\nKul Bill: ${fmtInr(s.totalBilled)}\nKul Jama: ${fmtInr(s.totalPaid)}\nBaki Amount: ${fmtInr(s.balanceDue)}\nKripya jald jama karein. - ${schoolName}`;
      try {
        const res = await sendManualFeeSmsApi({
          studentId: s.studentId,
          scope: 'School',
          phoneOverride: s.phone,
          message: msg,
          dueAmount: s.balanceDue,
        });
        statusMap[s.studentId] = res.log.deliveryStatus;
        ok += 1;
      } catch {
        statusMap[s.studentId] = 'Failed';
        fail += 1;
      }
      setSentIds({ ...statusMap });
      setProgress({ done: i + 1, total: withPhone.length, ok, fail });
    }
    await onAfterSend();
    setSendingBulk(false);
    onNotify(
      ok > 0 ? 'success' : 'error',
      `Reminder batch finished (${scopeLabel}): ${ok} processed, ${fail} failed.`
    );
  };

  return (
    <div className="fixed inset-0 z-[60] bg-[#071940]/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden max-h-[92dvh] flex flex-col">
        <div className="px-5 py-3.5 bg-gradient-to-r from-[#071940] via-[#0b245b] to-[#1a3f8f] border-b-2 border-[#e5a91f] text-white flex items-center justify-between gap-2 shrink-0">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#fff1b8]">
              Automatic Payment Reminders · {scopeLabel}
            </div>
            <h3 className="text-base font-black">
              Send Khata Reminder ({dueStudents.length} Due)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-full hover:bg-white/20 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto flex-1 text-xs">
          <div
            className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 ${
              gw?.gatewayConfigured
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <div>
              <p className="font-black">
                {gw?.gatewayConfigured
                  ? `SMS Gateway Active (${gw.provider})`
                  : 'SMS Gateway Not Configured — Messages queue / use WhatsApp'}
              </p>
              <p className="text-[11px] opacity-90">
                {withPhone.length} due student(s) with phone · {withoutPhone} missing phone
                {smsOverview?.candidatesDue ? ` · ${smsOverview.candidatesDue.length} auto-monthly cycle(s) due` : ''}
              </p>
            </div>
            <button
              type="button"
              disabled={sendingAuto || sendingBulk}
              onClick={() => void handleRunAutoMonthly()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0b245b] hover:bg-[#081b45] text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
            >
              {sendingAuto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Run Auto Monthly SMS
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200 p-3">
            <div className="text-[11px] text-slate-700 font-semibold">
              Send personalized Khata balance SMS to all <strong>{withPhone.length}</strong> due students in <strong>{scopeLabel}</strong>:
            </div>
            <button
              type="button"
              disabled={sendingBulk || sendingAuto || withPhone.length === 0}
              onClick={() => void handleSendClassBulkSms()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs cursor-pointer disabled:opacity-50"
            >
              {sendingBulk ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              {sendingBulk && progress
                ? `Sending ${progress.done}/${progress.total}...`
                : `Send SMS to All (${withPhone.length})`}
            </button>
          </div>

          {progress && (
            <div className="rounded-xl bg-blue-50 border border-blue-200 px-3 py-2 text-[11px] font-bold text-[#0b245b] flex items-center justify-between">
              <span>
                Progress: {progress.done} / {progress.total}
              </span>
              <span className="text-emerald-700">{progress.ok} processed · {progress.fail} failed</span>
            </div>
          )}

          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
            {dueStudents.length === 0 ? (
              <div className="p-6 text-center text-slate-400">
                No due students in {scopeLabel}.
              </div>
            ) : (
              dueStudents.map((s) => {
                const st = sentIds[s.studentId];
                return (
                  <div
                    key={s.studentId}
                    className="p-3 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div className="font-black text-[#0b245b] truncate">
                        {s.studentName}{' '}
                        <span className="font-semibold text-slate-500">({s.className})</span>
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-2 flex-wrap">
                        <span>{s.fatherName || 'Parent'}</span>
                        {s.phone ? (
                          <a
                            href={`tel:${s.phone}`}
                            className="inline-flex items-center gap-1 font-bold text-[#0b245b] hover:underline"
                          >
                            <Phone className="w-3 h-3" />
                            {s.phone}
                          </a>
                        ) : (
                          <span className="text-amber-700 font-bold">No phone number</span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-black text-rose-600 tabular-nums">{fmtInr(s.balanceDue)}</span>
                      {st && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                            st === 'Failed'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          }`}
                        >
                          {st !== 'Failed' && <CheckCircle2 className="w-3 h-3" />}
                          {st}
                        </span>
                      )}
                      {s.whatsappUrl && (
                        <a
                          href={s.whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold"
                        >
                          <MessageCircle className="w-3 h-3" />
                          WA
                        </a>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
