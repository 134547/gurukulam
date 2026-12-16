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
}) {
  const { settings, student, session, monthlyBills, externalBills } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 42;
  let y = 44;

  // School Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(11, 36, 91);
  doc.text(settings.schoolName || 'Swami Vivekanand Gurukulam Residential School', margin, y);

  // Badge top-right
  doc.setFillColor(11, 36, 91);
  doc.roundedRect(pageW - margin - 135, y - 16, 135, 24, 5, 5, 'F');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text('COMBINED FEE BILL', pageW - margin - 67.5, y - 1, { align: 'center' });

  y += 15;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(9.5);
  doc.setTextColor(16, 130, 88);
  if (settings.motto) {
    doc.text(settings.motto, margin, y);
    y += 12;
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90, 100, 115);
  doc.text(settings.address || '', margin, y);
  y += 12;

  doc.setDrawColor(11, 36, 91);
  doc.setLineWidth(1.4);
  doc.line(margin, y, pageW - margin, y);
  y += 20;

  // Student Details Strip
  doc.setFontSize(10);
  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'normal');
  doc.text('Student: ', margin, y);
  doc.setFont('helvetica', 'bold');
  doc.text(student.name.toUpperCase(), margin + 44, y);
  doc.setFont('helvetica', 'normal');
  doc.text(`Date: ${fmtFeeDate(new Date().toISOString().slice(0, 10))}`, pageW - margin, y, { align: 'right' });

  y += 16;
  doc.text(`Admission No: ${student.admissionNo || student.rollNo || '—'}`, margin, y);
  doc.text(`Class: ${student.className}   ·   Session: ${session}`, pageW - margin, y, { align: 'right' });
  y += 24;

  // Section 1: Monthly Fee
  doc.setFillColor(11, 36, 91);
  doc.roundedRect(margin, y - 11, 78, 16, 4, 4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text('MONTHLY FEE', margin + 39, y, { align: 'center' });
  doc.setFontSize(11);
  doc.setTextColor(11, 36, 91);
  doc.text('Monthly School Fee', margin + 86, y);
  y += 14;

  // Table header
  doc.setFillColor(11, 36, 91);
  doc.rect(margin, y, pageW - margin * 2, 22, 'F');
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.text('Bill Type', margin + 8, y + 14);
  doc.text('Month / Bill No', margin + 85, y + 14);
  doc.text('Due', margin + 295, y + 14, { align: 'right' });
  doc.text('Paid', margin + 360, y + 14, { align: 'right' });
  doc.text('Balance', margin + 430, y + 14, { align: 'right' });
  doc.text('Status', pageW - margin - 8, y + 14, { align: 'right' });
  y += 22;

  const unpaidMonthly = monthlyBills.filter((b) => b.remainingBalance > 0);
  const shownMonthly = unpaidMonthly.length > 0 ? unpaidMonthly : monthlyBills.slice(0, 6);
  const monthlyOutstanding = monthlyBills.reduce((s, b) => s + b.remainingBalance, 0);

  if (shownMonthly.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text('No monthly fee bills found.', margin + 8, y + 18);
    y += 26;
  } else {
    for (const b of shownMonthly) {
      if (y > 700) {
        doc.addPage();
        y = 50;
      }
      doc.setDrawColor(226, 232, 240);
      doc.rect(margin, y, pageW - margin * 2, 30);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(30, 41, 59);
      doc.text('Monthly Fee', margin + 8, y + 18);
      doc.setFont('helvetica', 'bold');
      doc.text(`${b.month} ${b.session}`, margin + 85, y + 13);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(b.billNo, margin + 85, y + 24);
      doc.setFontSize(9);
      doc.setTextColor(30, 41, 59);
      doc.text(fmtPdfInr(b.totalAmountDue), margin + 295, y + 18, { align: 'right' });
      doc.text(fmtPdfInr(b.amountPaid), margin + 360, y + 18, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.text(fmtPdfInr(b.remainingBalance), margin + 430, y + 18, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      doc.text(b.status, pageW - margin - 8, y + 18, { align: 'right' });
      y += 30;
    }
  }
  y += 16;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`Monthly Fee outstanding:   ${fmtPdfInr(monthlyOutstanding)}`, pageW - margin, y, { align: 'right' });
  y += 26;

  // Section 2: External Fee
  doc.setFillColor(11, 36, 91);
  doc.roundedRect(margin, y - 11, 82, 16, 4, 4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text('EXTERNAL FEE', margin + 41, y, { align: 'center' });
  doc.setFontSize(11);
  doc.setTextColor(11, 36, 91);
  doc.text('Dress, Books, Stationery etc.', margin + 90, y);
  y += 14;

  const unpaidExternal = externalBills.filter((b) => b.balanceAmount > 0);
  const externalOutstanding = externalBills.reduce((s, b) => s + b.balanceAmount, 0);

  if (unpaidExternal.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text('No unpaid external fee items.', margin, y + 12);
    y += 24;
  } else {
    doc.setFillColor(11, 36, 91);
    doc.rect(margin, y, pageW - margin * 2, 22, 'F');
    doc.setFontSize(9);
    doc.setTextColor(255, 255, 255);
    doc.text('Bill No / Date', margin + 8, y + 14);
    doc.text('Items', margin + 125, y + 14);
    doc.text('Total', margin + 315, y + 14, { align: 'right' });
    doc.text('Paid', margin + 375, y + 14, { align: 'right' });
    doc.text('Balance', margin + 435, y + 14, { align: 'right' });
    doc.text('Status', pageW - margin - 8, y + 14, { align: 'right' });
    y += 22;

    for (const b of unpaidExternal) {
      if (y > 700) {
        doc.addPage();
        y = 50;
      }
      doc.setDrawColor(226, 232, 240);
      doc.rect(margin, y, pageW - margin * 2, 28);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(30, 41, 59);
      doc.text(b.billNo, margin + 8, y + 12);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(fmtFeeDate(b.date), margin + 8, y + 22);
      doc.setFontSize(9);
      doc.setTextColor(30, 41, 59);
      doc.text(b.itemsSummary.slice(0, 34), margin + 125, y + 17);
      doc.text(fmtPdfInr(b.totalAmount), margin + 315, y + 17, { align: 'right' });
      doc.text(fmtPdfInr(b.paidAmount), margin + 375, y + 17, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.text(fmtPdfInr(b.balanceAmount), margin + 435, y + 17, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      doc.text(b.status, pageW - margin - 8, y + 17, { align: 'right' });
      y += 28;
    }
  }

  y += 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(`External Fee outstanding:   ${fmtPdfInr(externalOutstanding)}`, pageW - margin, y, { align: 'right' });
  y += 24;

  // Totals Summary Box
  const sumX = pageW - margin - 230;
  doc.setDrawColor(11, 36, 91);
  doc.setLineWidth(1.2);
  doc.line(sumX, y, pageW - margin, y);
  y += 16;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text('Monthly Fee balance', sumX, y);
  doc.text(fmtPdfInr(monthlyOutstanding), pageW - margin, y, { align: 'right' });
  y += 16;
  doc.text('External Fee balance', sumX, y);
  doc.text(fmtPdfInr(externalOutstanding), pageW - margin, y, { align: 'right' });
  y += 10;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.8);
  doc.line(sumX, y, pageW - margin, y);
  y += 18;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(11, 36, 91);
  doc.text('Total outstanding', sumX, y);
  doc.text(fmtPdfInr(monthlyOutstanding + externalOutstanding), pageW - margin, y, { align: 'right' });

  y += 28;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Payments for Monthly Fee and External Fee are recorded separately against their own bills.', margin, y);

  y += 46;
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
  doc.text(`Student: ${payment.studentName} (${payment.className} · Adm: ${payment.admissionNo || '—'})`, m, y);
  doc.text(`Session: ${payment.session}`, w - m, y, { align: 'right' });
  y += 18;
  doc.text(`Fee Type: ${payment.billKind === 'monthly' ? 'Monthly School Fee' : 'External Fee'}`, m, y);
  doc.text(`Bill No: ${payment.billNo}`, w - m, y, { align: 'right' });
  y += 18;
  doc.text(`Months / Items: ${payment.monthsLabel}`, m, y);
  doc.text(`Status: ${payment.status}`, w - m, y, { align: 'right' });
  y += 24;

  doc.setFillColor(238, 242, 255);
  doc.roundedRect(m, y, w - m * 2, 42, 6, 6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(11, 36, 91);
  doc.text(`Amount Paid (${payment.method}${payment.reference ? ` · Ref: ${payment.reference}` : ''})`, m + 14, y + 25);
  doc.setFontSize(14);
  doc.text(fmtPdfInr(payment.amount), w - m - 14, y + 26, { align: 'right' });
  y += 66;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Collected by: ${payment.recordedBy}`, m, y);
  doc.text('Authorised Signatory', w - m, y, { align: 'right' });

  doc.save(`Fee_Receipt_${payment.receiptNo}.pdf`);
}
