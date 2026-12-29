import jsPDF from 'jspdf';
import type { SchoolSettings, StudentRecord } from '../../types/school';
import type {
  SchoolBillStatus,
  SchoolExternalFeeBill,
  SchoolFeePaymentRecord,
  SchoolMonthlyBill,
} from '../../types/schoolFee';

export function fmtInr2(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₹${safe.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function fmtPdfInr(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `Rs. ${safe.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function fmtFeeDate(iso?: string): string {
  if (!iso) return '—';
  const parts = iso.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return iso;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function billStatusBadgeClass(status: SchoolBillStatus): string {
  if (status === 'Paid') return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
  if (status === 'Partially Paid') return 'bg-amber-50 text-amber-800 border border-amber-200';
  return 'bg-rose-50 text-rose-700 border border-rose-200';
}

export function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escapeCell = (v: string | number): string => {
    const s = String(v ?? '');
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function downloadCombinedFeeBillPdf(params: {
  settings: SchoolSettings;
  student: StudentRecord;
  session: string;
  monthlyBills: SchoolMonthlyBill[];
  externalBills: SchoolExternalFeeBill[];
  payments?: SchoolFeePaymentRecord[];
  onlyUnpaid?: boolean;
}) {
  const {
    settings,
    student,
    session,
    monthlyBills,
    externalBills,
    payments = [],
    onlyUnpaid = false,
  } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 38;
  let y = 42;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageH - 44) {
      doc.addPage();
      y = 42;
    }
  };

  // School Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16.5);
  doc.setTextColor(11, 36, 91);
  doc.text(settings.schoolName || 'Swami Vivekanand Gurukulam Residential School', margin, y);

  // Badge top-right
  doc.setFillColor(11, 36, 91);
  doc.roundedRect(pageW - margin - 148, y - 16, 148, 24, 5, 5, 'F');
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.text('COMBINED FEE BILL', pageW - margin - 74, y - 1, { align: 'center' });

  y += 14;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(9);
  doc.setTextColor(16, 130, 88);
  if (settings.motto) {
    doc.text(settings.motto, margin, y);
    y += 11;
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(90, 100, 115);
  if (settings.address) {
    doc.text(settings.address, margin, y);
    y += 11;
  }

  doc.setDrawColor(11, 36, 91);
  doc.setLineWidth(1.4);
  doc.line(margin, y, pageW - margin, y);
  y += 16;

  // Student Details Card
  doc.setFillColor(244, 247, 252);
  doc.roundedRect(margin, y - 8, pageW - margin * 2, 46, 5, 5, 'F');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'normal');
  doc.text('Student:', margin + 10, y + 6);
  doc.setFont('helvetica', 'bold');
  doc.text(student.name.toUpperCase(), margin + 52, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Date: ${fmtFeeDate(new Date().toISOString().slice(0, 10))}   |   ${onlyUnpaid ? 'Unpaid Dues' : 'Full Fee Statement (Pura Hisab)'}`,
    pageW - margin - 10,
    y + 6,
    { align: 'right' }
  );

  doc.text(
    `Adm No: ${student.admissionNo || '—'}   |   Roll: ${student.rollNo || '—'}${student.fatherName ? `   |   Father: ${student.fatherName}` : ''}`,
    margin + 10,
    y + 24
  );
  doc.text(
    `Class: ${student.className}   |   Session: ${session}`,
    pageW - margin - 10,
    y + 24,
    { align: 'right' }
  );
  y += 52;

  const shownMonthly = onlyUnpaid
    ? monthlyBills.filter((b) => b.remainingBalance > 0)
    : monthlyBills;
  const monthlyBilledTotal = monthlyBills.reduce((s, b) => s + b.totalAmountDue, 0);
  const monthlyPaidTotal = monthlyBills.reduce((s, b) => s + b.amountPaid, 0);
  const monthlyOutstanding = monthlyBills.reduce((s, b) => s + b.remainingBalance, 0);

  // Section 1: Monthly Fee
  ensureSpace(64);
  doc.setFillColor(11, 36, 91);
  doc.roundedRect(margin, y - 11, 78, 16, 4, 4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text('MONTHLY FEE', margin + 39, y, { align: 'center' });
  doc.setFontSize(10.5);
  doc.setTextColor(11, 36, 91);
  doc.text('1. Monthly School Fee Statement', margin + 86, y);
  y += 12;

  // Table header
  doc.setFillColor(11, 36, 91);
  doc.rect(margin, y, pageW - margin * 2, 20, 'F');
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text('Month / Session', margin + 8, y + 13);
  doc.text('Bill No / Date', margin + 125, y + 13);
  doc.text('Due', margin + 310, y + 13, { align: 'right' });
  doc.text('Paid', margin + 375, y + 13, { align: 'right' });
  doc.text('Balance', margin + 445, y + 13, { align: 'right' });
  doc.text('Status', pageW - margin - 8, y + 13, { align: 'right' });
  y += 20;

  if (shownMonthly.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(onlyUnpaid ? 'No unpaid monthly fee bills.' : 'No monthly fee bills generated yet.', margin + 8, y + 16);
    y += 24;
  } else {
    for (const b of shownMonthly) {
      ensureSpace(30);
      doc.setDrawColor(226, 232, 240);
      doc.rect(margin, y, pageW - margin * 2, 26);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(30, 41, 59);
      doc.text(`${b.month}`.slice(0, 22), margin + 8, y + 11);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`Session ${b.session}${b.previousBalance > 0 ? ` · Prev ${fmtPdfInr(b.previousBalance)}` : ''}`, margin + 8, y + 21);

      doc.setFontSize(8);
      doc.setTextColor(30, 41, 59);
      doc.text(b.billNo, margin + 125, y + 11);
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(fmtFeeDate(b.billDate), margin + 125, y + 21);

      doc.setFontSize(8.5);
      doc.setTextColor(30, 41, 59);
      doc.text(fmtPdfInr(b.totalAmountDue), margin + 310, y + 16, { align: 'right' });
      doc.setTextColor(21, 128, 61);
      doc.text(fmtPdfInr(b.amountPaid), margin + 375, y + 16, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(b.remainingBalance > 0 ? 185 : 21, b.remainingBalance > 0 ? 28 : 128, b.remainingBalance > 0 ? 28 : 61);
      doc.text(fmtPdfInr(b.remainingBalance), margin + 445, y + 16, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(b.status, pageW - margin - 8, y + 16, { align: 'right' });
      y += 26;
    }
  }
  y += 12;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Monthly Subtotal — Billed: ${fmtPdfInr(monthlyBilledTotal)}   |   Paid: ${fmtPdfInr(monthlyPaidTotal)}   |   Balance: ${fmtPdfInr(monthlyOutstanding)}`,
    pageW - margin,
    y,
    { align: 'right' }
  );
  y += 22;

  // Section 2: External Fee
  const shownExternal = onlyUnpaid
    ? externalBills.filter((b) => b.balanceAmount > 0)
    : externalBills;
  const externalBilledTotal = externalBills.reduce((s, b) => s + b.totalAmount, 0);
  const externalPaidTotal = externalBills.reduce((s, b) => s + b.paidAmount, 0);
  const externalOutstanding = externalBills.reduce((s, b) => s + b.balanceAmount, 0);

  ensureSpace(64);
  doc.setFillColor(180, 83, 9);
  doc.roundedRect(margin, y - 11, 84, 16, 4, 4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text('EXTERNAL FEE', margin + 42, y, { align: 'center' });
  doc.setFontSize(10.5);
  doc.setTextColor(11, 36, 91);
  doc.text('2. External Fees (Dress, Books, Stationery, Exam etc.)', margin + 92, y);
  y += 12;

  if (shownExternal.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(
      onlyUnpaid ? 'No unpaid external fee items.' : 'No external fee bills added for this student.',
      margin + 8,
      y + 12
    );
    y += 24;
  } else {
    doc.setFillColor(11, 36, 91);
    doc.rect(margin, y, pageW - margin * 2, 20, 'F');
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    doc.text('Bill No / Date', margin + 8, y + 13);
    doc.text('Combined Items Breakdown', margin + 108, y + 13);
    doc.text('Total', margin + 310, y + 13, { align: 'right' });
    doc.text('Paid', margin + 375, y + 13, { align: 'right' });
    doc.text('Balance', margin + 445, y + 13, { align: 'right' });
    doc.text('Status', pageW - margin - 8, y + 13, { align: 'right' });
    y += 20;

    for (const b of shownExternal) {
      const itemizedText =
        b.items.length > 0
          ? b.items
              .map((it) => {
                const qty = Math.max(1, it.quantity || 1);
                const lineAmt = it.amount * qty;
                return `${it.name}${qty > 1 ? ` x${qty}` : ''} (${fmtPdfInr(lineAmt)})`;
              })
              .join(', ')
          : b.itemsSummary;
      const wrappedItems = doc.splitTextToSize(itemizedText || 'External Fee', 165) as string[];
      const rowH = Math.max(26, wrappedItems.length * 10 + 10);
      ensureSpace(rowH + 6);

      doc.setDrawColor(226, 232, 240);
      doc.rect(margin, y, pageW - margin * 2, rowH);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(30, 41, 59);
      doc.text(b.billNo, margin + 8, y + 11);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(fmtFeeDate(b.date), margin + 8, y + 21);

      doc.setFontSize(8);
      doc.setTextColor(30, 41, 59);
      doc.text(wrappedItems, margin + 108, y + 11);

      doc.setFontSize(8.5);
      doc.text(fmtPdfInr(b.totalAmount), margin + 310, y + 15, { align: 'right' });
      doc.setTextColor(21, 128, 61);
      doc.text(fmtPdfInr(b.paidAmount), margin + 375, y + 15, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(b.balanceAmount > 0 ? 185 : 21, b.balanceAmount > 0 ? 28 : 128, b.balanceAmount > 0 ? 28 : 61);
      doc.text(fmtPdfInr(b.balanceAmount), margin + 445, y + 15, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(b.status, pageW - margin - 8, y + 15, { align: 'right' });
      y += rowH;
    }
  }

  y += 12;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `External Subtotal — Billed: ${fmtPdfInr(externalBilledTotal)}   |   Paid: ${fmtPdfInr(externalPaidTotal)}   |   Balance: ${fmtPdfInr(externalOutstanding)}`,
    pageW - margin,
    y,
    { align: 'right' }
  );
  y += 22;

  // Section 3: Confirmed Payment Receipts (Pura Hisab)
  const confirmedPayments = payments.filter((p) => p.status === 'Confirmed');
  if (confirmedPayments.length > 0 && !onlyUnpaid) {
    ensureSpace(64);
    doc.setFillColor(16, 130, 88);
    doc.roundedRect(margin, y - 11, 86, 16, 4, 4, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text('PAID RECEIPTS', margin + 43, y, { align: 'center' });
    doc.setFontSize(10.5);
    doc.setTextColor(11, 36, 91);
    doc.text('3. Confirmed Payment History (Jama Hisab)', margin + 94, y);
    y += 12;

    doc.setFillColor(15, 23, 42);
    doc.rect(margin, y, pageW - margin * 2, 18, 'F');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text('Receipt No', margin + 8, y + 12);
    doc.text('Date', margin + 108, y + 12);
    doc.text('Against Bill / Details', margin + 185, y + 12);
    doc.text('Mode', margin + 390, y + 12);
    doc.text('Paid Amount', pageW - margin - 8, y + 12, { align: 'right' });
    y += 18;

    for (const p of confirmedPayments) {
      ensureSpace(22);
      doc.setDrawColor(226, 232, 240);
      doc.rect(margin, y, pageW - margin * 2, 20);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(11, 36, 91);
      doc.text(p.receiptNo, margin + 8, y + 13);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(fmtFeeDate(p.date), margin + 108, y + 13);
      doc.setTextColor(30, 41, 59);
      doc.text(
        `${p.billKind === 'monthly' ? 'Monthly' : 'External'} · ${p.monthsLabel} (${p.billNo})`.slice(0, 42),
        margin + 185,
        y + 13
      );
      doc.text(p.method, margin + 390, y + 13);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(21, 128, 61);
      doc.text(fmtPdfInr(p.amount), pageW - margin - 8, y + 13, { align: 'right' });
      y += 20;
    }
    y += 16;
  }

  // Grand Combined Account Summary Box ("Pura Hisab")
  const grandTotalBilled = monthlyBilledTotal + externalBilledTotal;
  const grandTotalPaid = monthlyPaidTotal + externalPaidTotal;
  const grandTotalBalance = monthlyOutstanding + externalOutstanding;

  ensureSpace(140);
  const boxW = 290;
  const sumX = pageW - margin - boxW;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(11, 36, 91);
  doc.setLineWidth(1.2);
  doc.roundedRect(sumX, y, boxW, 98, 6, 6, 'FD');

  let sy = y + 18;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(11, 36, 91);
  doc.text('GRAND COMBINED HISAB (MONTHLY + EXTERNAL)', sumX + 12, sy);
  sy += 15;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text('Monthly Fee Billed / Bal:', sumX + 12, sy);
  doc.text(`${fmtPdfInr(monthlyBilledTotal)} / ${fmtPdfInr(monthlyOutstanding)}`, pageW - margin - 12, sy, { align: 'right' });
  sy += 14;

  doc.text('External Fee Billed / Bal:', sumX + 12, sy);
  doc.text(`${fmtPdfInr(externalBilledTotal)} / ${fmtPdfInr(externalOutstanding)}`, pageW - margin - 12, sy, { align: 'right' });
  sy += 14;

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('Grand Total Billed:', sumX + 12, sy);
  doc.text(fmtPdfInr(grandTotalBilled), pageW - margin - 12, sy, { align: 'right' });
  sy += 14;

  doc.setTextColor(21, 128, 61);
  doc.text('Total Amount Paid (Jama):', sumX + 12, sy);
  doc.text(`- ${fmtPdfInr(grandTotalPaid)}`, pageW - margin - 12, sy, { align: 'right' });
  sy += 16;

  doc.setFontSize(11);
  doc.setTextColor(grandTotalBalance > 0 ? 185 : 21, grandTotalBalance > 0 ? 28 : 128, grandTotalBalance > 0 ? 28 : 61);
  doc.text('Net Payable Balance:', sumX + 12, sy);
  doc.text(fmtPdfInr(grandTotalBalance), pageW - margin - 12, sy, { align: 'right' });

  y += 116;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'This combined statement includes Monthly School Fees, External Fees (Dress, Books, etc.), and Confirmed Payment Receipts.',
    margin,
    y
  );

  y += 38;
  doc.setTextColor(71, 85, 105);
  doc.setFontSize(9.5);
  doc.text("Parent's signature", margin, y);
  doc.text('Authorised signatory', pageW - margin, y, { align: 'right' });

  const safeName = student.name.replace(/[^a-zA-Z0-9]+/g, '_');
  doc.save(`Combined_Fee_Bill_${safeName}_${session.replace(/[^a-zA-Z0-9-]+/g, '_')}.pdf`);
}

export function downloadSchoolReceiptPdf(settings: SchoolSettings, payment: SchoolFeePaymentRecord) {
  const doc = new jsPDF({ unit: 'pt', format: 'a5', orientation: 'landscape' });
  const w = doc.internal.pageSize.getWidth();
  const m = 34;
  let y = 38;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(11, 36, 91);
  doc.text(settings.schoolName || 'Swami Vivekanand Gurukulam Residential School', m, y);

  doc.setFillColor(11, 36, 91);
  doc.roundedRect(w - m - 110, y - 14, 110, 22, 4, 4, 'F');
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.text('FEE RECEIPT', w - m - 55, y, { align: 'center' });

  y += 14;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(settings.address || '', m, y);
  y += 10;
  doc.setDrawColor(11, 36, 91);
  doc.setLineWidth(1.2);
  doc.line(m, y, w - m, y);
  y += 22;

  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.text(`Receipt No: ${payment.receiptNo}`, m, y);
  doc.setFont('helvetica', 'normal');
  doc.text(`Date: ${fmtFeeDate(payment.date)}`, w - m, y, { align: 'right' });
  y += 18;
  doc.text(
    `Student: ${payment.studentName} (${payment.className}${payment.rollNo ? ` · Roll: ${payment.rollNo}` : ''} · Adm: ${payment.admissionNo || '—'})`,
    m,
    y
  );
  doc.text(`Session: ${payment.session}`, w - m, y, { align: 'right' });
  y += 18;
  doc.text(`Fee Type: ${payment.billKind === 'monthly' ? 'Monthly School Fee' : 'External Fee'}`, m, y);
  doc.text(`Bill No: ${payment.billNo}`, w - m, y, { align: 'right' });
  y += 18;
  doc.text(`Months / Items: ${payment.monthsLabel}`, m, y);
  doc.text(`Status: ${payment.status}${payment.verifiedPayment ? ' (Verified)' : ''}`, w - m, y, { align: 'right' });
  y += 22;

  doc.setFillColor(238, 242, 255);
  doc.roundedRect(m, y, w - m * 2, 46, 6, 6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(11, 36, 91);
  doc.text(`Amount Paid (${payment.method}${payment.reference ? ` · Ref: ${payment.reference}` : ''})`, m + 14, y + 20);
  doc.setFontSize(14);
  doc.text(fmtPdfInr(payment.amount), w - m - 14, y + 21, { align: 'right' });
  if (typeof payment.remainingBalanceAfter === 'number') {
    doc.setFontSize(9.5);
    doc.setTextColor(payment.remainingBalanceAfter > 0 ? 190 : 5, payment.remainingBalanceAfter > 0 ? 18 : 150, payment.remainingBalanceAfter > 0 ? 60 : 105);
    doc.text(
      `Remaining Balance on Bill: ${fmtPdfInr(payment.remainingBalanceAfter)}`,
      m + 14,
      y + 38
    );
  }
  y += 70;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Collected by: ${payment.recordedBy}`, m, y);
  doc.text('Authorised Signatory', w - m, y, { align: 'right' });

  doc.save(`Fee_Receipt_${payment.receiptNo}.pdf`);
}
