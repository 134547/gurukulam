import jsPDF from 'jspdf';
import type {
  ClassFeeConfig,
  FeePaymentEntry,
  SchoolSettings,
  StudentFeeRecord,
  StudentRecord,
} from '../../types/school';

export type StudentFeeStatus = 'Paid' | 'Partial Paid' | 'Pending';

export interface ComputedStudentFeeRow {
  student: StudentRecord;
  className: string;
  monthlyFee: number;
  quarterlyFee: number;
  annualFee: number;
  baseTotalFee: number;
  discount: number;
  totalFee: number;
  paidFee: number;
  remainingFee: number;
  status: StudentFeeStatus;
  payments: FeePaymentEntry[];
  planRecord?: StudentFeeRecord;
  classConfig?: ClassFeeConfig;
}

export function roundMoney(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

export function fmtInr(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const hasDecimals = Math.abs(safe - Math.round(safe)) > 0.001;
  return `₹${safe.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export function fmtPdfRs(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `Rs. ${safe.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function fmtFeePortalDate(iso?: string): string {
  if (!iso) return '—';
  const clean = iso.slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return iso;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function feeStatusBadgeClass(status: StudentFeeStatus): string {
  if (status === 'Paid') return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
  if (status === 'Partial Paid') return 'bg-amber-50 text-amber-800 border border-amber-200';
  return 'bg-rose-50 text-rose-700 border border-rose-200';
}

export function normalizeClassKey(raw: string): string {
  return String(raw || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function computeStudentFeeRows(
  students: StudentRecord[],
  classFees: ClassFeeConfig[],
  studentFees: StudentFeeRecord[]
): ComputedStudentFeeRow[] {
  const classFeeMap = new Map<string, ClassFeeConfig>();
  for (const cfg of classFees) {
    if (cfg.className) {
      classFeeMap.set(normalizeClassKey(cfg.className), cfg);
    }
  }
  const studentFeeMap = new Map<string, StudentFeeRecord>();
  for (const rec of studentFees) {
    if (rec.studentId) {
      studentFeeMap.set(rec.studentId, rec);
    }
  }

  return [...students]
    .sort((a, b) => {
      const clsCmp = a.className.localeCompare(b.className, undefined, { numeric: true });
      if (clsCmp !== 0) return clsCmp;
      return a.name.localeCompare(b.name);
    })
    .map((student) => {
      const classConfig = classFeeMap.get(normalizeClassKey(student.className));
      const planRecord = studentFeeMap.get(student.id);
      const monthlyFee = roundMoney(Math.max(0, Number(classConfig?.monthlyFee ?? 0)));
      const quarterlyFee = roundMoney(
        Math.max(0, Number(classConfig?.quarterlyFee ?? monthlyFee * 3))
      );
      const annualFee = roundMoney(Math.max(0, Number(classConfig?.annualFee ?? 0)));
      const classTotal = roundMoney(Math.max(0, Number(classConfig?.totalFee ?? 0)));

      const hasCustomTotal =
        planRecord?.customTotalFee !== null && planRecord?.customTotalFee !== undefined;
      const baseTotalFee = roundMoney(
        Math.max(0, hasCustomTotal ? Number(planRecord!.customTotalFee) : classTotal)
      );
      const discount = roundMoney(Math.max(0, Number(planRecord?.discount ?? 0)));
      const totalFee = roundMoney(Math.max(0, baseTotalFee - discount));

      const payments = Array.isArray(planRecord?.payments) ? planRecord!.payments : [];
      const paidFee = roundMoney(
        payments.reduce(
          (sum, p) => sum + (Number.isFinite(Number(p.amount)) ? Math.max(0, Number(p.amount)) : 0),
          0
        )
      );
      const remainingFee = roundMoney(Math.max(0, totalFee - paidFee));

      let status: StudentFeeStatus = 'Pending';
      if (paidFee >= totalFee && (totalFee > 0 || paidFee > 0)) {
        status = 'Paid';
      } else if (paidFee > 0 && remainingFee > 0) {
        status = 'Partial Paid';
      } else {
        status = 'Pending';
      }

      return {
        student,
        className: student.className,
        monthlyFee,
        quarterlyFee,
        annualFee,
        baseTotalFee,
        discount,
        totalFee,
        paidFee,
        remainingFee,
        status,
        payments,
        planRecord,
        classConfig,
      };
    });
}

function escapeCsvCell(value: string | number): string {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportFeeCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>
): void {
  const csv = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ].join('\n');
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

export async function loadLogoDataUrl(url?: string): Promise<string | undefined> {
  if (!url) return undefined;
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) return undefined;
    const blob = await res.blob();
    return await new Promise<string | undefined>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : undefined);
      reader.onerror = () => resolve(undefined);
      reader.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

export async function downloadStudentPaymentReceiptPdf(params: {
  settings: SchoolSettings;
  logoUrl?: string;
  student: StudentRecord;
  payment: FeePaymentEntry;
  totalFee: number;
  totalPaid: number;
  remainingAfter: number;
}): Promise<void> {
  const { settings, logoUrl, student, payment, totalFee, totalPaid, remainingAfter } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a5', orientation: 'landscape' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 28;

  // Outer institutional border
  doc.setDrawColor(11, 36, 91);
  doc.setLineWidth(1.5);
  doc.roundedRect(14, 14, pageW - 28, pageH - 28, 6, 6, 'S');
  doc.setDrawColor(229, 169, 31);
  doc.setLineWidth(0.75);
  doc.roundedRect(18, 18, pageW - 36, pageH - 36, 4, 4, 'S');

  // Header band
  let textStartX = margin;
  const logoData = await loadLogoDataUrl(logoUrl);
  if (logoData) {
    try {
      const fmt = logoData.includes('image/jpeg') ? 'JPEG' : 'PNG';
      doc.addImage(logoData, fmt, margin, 26, 40, 40);
      textStartX = margin + 48;
    } catch {
      textStartX = margin;
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(11, 36, 91);
  doc.text(settings.schoolName || 'S.V.N. Gurukulam Residential School', textStartX, 40);

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(5, 130, 88);
  if (settings.motto) {
    doc.text(settings.motto, textStartX, 51);
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(90, 100, 115);
  if (settings.address) {
    doc.text(settings.address, textStartX, 62);
  }

  // Official receipt badge
  doc.setFillColor(11, 36, 91);
  doc.roundedRect(pageW - margin - 118, 28, 118, 22, 4, 4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text('FEE RECEIPT', pageW - margin - 59, 42, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(5, 120, 80);
  doc.text('VERIFIED PAYMENT', pageW - margin - 59, 60, { align: 'center' });

  doc.setDrawColor(11, 36, 91);
  doc.setLineWidth(1);
  doc.line(margin, 74, pageW - margin, 74);

  // Meta strip
  let y = 90;
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'bold');
  doc.text(`Receipt No: ${payment.receiptNo || payment.id.slice(-8).toUpperCase()}`, margin, y);
  doc.text(`Payment Date: ${fmtFeePortalDate(payment.date)}`, pageW / 2, y, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.text(`Method: ${payment.mode}`, pageW - margin, y, { align: 'right' });

  // Student Details Box
  y += 12;
  doc.setFillColor(244, 247, 252);
  doc.setDrawColor(214, 224, 240);
  doc.roundedRect(margin, y, pageW - margin * 2, 56, 4, 4, 'FD');

  const rollDisplay = payment.rollNo || student.rollNo || '—';
  doc.setFontSize(8.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Student Name:', margin + 10, y + 17);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(11, 36, 91);
  doc.text(student.name.toUpperCase(), margin + 76, y + 17);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Admission No:', pageW / 2 + 20, y + 17);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(student.admissionNo || '—', pageW / 2 + 84, y + 17);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Class / Roll No:', margin + 10, y + 34);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`${student.className}  |  Roll: ${rollDisplay}`, margin + 76, y + 34);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Father Name:', pageW / 2 + 20, y + 34);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(student.fatherName || '—', pageW / 2 + 84, y + 34);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Fee Purpose:', margin + 10, y + 49);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(payment.monthLabel || 'Tuition Fee', margin + 76, y + 49);

  if (payment.reference) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text('Ref / UTR:', pageW / 2 + 20, y + 49);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(payment.reference, pageW / 2 + 84, y + 49);
  }

  // Payment breakdown table
  y += 72;
  const colW = (pageW - margin * 2) / 4;
  const boxes = [
    { label: 'TOTAL FEES', value: fmtPdfRs(totalFee), bg: [248, 250, 252] as const, fg: [15, 23, 42] as const },
    { label: 'AMOUNT PAID NOW', value: fmtPdfRs(payment.amount), bg: [236, 253, 245] as const, fg: [4, 120, 87] as const },
    { label: 'TOTAL PAID SO FAR', value: fmtPdfRs(totalPaid), bg: [239, 246, 255] as const, fg: [11, 36, 91] as const },
    { label: 'REMAINING BALANCE', value: fmtPdfRs(remainingAfter), bg: remainingAfter > 0 ? [255, 241, 242] as const : [236, 253, 245] as const, fg: remainingAfter > 0 ? [190, 18, 60] as const : [4, 120, 87] as const },
  ];

  boxes.forEach((box, idx) => {
    const bx = margin + idx * colW;
    doc.setFillColor(box.bg[0], box.bg[1], box.bg[2]);
    doc.setDrawColor(214, 224, 240);
    doc.roundedRect(bx + (idx === 0 ? 0 : 3), y, colW - 6, 46, 4, 4, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(100, 116, 139);
    doc.text(box.label, bx + colW / 2, y + 15, { align: 'center' });
    doc.setFontSize(10.5);
    doc.setTextColor(box.fg[0], box.fg[1], box.fg[2]);
    doc.text(box.value, bx + colW / 2, y + 33, { align: 'center' });
  });

  if (payment.note) {
    y += 60;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(`Remarks: ${payment.note}`, margin, y);
  }

  // Footer signatures
  const sigY = pageH - 46;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.75);
  doc.line(margin, sigY, margin + 150, sigY);
  doc.line(pageW - margin - 150, sigY, pageW - margin, sigY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Collected By: ${payment.recordedBy || 'Authorized Officer'}`, margin, sigY + 12);
  doc.text('Authorised Signatory / Seal', pageW - margin, sigY + 12, { align: 'right' });

  doc.setFontSize(6.8);
  doc.setTextColor(148, 163, 184);
  doc.text('This is a computer-generated official fee receipt. Please retain for future reference.', pageW / 2, pageH - 22, {
    align: 'center',
  });

  const safeReceipt = (payment.receiptNo || payment.id).replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`Fee_Receipt_${safeReceipt}.pdf`);
}

export async function downloadFeeCollectionReportPdf(params: {
  settings: SchoolSettings;
  logoUrl?: string;
  title: string;
  filterLabel: string;
  rows: ComputedStudentFeeRow[];
}): Promise<void> {
  const { settings, logoUrl, title, filterLabel, rows } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 32;
  let y = 34;

  const logoData = await loadLogoDataUrl(logoUrl);
  let textX = margin;
  if (logoData) {
    try {
      const fmt = logoData.includes('image/jpeg') ? 'JPEG' : 'PNG';
      doc.addImage(logoData, fmt, margin, y - 6, 32, 32);
      textX = margin + 40;
    } catch {
      textX = margin;
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(11, 36, 91);
  doc.text(settings.schoolName || 'S.V.N. Gurukulam Residential School', textX, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`${title}  |  ${filterLabel}  |  Generated: ${fmtFeePortalDate(new Date().toISOString().slice(0, 10))}`, textX, y + 20);
  y += 38;

  const totalFees = rows.reduce((s, r) => s + r.totalFee, 0);
  const totalPaid = rows.reduce((s, r) => s + r.paidFee, 0);
  const totalPending = rows.reduce((s, r) => s + r.remainingFee, 0);
  const paidCount = rows.filter((r) => r.status === 'Paid').length;

  doc.setFillColor(244, 247, 252);
  doc.roundedRect(margin, y, pageW - margin * 2, 30, 4, 4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(11, 36, 91);
  doc.text(`Students: ${rows.length} (Fully Paid: ${paidCount})`, margin + 12, y + 18);
  doc.text(`Total Fees: ${fmtPdfRs(totalFees)}`, margin + 210, y + 18);
  doc.setTextColor(4, 120, 87);
  doc.text(`Collected: ${fmtPdfRs(totalPaid)}`, margin + 410, y + 18);
  doc.setTextColor(190, 18, 60);
  doc.text(`Pending: ${fmtPdfRs(totalPending)}`, margin + 600, y + 18);
  y += 42;

  const cols = [
    { label: 'Adm No', w: 72 },
    { label: 'Student Name', w: 158 },
    { label: 'Class', w: 68 },
    { label: 'Roll', w: 46 },
    { label: 'Total Fees', w: 92 },
    { label: 'Discount', w: 72 },
    { label: 'Paid Fees', w: 92 },
    { label: 'Remaining', w: 92 },
    { label: 'Status', w: 82 },
  ];

  const drawHeader = () => {
    doc.setFillColor(11, 36, 91);
    doc.rect(margin, y, pageW - margin * 2, 20, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    let cx = margin + 6;
    cols.forEach((c) => {
      doc.text(c.label, cx, y + 13);
      cx += c.w;
    });
    y += 20;
  };

  drawHeader();

  rows.forEach((r, idx) => {
    if (y > pageH - 42) {
      doc.addPage();
      y = 34;
      drawHeader();
    }
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, pageW - margin * 2, 18, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(30, 41, 59);
    let cx = margin + 6;
    const vals = [
      r.student.admissionNo || '—',
      r.student.name.slice(0, 30),
      r.className,
      r.student.rollNo || '—',
      fmtPdfRs(r.totalFee),
      fmtPdfRs(r.discount),
      fmtPdfRs(r.paidFee),
      fmtPdfRs(r.remainingFee),
      r.status,
    ];
    vals.forEach((v, i) => {
      if (i === 8) {
        doc.setTextColor(
          r.status === 'Paid' ? 4 : r.status === 'Partial Paid' ? 180 : 190,
          r.status === 'Paid' ? 120 : r.status === 'Partial Paid' ? 83 : 18,
          r.status === 'Paid' ? 87 : r.status === 'Partial Paid' ? 9 : 60
        );
      } else {
        doc.setTextColor(30, 41, 59);
      }
      doc.text(v, cx, y + 12);
      cx += cols[i].w;
    });
    y += 18;
  });

  doc.save(`Fee_Collection_Report_${new Date().toISOString().slice(0, 10)}.pdf`);
}
