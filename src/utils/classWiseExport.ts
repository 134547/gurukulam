import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import type { SchoolSettings, StudentRecord } from '../types/school';
import { normalizeClassName, parseDateLikeToIso } from '../types/school';
import type { AdmissionBillingStudentSchedule } from '../services/erpApiClient';
import { fmtDateShortOrDash } from './smsUiHelpers';

function safeFilePart(raw: string): string {
  return (
    String(raw || 'Report')
      .replace(/[^a-zA-Z0-9\s._-]/g, '')
      .trim()
      .replace(/\s+/g, '_')
      .slice(0, 48) || 'Report'
  );
}

function sanitizeSheetName(name: string, used: Set<string>): string {
  let clean = name.replace(/[:\\/?*[\]]/g, ' ').replace(/\s+/g, ' ').trim() || 'Sheet';
  if (clean.length > 31) clean = clean.slice(0, 31).trim();
  let candidate = clean;
  let counter = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` (${counter})`;
    candidate = `${clean.slice(0, Math.max(1, 31 - suffix.length))}${suffix}`;
    counter += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function truncateText(text: string, maxLen: number): string {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, Math.max(1, maxLen - 1))}.`;
}

function compareClassNames(a: string, b: string): number {
  const order = ['NURSERY', 'LKG', 'UKG', 'PREP', 'PLAY GROUP'];
  const ua = a.toUpperCase();
  const ub = b.toUpperCase();
  const ia = order.indexOf(ua);
  const ib = order.indexOf(ub);
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return ua.localeCompare(ub, undefined, { numeric: true });
}

function drawPageFooter(doc: jsPDF, pageWidth: number, pageHeight: number, pageNum: number, totalPages: number) {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated on ${fmtDateShortOrDash(new Date().toISOString().slice(0, 10))}`, 10, pageHeight - 6);
  doc.text(`Page ${pageNum} of ${totalPages}`, pageWidth - 10, pageHeight - 6, { align: 'right' });
}

// ============================================================================
// 1. CLASS-WISE STUDENT DETAILS PDF (for StudentsView)
// ============================================================================

export function exportClassWiseStudentsPdf(params: {
  students: StudentRecord[];
  settings: SchoolSettings;
  scopeLabel?: string;
}): { fileName: string; totalStudents: number; classCount: number } {
  const { students, settings, scopeLabel = 'All Classes' } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 10;
  const usableW = pageWidth - marginX * 2;
  const schoolName = (settings.schoolName || 'SWAMI VIVEKANAND GURUKULAM RESIDENTIAL SCHOOL').toUpperCase();

  // Group by normalized class
  const byClass = new Map<string, StudentRecord[]>();
  for (const s of students) {
    const cls = normalizeClassName(s.className) || 'UNASSIGNED';
    if (!byClass.has(cls)) byClass.set(cls, []);
    byClass.get(cls)!.push(s);
  }
  const sortedClasses = Array.from(byClass.keys()).sort(compareClassNames);

  const cols: Array<{ label: string; w: number; align?: 'left' | 'center' }> = [
    { label: 'SN', w: 10, align: 'center' },
    { label: 'Adm No', w: 22 },
    { label: 'Roll', w: 13, align: 'center' },
    { label: 'Student Name', w: 48 },
    { label: 'Adm Date', w: 24 },
    { label: "Father's Name", w: 42 },
    { label: "Mother's Name", w: 40 },
    { label: 'Phone', w: 28 },
    { label: 'Gender', w: 17, align: 'center' },
    { label: 'Status', w: 18, align: 'center' },
    { label: 'Sec', w: 15, align: 'center' },
  ];

  const drawSchoolBanner = (yStart: number) => {
    doc.setFillColor(11, 36, 91);
    doc.roundedRect(marginX, yStart, usableW, 18, 2, 2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(schoolName, pageWidth / 2, yStart + 7.2, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(229, 169, 31);
    doc.text(
      `Class-Wise Student Details  |  Scope: ${scopeLabel}  |  Total Students: ${students.length}  |  Classes: ${sortedClasses.length}  |  Session: ${settings.defaultSession || '2026-27'}`,
      pageWidth / 2,
      yStart + 13.5,
      { align: 'center' }
    );
    return yStart + 22;
  };

  const drawTableHeader = (yPos: number) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(marginX, yPos, usableW, 7.2, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.rect(marginX, yPos, usableW, 7.2, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 27, 51);
    let x = marginX;
    for (const c of cols) {
      if (c.align === 'center') {
        doc.text(c.label, x + c.w / 2, yPos + 4.8, { align: 'center' });
      } else {
        doc.text(c.label, x + 2, yPos + 4.8);
      }
      x += c.w;
    }
    return yPos + 7.2;
  };

  let y = drawSchoolBanner(8);

  sortedClasses.forEach((clsName, clsIdx) => {
    const classList = [...(byClass.get(clsName) || [])].sort((a, b) => {
      const rCmp = String(a.rollNo || '').localeCompare(String(b.rollNo || ''), undefined, { numeric: true });
      return rCmp !== 0 ? rCmp : (a.name || '').localeCompare(b.name || '');
    });

    if (clsIdx > 0 && y > pageHeight - 36) {
      doc.addPage();
      y = drawSchoolBanner(8);
    }

    // Class section header
    doc.setFillColor(229, 169, 31);
    doc.rect(marginX, y, usableW, 6.8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(11, 36, 91);
    doc.text(`${clsName}  —  ${classList.length} Student(s)`, marginX + 3, y + 4.7);
    y += 6.8;

    y = drawTableHeader(y);

    classList.forEach((s, idx) => {
      if (y > pageHeight - 16) {
        doc.addPage();
        y = drawSchoolBanner(8);
        doc.setFillColor(229, 169, 31);
        doc.rect(marginX, y, usableW, 6.5, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(11, 36, 91);
        doc.text(`${clsName} (continued)`, marginX + 3, y + 4.5);
        y += 6.5;
        y = drawTableHeader(y);
      }

      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(marginX, y, usableW, 6.4, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.rect(marginX, y, usableW, 6.4, 'S');

      const admIso = s.admissionDate || parseDateLikeToIso(s.createdAt as Parameters<typeof parseDateLikeToIso>[0]) || '';
      const values = [
        String(idx + 1),
        truncateText(s.admissionNo || '—', 14),
        truncateText(s.rollNo || '—', 7),
        truncateText(String(s.name || '').toUpperCase(), 26),
        admIso ? fmtDateShortOrDash(admIso) : '—',
        truncateText(s.fatherName || '—', 23),
        truncateText(s.motherName || '—', 22),
        truncateText(s.phone || '—', 15),
        truncateText(s.gender || '—', 8),
        truncateText(s.status || 'Active', 9),
        truncateText(s.section || 'A', 5),
      ];

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(30, 41, 59);
      let x = marginX;
      cols.forEach((c, ci) => {
        if (ci === 3) doc.setFont('helvetica', 'bold');
        else doc.setFont('helvetica', 'normal');
        if (c.align === 'center') {
          doc.text(values[ci], x + c.w / 2, y + 4.4, { align: 'center' });
        } else {
          doc.text(values[ci], x + 2, y + 4.4);
        }
        x += c.w;
      });
      y += 6.4;
    });

    y += 5;
  });

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    drawPageFooter(doc, pageWidth, pageHeight, p, totalPages);
  }

  const fileName = `ClassWise_Students_${safeFilePart(scopeLabel)}_${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(fileName);
  return { fileName, totalStudents: students.length, classCount: sortedClasses.length };
}

// ============================================================================
// 2. CLASS-WISE ADMISSION-DATE & FEE SCHEDULE EXCEL (.xlsx)
// ============================================================================

export function exportAdmissionFeeScheduleExcel(params: {
  schedules: AdmissionBillingStudentSchedule[];
  schoolName: string;
  scopeLabel?: string;
}): { fileName: string; totalStudents: number; classCount: number } {
  const { schedules, schoolName, scopeLabel = 'All Classes' } = params;
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  const buildSheet = (list: AdmissionBillingStudentSchedule[], subtitle: string) => {
    const headers = [
      'SN',
      'Student Name',
      'Class',
      'Admission No',
      'Father Name',
      'Phone',
      'Admission Date',
      'Billing Day (Every Month)',
      'Months Since Admission',
      'Monthly Fee (Rs.)',
      'Total Fee Till Date (Rs.)',
      'Total Paid / Jama (Rs.)',
      'Adm Baki / Pending (Rs.)',
      'Rate Type',
      'Next Auto-Add Date',
      'Unbilled Due Cycles',
      'Billed Pending (Rs.)',
      'Auto SMS Reminder',
    ];
    const aoa: (string | number)[][] = [
      [schoolName.toUpperCase()],
      [`${subtitle}  |  Total Students: ${list.length}  |  Exported: ${fmtDateShortOrDash(new Date().toISOString().slice(0, 10))}`],
      [],
      headers,
    ];
    list.forEach((r, idx) => {
      aoa.push([
        idx + 1,
        r.studentName,
        r.className,
        r.admissionNo || '',
        r.fatherName || '',
        r.phone || '',
        r.admissionDate ? fmtDateShortOrDash(r.admissionDate) : 'Not Set',
        r.billingDayOfMonth > 0 ? `Day ${r.billingDayOfMonth}` : 'Not Set',
        r.completedMonthsCount ?? 0,
        r.monthlyRate,
        r.totalFeeSinceAdmission ?? 0,
        r.totalPaidAmount ?? 0,
        r.calculatedPendingSinceAdmission ?? 0,
        r.isCustomMonthlyRate ? 'Custom' : 'Class Default',
        r.nextBillingDate ? fmtDateShortOrDash(r.nextBillingDate) : '—',
        r.dueCyclesCount,
        r.totalPendingBalance,
        r.reminderEnabled ? 'ON' : 'OFF',
      ]);
    });
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 24 },
      { wch: 11 },
      { wch: 14 },
      { wch: 22 },
      { wch: 15 },
      { wch: 14 },
      { wch: 16 },
      { wch: 16 },
      { wch: 14 },
      { wch: 18 },
      { wch: 17 },
      { wch: 17 },
      { wch: 13 },
      { wch: 15 },
      { wch: 14 },
      { wch: 16 },
      { wch: 13 },
    ];
    return ws;
  };

  // Summary sheet
  const byClass = new Map<string, AdmissionBillingStudentSchedule[]>();
  for (const r of schedules) {
    const cls = normalizeClassName(r.className) || 'UNASSIGNED';
    if (!byClass.has(cls)) byClass.set(cls, []);
    byClass.get(cls)!.push(r);
  }
  const sortedClasses = Array.from(byClass.keys()).sort(compareClassNames);

  const summaryRows: (string | number)[][] = [
    [schoolName.toUpperCase()],
    [`Class-Wise Student Admission Date & Fee Summary  |  Scope: ${scopeLabel}`],
    [],
    [
      'Class',
      'Students',
      'With Admission Date',
      'Missing Date',
      'Total Months',
      'Total Fee Till Date (Rs.)',
      'Total Paid (Rs.)',
      'Adm Baki (Rs.)',
      'Due Unbilled Bills',
      'Billed Pending (Rs.)',
    ],
  ];
  for (const cls of sortedClasses) {
    const list = byClass.get(cls) || [];
    summaryRows.push([
      cls,
      list.length,
      list.filter((r) => Boolean(r.admissionDate)).length,
      list.filter((r) => !r.admissionDate).length,
      list.reduce((s, r) => s + (r.completedMonthsCount || 0), 0),
      Math.round(list.reduce((s, r) => s + (r.totalFeeSinceAdmission || 0), 0) * 100) / 100,
      Math.round(list.reduce((s, r) => s + (r.totalPaidAmount || 0), 0) * 100) / 100,
      Math.round(list.reduce((s, r) => s + (r.calculatedPendingSinceAdmission || 0), 0) * 100) / 100,
      list.reduce((s, r) => s + r.dueCyclesCount, 0),
      Math.round(list.reduce((s, r) => s + r.totalPendingBalance, 0) * 100) / 100,
    ]);
  }
  const summaryWs = XLSX.utils.aoa_to_sheet(summaryRows);
  summaryWs['!cols'] = [
    { wch: 16 },
    { wch: 10 },
    { wch: 20 },
    { wch: 14 },
    { wch: 14 },
    { wch: 20 },
    { wch: 16 },
    { wch: 16 },
    { wch: 18 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, summaryWs, sanitizeSheetName('Summary', usedNames));

  if (sortedClasses.length > 1) {
    XLSX.utils.book_append_sheet(
      wb,
      buildSheet(schedules, `All Classes Admission & Fee Schedule (${scopeLabel})`),
      sanitizeSheetName('All Students', usedNames)
    );
  }

  for (const cls of sortedClasses) {
    const list = [...(byClass.get(cls) || [])].sort((a, b) => a.studentName.localeCompare(b.studentName));
    XLSX.utils.book_append_sheet(
      wb,
      buildSheet(list, `${cls} — Admission Date & Monthly Fee Schedule`),
      sanitizeSheetName(cls, usedNames)
    );
  }

  const fileName = `ClassWise_Fee_Dates_${safeFilePart(scopeLabel)}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return { fileName, totalStudents: schedules.length, classCount: sortedClasses.length };
}

// ============================================================================
// 3. CLASS-WISE ADMISSION-DATE & FEE SCHEDULE PDF (.pdf)
// ============================================================================

export function exportAdmissionFeeSchedulePdf(params: {
  schedules: AdmissionBillingStudentSchedule[];
  schoolName: string;
  scopeLabel?: string;
}): { fileName: string; totalStudents: number; classCount: number } {
  const { schedules, schoolName, scopeLabel = 'All Classes' } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 10;
  const usableW = pageWidth - marginX * 2;

  const byClass = new Map<string, AdmissionBillingStudentSchedule[]>();
  for (const r of schedules) {
    const cls = normalizeClassName(r.className) || 'UNASSIGNED';
    if (!byClass.has(cls)) byClass.set(cls, []);
    byClass.get(cls)!.push(r);
  }
  const sortedClasses = Array.from(byClass.keys()).sort(compareClassNames);

  const cols: Array<{ label: string; w: number; align?: 'left' | 'center' | 'right' }> = [
    { label: 'SN', w: 9, align: 'center' },
    { label: 'Student Name', w: 46 },
    { label: 'Adm No', w: 20 },
    { label: 'Father Name', w: 38 },
    { label: 'Phone', w: 26 },
    { label: 'Adm Date', w: 24 },
    { label: 'Fee Day', w: 18, align: 'center' },
    { label: 'Monthly Fee', w: 23, align: 'right' },
    { label: 'Next Date', w: 24 },
    { label: 'Pending', w: 24, align: 'right' },
    { label: 'SMS', w: 25, align: 'center' },
  ];

  const drawBanner = (yStart: number) => {
    doc.setFillColor(11, 36, 91);
    doc.roundedRect(marginX, yStart, usableW, 18, 2, 2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(schoolName.toUpperCase(), pageWidth / 2, yStart + 7.2, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(229, 169, 31);
    doc.text(
      `Class-Wise Student Admission Date & Fee Schedule  |  Scope: ${scopeLabel}  |  Students: ${schedules.length}  |  Classes: ${sortedClasses.length}`,
      pageWidth / 2,
      yStart + 13.5,
      { align: 'center' }
    );
    return yStart + 22;
  };

  const drawHeader = (yPos: number) => {
    doc.setFillColor(241, 245, 249);
    doc.rect(marginX, yPos, usableW, 7.2, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.rect(marginX, yPos, usableW, 7.2, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(15, 27, 51);
    let x = marginX;
    for (const c of cols) {
      if (c.align === 'center') doc.text(c.label, x + c.w / 2, yPos + 4.8, { align: 'center' });
      else if (c.align === 'right') doc.text(c.label, x + c.w - 2, yPos + 4.8, { align: 'right' });
      else doc.text(c.label, x + 2, yPos + 4.8);
      x += c.w;
    }
    return yPos + 7.2;
  };

  let y = drawBanner(8);

  sortedClasses.forEach((clsName, clsIdx) => {
    const list = [...(byClass.get(clsName) || [])].sort((a, b) => a.studentName.localeCompare(b.studentName));
    if (clsIdx > 0 && y > pageHeight - 36) {
      doc.addPage();
      y = drawBanner(8);
    }

    doc.setFillColor(229, 169, 31);
    doc.rect(marginX, y, usableW, 6.8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(11, 36, 91);
    const clsPending = Math.round(list.reduce((s, r) => s + r.totalPendingBalance, 0));
    doc.text(
      `${clsName}  —  ${list.length} Student(s)  |  Class Pending: Rs. ${clsPending.toLocaleString('en-IN')}`,
      marginX + 3,
      y + 4.7
    );
    y += 6.8;
    y = drawHeader(y);

    list.forEach((r, idx) => {
      if (y > pageHeight - 16) {
        doc.addPage();
        y = drawBanner(8);
        doc.setFillColor(229, 169, 31);
        doc.rect(marginX, y, usableW, 6.5, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(11, 36, 91);
        doc.text(`${clsName} (continued)`, marginX + 3, y + 4.5);
        y += 6.5;
        y = drawHeader(y);
      }

      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(marginX, y, usableW, 6.4, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.rect(marginX, y, usableW, 6.4, 'S');

      const values = [
        String(idx + 1),
        truncateText(r.studentName.toUpperCase(), 25),
        truncateText(r.admissionNo || '—', 12),
        truncateText(r.fatherName || '—', 21),
        truncateText(r.phone || '—', 14),
        r.admissionDate ? fmtDateShortOrDash(r.admissionDate) : 'Not Set',
        r.billingDayOfMonth > 0 ? `Day ${r.billingDayOfMonth}` : '—',
        `Rs. ${Math.round(r.monthlyRate).toLocaleString('en-IN')}`,
        r.dueCyclesCount > 0 ? `Due (${r.dueCyclesCount})` : r.nextBillingDate ? fmtDateShortOrDash(r.nextBillingDate) : '—',
        `Rs. ${Math.round(r.totalPendingBalance).toLocaleString('en-IN')}`,
        r.reminderEnabled ? 'SMS ON' : 'OFF',
      ];

      doc.setFontSize(7.1);
      doc.setTextColor(30, 41, 59);
      let x = marginX;
      cols.forEach((c, ci) => {
        if (ci === 1 || ci === 7) doc.setFont('helvetica', 'bold');
        else doc.setFont('helvetica', 'normal');
        if (c.align === 'center') doc.text(values[ci], x + c.w / 2, y + 4.4, { align: 'center' });
        else if (c.align === 'right') doc.text(values[ci], x + c.w - 2, y + 4.4, { align: 'right' });
        else doc.text(values[ci], x + 2, y + 4.4);
        x += c.w;
      });
      y += 6.4;
    });

    y += 5;
  });

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    drawPageFooter(doc, pageWidth, pageHeight, p, totalPages);
  }

  const fileName = `ClassWise_Fee_Dates_${safeFilePart(scopeLabel)}_${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(fileName);
  return { fileName, totalStudents: schedules.length, classCount: sortedClasses.length };
}

// ============================================================================
// 4. CLASS-WISE FEE COLLECTION EXCEL (for Fee Portal Reports & Manage Fees)
// ============================================================================

export interface FeeCollectionExcelRow {
  admissionNo: string;
  admissionDate?: string;
  rollNo: string;
  studentName: string;
  className: string;
  fatherName?: string;
  phone?: string;
  monthlyFee: number;
  baseTotalFee: number;
  discount: number;
  totalFee: number;
  paidFee: number;
  remainingFee: number;
  status: string;
}

export function exportFeeCollectionClassWiseExcel(params: {
  rows: FeeCollectionExcelRow[];
  schoolName?: string;
  scopeLabel?: string;
}): { fileName: string; totalStudents: number; classCount: number } {
  const {
    rows,
    schoolName = 'S.V.N. Gurukulam Residential School',
    scopeLabel = 'All Classes',
  } = params;

  const grouped = new Map<string, FeeCollectionExcelRow[]>();
  for (const r of rows) {
    const cls = normalizeClassName(r.className || 'Unassigned') || 'Unassigned';
    const arr = grouped.get(cls) ?? [];
    arr.push(r);
    grouped.set(cls, arr);
  }
  const sortedClasses = Array.from(grouped.keys()).sort(compareClassNames);

  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  const buildSheet = (list: FeeCollectionExcelRow[], subtitle: string) => {
    const headers = [
      'SN',
      'Roll No',
      'Admission No',
      'Admission Date',
      'Student Name',
      'Class',
      'Father Name',
      'Phone',
      'Monthly Fee (₹)',
      'Base Fee (₹)',
      'Discount (₹)',
      'Net Total (₹)',
      'Paid (₹)',
      'Remaining (₹)',
      'Status',
    ];
    const sheetRows: (string | number)[][] = [
      [schoolName.toUpperCase()],
      [`${subtitle}  |  Total Students: ${list.length}  |  Generated: ${fmtDateShortOrDash(new Date().toISOString().slice(0, 10))}`],
      [],
      headers,
    ];
    const sorted = list
      .slice()
      .sort(
        (a, b) =>
          (a.rollNo || '').localeCompare(b.rollNo || '', undefined, { numeric: true }) ||
          a.studentName.localeCompare(b.studentName)
      );
    sorted.forEach((r, idx) => {
      sheetRows.push([
        idx + 1,
        r.rollNo || '',
        r.admissionNo || '',
        r.admissionDate ? fmtDateShortOrDash(r.admissionDate) : '',
        r.studentName || '',
        r.className || '',
        r.fatherName || '',
        r.phone || '',
        Math.round(r.monthlyFee || 0),
        Math.round(r.baseTotalFee || 0),
        Math.round(r.discount || 0),
        Math.round(r.totalFee || 0),
        Math.round(r.paidFee || 0),
        Math.round(r.remainingFee || 0),
        r.status || '',
      ]);
    });
    const ws = XLSX.utils.aoa_to_sheet(sheetRows);
    const lastCol = headers.length - 1;
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: lastCol } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: lastCol } },
    ];
    ws['!cols'] = [
      { wch: 6 },
      { wch: 9 },
      { wch: 15 },
      { wch: 14 },
      { wch: 24 },
      { wch: 13 },
      { wch: 22 },
      { wch: 14 },
      { wch: 14 },
      { wch: 13 },
      { wch: 12 },
      { wch: 14 },
      { wch: 13 },
      { wch: 14 },
      { wch: 12 },
    ];
    return ws;
  };

  // Summary Sheet
  const sumHeaders = [
    'SN',
    'Class',
    'Total Students',
    'Paid Students',
    'Partial / Pending',
    'Net Total (₹)',
    'Collected (₹)',
    'Remaining (₹)',
  ];
  const sumRows: (string | number)[][] = [
    [schoolName.toUpperCase()],
    [`Class-Wise Fee Summary (${scopeLabel})  |  Generated: ${fmtDateShortOrDash(new Date().toISOString().slice(0, 10))}`],
    [],
    sumHeaders,
  ];
  let gNet = 0;
  let gPaid = 0;
  let gRem = 0;
  sortedClasses.forEach((cls, idx) => {
    const list = grouped.get(cls) ?? [];
    const paidCnt = list.filter((r) => r.status === 'Paid').length;
    const net = Math.round(list.reduce((s, r) => s + (r.totalFee || 0), 0));
    const paid = Math.round(list.reduce((s, r) => s + (r.paidFee || 0), 0));
    const rem = Math.round(list.reduce((s, r) => s + (r.remainingFee || 0), 0));
    gNet += net;
    gPaid += paid;
    gRem += rem;
    sumRows.push([idx + 1, cls, list.length, paidCnt, list.length - paidCnt, net, paid, rem]);
  });
  sumRows.push([
    '',
    'TOTAL',
    rows.length,
    rows.filter((r) => r.status === 'Paid').length,
    rows.filter((r) => r.status !== 'Paid').length,
    gNet,
    gPaid,
    gRem,
  ]);
  const sumWs = XLSX.utils.aoa_to_sheet(sumRows);
  sumWs['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: sumHeaders.length - 1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: sumHeaders.length - 1 } },
  ];
  sumWs['!cols'] = [
    { wch: 6 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
    { wch: 16 },
    { wch: 15 },
    { wch: 15 },
    { wch: 15 },
  ];
  XLSX.utils.book_append_sheet(wb, sumWs, sanitizeSheetName('Summary', usedNames));

  // All Students Sheet
  XLSX.utils.book_append_sheet(
    wb,
    buildSheet(rows, `All Student Fee Details (${scopeLabel})`),
    sanitizeSheetName('All Students', usedNames)
  );

  // Per-Class Sheets
  for (const cls of sortedClasses) {
    const list = grouped.get(cls) ?? [];
    XLSX.utils.book_append_sheet(
      wb,
      buildSheet(list, `Class ${cls} — Fee Details`),
      sanitizeSheetName(cls, usedNames)
    );
  }

  const fileName = `ClassWise_Fees_${safeFilePart(scopeLabel)}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return { fileName, totalStudents: rows.length, classCount: sortedClasses.length };
}

// ============================================================================
// 5. KHATABOOK EXCEL EXPORTERS (Class-Wise Summary & Single Student Passbook)
// ============================================================================

export interface KhatabookSummaryExcelRow {
  rollNo: string;
  admissionNo: string;
  studentName: string;
  className: string;
  fatherName: string;
  phone: string;
  admissionDate?: string;
  completedMonthsCount?: number;
  totalFeeSinceAdmission?: number;
  monthlyRate: number;
  totalBilled: number;
  totalPaid: number;
  balanceDue: number;
  advanceCredit: number;
  lastEntryDate: string;
  lastEntryLabel: string;
  statusLabel: string;
}

export function exportKhatabookSummaryExcel(params: {
  entries: KhatabookSummaryExcelRow[];
  schoolName?: string;
  scopeLabel?: string;
}): { fileName: string; totalStudents: number; classCount: number } {
  const {
    entries,
    schoolName = 'S.V.N. Gurukulam Residential School',
    scopeLabel = 'All Classes',
  } = params;

  const grouped = new Map<string, KhatabookSummaryExcelRow[]>();
  for (const e of entries) {
    const cls = normalizeClassName(e.className || 'Unassigned') || 'Unassigned';
    const arr = grouped.get(cls) ?? [];
    arr.push(e);
    grouped.set(cls, arr);
  }
  const sortedClasses = Array.from(grouped.keys()).sort(compareClassNames);

  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  const buildSheet = (list: KhatabookSummaryExcelRow[], title: string) => {
    const headers = [
      'SN',
      'Roll No',
      'Adm No',
      'Student Name',
      'Class',
      'Father Name',
      'Phone',
      'Adm Date',
      'Months (Adm Se)',
      'Monthly Fee (₹)',
      'Ab Tak Total Fee (₹)',
      'Kul Bill / You Gave (₹)',
      'Kul Jama / You Got (₹)',
      'Baki / Due (₹)',
      'Advance Credit (₹)',
      'Status',
      'Last Entry Date',
      'Last Entry Detail',
    ];
    const sheetRows: (string | number)[][] = [
      [schoolName.toUpperCase()],
      [`KHATABOOK — ${title}  |  Students: ${list.length}  |  Date: ${fmtDateShortOrDash(new Date().toISOString().slice(0, 10))}`],
      [],
      headers,
    ];
    const sorted = list
      .slice()
      .sort(
        (a, b) =>
          (a.rollNo || '').localeCompare(b.rollNo || '', undefined, { numeric: true }) ||
          a.studentName.localeCompare(b.studentName)
      );
    sorted.forEach((e, i) => {
      sheetRows.push([
        i + 1,
        e.rollNo || '',
        e.admissionNo || '',
        e.studentName || '',
        e.className || '',
        e.fatherName || '',
        e.phone || '',
        e.admissionDate ? fmtDateShortOrDash(e.admissionDate) : '',
        e.completedMonthsCount ?? 0,
        Math.round(e.monthlyRate || 0),
        Math.round(e.totalFeeSinceAdmission || 0),
        Math.round(e.totalBilled || 0),
        Math.round(e.totalPaid || 0),
        Math.round(e.balanceDue || 0),
        Math.round(e.advanceCredit || 0),
        e.statusLabel || '',
        e.lastEntryDate ? fmtDateShortOrDash(e.lastEntryDate) : '',
        e.lastEntryLabel || '',
      ]);
    });
    const ws = XLSX.utils.aoa_to_sheet(sheetRows);
    const lastCol = headers.length - 1;
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: lastCol } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: lastCol } },
    ];
    ws['!cols'] = [
      { wch: 6 },
      { wch: 8 },
      { wch: 13 },
      { wch: 24 },
      { wch: 13 },
      { wch: 22 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
      { wch: 18 },
      { wch: 17 },
      { wch: 17 },
      { wch: 14 },
      { wch: 15 },
      { wch: 13 },
      { wch: 14 },
      { wch: 26 },
    ];
    return ws;
  };

  // Summary Sheet
  const sumHeaders = [
    'SN',
    'Class',
    'Total Students',
    'Kul Bill / You Gave (₹)',
    'Kul Jama / You Got (₹)',
    'Lena Hai / Total Baki (₹)',
    'Advance Credit (₹)',
  ];
  const sumRows: (string | number)[][] = [
    [schoolName.toUpperCase()],
    [`KHATABOOK CLASS-WISE SUMMARY (${scopeLabel})  |  Date: ${fmtDateShortOrDash(new Date().toISOString().slice(0, 10))}`],
    [],
    sumHeaders,
  ];
  let tBill = 0;
  let tPaid = 0;
  let tDue = 0;
  let tAdv = 0;
  sortedClasses.forEach((cls, idx) => {
    const list = grouped.get(cls) ?? [];
    const bill = Math.round(list.reduce((s, r) => s + r.totalBilled, 0));
    const paid = Math.round(list.reduce((s, r) => s + r.totalPaid, 0));
    const due = Math.round(list.reduce((s, r) => s + r.balanceDue, 0));
    const adv = Math.round(list.reduce((s, r) => s + r.advanceCredit, 0));
    tBill += bill;
    tPaid += paid;
    tDue += due;
    tAdv += adv;
    sumRows.push([idx + 1, cls, list.length, bill, paid, due, adv]);
  });
  sumRows.push(['', 'TOTAL', entries.length, tBill, tPaid, tDue, tAdv]);
  const sumWs = XLSX.utils.aoa_to_sheet(sumRows);
  sumWs['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: sumHeaders.length - 1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: sumHeaders.length - 1 } },
  ];
  sumWs['!cols'] = [
    { wch: 6 },
    { wch: 16 },
    { wch: 14 },
    { wch: 19 },
    { wch: 19 },
    { wch: 20 },
    { wch: 17 },
  ];
  XLSX.utils.book_append_sheet(wb, sumWs, sanitizeSheetName('Summary', usedNames));
  XLSX.utils.book_append_sheet(
    wb,
    buildSheet(entries, `All Students (${scopeLabel})`),
    sanitizeSheetName('All Students', usedNames)
  );
  for (const cls of sortedClasses) {
    XLSX.utils.book_append_sheet(
      wb,
      buildSheet(grouped.get(cls) ?? [], `Class ${cls}`),
      sanitizeSheetName(cls, usedNames)
    );
  }

  const fileName = `Khatabook_${safeFilePart(scopeLabel)}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return { fileName, totalStudents: entries.length, classCount: sortedClasses.length };
}

export interface StudentKhataStatementRow {
  date: string;
  type: 'BILL' | 'JAMA';
  particulars: string;
  modeOrRef: string;
  debit: number;
  credit: number;
  runningBalance: number;
  note?: string;
}

export function exportStudentKhataStatementExcel(params: {
  studentName: string;
  className: string;
  fatherName?: string;
  phone?: string;
  schoolName?: string;
  rows: StudentKhataStatementRow[];
  totalBilled: number;
  totalPaid: number;
  netBalance: number;
}): { fileName: string } {
  const {
    studentName,
    className,
    fatherName = '',
    phone = '',
    schoolName = 'S.V.N. Gurukulam Residential School',
    rows,
    totalBilled,
    totalPaid,
    netBalance,
  } = params;

  const wb = XLSX.utils.book_new();
  const headers = [
    'SN',
    'Date',
    'Type',
    'Details / Month',
    'Mode / Ref',
    'You Gave / Bill (₹)',
    'You Got / Jama (₹)',
    'Balance (₹)',
    'Note',
  ];
  const netLabel =
    netBalance > 0
      ? `Baki (Due): ₹${Math.round(netBalance)}`
      : netBalance < 0
        ? `Advance Credit: ₹${Math.round(Math.abs(netBalance))}`
        : 'Clear (₹0)';
  const aoa: (string | number)[][] = [
    [schoolName.toUpperCase()],
    [`KHATABOOK STATEMENT — ${studentName} (${className}) | Father: ${fatherName || '—'} | Phone: ${phone || '—'}`],
    [`Kul Bill: ₹${Math.round(totalBilled)} | Kul Jama: ₹${Math.round(totalPaid)} | Net: ${netLabel}`],
    [],
    headers,
  ];
  rows.forEach((r, idx) => {
    const balTxt =
      r.runningBalance > 0
        ? `₹${Math.round(r.runningBalance)} Baki`
        : r.runningBalance < 0
          ? `₹${Math.round(Math.abs(r.runningBalance))} Adv`
          : '₹0 Clear';
    aoa.push([
      idx + 1,
      r.date ? fmtDateShortOrDash(r.date) : '',
      r.type === 'BILL' ? 'Bill (You Gave)' : 'Jama (You Got)',
      r.particulars || '',
      r.modeOrRef || '',
      r.debit > 0 ? Math.round(r.debit) : '',
      r.credit > 0 ? Math.round(r.credit) : '',
      balTxt,
      r.note || '',
    ]);
  });
  aoa.push(['', '', '', 'TOTAL', '', Math.round(totalBilled), Math.round(totalPaid), netLabel, '']);

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const lastCol = headers.length - 1;
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: lastCol } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: lastCol } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: lastCol } },
  ];
  ws['!cols'] = [
    { wch: 6 },
    { wch: 13 },
    { wch: 15 },
    { wch: 28 },
    { wch: 18 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 28 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Khata Statement');
  const fileName = `Khata_${safeFilePart(studentName)}_${safeFilePart(className)}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return { fileName };
}


