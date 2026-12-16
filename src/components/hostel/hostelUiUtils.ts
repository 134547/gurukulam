import jsPDF from 'jspdf';
import { SCHOOL_EMBLEM_URL, type SchoolSettings } from '../../types/school';
import {
  formatReadableShortDate,
  type HostelInstallmentStatus,
  type HostelPaymentTransaction,
  type StudentHostelSummary,
} from '../../types/hostelFee';

export function fmtInr(amount: number, symbol = '₹'): string {
  const num = Number(amount) || 0;
  return `${symbol}${Math.round(num).toLocaleString('en-IN')}`;
}

export function statusBadgeClass(status: HostelInstallmentStatus | string): string {
  switch (status) {
    case 'Paid':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Partially Paid':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Overdue':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'Upcoming':
      return 'bg-orange-50 text-orange-700 border-orange-200';
    case 'Unpaid':
    default:
      return 'bg-rose-50 text-rose-700 border-rose-200';
  }
}

export function pdfSafeText(raw: string | number | undefined): string {
  return String(raw ?? '')
    .replace(/₹/g, 'Rs. ')
    .replace(/[–—]/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function compressImageFileToDataUrl(file: File, maxDim = 420, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(typeof reader.result === 'string' ? reader.result : '');
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export async function readDocumentFileToDataUrl(file: File): Promise<string> {
  const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf'];
  if (!allowed.includes(file.type.toLowerCase())) {
    throw new Error('Only JPG, JPEG, PNG, and PDF files are supported.');
  }
  if (file.type.startsWith('image/') && file.size > 600_000) {
    return compressImageFileToDataUrl(file, 1100, 0.84);
  }
  if (file.size > 2_400_000) {
    throw new Error('File size must be under 2.4 MB.');
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.readAsDataURL(file);
  });
}

async function fetchLogoDataUrl(): Promise<string | null> {
  try {
    const res = await fetch(SCHOOL_EMBLEM_URL, { mode: 'cors' });
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(typeof r.result === 'string' ? r.result : null);
      r.onerror = () => resolve(null);
      r.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function downloadHostelReceiptPdf(
  tx: HostelPaymentTransaction,
  settings: SchoolSettings,
  studentPhotoDataUrl?: string
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 14;
  const usableW = pageW - margin * 2;
  const logo = await fetchLogoDataUrl();

  // Header Banner
  doc.setFillColor(11, 36, 91);
  doc.rect(margin, 12, usableW, 30, 'F');
  doc.setFillColor(229, 169, 31);
  doc.rect(margin, 42, usableW, 1.5, 'F');

  if (logo) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.circle(margin + 12, 27, 9.5, 'F');
      doc.addImage(logo, 'PNG', margin + 4, 19, 16, 16);
    } catch {
      // ignore
    }
  }

  const headX = logo ? margin + 25 : margin + 6;
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text(
    pdfSafeText(settings.schoolName || 'S.V.N GURUKULAM RESIDENTIAL SCHOOL'),
    headX,
    22,
    { maxWidth: usableW - 30 }
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(255, 241, 184);
  doc.text(
    pdfSafeText(
      `${settings.address || 'Chainpur, Palamu, Jharkhand'}${
        settings.affiliationNo ? ` | Affiliation No: ${settings.affiliationNo}` : ''
      }`
    ),
    headX,
    28.5,
    { maxWidth: usableW - 30 }
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text('OFFICIAL HOSTEL FEE PAYMENT RECEIPT', headX, 36.5);

  // Receipt Meta Bar
  let y = 49;
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, usableW, 14, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(11, 36, 91);
  doc.text(`Receipt No: ${pdfSafeText(tx.receiptNo)}`, margin + 4, y + 6);
  doc.text(`Payment Date: ${pdfSafeText(formatReadableShortDate(tx.paymentDate))}`, pageW - margin - 4, y + 6, {
    align: 'right',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(`Payment Mode: ${pdfSafeText(tx.method)}${tx.transactionRef ? ` | Ref: ${pdfSafeText(tx.transactionRef)}` : ''}`, margin + 4, y + 11.2);
  doc.text(`Received By: ${pdfSafeText(tx.receivedBy)}`, pageW - margin - 4, y + 11.2, { align: 'right' });

  // Student Details + Photograph Box
  y += 19;
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, usableW, 30, 2, 2, 'S');
  let detailX = margin + 4;
  if (studentPhotoDataUrl && studentPhotoDataUrl.startsWith('data:image/')) {
    try {
      const fmt = studentPhotoDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(studentPhotoDataUrl, fmt, margin + 4, y + 3, 22, 24);
      detailX = margin + 30;
    } catch {
      // ignore
    }
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(pdfSafeText(tx.studentName), detailX, y + 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(51, 65, 85);
  doc.text(`Admission No: ${pdfSafeText(tx.admissionNo || '-')}`, detailX, y + 14.5);
  doc.text(`Class: ${pdfSafeText(tx.className)}`, detailX, y + 20.5);
  doc.text(`Hostel Room: ${pdfSafeText(tx.roomNo || '-')}`, detailX + 62, y + 14.5);
  const periods =
    tx.allocations && tx.allocations.length > 0
      ? tx.allocations.map((a) => a.monthLabel).join(', ')
      : 'Hostel Monthly Fee';
  doc.text(`Fee Period: ${pdfSafeText(periods)}`, detailX, y + 26.2, { maxWidth: usableW - (detailX - margin) - 4 });

  // Financial Breakdown Table
  y += 36;
  doc.setFillColor(11, 36, 91);
  doc.rect(margin, y, usableW, 8, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Particulars / Billing Cycle', margin + 4, y + 5.3);
  doc.text('Amount (INR)', pageW - margin - 4, y + 5.3, { align: 'right' });
  y += 8;

  const allocRows =
    tx.allocations && tx.allocations.length > 0
      ? tx.allocations.map((a) => ({
          label: `Hostel Fee — ${a.monthLabel}`,
          amount: a.amountAllocated,
        }))
      : [{ label: 'Hostel Fee Payment', amount: tx.amount }];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  for (const row of allocRows) {
    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, y, usableW, 8, 'S');
    doc.text(pdfSafeText(row.label), margin + 4, y + 5.3, { maxWidth: usableW - 40 });
    doc.text(pdfSafeText(`Rs. ${Math.round(row.amount).toLocaleString('en-IN')}`), pageW - margin - 4, y + 5.3, {
      align: 'right',
    });
    y += 8;
  }

  // Summary Box
  y += 4;
  const summaryRows: Array<[string, string, boolean]> = [
    ['Total Fees Generated Till Date', `Rs. ${Math.round(tx.totalFeeSnapshot).toLocaleString('en-IN')}`, false],
    ['Previous Outstanding Balance', `Rs. ${Math.round(tx.previousOutstanding).toLocaleString('en-IN')}`, false],
    ['Amount Received (This Receipt)', `Rs. ${Math.round(tx.amount).toLocaleString('en-IN')}`, true],
    ['Remaining Outstanding Balance', `Rs. ${Math.round(tx.remainingBalance).toLocaleString('en-IN')}`, true],
  ];
  for (const [label, val, bold] of summaryRows) {
    if (bold) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, usableW, 8.5, 'F');
    }
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin, y, usableW, 8.5, 'S');
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 9.5 : 8.6);
    doc.setTextColor(bold ? 11 : 51, bold ? 36 : 65, bold ? 91 : 85);
    doc.text(label, margin + 4, y + 5.7);
    doc.text(val, pageW - margin - 4, y + 5.7, { align: 'right' });
    y += 8.5;
  }

  if (tx.notes) {
    y += 5;
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    doc.text(`Notes: ${pdfSafeText(tx.notes)}`, margin, y, { maxWidth: usableW });
    y += 6;
  }

  // Signatures
  y += 18;
  doc.setDrawColor(11, 36, 91);
  doc.line(margin, y, margin + 52, y);
  doc.line(pageW - margin - 58, y, pageW - margin, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(11, 36, 91);
  doc.text('Depositor / Parent Signature', margin, y + 5);
  doc.text('Authorized Hostel / Accounts Signatory', pageW - margin, y + 5, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Generated electronically on ${pdfSafeText(tx.createdAt)} | ${pdfSafeText(settings.shortName || 'S.V.N Gurukulam')}`,
    margin,
    y + 13
  );

  doc.save(`Hostel_Receipt_${tx.receiptNo.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`);
}

export async function downloadHostelProfilePdf(
  summary: StudentHostelSummary,
  settings: SchoolSettings
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 14;
  const usableW = pageW - margin * 2;
  const logo = await fetchLogoDataUrl();
  const stu = summary.student;
  const prof = summary.profile;
  const alloc = summary.latestAllocation;

  doc.setFillColor(11, 36, 91);
  doc.rect(0, 0, pageW, 28, 'F');
  doc.setFillColor(229, 169, 31);
  doc.rect(0, 28, pageW, 1.5, 'F');

  if (logo) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.circle(margin + 8, 14, 8, 'F');
      doc.addImage(logo, 'PNG', margin + 1.5, 7.5, 13, 13);
    } catch {
      // ignore
    }
  }
  const hx = logo ? margin + 20 : margin;
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.text(pdfSafeText(settings.schoolName || 'S.V.N GURUKULAM RESIDENTIAL SCHOOL'), hx, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(255, 241, 184);
  doc.text('HOSTEL STUDENT COMPLETE DIGITAL PROFILE & FEE SUMMARY', hx, 19);

  let y = 36;
  // Student Header Card with Photo
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, y, usableW, 34, 2, 2, 'FD');

  let tx = margin + 4;
  if (prof?.photoDataUrl && prof.photoDataUrl.startsWith('data:image/')) {
    try {
      const fmt = prof.photoDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(prof.photoDataUrl, fmt, margin + 4, y + 3, 25, 28);
      tx = margin + 33;
    } catch {
      // ignore
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(11, 36, 91);
  doc.text(pdfSafeText(stu?.name || alloc?.studentName || 'Student'), tx, y + 9);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text(`Admission No: ${pdfSafeText(stu?.admissionNo || '-')}`, tx, y + 16);
  doc.text(`Class: ${pdfSafeText(stu?.className || alloc?.className || '-')} (${pdfSafeText(stu?.section || alloc?.section || 'A')}) | Roll: ${pdfSafeText(stu?.rollNo || '-')}`, tx, y + 22);
  doc.text(`Hostel Status: ${pdfSafeText(alloc?.status === 'Active' ? 'Active Resident' : 'Vacated / Left')} | Fee Status: ${pdfSafeText(summary.overallStatus)}`, tx, y + 28);
  y += 40;

  const drawSection = (title: string, rows: Array<[string, string]>) => {
    if (y > 250) {
      doc.addPage();
      y = 18;
    }
    doc.setFillColor(11, 36, 91);
    doc.rect(margin, y, usableW, 7, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.text(title, margin + 3, y + 4.8);
    y += 7;

    const halfW = usableW / 2;
    for (let i = 0; i < rows.length; i += 2) {
      const left = rows[i];
      const right = rows[i + 1];
      doc.setDrawColor(226, 232, 240);
      doc.rect(margin, y, halfW, 8, 'S');
      doc.rect(margin + halfW, y, halfW, 8, 'S');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.setTextColor(100, 116, 139);
      doc.text(pdfSafeText(left[0]), margin + 2.5, y + 3.2);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.4);
      doc.setTextColor(15, 23, 42);
      doc.text(pdfSafeText(left[1] || '-'), margin + 2.5, y + 6.8, { maxWidth: halfW - 5 });

      if (right) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.6);
        doc.setTextColor(100, 116, 139);
        doc.text(pdfSafeText(right[0]), margin + halfW + 2.5, y + 3.2);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.4);
        doc.setTextColor(15, 23, 42);
        doc.text(pdfSafeText(right[1] || '-'), margin + halfW + 2.5, y + 6.8, { maxWidth: halfW - 5 });
      }
      y += 8;
    }
    y += 5;
  };

  drawSection('PERSONAL INFORMATION', [
    ['Full Name', stu?.name || alloc?.studentName || '-'],
    ['Admission Number', stu?.admissionNo || '-'],
    ['Date of Birth', prof?.dob ? formatReadableShortDate(prof.dob) : '-'],
    ['Gender / Blood Group', `${stu?.gender || '-'} / ${prof?.bloodGroup || '-'}`],
    ['Admission Date', prof?.admissionDate ? formatReadableShortDate(prof.admissionDate) : '-'],
    ['Student Contact', prof?.studentPhone || '-'],
    ['Village / City & District', `${prof?.villageCity || '-'}, ${prof?.district || '-'}`],
    ['State & Full Address', `${prof?.state || '-'} — ${prof?.address || '-'}`],
  ]);

  drawSection('PARENT & GUARDIAN INFORMATION', [
    ["Father's Name", stu?.fatherName || '-'],
    ["Mother's Name", stu?.motherName || '-'],
    ["Guardian's Name", prof?.guardianName || stu?.fatherName || '-'],
    ['Parent Mobile Number', stu?.phone || alloc?.guardianPhone || '-'],
    ['Alternative Mobile', prof?.altPhone || '-'],
    ['Emergency Contact', prof?.emergencyPhone || '-'],
    ['Complete Parent Address', prof?.parentAddress || prof?.address || '-'],
    ['Academic Year / Session', prof?.academicYear || stu?.session || '-'],
  ]);

  drawSection('HOSTEL & FEE ACCOUNT SUMMARY', [
    ['Hostel Name / Block', alloc?.hostelName || alloc?.wingBlock || '-'],
    ['Room & Bed Number', `${alloc?.roomNo || '-'} (${alloc?.bedNo || '-'})`],
    ['Hostel Joining Date', alloc?.admittedOn ? formatReadableShortDate(alloc.admittedOn) : '-'],
    ['Hostel Leaving Date', alloc?.vacatedOn ? formatReadableShortDate(alloc.vacatedOn) : 'Active'],
    ['Monthly Hostel Fee', `Rs. ${Math.round(summary.monthlyFee).toLocaleString('en-IN')}`],
    ['Total Fees Generated', `Rs. ${Math.round(summary.totalGenerated).toLocaleString('en-IN')}`],
    ['Total Amount Paid', `Rs. ${Math.round(summary.totalPaid).toLocaleString('en-IN')}`],
    ['Total Pending Balance', `Rs. ${Math.round(summary.totalPending).toLocaleString('en-IN')}`],
  ]);

  doc.save(`Hostel_Profile_${(stu?.name || 'Student').replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`);
}
