import {
  ActivityLogRecord,
  AttendanceRecord,
  ClassFeeConfig,
  DEFAULT_CLASS_NAMES,
  ExaminationRecord,
  normalizeClassName,
  ResultCardRecord,
  SchoolClass,
  SchoolSettings,
  StudentFeeRecord,
  StudentRecord,
  TeacherAttendanceRecord,
  TeacherRecord,
  todayIsoDate,
} from '../../types/school';
import { PortalSettingsConfig } from '../../types/portalSettings';
import { ReportExportPayload } from '../../utils/reportExporter';

export type ReportCategoryId =
  | 'dashboard'
  | 'students'
  | 'teachers'
  | 'attendance'
  | 'examinations'
  | 'results'
  | 'classes'
  | 'subjects'
  | 'financial'
  | 'transport'
  | 'hostel'
  | 'library'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'yearly'
  | 'annual'
  | 'comparison';

export type AnalyticsGranularity = 'monthly' | 'quarterly' | 'yearly';

export interface ReportFilters {
  academicYear: string;
  startDate: string;
  endDate: string;
  className: string;
  section: string;
  studentId: string;
  teacherId: string;
  examName: string;
  reportType: 'ALL' | 'Academic' | 'Attendance' | 'Financial' | 'Operations';
}

export interface ReportCategoryMeta {
  id: ReportCategoryId;
  number: number;
  label: string;
  subtitle: string;
  group: 'Overview' | 'Academic' | 'Finance & Ops' | 'Periodic';
  superAdminOnly?: boolean;
}

export const REPORT_CATEGORIES: ReportCategoryMeta[] = [
  { id: 'dashboard', number: 1, label: 'Reports Dashboard', subtitle: 'KPIs & interactive analytics', group: 'Overview' },
  { id: 'students', number: 2, label: 'Student Reports', subtitle: 'Directory, admissions & profiles', group: 'Academic' },
  { id: 'teachers', number: 3, label: 'Teacher Reports', subtitle: 'Staff, attendance & allocations', group: 'Academic' },
  { id: 'attendance', number: 4, label: 'Attendance Reports', subtitle: 'Daily, monthly & class attendance', group: 'Academic' },
  { id: 'examinations', number: 5, label: 'Examination Reports', subtitle: 'Exam schedules & summaries', group: 'Academic' },
  { id: 'results', number: 6, label: 'Result Reports', subtitle: 'Marksheets, toppers & grades', group: 'Academic' },
  { id: 'classes', number: 7, label: 'Class Reports', subtitle: 'Strength, pass rate & class fees', group: 'Academic' },
  { id: 'subjects', number: 8, label: 'Subject Reports', subtitle: 'Subject-wise averages & pass %', group: 'Academic' },
  { id: 'financial', number: 9, label: 'Fee & Financial Reports', subtitle: 'Collection, dues & defaulters', group: 'Finance & Ops', superAdminOnly: true },
  { id: 'transport', number: 10, label: 'Transport Reports', subtitle: 'Vehicles, routes & bus fees', group: 'Finance & Ops' },
  { id: 'hostel', number: 11, label: 'Hostel Reports', subtitle: 'Wings, dorms, warden & mess', group: 'Finance & Ops' },
  { id: 'library', number: 12, label: 'Library Reports', subtitle: 'Issue rules, inventory & fines', group: 'Finance & Ops' },
  { id: 'daily', number: 13, label: 'Daily Reports', subtitle: 'Today institutional activity', group: 'Periodic' },
  { id: 'weekly', number: 14, label: 'Weekly Reports', subtitle: '7-day academic & fee summary', group: 'Periodic' },
  { id: 'monthly', number: 15, label: 'Monthly Reports', subtitle: 'Month-by-month performance', group: 'Periodic' },
  { id: 'yearly', number: 16, label: 'Yearly Reports', subtitle: 'Academic year institutional summary', group: 'Periodic' },
  { id: 'annual', number: 17, label: 'Annual School Report', subtitle: 'Complete A4 institutional report', group: 'Periodic' },
  { id: 'comparison', number: 18, label: 'Comparison & Analytics', subtitle: 'Compare years, months & classes', group: 'Periodic' },
];

export interface RawSchoolDatasets {
  settings: SchoolSettings;
  portalSettings?: PortalSettingsConfig;
  classes: SchoolClass[];
  students: StudentRecord[];
  teachers: TeacherRecord[];
  teacherAttendance: TeacherAttendanceRecord[];
  exams: ExaminationRecord[];
  results: ResultCardRecord[];
  attendance: AttendanceRecord[];
  logs: ActivityLogRecord[];
  classFees: ClassFeeConfig[];
  studentFees: StudentFeeRecord[];
  isSuperAdmin: boolean;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `₹${safe.toLocaleString('en-IN')}`;
}

export function parseFlexibleIsoDate(raw: unknown): string | null {
  if (!raw) return null;
  const str = String(raw).trim();
  if (!str) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return null;
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function inDateRange(dateIso: string | null, startDate: string, endDate: string): boolean {
  if (!startDate && !endDate) return true;
  if (!dateIso) return true;
  if (startDate && dateIso < startDate) return false;
  if (endDate && dateIso > endDate) return false;
  return true;
}

function bucketLabel(isoDate: string | null, granularity: AnalyticsGranularity, fallback: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return fallback;
  const year = isoDate.slice(0, 4);
  const monthIdx = Math.max(0, Math.min(11, parseInt(isoDate.slice(5, 7), 10) - 1));
  if (granularity === 'yearly') return year;
  if (granularity === 'quarterly') {
    const q = Math.floor(monthIdx / 3) + 1;
    return `Q${q} ${year}`;
  }
  return `${MONTH_NAMES[monthIdx]} ${year.slice(2)}`;
}

export function buildDefaultFilters(settings: SchoolSettings): ReportFilters {
  return {
    academicYear: settings.defaultSession || 'ALL',
    startDate: '',
    endDate: '',
    className: 'ALL',
    section: 'ALL',
    studentId: 'ALL',
    teacherId: 'ALL',
    examName: 'ALL',
    reportType: 'ALL',
  };
}

export function describeFilters(filters: ReportFilters): string {
  const parts: string[] = [];
  if (filters.academicYear !== 'ALL') parts.push(`Session: ${filters.academicYear}`);
  if (filters.startDate || filters.endDate) {
    parts.push(`Date: ${filters.startDate || 'Start'} to ${filters.endDate || 'Today'}`);
  }
  if (filters.className !== 'ALL') parts.push(`Class: ${filters.className}`);
  if (filters.section !== 'ALL') parts.push(`Sec: ${filters.section}`);
  if (filters.examName !== 'ALL') parts.push(`Exam: ${filters.examName}`);
  if (filters.reportType !== 'ALL') parts.push(`Type: ${filters.reportType}`);
  return parts.length > 0 ? parts.join(' | ') : 'All Records (No Restrictive Filters)';
}

export function computeSchoolAnalytics(
  raw: RawSchoolDatasets,
  filters: ReportFilters,
  granularity: AnalyticsGranularity
) {
  const today = todayIsoDate();
  const normFilterClass = filters.className !== 'ALL' ? normalizeClassName(filters.className) : 'ALL';

  // Ordered class names
  const orderedClassNames = (() => {
    const base =
      raw.classes.length > 0
        ? [...raw.classes].sort((a, b) => a.order - b.order).map((c) => normalizeClassName(c.name))
        : DEFAULT_CLASS_NAMES.map((n) => normalizeClassName(n));
    const set = new Set<string>(base);
    raw.students.forEach((s) => set.add(normalizeClassName(s.className)));
    raw.results.forEach((r) => set.add(normalizeClassName(r.className)));
    return Array.from(set).filter(Boolean);
  })();

  // Filtered Students
  const students = raw.students.filter((s) => {
    if (filters.academicYear !== 'ALL' && s.session && s.session !== filters.academicYear) return false;
    if (normFilterClass !== 'ALL' && normalizeClassName(s.className) !== normFilterClass) return false;
    if (filters.section !== 'ALL' && (s.section || 'A') !== filters.section) return false;
    if (filters.studentId !== 'ALL' && s.id !== filters.studentId) return false;
    return true;
  });

  const studentIdSet = new Set(students.map((s) => s.id));

  // Filtered Teachers
  const teachers = raw.teachers.filter((t) => {
    if (filters.teacherId !== 'ALL' && t.id !== filters.teacherId) return false;
    if (
      normFilterClass !== 'ALL' &&
      t.assignedClass &&
      normalizeClassName(t.assignedClass) !== normFilterClass
    ) {
      return false;
    }
    return true;
  });

  // Filtered Examinations
  const exams = raw.exams.filter((e) => {
    if (filters.academicYear !== 'ALL' && e.session && e.session !== filters.academicYear) return false;
    if (filters.examName !== 'ALL' && e.name.toLowerCase() !== filters.examName.toLowerCase()) return false;
    if (!inDateRange(parseFlexibleIsoDate(e.examDate), filters.startDate, filters.endDate)) return false;
    return true;
  });

  // Filtered Results
  const results = raw.results.filter((r) => {
    if (filters.academicYear !== 'ALL' && r.session && r.session !== filters.academicYear) return false;
    if (normFilterClass !== 'ALL' && normalizeClassName(r.className) !== normFilterClass) return false;
    if (filters.section !== 'ALL' && (r.section || 'A') !== filters.section) return false;
    if (filters.studentId !== 'ALL' && r.studentId !== filters.studentId) return false;
    if (filters.examName !== 'ALL' && r.examName.toLowerCase() !== filters.examName.toLowerCase()) return false;
    return true;
  });

  // Filtered Student Attendance Sheets
  const attendance = raw.attendance.filter((a) => {
    if (normFilterClass !== 'ALL' && normalizeClassName(a.className) !== normFilterClass) return false;
    if (filters.section !== 'ALL' && (a.section || 'A') !== filters.section) return false;
    if (!inDateRange(a.date, filters.startDate, filters.endDate)) return false;
    return true;
  });

  // Filtered Teacher Attendance
  const teacherAttendance = raw.teacherAttendance.filter((ta) => {
    if (filters.teacherId !== 'ALL' && ta.teacherId !== filters.teacherId) return false;
    if (
      normFilterClass !== 'ALL' &&
      ta.assignedClass &&
      normalizeClassName(ta.assignedClass) !== normFilterClass
    ) {
      return false;
    }
    if (!inDateRange(ta.date, filters.startDate, filters.endDate)) return false;
    return true;
  });

  // Fee Lookup & Ledger (strictly computed from actual Super Admin records)
  const classFeeMap = new Map<string, ClassFeeConfig>();
  raw.classFees.forEach((cf) => classFeeMap.set(normalizeClassName(cf.className), cf));

  const studentFeeMap = new Map<string, StudentFeeRecord>();
  raw.studentFees.forEach((sf) => studentFeeMap.set(sf.studentId, sf));

  const feeLedger = students.map((student) => {
    const cn = normalizeClassName(student.className);
    const classCfg = classFeeMap.get(cn);
    const stuFee = studentFeeMap.get(student.id);
    const classTotal = classCfg?.totalFee ?? 0;
    const baseTotal =
      stuFee?.customTotalFee !== null && stuFee?.customTotalFee !== undefined
        ? stuFee.customTotalFee
        : classTotal;
    const discount = stuFee?.discount ?? 0;
    const netPayable = Math.max(0, Math.round((baseTotal - discount) * 100) / 100);
    const filteredPayments = (stuFee?.payments ?? []).filter((p) =>
      inDateRange(p.date, filters.startDate, filters.endDate)
    );
    const paidInRange = filteredPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const totalPaid = stuFee?.paidAmount ?? 0;
    const due = Math.max(0, Math.round((netPayable - totalPaid) * 100) / 100);
    const status =
      netPayable <= 0 && totalPaid <= 0
        ? 'Not Set'
        : due <= 0
          ? 'Paid'
          : totalPaid > 0
            ? 'Partial'
            : 'Pending';
    return {
      student,
      className: cn,
      monthlyFee: classCfg?.monthlyFee ?? 0,
      baseTotal,
      discount,
      netPayable,
      totalPaid,
      paidInRange,
      due,
      status,
      payments: filteredPayments,
      allPayments: stuFee?.payments ?? [],
    };
  });

  const allFilteredPayments = feeLedger
    .flatMap((row) =>
      row.payments.map((p) => ({
        ...p,
        studentId: row.student.id,
        studentName: row.student.name,
        className: row.className,
        rollNo: row.student.rollNo,
      }))
    )
    .sort((a, b) => b.date.localeCompare(a.date));

  // Core 14 Dynamic KPIs
  const totalStudents = students.length;
  const activeStudents = students.filter((s) => s.status !== 'Inactive').length;
  const inactiveStudents = students.filter((s) => s.status === 'Inactive').length;
  const totalTeachers = teachers.length;
  const totalClasses =
    normFilterClass !== 'ALL' ? 1 : Math.max(raw.classes.length, orderedClassNames.length);
  const totalAdmissions = students.filter((s) => Boolean(s.admissionNo?.trim())).length || totalStudents;

  // Attendance KPIs: prefer today's sheets if present, otherwise aggregate filtered sheets
  const todaySheets = attendance.filter((a) => a.date === today);
  const attSource = todaySheets.length > 0 ? todaySheets : attendance;
  const presentStudents = attSource.reduce((s, a) => s + a.presentCount, 0);
  const absentStudents = attSource.reduce((s, a) => s + a.absentCount, 0);
  const lateStudents = attSource.reduce((s, a) => s + a.lateCount, 0);
  const totalMarkedStudents = attSource.reduce((s, a) => s + a.totalCount, 0);
  const attendancePercent =
    totalMarkedStudents > 0 ? Math.round((presentStudents / totalMarkedStudents) * 1000) / 10 : 0;

  const totalExaminations = exams.length;
  const passedStudents = results.filter((r) => r.status === 'Pass').length;
  const failedStudents = results.filter((r) => r.status === 'Fail').length;
  const overallPassPercentage =
    results.length > 0 ? Math.round((passedStudents / results.length) * 1000) / 10 : 0;
  const averageResultPercentage =
    results.length > 0
      ? Math.round((results.reduce((s, r) => s + r.percentage, 0) / results.length) * 10) / 10
      : 0;

  const totalFeeExpected = feeLedger.reduce((s, r) => s + r.netPayable, 0);
  const totalFeeCollection = raw.isSuperAdmin
    ? feeLedger.reduce((s, r) => s + (filters.startDate || filters.endDate ? r.paidInRange : r.totalPaid), 0)
    : 0;
  const pendingFees = raw.isSuperAdmin ? feeLedger.reduce((s, r) => s + r.due, 0) : 0;
  const totalDiscounts = raw.isSuperAdmin ? feeLedger.reduce((s, r) => s + r.discount, 0) : 0;

  // Chart 1: Student Enrollment Trends
  const enrollmentTrendMap = new Map<string, number>();
  students.forEach((s) => {
    const iso = parseFlexibleIsoDate(s.createdAt);
    const key = bucketLabel(iso, granularity, s.session || raw.settings.defaultSession || '2026-27');
    enrollmentTrendMap.set(key, (enrollmentTrendMap.get(key) || 0) + 1);
  });
  const enrollmentTrend = Array.from(enrollmentTrendMap.entries()).map(([period, count]) => ({
    period,
    students: count,
  }));

  // Chart 2: Class-wise Student Strength & Exam Results & Fee Analysis
  const classBreakdown = orderedClassNames
    .filter((cn) => normFilterClass === 'ALL' || cn === normFilterClass)
    .map((className) => {
      const clsStudents = students.filter((s) => normalizeClassName(s.className) === className);
      const clsActive = clsStudents.filter((s) => s.status !== 'Inactive').length;
      const clsMale = clsStudents.filter((s) => s.gender === 'Male').length;
      const clsFemale = clsStudents.filter((s) => s.gender === 'Female').length;
      const clsResults = results.filter((r) => normalizeClassName(r.className) === className);
      const clsPass = clsResults.filter((r) => r.status === 'Pass').length;
      const clsFail = clsResults.length - clsPass;
      const clsAvg =
        clsResults.length > 0
          ? Math.round((clsResults.reduce((s, r) => s + r.percentage, 0) / clsResults.length) * 10) / 10
          : 0;
      const clsPassRate = clsResults.length > 0 ? Math.round((clsPass / clsResults.length) * 100) : 0;

      const clsAtt = attendance.filter((a) => normalizeClassName(a.className) === className);
      const clsAttPres = clsAtt.reduce((s, a) => s + a.presentCount, 0);
      const clsAttTot = clsAtt.reduce((s, a) => s + a.totalCount, 0);
      const clsAttPct = clsAttTot > 0 ? Math.round((clsAttPres / clsAttTot) * 1000) / 10 : 0;

      const clsFees = feeLedger.filter((f) => f.className === className);
      const feeCollected = clsFees.reduce((s, f) => s + f.totalPaid, 0);
      const feePending = clsFees.reduce((s, f) => s + f.due, 0);
      const feeExpected = clsFees.reduce((s, f) => s + f.netPayable, 0);

      const clsMeta = raw.classes.find((c) => normalizeClassName(c.name) === className);

      return {
        className,
        totalStudents: clsStudents.length,
        activeStudents: clsActive,
        inactiveStudents: clsStudents.length - clsActive,
        male: clsMale,
        female: clsFemale,
        classTeacher: clsMeta?.classTeacher || '—',
        subjectsCount: clsMeta?.defaultSubjects?.length || 0,
        appeared: clsResults.length,
        passed: clsPass,
        failed: clsFail,
        passRate: clsPassRate,
        avgPercent: clsAvg,
        attendancePercent: clsAttPct,
        feeExpected,
        feeCollected,
        feePending,
      };
    });

  // Chart 3: Student Attendance Trends
  const attTrendMap = new Map<string, { present: number; absent: number; late: number; total: number }>();
  attendance
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .forEach((sheet) => {
      const key = bucketLabel(sheet.date, granularity, sheet.date);
      const curr = attTrendMap.get(key) || { present: 0, absent: 0, late: 0, total: 0 };
      curr.present += sheet.presentCount;
      curr.absent += sheet.absentCount;
      curr.late += sheet.lateCount;
      curr.total += sheet.totalCount;
      attTrendMap.set(key, curr);
    });
  const attendanceTrend = Array.from(attTrendMap.entries()).map(([period, v]) => ({
    period,
    present: v.present,
    absent: v.absent,
    late: v.late,
    rate: v.total > 0 ? Math.round((v.present / v.total) * 100) : 0,
  }));

  // Chart 4: Teacher Attendance Stats
  const teacherAttPresent = teacherAttendance.filter((t) => t.status === 'Present').length;
  const teacherAttAbsent = teacherAttendance.filter((t) => t.status === 'Absent').length;
  const teacherAttLate = teacherAttendance.filter((t) => t.status === 'Late').length;
  const teacherAttStats = [
    { name: 'Present', count: teacherAttPresent, fill: '#10b981' },
    { name: 'Absent', count: teacherAttAbsent, fill: '#ef4444' },
    { name: 'Late', count: teacherAttLate, fill: '#f59e0b' },
  ];

  // Chart 6: Pass vs Fail Donut
  const passFailDonut = [
    { name: 'Passed', value: passedStudents, fill: '#10b981' },
    { name: 'Failed', value: failedStudents, fill: '#ef4444' },
  ];

  // Chart 7: Subject-wise Performance
  const subjectMap = new Map<
    string,
    { appeared: number; obtainedSum: number; maxSum: number; highestPct: number; passed: number }
  >();
  results.forEach((res) => {
    (res.subjects || []).forEach((sub) => {
      const name = sub.name.trim();
      if (!name || sub.maxMarks <= 0) return;
      const pct = (sub.obtainedMarks / sub.maxMarks) * 100;
      const passMark =
        sub.passMarks !== undefined ? sub.passMarks : Math.ceil((raw.settings.passPercentage / 100) * sub.maxMarks);
      const curr = subjectMap.get(name) || {
        appeared: 0,
        obtainedSum: 0,
        maxSum: 0,
        highestPct: 0,
        passed: 0,
      };
      curr.appeared += 1;
      curr.obtainedSum += sub.obtainedMarks;
      curr.maxSum += sub.maxMarks;
      curr.highestPct = Math.max(curr.highestPct, pct);
      if (sub.obtainedMarks >= passMark) curr.passed += 1;
      subjectMap.set(name, curr);
    });
  });
  const subjectPerformance = Array.from(subjectMap.entries())
    .map(([subject, s]) => ({
      subject,
      appeared: s.appeared,
      avgPercent: s.maxSum > 0 ? Math.round((s.obtainedSum / s.maxSum) * 1000) / 10 : 0,
      highestPercent: Math.round(s.highestPct * 10) / 10,
      passRate: s.appeared > 0 ? Math.round((s.passed / s.appeared) * 100) : 0,
      passed: s.passed,
      failed: s.appeared - s.passed,
    }))
    .sort((a, b) => b.avgPercent - a.avgPercent);

  // Chart 8: Monthly / Quarterly / Yearly Fee Collection Trend
  const feeTrendMap = new Map<string, number>();
  allFilteredPayments
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .forEach((p) => {
      const key = bucketLabel(p.date, granularity, p.monthLabel || 'Recorded');
      feeTrendMap.set(key, (feeTrendMap.get(key) || 0) + p.amount);
    });
  const feeCollectionTrend = Array.from(feeTrendMap.entries()).map(([period, collected]) => ({
    period,
    collected: Math.round(collected),
  }));

  // Grade Distribution
  const gradeDistribution = (['A+', 'A', 'B+', 'B', 'C', 'D'] as const).map((grade) => ({
    grade,
    count: results.filter((r) => r.grade === grade).length,
  }));

  // Gender Breakdown
  const genderStats = {
    male: students.filter((s) => s.gender === 'Male').length,
    female: students.filter((s) => s.gender === 'Female').length,
    other: students.filter((s) => s.gender === 'Other').length,
  };

  // Student-wise Attendance Aggregation
  const studentAttMap = new Map<
    string,
    { present: number; absent: number; late: number; total: number }
  >();
  attendance.forEach((sheet) => {
    (sheet.entries || []).forEach((e) => {
      if (filters.studentId !== 'ALL' && e.studentId !== filters.studentId) return;
      if (studentIdSet.size > 0 && !studentIdSet.has(e.studentId)) return;
      const curr = studentAttMap.get(e.studentId) || { present: 0, absent: 0, late: 0, total: 0 };
      if (e.status === 'Present') curr.present += 1;
      else if (e.status === 'Absent') curr.absent += 1;
      else curr.late += 1;
      curr.total += 1;
      studentAttMap.set(e.studentId, curr);
    });
  });

  // Hostel & Transport Statistics derived strictly from real records & configured settings
  const hostelBlocks = raw.portalSettings?.hostel?.blocks ?? [];
  const hostelMonthlyFee =
    (raw.portalSettings?.hostel?.monthlyHostelFee ?? 0) +
    (raw.portalSettings?.hostel?.monthlyMessFee ?? 0);
  const hostelTaggedStudents = feeLedger.filter(
    (f) =>
      /hostel|mess|dorm|residential/i.test(f.student.admissionNo || '') ||
      f.allPayments.some((p) => /hostel|mess/i.test(`${p.monthLabel} ${p.note || ''}`))
  );
  const hostelFeeCollected = hostelTaggedStudents.reduce(
    (sum, r) =>
      sum +
      r.allPayments
        .filter((p) => /hostel|mess/i.test(`${p.monthLabel} ${p.note || ''}`))
        .reduce((s, p) => s + p.amount, 0),
    0
  );
  const hostelStatsChart = hostelBlocks.map((block) => ({
    block,
    capacity: raw.portalSettings?.hostel?.defaultDormCapacity ?? 8,
    allocated: 0,
  }));

  const transportRoutes = raw.portalSettings?.transport?.routes ?? [];
  const transportFeeCollected = allFilteredPayments
    .filter((p) => /transport|bus|van/i.test(`${p.monthLabel} ${p.note || ''}`))
    .reduce((sum, p) => sum + p.amount, 0);

  // Top Rank Holders
  const topRankHolders = [...results]
    .sort((a, b) => b.percentage - a.percentage)
    .slice(0, 15);

  // Examination-wise Summary
  const examNamesSet = new Set<string>();
  exams.forEach((e) => examNamesSet.add(e.name.toUpperCase()));
  results.forEach((r) => examNamesSet.add(r.examName.toUpperCase()));
  const examBreakdown = Array.from(examNamesSet).map((exName) => {
    const list = results.filter((r) => r.examName.toUpperCase() === exName);
    const meta = exams.find((e) => e.name.toUpperCase() === exName);
    const passed = list.filter((r) => r.status === 'Pass').length;
    const avg =
      list.length > 0
        ? Math.round((list.reduce((s, r) => s + r.percentage, 0) / list.length) * 10) / 10
        : 0;
    return {
      examName: exName,
      examDate: meta?.examDate || '—',
      status: meta?.status || (list.length > 0 ? 'Completed' : 'Scheduled'),
      appeared: list.length,
      passed,
      failed: list.length - passed,
      passRate: list.length > 0 ? Math.round((passed / list.length) * 100) : 0,
      avgPercent: avg,
    };
  });

  // Fee Defaulters (students with due > 0)
  const feeDefaulters = feeLedger
    .filter((r) => r.due > 0)
    .sort((a, b) => b.due - a.due);

  return {
    today,
    orderedClassNames,
    students,
    teachers,
    exams,
    results,
    attendance,
    teacherAttendance,
    feeLedger,
    feeDefaulters,
    allFilteredPayments,
    kpis: {
      totalStudents,
      activeStudents,
      inactiveStudents,
      totalTeachers,
      totalClasses,
      totalAdmissions,
      presentStudents,
      absentStudents,
      lateStudents,
      totalMarkedStudents,
      attendancePercent,
      totalExaminations,
      passedStudents,
      failedStudents,
      overallPassPercentage,
      averageResultPercentage,
      totalFeeExpected,
      totalFeeCollection,
      pendingFees,
      totalDiscounts,
    },
    charts: {
      enrollmentTrend,
      classBreakdown,
      attendanceTrend,
      teacherAttStats,
      passFailDonut,
      subjectPerformance,
      feeCollectionTrend,
      gradeDistribution,
      hostelStatsChart,
    },
    genderStats,
    studentAttMap,
    topRankHolders,
    examBreakdown,
    hostelSummary: {
      enabled: raw.portalSettings?.hostel?.enabled ?? true,
      blocks: hostelBlocks,
      wardenName: raw.portalSettings?.hostel?.wardenName || '—',
      wardenPhone: raw.portalSettings?.hostel?.wardenPhone || '—',
      monthlyHostelFee: hostelMonthlyFee,
      hostelStudentsCount: hostelTaggedStudents.length,
      hostelFeeCollected,
      hostelFeePending: Math.max(0, hostelTaggedStudents.reduce((s, r) => s + r.due, 0)),
    },
    transportSummary: {
      enabled: raw.portalSettings?.transport?.enabled ?? true,
      routes: transportRoutes,
      transportFeeCollected,
    },
    librarySummary: {
      enabled: raw.portalSettings?.library?.enabled ?? true,
      maxBooksStudent: raw.portalSettings?.library?.maxBooksStudent ?? 3,
      maxBooksStaff: raw.portalSettings?.library?.maxBooksStaff ?? 6,
      studentIssueDays: raw.portalSettings?.library?.studentIssueDays ?? 14,
      overdueFinePerDay: raw.portalSettings?.library?.overdueFinePerDay ?? 5,
      totalBooks: 0,
      availableBooks: 0,
      issuedBooks: 0,
      returnedBooks: 0,
      overdueBooks: 0,
      totalFineCollected: 0,
    },
  };
}

export type ComputedSchoolAnalytics = ReturnType<typeof computeSchoolAnalytics>;

export function buildExportPayloadForCategory(
  category: ReportCategoryId,
  analytics: ComputedSchoolAnalytics,
  raw: RawSchoolDatasets,
  filters: ReportFilters,
  orientation: 'portrait' | 'landscape'
): ReportExportPayload {
  const academicYear =
    filters.academicYear !== 'ALL' ? filters.academicYear : raw.settings.defaultSession || '2026-27';
  const filterSummary = describeFilters(filters);
  const k = analytics.kpis;
  const meta = REPORT_CATEGORIES.find((c) => c.id === category);
  const baseTitle = meta ? meta.label : 'School Report';

  if (category === 'students') {
    return {
      reportTitle: 'Student Comprehensive Report',
      fileSlug: 'Student_Report',
      academicYear,
      filterSummary,
      orientation,
      kpis: [
        { label: 'Total Students', value: String(k.totalStudents) },
        { label: 'Active Students', value: String(k.activeStudents) },
        { label: 'Inactive Students', value: String(k.inactiveStudents) },
        { label: 'Male / Female', value: `${analytics.genderStats.male} / ${analytics.genderStats.female}` },
      ],
      sections: [
        {
          title: 'Student Master Register',
          columns: ['SN', 'Roll', 'Student Name', 'Class', 'Sec', 'Admission No', 'Father Name', 'Gender', 'Phone', 'Status'],
          rows: analytics.students.map((s, idx) => [
            idx + 1,
            s.rollNo || '-',
            s.name,
            s.className,
            s.section || 'A',
            s.admissionNo || '-',
            s.fatherName || '-',
            s.gender,
            s.phone || '-',
            s.status,
          ]),
        },
      ],
    };
  }

  if (category === 'teachers') {
    return {
      reportTitle: 'Teacher Directory & Attendance Report',
      fileSlug: 'Teacher_Report',
      academicYear,
      filterSummary,
      orientation,
      kpis: [
        { label: 'Total Teachers', value: String(k.totalTeachers) },
        { label: 'Active Staff', value: String(analytics.teachers.filter((t) => t.status === 'Active').length) },
        { label: 'On Leave', value: String(analytics.teachers.filter((t) => t.status === 'On Leave').length) },
        { label: 'Attendance Logs', value: String(analytics.teacherAttendance.length) },
      ],
      sections: [
        {
          title: 'Teachers & Class Allocation',
          columns: ['SN', 'Teacher Name', 'Designation', 'Specialization', 'Assigned Class', 'Phone', 'Status'],
          rows: analytics.teachers.map((t, idx) => [
            idx + 1,
            t.name,
            t.designation,
            t.specialization || '-',
            t.assignedClass || '-',
            t.phone || '-',
            t.status,
          ]),
        },
      ],
    };
  }

  if (category === 'attendance') {
    return {
      reportTitle: 'Attendance Analytics Report',
      fileSlug: 'Attendance_Report',
      academicYear,
      filterSummary,
      orientation,
      kpis: [
        { label: 'Present', value: String(k.presentStudents) },
        { label: 'Absent', value: String(k.absentStudents) },
        { label: 'Late', value: String(k.lateStudents) },
        { label: 'Attendance %', value: `${k.attendancePercent}%` },
      ],
      sections: [
        {
          title: 'Class-Wise Attendance Register Summary',
          columns: ['Date', 'Class', 'Sec', 'Present', 'Absent', 'Late', 'Total', 'Attendance %', 'Marked By'],
          rows: analytics.attendance.map((a) => [
            a.date,
            a.className,
            a.section || 'A',
            a.presentCount,
            a.absentCount,
            a.lateCount,
            a.totalCount,
            a.totalCount > 0 ? `${Math.round((a.presentCount / a.totalCount) * 100)}%` : '0%',
            a.markedBy || '-',
          ]),
        },
      ],
    };
  }

  if (category === 'examinations' || category === 'results') {
    return {
      reportTitle: category === 'examinations' ? 'Examination Summary Report' : 'Result & Merit List Report',
      fileSlug: category === 'examinations' ? 'Examination_Report' : 'Result_Report',
      academicYear,
      filterSummary,
      orientation,
      kpis: [
        { label: 'Total Results', value: String(analytics.results.length) },
        { label: 'Passed', value: String(k.passedStudents) },
        { label: 'Failed', value: String(k.failedStudents) },
        { label: 'Pass Rate', value: `${k.overallPassPercentage}%` },
      ],
      sections: [
        {
          title: 'Examination-Wise Summary',
          columns: ['Examination', 'Date', 'Appeared', 'Passed', 'Failed', 'Pass %', 'Avg %'],
          rows: analytics.examBreakdown.map((e) => [
            e.examName,
            e.examDate,
            e.appeared,
            e.passed,
            e.failed,
            `${e.passRate}%`,
            `${e.avgPercent}%`,
          ]),
        },
        {
          title: 'Student Marksheets & Rankings',
          columns: ['SN', 'Roll', 'Student Name', 'Class', 'Exam', 'Obtained', 'Max', '%', 'Grade', 'Status'],
          rows: analytics.results
            .slice()
            .sort((a, b) => b.percentage - a.percentage)
            .map((r, idx) => [
              idx + 1,
              r.rollNo,
              r.studentName,
              r.className,
              r.examName,
              r.totalObtained,
              r.totalMax,
              `${r.percentage.toFixed(1)}%`,
              r.grade,
              r.status,
            ]),
        },
      ],
    };
  }

  if (category === 'classes') {
    return {
      reportTitle: 'Class-Wise Institutional Report',
      fileSlug: 'Class_Report',
      academicYear,
      filterSummary,
      orientation,
      kpis: [
        { label: 'Total Classes', value: String(k.totalClasses) },
        { label: 'Total Students', value: String(k.totalStudents) },
        { label: 'Overall Pass %', value: `${k.overallPassPercentage}%` },
        { label: 'Avg Attendance', value: `${k.attendancePercent}%` },
      ],
      sections: [
        {
          title: 'Class-Wise Strength, Results & Attendance',
          columns: ['Class', 'Students', 'Active', 'Male', 'Female', 'Appeared', 'Pass %', 'Avg %', 'Att %'],
          rows: analytics.charts.classBreakdown.map((c) => [
            c.className,
            c.totalStudents,
            c.activeStudents,
            c.male,
            c.female,
            c.appeared,
            `${c.passRate}%`,
            `${c.avgPercent}%`,
            `${c.attendancePercent}%`,
          ]),
        },
      ],
    };
  }

  if (category === 'subjects') {
    return {
      reportTitle: 'Subject-Wise Performance Report',
      fileSlug: 'Subject_Report',
      academicYear,
      filterSummary,
      orientation,
      kpis: [
        { label: 'Subjects Analyzed', value: String(analytics.charts.subjectPerformance.length) },
        { label: 'Results Evaluated', value: String(analytics.results.length) },
        { label: 'School Avg %', value: `${k.averageResultPercentage}%` },
      ],
      sections: [
        {
          title: 'Subject Performance Breakdown',
          columns: ['SN', 'Subject', 'Appeared', 'Passed', 'Failed', 'Pass %', 'Average %', 'Highest %'],
          rows: analytics.charts.subjectPerformance.map((s, idx) => [
            idx + 1,
            s.subject,
            s.appeared,
            s.passed,
            s.failed,
            `${s.passRate}%`,
            `${s.avgPercent}%`,
            `${s.highestPercent}%`,
          ]),
        },
      ],
    };
  }

  if (category === 'financial' && raw.isSuperAdmin) {
    return {
      reportTitle: 'Fee & Financial Collection Report',
      fileSlug: 'Financial_Fee_Report',
      academicYear,
      filterSummary,
      orientation,
      kpis: [
        { label: 'Expected Fees', value: formatINR(k.totalFeeExpected) },
        { label: 'Collected Fees', value: formatINR(k.totalFeeCollection) },
        { label: 'Pending Fees', value: formatINR(k.pendingFees) },
        { label: 'Discounts Given', value: formatINR(k.totalDiscounts) },
      ],
      sections: [
        {
          title: 'Student-Wise Fee Ledger',
          columns: ['SN', 'Roll', 'Student Name', 'Class', 'Net Payable', 'Paid', 'Pending Due', 'Discount', 'Status'],
          rows: analytics.feeLedger.map((r, idx) => [
            idx + 1,
            r.student.rollNo || '-',
            r.student.name,
            r.className,
            r.netPayable,
            r.totalPaid,
            r.due,
            r.discount,
            r.status,
          ]),
        },
        {
          title: 'Fee Payment History',
          columns: ['Date', 'Student', 'Class', 'Installment', 'Mode', 'Receipt No', 'Amount (Rs.)'],
          rows: analytics.allFilteredPayments.map((p) => [
            p.date,
            p.studentName,
            p.className,
            p.monthLabel,
            p.mode,
            p.receiptNo || '-',
            p.amount,
          ]),
        },
      ],
    };
  }

  if (category === 'transport') {
    return {
      reportTitle: 'Transport & Bus Routes Report',
      fileSlug: 'Transport_Report',
      academicYear,
      filterSummary,
      orientation,
      kpis: [
        { label: 'Active Routes', value: String(analytics.transportSummary.routes.length) },
        { label: 'Transport Fee Collected', value: formatINR(analytics.transportSummary.transportFeeCollected) },
      ],
      sections: [
        {
          title: 'School Vehicles & Route Directory',
          columns: ['SN', 'Route Name', 'Vehicle No', 'Driver Name', 'Driver Phone', 'Monthly Fee', 'Stops'],
          rows: analytics.transportSummary.routes.map((rt, idx) => [
            idx + 1,
            rt.routeName,
            rt.vehicleNo,
            rt.driverName,
            rt.driverPhone || '-',
            rt.monthlyFee,
            rt.stops || '-',
          ]),
        },
      ],
    };
  }

  if (category === 'hostel') {
    return {
      reportTitle: 'Residential Hostel Report',
      fileSlug: 'Hostel_Report',
      academicYear,
      filterSummary,
      orientation,
      kpis: [
        { label: 'Hostel Wings', value: String(analytics.hostelSummary.blocks.length) },
        { label: 'Hostel Students', value: String(analytics.hostelSummary.hostelStudentsCount) },
        { label: 'Monthly Hostel+Mess', value: formatINR(analytics.hostelSummary.monthlyHostelFee) },
        { label: 'Hostel Fees Collected', value: formatINR(analytics.hostelSummary.hostelFeeCollected) },
      ],
      sections: [
        {
          title: 'Residential Hostel Blocks & Policy',
          columns: ['SN', 'Hostel Wing / Block', 'Warden', 'Default Dorm Beds', 'Monthly Combined Fee'],
          rows: analytics.hostelSummary.blocks.map((b, idx) => [
            idx + 1,
            b,
            analytics.hostelSummary.wardenName,
            raw.portalSettings?.hostel?.defaultDormCapacity ?? 8,
            analytics.hostelSummary.monthlyHostelFee,
          ]),
        },
      ],
    };
  }

  if (category === 'library') {
    return {
      reportTitle: 'Library Operations & Rules Report',
      fileSlug: 'Library_Report',
      academicYear,
      filterSummary,
      orientation,
      kpis: [
        { label: 'Total Books', value: String(analytics.librarySummary.totalBooks) },
        { label: 'Issued Books', value: String(analytics.librarySummary.issuedBooks) },
        { label: 'Overdue Books', value: String(analytics.librarySummary.overdueBooks) },
        { label: 'Fine Rate/Day', value: formatINR(analytics.librarySummary.overdueFinePerDay) },
      ],
      sections: [
        {
          title: 'Library Policy Summary',
          columns: ['Parameter', 'Configured Value'],
          rows: [
            ['Max Books per Student', analytics.librarySummary.maxBooksStudent],
            ['Max Books per Staff', analytics.librarySummary.maxBooksStaff],
            ['Student Issue Period (Days)', analytics.librarySummary.studentIssueDays],
            ['Overdue Fine per Day (Rs.)', analytics.librarySummary.overdueFinePerDay],
            ['Recorded Book Transactions', 0],
          ],
        },
      ],
    };
  }

  // Annual School Report & Dashboard / Periodic / Comparison comprehensive export
  return {
    reportTitle:
      category === 'annual'
        ? `Annual School Report — Session ${academicYear}`
        : `${baseTitle} — Session ${academicYear}`,
    fileSlug: category === 'annual' ? `Annual_School_Report_${academicYear}` : `${category}_Report`,
    academicYear,
    filterSummary,
    orientation,
    kpis: [
      { label: 'Total Students', value: String(k.totalStudents) },
      { label: 'Active Students', value: String(k.activeStudents) },
      { label: 'Total Teachers', value: String(k.totalTeachers) },
      { label: 'Total Classes', value: String(k.totalClasses) },
      { label: 'Attendance %', value: `${k.attendancePercent}%` },
      { label: 'Pass Rate', value: `${k.overallPassPercentage}%` },
      ...(raw.isSuperAdmin
        ? [
            { label: 'Fee Collection', value: formatINR(k.totalFeeCollection) },
            { label: 'Pending Fees', value: formatINR(k.pendingFees) },
          ]
        : []),
    ],
    sections: [
      {
        title: 'Class-Wise Strength, Attendance & Results',
        columns: ['Class', 'Students', 'Appeared', 'Passed', 'Failed', 'Pass %', 'Avg %', 'Att %'],
        rows: analytics.charts.classBreakdown.map((c) => [
          c.className,
          c.totalStudents,
          c.appeared,
          c.passed,
          c.failed,
          `${c.passRate}%`,
          `${c.avgPercent}%`,
          `${c.attendancePercent}%`,
        ]),
      },
      {
        title: 'Subject-Wise Performance Summary',
        columns: ['Subject', 'Appeared', 'Passed', 'Pass %', 'Average %', 'Highest %'],
        rows: analytics.charts.subjectPerformance.map((s) => [
          s.subject,
          s.appeared,
          s.passed,
          `${s.passRate}%`,
          `${s.avgPercent}%`,
          `${s.highestPercent}%`,
        ]),
      },
      ...(raw.isSuperAdmin
        ? [
            {
              title: 'Class-Wise Fee Collection Summary',
              columns: ['Class', 'Expected (Rs.)', 'Collected (Rs.)', 'Pending Due (Rs.)'],
              rows: analytics.charts.classBreakdown.map((c) => [
                c.className,
                c.feeExpected,
                c.feeCollected,
                c.feePending,
              ]),
            },
          ]
        : []),
    ],
  };
}
