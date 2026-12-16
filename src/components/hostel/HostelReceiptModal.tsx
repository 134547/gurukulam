import React from 'react';
import { Download, Printer, Share2, X, CheckCircle2, MessageCircle } from 'lucide-react';
import { SCHOOL_EMBLEM_URL, type SchoolSettings } from '../../types/school';
import {
  buildWhatsAppUrl,
  formatReadableShortDate,
  type HostelPaymentTransaction,
} from '../../types/hostelFee';
import { downloadHostelReceiptPdf, fmtInr } from './hostelUiUtils';

interface HostelReceiptModalProps {
  transaction: HostelPaymentTransaction | null;
  settings: SchoolSettings;
  studentPhotoDataUrl?: string;
  guardianPhone?: string;
  onClose: () => void;
}

export const HostelReceiptModal: React.FC<HostelReceiptModalProps> = ({
  transaction,
  settings,
  studentPhotoDataUrl,
  guardianPhone,
  onClose,
}) => {
  if (!transaction) return null;

  const schoolName = settings.schoolName || 'S.V.N GURUKULAM RESIDENTIAL SCHOOL';
  const periodsLabel =
    transaction.allocations && transaction.allocations.length > 0
      ? transaction.allocations.map((a) => a.monthLabel).join(', ')
      : 'Hostel Monthly Fee';

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    await downloadHostelReceiptPdf(transaction, settings, studentPhotoDataUrl);
  };

  const shareSummaryText = [
    `*${schoolName}*`,
    `Hostel Fee Payment Receipt`,
    `Receipt No: ${transaction.receiptNo}`,
    `Student: ${transaction.studentName} (${transaction.admissionNo})`,
    `Class: ${transaction.className} | Room: ${transaction.roomNo}`,
    `Date: ${formatReadableShortDate(transaction.paymentDate)}`,
    `Period: ${periodsLabel}`,
    `Amount Received: ₹${Math.round(transaction.amount).toLocaleString('en-IN')} (${transaction.method})`,
    `Remaining Balance: ₹${Math.round(transaction.remainingBalance).toLocaleString('en-IN')}`,
    `Received By: ${transaction.receivedBy}`,
  ].join('\n');

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Hostel Receipt ${transaction.receiptNo}`,
          text: shareSummaryText,
        });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareSummaryText);
    } catch {
      // ignore
    }
  };

  const waUrl = guardianPhone ? buildWhatsAppUrl(guardianPhone, shareSummaryText) : '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-sm overflow-y-auto print:static print:bg-white print:p-0">
      <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden my-4 print:shadow-none print:border-0 print:max-w-none print:my-0">
        {/* Top Action Bar (Hidden in Print) */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border-b border-slate-200 px-4 py-3 print:hidden">
          <div className="flex items-center gap-2 text-emerald-700 font-semibold text-sm">
            <CheckCircle2 className="h-4 w-4" />
            Payment Receipt #{transaction.receiptNo}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B245B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#133378]"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
            >
              <Download className="h-3.5 w-3.5" />
              Download PDF
            </button>
            {waUrl ? (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                WhatsApp
              </a>
            ) : (
              <button
                type="button"
                onClick={handleShare}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
              aria-label="Close receipt"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Receipt Body */}
        <div className="p-6 space-y-5">
          {/* Institutional Header */}
          <div className="rounded-xl bg-[#0B245B] text-white p-4 border-b-4 border-[#E5A91F]">
            <div className="flex items-center gap-3.5">
              <div className="h-14 w-14 shrink-0 rounded-full bg-white p-1 flex items-center justify-center shadow">
                <img
                  src={SCHOOL_EMBLEM_URL}
                  alt="School Logo"
                  className="h-12 w-12 object-contain rounded-full"
                />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-base sm:text-lg font-extrabold tracking-wide leading-tight">
                  {schoolName}
                </h2>
                <p className="text-xs text-amber-200 mt-0.5">
                  {settings.address || 'Chainpur, Palamu, Jharkhand'}
                  {settings.affiliationNo ? ` • Affiliation No: ${settings.affiliationNo}` : ''}
                </p>
                <p className="text-xs font-bold uppercase tracking-wider text-white/95 mt-1">
                  Official Hostel Fee Payment Receipt
                </p>
              </div>
            </div>
          </div>

          {/* Receipt Meta */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs">
            <div>
              <div className="text-slate-500 font-medium">Receipt Number</div>
              <div className="font-bold text-[#0B245B] text-sm mt-0.5">{transaction.receiptNo}</div>
            </div>
            <div>
              <div className="text-slate-500 font-medium">Payment Date</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {formatReadableShortDate(transaction.paymentDate)}
              </div>
            </div>
            <div>
              <div className="text-slate-500 font-medium">Payment Method</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {transaction.method}
                {transaction.transactionRef ? ` (${transaction.transactionRef})` : ''}
              </div>
            </div>
            <div>
              <div className="text-slate-500 font-medium">Received By</div>
              <div className="font-semibold text-slate-900 mt-0.5">{transaction.receivedBy}</div>
            </div>
          </div>

          {/* Student Snapshot with Photo */}
          <div className="flex items-center gap-4 rounded-xl border border-slate-200 p-3.5">
            {studentPhotoDataUrl ? (
              <img
                src={studentPhotoDataUrl}
                alt={transaction.studentName}
                className="h-16 w-16 rounded-xl object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="h-16 w-16 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-lg font-bold text-[#0B245B] shrink-0">
                {transaction.studentName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1.5 flex-1 text-xs">
              <div className="col-span-2 sm:col-span-3">
                <div className="text-base font-bold text-slate-900">{transaction.studentName}</div>
              </div>
              <div>
                <span className="text-slate-500">Admission No:</span>{' '}
                <span className="font-semibold text-slate-800">{transaction.admissionNo || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500">Class:</span>{' '}
                <span className="font-semibold text-slate-800">{transaction.className}</span>
              </div>
              <div>
                <span className="text-slate-500">Hostel Room:</span>{' '}
                <span className="font-semibold text-slate-800">{transaction.roomNo || '—'}</span>
              </div>
              <div className="col-span-2 sm:col-span-3">
                <span className="text-slate-500">Fee Month / Billing Period:</span>{' '}
                <span className="font-semibold text-slate-900">{periodsLabel}</span>
              </div>
            </div>
          </div>

          {/* Itemized Allocation & Balance Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <table className="w-full text-xs">
              <thead className="bg-[#0B245B] text-white">
                <tr>
                  <th className="px-3.5 py-2.5 text-left font-semibold">Particulars / Fee Cycle</th>
                  <th className="px-3.5 py-2.5 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {transaction.allocations && transaction.allocations.length > 0 ? (
                  transaction.allocations.map((a, idx) => (
                    <tr key={`${a.installmentId}_${idx}`}>
                      <td className="px-3.5 py-2.5 text-slate-800 font-medium">
                        Monthly Hostel Fee — {a.monthLabel}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-semibold text-slate-900">
                        {fmtInr(a.amountAllocated)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td className="px-3.5 py-2.5 text-slate-800 font-medium">Hostel Fee Payment</td>
                    <td className="px-3.5 py-2.5 text-right font-semibold text-slate-900">
                      {fmtInr(transaction.amount)}
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot className="bg-slate-50 divide-y divide-slate-200">
                <tr>
                  <td className="px-3.5 py-2 text-slate-600">Total Hostel Fees Generated (Till Date)</td>
                  <td className="px-3.5 py-2 text-right font-semibold text-slate-800">
                    {fmtInr(transaction.totalFeeSnapshot)}
                  </td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2 text-slate-600">Previous Outstanding Balance</td>
                  <td className="px-3.5 py-2 text-right font-semibold text-slate-800">
                    {fmtInr(transaction.previousOutstanding)}
                  </td>
                </tr>
                <tr className="bg-emerald-50/70">
                  <td className="px-3.5 py-2.5 font-bold text-emerald-900 text-sm">
                    Amount Received (This Receipt)
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-extrabold text-emerald-800 text-sm">
                    {fmtInr(transaction.amount)}
                  </td>
                </tr>
                <tr className="bg-amber-50/60">
                  <td className="px-3.5 py-2.5 font-bold text-slate-900 text-sm">
                    Remaining Outstanding Balance
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-extrabold text-rose-700 text-sm">
                    {fmtInr(transaction.remainingBalance)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {transaction.notes && (
            <div className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2 text-xs text-slate-700">
              <span className="font-semibold">Notes:</span> {transaction.notes}
            </div>
          )}

          {/* Signatures */}
          <div className="pt-8 grid grid-cols-2 gap-8 text-xs">
            <div className="border-t border-slate-400 pt-2">
              <div className="font-bold text-slate-800">Parent / Student Signature</div>
              <div className="text-slate-500 mt-0.5">Depositor Acknowledgement</div>
            </div>
            <div className="border-t border-slate-400 pt-2 text-right">
              <div className="font-bold text-[#0B245B]">Authorized Signature</div>
              <div className="text-slate-500 mt-0.5">
                {transaction.receivedBy} • {settings.shortName || 'S.V.N Gurukulam'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
