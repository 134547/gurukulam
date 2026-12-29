import React, { useState } from 'react';
import { CheckCircle2, Download, Loader2, Printer, ShieldCheck, X } from 'lucide-react';
import {
  SCHOOL_EMBLEM_URL,
  type FeePaymentEntry,
  type SchoolSettings,
  type StudentRecord,
} from '../../types/school';
import {
  downloadStudentPaymentReceiptPdf,
  fmtFeePortalDate,
  fmtInr,
} from './feePortalPdf';

interface FeeReceiptModalProps {
  settings: SchoolSettings;
  student: StudentRecord;
  payment: FeePaymentEntry;
  totalFee: number;
  totalPaid: number;
  remainingAfter: number;
  onClose: () => void;
}

export const FeeReceiptModal: React.FC<FeeReceiptModalProps> = ({
  settings,
  student,
  payment,
  totalFee,
  totalPaid,
  remainingAfter,
  onClose,
}) => {
  const [downloading, setDownloading] = useState(false);
  const [logoErr, setLogoErr] = useState(false);

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      await downloadStudentPaymentReceiptPdf({
        settings,
        logoUrl: SCHOOL_EMBLEM_URL,
        student,
        payment,
        totalFee,
        totalPaid,
        remainingAfter,
      });
    } finally {
      setDownloading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const displayRoll = payment.rollNo || student.rollNo || '—';
  const receiptNo = payment.receiptNo || payment.id.slice(-8).toUpperCase();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto print:bg-white print:p-0">
      <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden print:shadow-none print:border-slate-300">
        {/* Top Action Bar (hidden when printing) */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 bg-[#0b245b] text-white print:hidden">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0" />
            <span className="font-semibold text-sm truncate">Official Fee Receipt Generated</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#e5a91f] hover:bg-[#d49a16] text-[#0b245b] font-bold text-xs px-3 py-1.5 transition disabled:opacity-60 cursor-pointer"
            >
              {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              Download PDF
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold text-xs px-3 py-1.5 transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              className="p-1.5 rounded-lg hover:bg-white/15 text-white/90 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Receipt Paper */}
        <div className="p-5 sm:p-7">
          <div className="rounded-xl border-2 border-[#0b245b] p-4 sm:p-6 relative">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200">
              <div className="flex items-center gap-3.5">
                {!logoErr ? (
                  <img
                    src={SCHOOL_EMBLEM_URL}
                    alt={settings.schoolName || 'School Logo'}
                    onError={() => setLogoErr(true)}
                    className="w-14 h-14 object-contain rounded-xl border border-slate-200 bg-white p-1 shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-xl bg-[#0b245b] text-white font-bold text-lg flex items-center justify-center shrink-0">
                    SVN
                  </div>
                )}
                <div>
                  <h2 className="text-lg sm:text-xl font-extrabold text-[#0b245b] leading-tight">
                    {settings.schoolName || 'S.V.N. Gurukulam Residential School'}
                  </h2>
                  {settings.motto && (
                    <p className="text-xs italic text-emerald-700 mt-0.5">{settings.motto}</p>
                  )}
                  {settings.address && (
                    <p className="text-[11px] text-slate-500 mt-0.5">{settings.address}</p>
                  )}
                </div>
              </div>
              <div className="sm:text-right shrink-0">
                <span className="inline-block rounded-lg bg-[#0b245b] text-white text-[11px] font-bold tracking-wider px-3 py-1">
                  FEE RECEIPT
                </span>
                <div className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 sm:justify-end w-full">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Verified Payment
                </div>
              </div>
            </div>

            {/* Meta Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 py-3.5 text-xs border-b border-dashed border-slate-200">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Receipt No</p>
                <p className="font-mono font-bold text-slate-900 mt-0.5">{receiptNo}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Payment Date</p>
                <p className="font-semibold text-slate-900 mt-0.5">{fmtFeePortalDate(payment.date)}</p>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Payment Method</p>
                <p className="font-semibold text-slate-900 mt-0.5">{payment.mode}</p>
              </div>
            </div>

            {/* Student Box */}
            <div className="mt-4 rounded-xl bg-slate-50 border border-slate-200 p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-xs">
              <div className="flex justify-between gap-2 sm:block">
                <span className="text-slate-500">Student Name</span>
                <p className="font-bold text-[#0b245b] text-sm">{student.name}</p>
              </div>
              <div className="flex justify-between gap-2 sm:block">
                <span className="text-slate-500">Admission Number</span>
                <p className="font-mono font-semibold text-slate-900">{student.admissionNo || '—'}</p>
              </div>
              <div className="flex justify-between gap-2 sm:block">
                <span className="text-slate-500">Class & Roll Number</span>
                <p className="font-semibold text-slate-900">
                  {student.className} &nbsp;|&nbsp; Roll: {displayRoll}
                </p>
              </div>
              <div className="flex justify-between gap-2 sm:block">
                <span className="text-slate-500">Father's Name</span>
                <p className="font-semibold text-slate-900">{student.fatherName || '—'}</p>
              </div>
              <div className="flex justify-between gap-2 sm:block">
                <span className="text-slate-500">Fee Purpose</span>
                <p className="font-semibold text-slate-900">{payment.monthLabel || 'Tuition Fee'}</p>
              </div>
              {payment.reference && (
                <div className="flex justify-between gap-2 sm:block">
                  <span className="text-slate-500">Transaction / Ref No</span>
                  <p className="font-mono font-semibold text-slate-900">{payment.reference}</p>
                </div>
              )}
            </div>

            {/* Amount Cards */}
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total Fees</p>
                <p className="text-sm sm:text-base font-extrabold text-slate-800 mt-1">{fmtInr(totalFee)}</p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-center">
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Amount Paid</p>
                <p className="text-sm sm:text-base font-extrabold text-emerald-700 mt-1">{fmtInr(payment.amount)}</p>
              </div>
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-center">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#0b245b]">Total Paid</p>
                <p className="text-sm sm:text-base font-extrabold text-[#0b245b] mt-1">{fmtInr(totalPaid)}</p>
              </div>
              <div
                className={`rounded-xl border p-3 text-center ${
                  remainingAfter > 0
                    ? 'border-rose-200 bg-rose-50'
                    : 'border-emerald-200 bg-emerald-50'
                }`}
              >
                <p
                  className={`text-[10px] font-bold uppercase tracking-wider ${
                    remainingAfter > 0 ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  Remaining
                </p>
                <p
                  className={`text-sm sm:text-base font-extrabold mt-1 ${
                    remainingAfter > 0 ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {fmtInr(remainingAfter)}
                </p>
              </div>
            </div>

            {payment.note && (
              <p className="mt-3 text-xs italic text-slate-600">
                <span className="font-semibold not-italic text-slate-700">Remarks:</span> {payment.note}
              </p>
            )}

            {/* Signatures */}
            <div className="mt-8 pt-4 border-t border-slate-200 flex items-end justify-between gap-4 text-[11px] text-slate-600">
              <div>
                <p className="font-semibold text-slate-800">{payment.recordedBy || 'Authorized Officer'}</p>
                <p className="text-slate-400">Collected By</p>
              </div>
              <div className="text-right">
                <div className="w-36 border-b border-slate-400 mb-1" />
                <p className="text-slate-500 font-medium">Authorised Signatory & Seal</p>
              </div>
            </div>
          </div>

          <p className="text-center text-[10px] text-slate-400 mt-3">
            Computer-generated official fee receipt · S.V.N. Gurukulam School Fees Management System
          </p>
        </div>
      </div>
    </div>
  );
};
