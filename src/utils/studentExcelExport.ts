import * as XLSX from 'xlsx';
import {
  findAllMatchingStudentResults,
  ResultCardRecord,
  SchoolSettings,
  StudentRecord,
} from '../types/school';

export interface StudentExcelExportOptions {
  students: StudentRecord[];
  results: ResultCardRecord[];
  settings: SchoolSettings;
  scopeLabel: string;
  separateClassSheets?: boolean;
}

function sanitizeSheetName(name: string, used: Set<string>): string {
  // Excel sheet names max 31 chars and cannot contain : \ / ? * [ ]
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

function sanitizeFileNamePart(name: string): string {
  return (
    name
      .replace(/[^a-zA-Z0-9\s._-]/g, '')
      .trim()
      .replace(/\s+/g, '_')
      .slice(0, 50) || 'Students'
  );
}

function formatReadableDate(date: Date): string {
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function buildStudentSheet(
  studentList: StudentRecord[],
  results: ResultCardRecord[],
  settings: SchoolSettings,
  titleSubtitle: string
): XLSX.WorkSheet {
  const schoolName = (
    settings.schoolName || 'SWAMI VIVEKANAND GURUKULAM RESIDENTIAL SCHOOL'
  ).toUpperCase();
  const addressLine = [
    settings.address || 'Chainpur, Palamu, Jharkhand',
    settings.affiliationNo ? `Affiliation No: ${settings.affiliationNo}` : '',
    `Session: ${settings.defaultSession || '2026-27'}`,
  ]
    .filter(Boolean)
    .join('  |  ');

  const metaLine = `${titleSubtitle}  |  Total Students: ${studentList.length}  |  Exported: ${formatReadableDate(new Date())}`;

  const headers = [
    'SN',
    'Roll No',
    'Admission No',
    'Admission Date',
    'Student Name',
    'Class',
    'Section',
    'Gender',
    "Father's Name",
    "Mother's Name",
    'Phone',
    'Session',
    'Status',
    'Latest Exam',
    'Obtained Marks',
    'Max Marks',
    'Percentage (%)',
    'Grade',
    'Result',
  ];

  const rows: (string | number)[][] = [
    [schoolName],
    [addressLine],
    [metaLine],
    [],
    headers,
  ];

  studentList.forEach((s, index) => {
    const stuResults = findAllMatchingStudentResults(s, results);
    const latest = stuResults[0];
    rows.push([
      index + 1,
      s.rollNo || '',
      s.admissionNo || '',
      s.admissionDate || '',
      s.name || '',
      s.className || '',
      s.section || '',
      s.gender || '',
      s.fatherName || '',
      s.motherName || '',
      s.phone || '',
      s.session || settings.defaultSession || '',
      s.status || 'Active',
      latest ? latest.examName : '',
      latest ? latest.totalObtained : '',
      latest ? latest.totalMax : '',
      latest ? Number(latest.percentage.toFixed(1)) : '',
      latest ? latest.grade : '',
      latest ? latest.status : '',
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);

  // Merge institutional header rows across all 19 columns
  const lastColIdx = headers.length - 1;
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: lastColIdx } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: lastColIdx } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: lastColIdx } },
  ];

  // Auto-fit readable column widths based on actual cell lengths
  const minWidths = [6, 10, 15, 14, 24, 13, 9, 10, 22, 20, 15, 11, 10, 20, 14, 11, 14, 8, 10];
  ws['!cols'] = headers.map((h, colIdx) => {
    let maxLen = Math.max(h.length + 2, minWidths[colIdx] ?? 12);
    for (let r = 5; r < rows.length; r += 1) {
      const val = rows[r]?.[colIdx];
      if (val !== undefined && val !== null) {
        const strLen = String(val).length + 2;
        if (strLen > maxLen) maxLen = strLen;
      }
    }
    return { wch: Math.min(maxLen, 36) };
  });

  // Enable Excel AutoFilter on the column header row (Row 5 -> A5:S{end})
  if (studentList.length > 0) {
    const endColLetter = XLSX.utils.encode_col(lastColIdx);
    ws['!autofilter'] = { ref: `A5:${endColLetter}${5 + studentList.length}` };
  }

  return ws;
}

function buildClassSummarySheet(
  studentList: StudentRecord[],
  results: ResultCardRecord[],
  settings: SchoolSettings
): XLSX.WorkSheet {
  const schoolName = (
    settings.schoolName || 'SWAMI VIVEKANAND GURUKULAM RESIDENTIAL SCHOOL'
  ).toUpperCase();

  const grouped = new Map<string, StudentRecord[]>();
  for (const s of studentList) {
    const cls = s.className.trim() || 'Unassigned';
    const arr = grouped.get(cls) ?? [];
    arr.push(s);
    grouped.set(cls, arr);
  }

  const classNames = Array.from(grouped.keys()).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true })
  );

  const headers = [
    'SN',
    'Class',
    'Total Students',
    'Boys',
    'Girls',
    'Other',
    'Active',
    'Results Recorded',
    'Passed',
    'Class Avg (%)',
  ];

  const rows: (string | number)[][] = [
    [schoolName],
    [`CLASS-WISE STUDENT SUMMARY  |  Session: ${settings.defaultSession || '2026-27'}  |  Exported: ${formatReadableDate(new Date())}`],
    [],
    headers,
  ];

  let grandTotal = 0;
  let grandBoys = 0;
  let grandGirls = 0;
  let grandOther = 0;
  let grandActive = 0;
  let grandResults = 0;
  let grandPassed = 0;
  let grandPctSum = 0;

  classNames.forEach((cls, idx) => {
    const list = grouped.get(cls) ?? [];
    const boys = list.filter((s) => s.gender === 'Male').length;
    const girls = list.filter((s) => s.gender === 'Female').length;
    const other = list.length - boys - girls;
    const active = list.filter((s) => s.status === 'Active').length;

    let resCount = 0;
    let passCount = 0;
    let pctSum = 0;

    for (const s of list) {
      const latest = findAllMatchingStudentResults(s, results)[0];
      if (latest) {
        resCount += 1;
        if (latest.status === 'Pass') passCount += 1;
        pctSum += latest.percentage;
      }
    }

    grandTotal += list.length;
    grandBoys += boys;
    grandGirls += girls;
    grandOther += other;
    grandActive += active;
    grandResults += resCount;
    grandPassed += passCount;
    grandPctSum += pctSum;

    rows.push([
      idx + 1,
      cls,
      list.length,
      boys,
      girls,
      other,
      active,
      resCount,
      passCount,
      resCount > 0 ? Number((pctSum / resCount).toFixed(1)) : '',
    ]);
  });

  rows.push([
    '',
    'GRAND TOTAL',
    grandTotal,
    grandBoys,
    grandGirls,
    grandOther,
    grandActive,
    grandResults,
    grandPassed,
    grandResults > 0 ? Number((grandPctSum / grandResults).toFixed(1)) : '',
  ]);

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: headers.length - 1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: headers.length - 1 } },
  ];
  ws['!cols'] = [
    { wch: 6 },
    { wch: 18 },
    { wch: 15 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 17 },
    { wch: 11 },
    { wch: 14 },
  ];

  return ws;
}

/**
 * Exports student directory data into a polished, multi-sheet Excel (.xlsx) workbook
 * with school headers, SN numbering, auto-fitted columns, AutoFilter, and latest exam results.
 */
export function exportStudentsToExcel({
  students,
  results,
  settings,
  scopeLabel,
  separateClassSheets = false,
}: StudentExcelExportOptions): { fileName: string; count: number; sheetCount: number } {
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  const uniqueClasses = Array.from(
    new Set(students.map((s) => s.className.trim() || 'Unassigned'))
  ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  let sheetCount = 0;

  if (separateClassSheets && uniqueClasses.length > 1) {
    // 1. Summary tab first
    const summarySheet = buildClassSummarySheet(students, results, settings);
    XLSX.utils.book_append_sheet(wb, summarySheet, sanitizeSheetName('Class Summary', usedNames));
    sheetCount += 1;

    // 2. All Students combined tab
    const allSheet = buildStudentSheet(
      students,
      results,
      settings,
      `STUDENT REGISTER — ${scopeLabel.toUpperCase()}`
    );
    XLSX.utils.book_append_sheet(wb, allSheet, sanitizeSheetName('All Students', usedNames));
    sheetCount += 1;

    // 3. Dedicated tab per class
    for (const cls of uniqueClasses) {
      const clsStudents = students.filter(
        (s) => (s.className.trim() || 'Unassigned') === cls
      );
      const clsSheet = buildStudentSheet(
        clsStudents,
        results,
        settings,
        `STUDENT REGISTER — ${cls.toUpperCase()}`
      );
      XLSX.utils.book_append_sheet(wb, clsSheet, sanitizeSheetName(cls, usedNames));
      sheetCount += 1;
    }
  } else {
    const mainSheetTitle =
      uniqueClasses.length === 1 ? uniqueClasses[0] : 'Students Register';
    const mainSheet = buildStudentSheet(
      students,
      results,
      settings,
      `STUDENT REGISTER — ${scopeLabel.toUpperCase()}`
    );
    XLSX.utils.book_append_sheet(wb, mainSheet, sanitizeSheetName(mainSheetTitle, usedNames));
    sheetCount += 1;

    if (uniqueClasses.length > 1) {
      const summarySheet = buildClassSummarySheet(students, results, settings);
      XLSX.utils.book_append_sheet(
        wb,
        summarySheet,
        sanitizeSheetName('Class Summary', usedNames)
      );
      sheetCount += 1;
    }
  }

  const isoDate = new Date().toISOString().slice(0, 10);
  const schoolSlug = sanitizeFileNamePart(settings.shortName || 'SV_Gurukulam');
  const scopeSlug = sanitizeFileNamePart(scopeLabel);
  const modeSuffix = separateClassSheets && uniqueClasses.length > 1 ? '_Classwise' : '';
  const fileName = `${schoolSlug}_Students_${scopeSlug}${modeSuffix}_${isoDate}.xlsx`;

  XLSX.writeFile(wb, fileName);

  return { fileName, count: students.length, sheetCount };
}
