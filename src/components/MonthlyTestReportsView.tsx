import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileSpreadsheet,
  FileText,
  GitCompare,
  Lock,
  MessageCircle,
  Minus,
  Plus,
  Printer,
  Save,
  Share2,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import {
  type AuthUser,
  DEFAULT_SUBJECT_NAMES,
  getAllAvailableClasses,
  normalizeClassName,
  type SchoolClass,
  SCHOOL_EMBLEM_URL,
  type SchoolSettings,
  type StudentRecord,
  todayIsoDate,
} from '../types/school';
import {
  buildMonthlyTestWhatsAppSummary,
  computeStudentMonthlyTestTotals,
  formatMonthLabel,
  MAX_MONTHLY_TEST_MARK,
  type MonthlyTestDay,
  type MonthlyTestMarkRecord,
  type MonthlyTestRecord,
  type SubjectTestMarkValue,
} from '../types/biometricAndTests';
import {
  fetchMonthlyTestApi,
  fetchMonthlyTestComparisonApi,
  finalizeMonthlyTestApi,
  saveMonthlyTestApi,
  type MonthlyTestComparisonResponse,
  type MonthlyTestFetchResponse,
} from '../services/biometricAndTestsApi';

interface MonthlyTestReportsViewProps {
  authUser: AuthUser;
  settings: SchoolSettings;
  classes: SchoolClass[];
  students: StudentRecord[];
}

type ViewMode = 'entry' | 'performance' | 'individual' | 'compare';
type StudentWithPhoto = StudentRecord & { photoDataUrl?: string };

const SESSION_OPTIONS = ['2025-26', '2026-27', '2027-28', '2028-29'];

export const MonthlyTestReportsView: React.FC<MonthlyTestReportsViewProps> = ({
  authUser,
  settings,
  classes,
  students,
}) => {
  const classOptions = useMemo(() => getAllAvailableClasses(classes), [classes]);

  const isApprover = useMemo(
    () =>
      authUser.role === 'super_admin' ||
      Boolean(authUser.isDirectorOrPrincipal) ||
      (authUser.permissions || []).includes('approve') ||
      (authUser.permissions || []).includes('manage_exams'),
    [authUser]
  );

  const defaultClass = useMemo(() => {
    if (authUser.role === 'class_admin' && authUser.assignedClass && authUser.assignedClass !== 'ALL') {
      return normalizeClassName(authUser.assignedClass);
    }
    return classOptions[0] || 'CLASS 1';
  }, [authUser, classOptions]);

  const [session, setSession] = useState(settings.defaultSession || '2026-27');
  const [monthKey, setMonthKey] = useState(todayIsoDate().slice(0, 7));
  const [testDay, setTestDay] = useState<MonthlyTestDay>('1');
  const [customTestDate, setCustomTestDate] = useState(`${todayIsoDate().slice(0, 7)}-01`);
  const [selectedClass, setSelectedClass] = useState(defaultClass);
  const [selectedSection, setSelectedSection] = useState('A');
  const [viewMode, setViewMode] = useState<ViewMode>('entry');

  const [subjects, setSubjects] = useState<string[]>(['English', 'Hindi', 'Maths', 'Science', 'Social Science']);
  const [newSubjectInput, setNewSubjectInput] = useState('');
  const [draftMarks, setDraftMarks] = useState<Record<string, Record<string, string>>>({});
  const [draftRemarks, setDraftRemarks] = useState<Record<string, string>>({});
  const [savedTest, setSavedTest] = useState<MonthlyTestRecord | null>(null);
  const [allTestsSummary, setAllTestsSummary] = useState<MonthlyTestFetchResponse['allTestsSummary']>([]);

  const [perfSubjectFilter, setPerfSubjectFilter] = useState<string>('ALL');
  const [bulkPrintMode, setBulkPrintMode] = useState(false);

  const [comparisonData, setComparisonData] = useState<MonthlyTestComparisonResponse | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [shareStudentId, setShareStudentId] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);

  const selectedClassObj = useMemo(
    () => classes.find((c) => normalizeClassName(c.name) === normalizeClassName(selectedClass)),
    [classes, selectedClass]
  );

  const sectionOptions = useMemo(() => {
    const base = selectedClassObj?.sections?.length ? selectedClassObj.sections : ['A', 'B', 'C', 'D'];
    return Array.from(new Set(base.map((s) => s.toUpperCase())));
  }, [selectedClassObj]);

  const filteredStudents = useMemo(() => {
    const normClass = normalizeClassName(selectedClass);
    const normSec = selectedSection.toUpperCase();
    return (students as StudentWithPhoto[])
      .filter(
        (s) =>
          s.status !== 'Inactive' &&
          normalizeClassName(s.className) === normClass &&
          (s.section || 'A').toUpperCase() === normSec
      )
      .sort((a, b) => {
        const na = Number(a.rollNo);
        const nb = Number(b.rollNo);
        if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
        return String(a.rollNo || '').localeCompare(String(b.rollNo || ''));
      });
  }, [students, selectedClass, selectedSection]);

  useEffect(() => {
    if (filteredStudents.length > 0 && !filteredStudents.some((s) => s.id === selectedStudentId)) {
      setSelectedStudentId(filteredStudents[0].id);
    }
  }, [filteredStudents, selectedStudentId]);

  const defaultDateForFilter = useMemo(
    () => `${monthKey}-${testDay === '1' ? '01' : '15'}`,
    [monthKey, testDay]
  );

  const loadTest = useCallback(async () => {
    if (!selectedClass || !monthKey) return;
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetchMonthlyTestApi({
        session,
        monthKey,
        testDay,
        className: selectedClass,
        section: selectedSection,
      });
      setAllTestsSummary(res.allTestsSummary || []);
      setSavedTest(res.test);
      setCustomTestDate(res.test?.testDate || `${monthKey}-${testDay === '1' ? '01' : '15'}`);

      if (res.test && res.test.subjects.length > 0) {
        setSubjects(res.test.subjects);
      } else if (selectedClassObj?.defaultSubjects?.length) {
        setSubjects(selectedClassObj.defaultSubjects.slice(0, 10));
      } else {
        setSubjects(['English', 'Hindi', 'Maths', 'Science', 'Social Science']);
      }

      const map: Record<string, Record<string, string>> = {};
      const remMap: Record<string, string> = {};
      for (const m of res.marks || []) {
        const subjMap: Record<string, string> = {};
        for (const [k, v] of Object.entries(m.subjectMarks || {})) {
          subjMap[k] = v === '' || v === null || v === undefined ? '' : String(v);
        }
        map[m.studentId] = subjMap;
        remMap[m.studentId] = m.teacherRemarks || '';
      }
      setDraftMarks(map);
      setDraftRemarks(remMap);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load monthly test data.');
    } finally {
      setLoading(false);
    }
  }, [session, monthKey, testDay, selectedClass, selectedSection, selectedClassObj]);

  useEffect(() => {
    void loadTest();
  }, [loadTest]);

  const loadComparison = useCallback(async () => {
    if (!selectedClass || !monthKey) return;
    setCompareLoading(true);
    setError(null);
    try {
      const res = await fetchMonthlyTestComparisonApi({
        session,
        monthKey,
        className: selectedClass,
        section: selectedSection,
      });
      setComparisonData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load 1st vs 15th comparison.');
    } finally {
      setCompareLoading(false);
    }
  }, [session, monthKey, selectedClass, selectedSection]);

  useEffect(() => {
    if (viewMode === 'compare') {
      void loadComparison();
    }
  }, [viewMode, loadComparison]);

  const isLockedForUser = Boolean(savedTest?.isFinalized) && !isApprover;

  const parseCellValue = (raw: string): SubjectTestMarkValue | 'INVALID' => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    if (trimmed.toUpperCase() === 'AB' || trimmed.toUpperCase() === 'A') return 'AB';
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0 || num > MAX_MONTHLY_TEST_MARK) return 'INVALID';
    return Math.round(num * 10) / 10;
  };

  const handleMarkChange = (studentId: string, subject: string, value: string) => {
    if (isLockedForUser) return;
    setDraftMarks((prev) => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || {}),
        [subject]: value,
      },
    }));
  };

  const handleRemarkChange = (studentId: string, value: string) => {
    if (isLockedForUser) return;
    setDraftRemarks((prev) => ({ ...prev, [studentId]: value }));
  };

  const handleAddSubject = () => {
    if (isLockedForUser) return;
    const clean = newSubjectInput.trim();
    if (!clean) return;
    if (subjects.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setNewSubjectInput('');
      return;
    }
    setSubjects((prev) => [...prev, clean]);
    setNewSubjectInput('');
  };

  const handleRemoveSubject = (subj: string) => {
    if (isLockedForUser || subjects.length <= 1) return;
    setSubjects((prev) => prev.filter((s) => s !== subj));
  };

  const computedRows = useMemo(() => {
    const rows = filteredStudents.map((st) => {
      const rawMap = draftMarks[st.id] || {};
      const parsedMap: Record<string, SubjectTestMarkValue> = {};
      let hasInvalid = false;
      for (const subj of subjects) {
        const parsed = parseCellValue(rawMap[subj] ?? '');
        if (parsed === 'INVALID') {
          hasInvalid = true;
          parsedMap[subj] = '';
        } else {
          parsedMap[subj] = parsed;
        }
      }
      const totals = computeStudentMonthlyTestTotals(subjects, parsedMap, MAX_MONTHLY_TEST_MARK);
      return {
        student: st,
        admissionNo: st.admissionNo || '',
        rawMap,
        parsedMap,
        hasInvalid,
        teacherRemarks: draftRemarks[st.id] || '',
        ...totals,
      };
    });

    // Rank by totalObtained descending
    const sortedForRank = [...rows].sort((a, b) => b.totalObtained - a.totalObtained);
    const rankMap = new Map<string, number>();
    let currentRank = 0;
    let prevScore: number | null = null;
    sortedForRank.forEach((r, idx) => {
      if (prevScore === null || r.totalObtained < prevScore) {
        currentRank = idx + 1;
      }
      prevScore = r.totalObtained;
      rankMap.set(r.student.id, currentRank);
    });

    return rows.map((r) => ({ ...r, rank: rankMap.get(r.student.id) || 1 }));
  }, [filteredStudents, draftMarks, draftRemarks, subjects]);

  const classStats = useMemo(() => {
    const incompleteEntries = computedRows.reduce((sum, r) => sum + r.incompleteSubjectsCount, 0);
    const invalidCount = computedRows.filter((r) => r.hasInvalid).length;
    const absentStudents = computedRows.filter(
      (r) => r.absentSubjectsCount > 0
    ).length;

    if (perfSubjectFilter !== 'ALL' && subjects.includes(perfSubjectFilter)) {
      const numericVals = computedRows
        .map((r) => r.parsedMap[perfSubjectFilter])
        .filter((v): v is number => typeof v === 'number');
      const avg = numericVals.length
        ? Math.round((numericVals.reduce((s, v) => s + v, 0) / numericVals.length) * 10) / 10
        : 0;
      const highest = numericVals.length ? Math.max(...numericVals) : 0;
      const lowest = numericVals.length ? Math.min(...numericVals) : 0;
      const pctAvg = Math.round((avg / MAX_MONTHLY_TEST_MARK) * 1000) / 10;
      return {
        avgLabel: `${avg} / ${MAX_MONTHLY_TEST_MARK} (${pctAvg}%)`,
        highestLabel: `${highest} / ${MAX_MONTHLY_TEST_MARK}`,
        lowestLabel: `${lowest} / ${MAX_MONTHLY_TEST_MARK}`,
        absentStudents: computedRows.filter((r) => r.parsedMap[perfSubjectFilter] === 'AB').length,
        incompleteEntries: computedRows.filter(
          (r) => r.parsedMap[perfSubjectFilter] === '' || r.parsedMap[perfSubjectFilter] === undefined
        ).length,
        invalidCount,
      };
    }

    const totalMax = subjects.length * MAX_MONTHLY_TEST_MARK;
    const pcts = computedRows.map((r) => r.percentage);
    const avgPct = pcts.length ? Math.round((pcts.reduce((s, v) => s + v, 0) / pcts.length) * 10) / 10 : 0;
    const totals = computedRows.map((r) => r.totalObtained);
    const highest = totals.length ? Math.max(...totals) : 0;
    const lowest = totals.length ? Math.min(...totals) : 0;

    return {
      avgLabel: `${avgPct}%`,
      highestLabel: `${highest} / ${totalMax}`,
      lowestLabel: `${lowest} / ${totalMax}`,
      absentStudents,
      incompleteEntries,
      invalidCount,
    };
  }, [computedRows, perfSubjectFilter, subjects]);

  const totalIncompleteCells = useMemo(
    () => computedRows.reduce((sum, r) => sum + r.incompleteSubjectsCount, 0),
    [computedRows]
  );

  const handleSaveAll = async () => {
    if (filteredStudents.length === 0) {
      setError('No students found in the selected class and section.');
      return;
    }
    const invalidRow = computedRows.find((r) => r.hasInvalid);
    if (invalidRow) {
      setError(
        `Invalid mark for ${invalidRow.student.name}. Enter a number from 0 to ${MAX_MONTHLY_TEST_MARK}, or "AB" for Absent.`
      );
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await saveMonthlyTestApi({
        session,
        monthKey,
        testDay,
        customTestDate: customTestDate || defaultDateForFilter,
        className: selectedClass,
        section: selectedSection,
        subjects,
        rows: computedRows.map((r) => ({
          studentId: r.student.id,
          studentName: r.student.name,
          admissionNo: r.admissionNo,
          rollNo: r.student.rollNo || '',
          teacherRemarks: r.teacherRemarks.trim(),
          subjectMarks: r.parsedMap,
        })),
      });
      setSavedTest(res.test);
      setNotice(
        `Saved marks for ${res.marks.length} student(s) — ${selectedClass}-${selectedSection} (${testDay} Tarik, ${formatMonthLabel(monthKey)}).`
      );
      await loadTest();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save monthly test marks.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleFinalize = async () => {
    if (!savedTest) {
      setError('Save the test marks first before finalizing.');
      return;
    }
    const nextFinalize = !savedTest.isFinalized;
    if (nextFinalize && totalIncompleteCells > 0) {
      setError(
        `Cannot finalize yet: ${totalIncompleteCells} subject mark cell(s) are blank. Fill every cell (0–20) or enter "AB" for Absent, then save before finalizing.`
      );
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await finalizeMonthlyTestApi({ testId: savedTest.id, finalize: nextFinalize });
      setSavedTest(res.test);
      setNotice(
        nextFinalize
          ? 'Monthly test finalized and locked. Only Principal / Director / Exam Controller can reopen.'
          : 'Monthly test reopened for editing.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update test finalization status.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportPerformanceExcel = () => {
    const sheetRows = computedRows
      .slice()
      .sort((a, b) => a.rank - b.rank)
      .map((r) => {
        const row: Record<string, string | number> = {
          Rank: r.rank,
          'Roll No': r.student.rollNo || '',
          'Adm No': r.admissionNo || '',
          'Student Name': r.student.name,
        };
        for (const subj of subjects) {
          const val = r.parsedMap[subj];
          row[`${subj} (/${MAX_MONTHLY_TEST_MARK})`] = val === '' || val === undefined ? '' : val;
        }
        row['Total Obtained'] = r.totalObtained;
        row['Total Max'] = r.totalMax;
        row['Percentage (%)'] = r.percentage;
        row.Grade = r.grade;
        row['Teacher Remarks'] = r.teacherRemarks || r.remarks;
        return row;
      });
    const ws = XLSX.utils.json_to_sheet(sheetRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Class Sheet');
    XLSX.writeFile(wb, `monthly-test-${selectedClass}-${selectedSection}-${monthKey}-day${testDay}.xlsx`);
  };

  const handleExportComparisonExcel = () => {
    if (!comparisonData) return;
    const sheetRows = comparisonData.rows.map((r) => {
      const row: Record<string, string | number> = {
        'Roll No': r.rollNo || '',
        'Student Name': r.studentName,
      };
      for (const subj of comparisonData.subjects) {
        const d = r.subjectDeltas[subj];
        row[`${subj} (1st)`] = d?.t1 ?? '';
        row[`${subj} (15th)`] = d?.t2 ?? '';
        row[`${subj} (Diff)`] = d?.diff ?? '';
      }
      row['1st Total'] = r.test1Total ?? '';
      row['15th Total'] = r.test2Total ?? '';
      row['Total Diff'] = r.totalDiff ?? '';
      row['1st %'] = r.test1Pct ?? '';
      row['15th %'] = r.test2Pct ?? '';
      row['% Diff'] = r.pctDiff ?? '';
      return row;
    });
    const ws = XLSX.utils.json_to_sheet(sheetRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '1st vs 15th');
    XLSX.writeFile(wb, `monthly-comparison-${selectedClass}-${selectedSection}-${monthKey}.xlsx`);
  };

  const activeTestObject = useMemo<MonthlyTestRecord>(
    () =>
      savedTest || {
        id: 'draft',
        session,
        monthKey,
        testDay,
        testDate: customTestDate || defaultDateForFilter,
        className: selectedClass,
        section: selectedSection,
        subjects,
        maxMarksPerSubject: MAX_MONTHLY_TEST_MARK,
        totalMaxMarks: subjects.length * MAX_MONTHLY_TEST_MARK,
        title: `${formatMonthLabel(monthKey)} — ${testDay === '1' ? '1st Test' : '2nd Test'}`,
        isFinalized: false,
        finalizedBy: '',
        finalizedAt: '',
        updatedBy: authUser.name,
        createdAt: '',
        updatedAt: '',
      },
    [savedTest, session, monthKey, testDay, customTestDate, defaultDateForFilter, selectedClass, selectedSection, subjects, authUser.name]
  );

  const selectedRow = useMemo(
    () => computedRows.find((r) => r.student.id === selectedStudentId) || computedRows[0] || null,
    [computedRows, selectedStudentId]
  );

  const shareText = useMemo(() => {
    if (!shareStudentId) return '';
    const r = computedRows.find((x) => x.student.id === shareStudentId);
    if (!r) return '';
    const markObj: MonthlyTestMarkRecord = {
      id: `${activeTestObject.id}_${r.student.id}`,
      testId: activeTestObject.id,
      studentId: r.student.id,
      studentName: r.student.name,
      admissionNo: r.admissionNo,
      rollNo: r.student.rollNo || '',
      className: selectedClass,
      section: selectedSection,
      subjectMarks: r.parsedMap,
      totalObtained: r.totalObtained,
      totalMax: r.totalMax,
      percentage: r.percentage,
      grade: r.grade,
      remarks: r.remarks,
      teacherRemarks: r.teacherRemarks,
      absentSubjectsCount: r.absentSubjectsCount,
      incompleteSubjectsCount: r.incompleteSubjectsCount,
      updatedBy: authUser.name,
      updatedAt: '',
    };
    return buildMonthlyTestWhatsAppSummary({
      schoolName: settings.schoolName || 'S.V.N. Gurukulam Residential School',
      test: activeTestObject,
      mark: markObj,
      rank: r.rank,
    });
  }, [shareStudentId, computedRows, activeTestObject, selectedClass, selectedSection, settings.schoolName, authUser.name]);

  const copyShareText = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      setError('Could not copy automatically. Please select the text manually.');
    }
  };

  const renderSingleReportCard = (row: (typeof computedRows)[number], isBulk: boolean) => (
    <div
      key={row.student.id}
      className={`svn-security-paper-print border-2 border-[#0b245b] rounded-2xl p-6 max-w-3xl mx-auto shadow-sm print:shadow-none print:rounded-none print:max-w-none print:border-[#0b245b] ${
        isBulk ? 'mb-6 print:mb-0 print:break-after-page' : ''
      }`}
    >
      {/* School Header */}
      <div className="flex items-center justify-between gap-4 border-b-2 border-[#0b245b] pb-4">
        <div className="flex items-center gap-3.5">
          <img
            src={SCHOOL_EMBLEM_URL}
            alt="School Logo"
            className="w-16 h-16 object-contain rounded-lg border border-slate-200 p-1 bg-white"
            referrerPolicy="no-referrer"
          />
          <div>
            <h2 className="font-display text-lg sm:text-xl font-black text-[#0b245b] uppercase tracking-tight">
              {settings.schoolName || 'S.V.N. Gurukulam Residential School'}
            </h2>
            {(settings.motto || settings.address) && (
              <p className="text-[11px] text-slate-600 font-semibold">
                {settings.motto || settings.address}
              </p>
            )}
            <p className="text-[11px] font-bold text-[#9a6f00] mt-0.5 uppercase tracking-wider">
              Monthly Test Report Card — {testDay === '1' ? '1st Test (1 Tarik)' : '2nd Test (15 Tarik)'}
            </p>
          </div>
        </div>
        {row.student.photoDataUrl ? (
          <img
            src={row.student.photoDataUrl}
            alt={row.student.name}
            className="w-16 h-20 object-cover rounded-lg border-2 border-[#0b245b] shrink-0"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="w-16 h-20 rounded-lg border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-[10px] text-slate-400 font-bold text-center px-1 shrink-0">
            Student Photo
          </div>
        )}
      </div>

      {/* Student Details */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-4 text-xs bg-slate-50 border border-slate-200 rounded-xl p-3.5">
        <div>
          <span className="text-[10px] font-bold text-slate-500 uppercase block">Student Name</span>
          <span className="font-black text-[#0f1b33]">{row.student.name}</span>
        </div>
        <div>
          <span className="text-[10px] font-bold text-slate-500 uppercase block">Admission No</span>
          <span className="font-bold text-[#0f1b33]">{row.admissionNo || '—'}</span>
        </div>
        <div>
          <span className="text-[10px] font-bold text-slate-500 uppercase block">Class &amp; Section</span>
          <span className="font-bold text-[#0f1b33]">{selectedClass} - {selectedSection}</span>
        </div>
        <div>
          <span className="text-[10px] font-bold text-slate-500 uppercase block">Roll No</span>
          <span className="font-bold text-[#0f1b33]">{row.student.rollNo || '—'}</span>
        </div>
        <div>
          <span className="text-[10px] font-bold text-slate-500 uppercase block">Session</span>
          <span className="font-bold text-[#0f1b33]">{session}</span>
        </div>
        <div>
          <span className="text-[10px] font-bold text-slate-500 uppercase block">Month</span>
          <span className="font-bold text-[#0f1b33]">{formatMonthLabel(monthKey)}</span>
        </div>
        <div>
          <span className="text-[10px] font-bold text-slate-500 uppercase block">Test Number</span>
          <span className="font-bold text-[#0b245b]">{testDay === '1' ? '1st Test' : '2nd Test'}</span>
        </div>
        <div>
          <span className="text-[10px] font-bold text-slate-500 uppercase block">Test Date</span>
          <span className="font-bold text-[#0f1b33]">{activeTestObject.testDate}</span>
        </div>
      </div>

      {/* Subject Marks Table */}
      <table className="w-full text-xs border border-slate-300 border-collapse">
        <thead>
          <tr className="bg-[#0b245b] text-white">
            <th className="border border-slate-300 px-3 py-2 text-left">Subject</th>
            <th className="border border-slate-300 px-3 py-2 text-center w-24">Max Marks</th>
            <th className="border border-slate-300 px-3 py-2 text-center w-28">Obtained</th>
            <th className="border border-slate-300 px-3 py-2 text-center w-24">Status</th>
          </tr>
        </thead>
        <tbody>
          {subjects.map((subj) => {
            const val = row.parsedMap[subj];
            const isAb = val === 'AB';
            const isBlank = val === '' || val === undefined;
            return (
              <tr key={subj}>
                <td className="border border-slate-300 px-3 py-2 font-bold text-[#0f1b33]">{subj}</td>
                <td className="border border-slate-300 px-3 py-2 text-center tabular-nums">{MAX_MONTHLY_TEST_MARK}</td>
                <td className="border border-slate-300 px-3 py-2 text-center font-black tabular-nums">
                  {isAb ? 'AB' : isBlank ? '—' : val}
                </td>
                <td className="border border-slate-300 px-3 py-2 text-center text-[11px] font-bold">
                  {isAb ? (
                    <span className="text-red-700">Absent</span>
                  ) : isBlank ? (
                    <span className="text-slate-400">Pending</span>
                  ) : typeof val === 'number' && val >= 7 ? (
                    <span className="text-emerald-700">Pass</span>
                  ) : (
                    <span className="text-amber-700">Needs Effort</span>
                  )}
                </td>
              </tr>
            );
          })}
          <tr className="bg-[#fdf6e2] font-black text-[#0b245b]">
            <td className="border border-slate-300 px-3 py-2.5 uppercase">Grand Total</td>
            <td className="border border-slate-300 px-3 py-2.5 text-center tabular-nums">{row.totalMax}</td>
            <td className="border border-slate-300 px-3 py-2.5 text-center tabular-nums text-sm">{row.totalObtained}</td>
            <td className="border border-slate-300 px-3 py-2.5 text-center tabular-nums">{row.percentage}%</td>
          </tr>
        </tbody>
      </table>

      {/* Summary & Remarks */}
      <div className="grid grid-cols-3 gap-3 mt-4 text-xs">
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
          <div className="text-[10px] uppercase font-bold text-slate-500">Grade</div>
          <div className="text-base font-black text-[#0b245b]">{row.grade}</div>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
          <div className="text-[10px] uppercase font-bold text-slate-500">Class Rank</div>
          <div className="text-base font-black text-[#0b245b]">#{row.rank}</div>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
          <div className="text-[10px] uppercase font-bold text-slate-500">Result</div>
          <div className="text-base font-black text-emerald-700">{row.percentage >= 33 ? 'PASS' : 'NEEDS FOCUS'}</div>
        </div>
      </div>

      <div className="mt-4 p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs">
        <span className="font-bold text-slate-600">Teacher&apos;s Remarks: </span>
        <span className="font-semibold text-[#0f1b33]">{row.teacherRemarks || row.remarks}</span>
      </div>

      {/* Signatures */}
      <div className="grid grid-cols-3 gap-6 mt-12 pt-2 text-center text-[11px] font-bold text-slate-600">
        <div className="border-t border-slate-400 pt-1.5">Class Teacher</div>
        <div className="border-t border-slate-400 pt-1.5">Parent / Guardian</div>
        <div className="border-t border-slate-400 pt-1.5">Principal</div>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Header & Main Sub-Tabs */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#0b245b] uppercase tracking-wider">
              <FileSpreadsheet className="w-4 h-4 text-[#e5a91f]" />
              Bi-Monthly Evaluation · Max 20 Marks / Subject
            </div>
            <h1 className="font-display text-xl font-black text-[#0f1b33] mt-0.5 flex flex-wrap items-center gap-2">
              Monthly Tests &amp; Marks Management
              {savedTest?.isFinalized && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700">
                  <Lock className="w-3 h-3" /> Finalized
                </span>
              )}
            </h1>
            <p className="text-xs text-slate-600 mt-0.5">
              1st Test (1 Tarik) &amp; 2nd Test (15 Tarik) with real student rosters, validation, report cards, class analytics, and 1st vs 15th comparison.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'entry', label: 'Marks Entry', icon: BookOpen },
              { id: 'performance', label: 'Class Performance', icon: BarChart3 },
              { id: 'individual', label: 'Report Cards (A4)', icon: FileText },
              { id: 'compare', label: '1st vs 15th Compare', icon: GitCompare },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewMode(tab.id as ViewMode)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                    viewMode === tab.id
                      ? 'bg-[#0b245b] text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs pt-2 border-t border-slate-100">
          <div>
            <label className="block font-bold text-slate-500 mb-1">Session</label>
            <select
              value={session}
              onChange={(e) => setSession(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
            >
              {SESSION_OPTIONS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-500 mb-1">Month</label>
            <input
              type="month"
              value={monthKey}
              onChange={(e) => setMonthKey(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-500 mb-1">Test Schedule</label>
            <select
              value={testDay}
              onChange={(e) => setTestDay(e.target.value as MonthlyTestDay)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
            >
              <option value="1">1st Test (1 Tarik)</option>
              <option value="15">2nd Test (15 Tarik)</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-500 mb-1">Test Date (Editable)</label>
            <input
              type="date"
              disabled={isLockedForUser}
              value={customTestDate}
              onChange={(e) => setCustomTestDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-500 mb-1">Class</label>
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
            >
              {classOptions.map((cls) => (
                <option key={cls} value={cls}>{cls}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-500 mb-1">Section</label>
            <select
              value={selectedSection}
              onChange={(e) => setSelectedSection(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
            >
              {sectionOptions.map((sec) => (
                <option key={sec} value={sec}>Section {sec}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Feedback Banners */}
      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-semibold text-red-800 flex items-start justify-between gap-2 print:hidden">
          <span className="flex items-start gap-2"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}
      {notice && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-900 flex items-start justify-between gap-2 print:hidden">
          <span className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* VIEW 1: MARKS ENTRY */}
      {viewMode === 'entry' && (
        <div className="space-y-4">
          {/* Subject Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-[#0f1b33]">
                Subjects for {selectedClass}-{selectedSection} ({subjects.length} × 20 = {subjects.length * 20} Max Marks)
              </div>
              <div className="flex items-center gap-2 text-xs">
                {totalIncompleteCells > 0 ? (
                  <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-bold">
                    {totalIncompleteCells} incomplete cell(s)
                  </span>
                ) : filteredStudents.length > 0 ? (
                  <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold">
                    All marks filled
                  </span>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {subjects.map((subj) => (
                <span
                  key={subj}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0b245b]/10 text-[#0b245b] text-xs font-bold"
                >
                  {subj}
                  {!isLockedForUser && subjects.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveSubject(subj)}
                      className="text-slate-500 hover:text-red-600 cursor-pointer"
                      aria-label={`Remove ${subj}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </span>
              ))}
              {!isLockedForUser && (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={newSubjectInput}
                    onChange={(e) => setNewSubjectInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddSubject();
                      }
                    }}
                    placeholder="Add subject..."
                    className="w-32 px-2.5 py-1 rounded-lg border border-slate-200 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleAddSubject}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    Add
                  </button>
                </div>
              )}
            </div>

            {!isLockedForUser && (
              <div className="flex flex-wrap gap-1 pt-1">
                {DEFAULT_SUBJECT_NAMES.filter((s) => !subjects.includes(s)).slice(0, 8).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSubjects((prev) => [...prev, preset])}
                    className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[10px] font-bold text-slate-600 cursor-pointer"
                  >
                    + {preset}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Marks Grid */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-600">
                Enter <strong>0 – {MAX_MONTHLY_TEST_MARK}</strong> or <strong>AB</strong> (Absent).{' '}
                {isLockedForUser && (
                  <span className="text-emerald-700 font-bold">This test is finalized and read-only.</span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {isApprover && savedTest && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleToggleFinalize()}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer border ${
                      savedTest.isFinalized
                        ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                        : totalIncompleteCells > 0
                          ? 'bg-slate-100 text-slate-500 border-slate-200'
                          : 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                    }`}
                  >
                    {savedTest.isFinalized ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                    {savedTest.isFinalized ? 'Reopen Test' : 'Finalize Test'}
                  </button>
                )}
                {!isLockedForUser && (
                  <button
                    type="button"
                    disabled={saving || loading || filteredStudents.length === 0}
                    onClick={() => void handleSaveAll()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0b245b] hover:bg-[#13347d] disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Saving...' : 'Save All Marks'}
                  </button>
                )}
              </div>
            </div>

            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500">Loading class test sheet...</div>
            ) : filteredStudents.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No active students found in {selectedClass} - Section {selectedSection}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-3 font-bold sticky left-0 bg-slate-50 z-10 min-w-[160px]">Student</th>
                      {subjects.map((subj) => (
                        <th key={subj} className="px-2 py-3 font-bold text-center min-w-[78px]">
                          {subj}
                          <div className="text-[9px] font-semibold text-slate-400">/{MAX_MONTHLY_TEST_MARK}</div>
                        </th>
                      ))}
                      <th className="px-3 py-3 font-bold text-center">Total</th>
                      <th className="px-3 py-3 font-bold text-center">%</th>
                      <th className="px-3 py-3 font-bold text-center">Grade</th>
                      <th className="px-3 py-3 font-bold min-w-[160px]">Teacher&apos;s Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {computedRows.map((row) => (
                      <tr key={row.student.id} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2.5 sticky left-0 bg-white z-10 border-r border-slate-100">
                          <div className="font-bold text-[#0f1b33]">{row.student.name}</div>
                          <div className="text-[10px] text-slate-500">
                            Roll: {row.student.rollNo || '—'}
                            {row.admissionNo ? ` · Adm: ${row.admissionNo}` : ''}
                          </div>
                        </td>
                        {subjects.map((subj) => {
                          const rawVal = row.rawMap[subj] ?? '';
                          const parsed = parseCellValue(rawVal);
                          const isInvalid = parsed === 'INVALID';
                          const isBlank = parsed === '';
                          const isAb = parsed === 'AB';
                          return (
                            <td key={subj} className="px-1.5 py-2 text-center">
                              <input
                                type="text"
                                inputMode="decimal"
                                disabled={isLockedForUser}
                                value={rawVal}
                                placeholder="0-20"
                                onChange={(e) => handleMarkChange(row.student.id, subj, e.target.value)}
                                className={`w-16 px-2 py-1.5 rounded-lg border text-center text-xs font-bold tabular-nums focus:outline-none focus:ring-2 ${
                                  isInvalid
                                    ? 'border-red-500 bg-red-50 text-red-700 focus:ring-red-300'
                                    : isAb
                                      ? 'border-rose-300 bg-rose-50 text-rose-700'
                                      : isBlank
                                        ? 'border-amber-300 bg-amber-50/60 text-slate-700'
                                        : 'border-slate-200 bg-white text-[#0f1b33] focus:ring-[#0b245b]/20'
                                }`}
                              />
                            </td>
                          );
                        })}
                        <td className="px-3 py-2.5 text-center font-black tabular-nums text-[#0b245b] whitespace-nowrap">
                          {row.totalObtained}/{row.totalMax}
                        </td>
                        <td className="px-3 py-2.5 text-center font-bold tabular-nums">{row.percentage}%</td>
                        <td className="px-3 py-2.5 text-center">
                          <span className="px-2 py-0.5 rounded bg-[#0b245b]/10 text-[#0b245b] font-black text-[11px]">
                            {row.grade}
                          </span>
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            disabled={isLockedForUser}
                            value={row.teacherRemarks}
                            placeholder={row.remarks}
                            onChange={(e) => handleRemarkChange(row.student.id, e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Saved Tests Quick Switcher */}
          {allTestsSummary.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
              <h3 className="text-xs font-extrabold text-[#0f1b33] uppercase tracking-wider flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#e5a91f]" />
                Saved Monthly Tests History
              </h3>
              <div className="flex flex-wrap gap-2">
                {allTestsSummary.slice(0, 12).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSession(t.session);
                      setMonthKey(t.monthKey);
                      setTestDay(t.testDay);
                      setSelectedClass(t.className);
                      setSelectedSection(t.section);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-left text-[11px] cursor-pointer"
                  >
                    <div className="font-bold text-[#0b245b]">
                      {t.className}-{t.section} · {t.monthKey} ({t.testDay} Tarik)
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {t.studentsCount} students · {t.isFinalized ? 'Finalized' : 'Draft'}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: CLASS PERFORMANCE DASHBOARD & CONSOLIDATED SHEET */}
      {viewMode === 'performance' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-[10px] font-bold uppercase text-slate-500">Class Average</div>
              <div className="text-xl font-black text-[#0b245b] mt-1 tabular-nums">{classStats.avgLabel}</div>
            </div>
            <div className="bg-white border border-emerald-200 rounded-2xl p-4">
              <div className="text-[10px] font-bold uppercase text-emerald-700">Highest Score</div>
              <div className="text-xl font-black text-emerald-800 mt-1 tabular-nums">{classStats.highestLabel}</div>
            </div>
            <div className="bg-white border border-amber-200 rounded-2xl p-4">
              <div className="text-[10px] font-bold uppercase text-amber-700">Lowest Score</div>
              <div className="text-xl font-black text-amber-900 mt-1 tabular-nums">{classStats.lowestLabel}</div>
            </div>
            <div className="bg-white border border-rose-200 rounded-2xl p-4">
              <div className="text-[10px] font-bold uppercase text-rose-700">Absent Entries</div>
              <div className="text-xl font-black text-rose-800 mt-1 tabular-nums">{classStats.absentStudents}</div>
            </div>
            <div className="bg-white border border-sky-200 rounded-2xl p-4">
              <div className="text-[10px] font-bold uppercase text-sky-700">Incomplete Cells</div>
              <div className="text-xl font-black text-sky-900 mt-1 tabular-nums">{classStats.incompleteEntries}</div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-black text-[#0f1b33]">
                  Consolidated Class Sheet — {selectedClass}-{selectedSection} ({formatMonthLabel(monthKey)}, {testDay} Tarik)
                </h2>
                <p className="text-[11px] text-slate-500">Test Date: {activeTestObject.testDate} · Total Max: {subjects.length * MAX_MONTHLY_TEST_MARK}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 print:hidden">
                <select
                  value={perfSubjectFilter}
                  onChange={(e) => setPerfSubjectFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold"
                >
                  <option value="ALL">All Subjects (Overall)</option>
                  {subjects.map((subj) => (
                    <option key={subj} value={subj}>{subj} Only</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleExportPerformanceExcel}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Export Excel
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print A4 Sheet
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-3 font-bold">Rank</th>
                    <th className="px-3 py-3 font-bold">Roll</th>
                    <th className="px-3 py-3 font-bold">Student</th>
                    {subjects.map((subj) => (
                      <th key={subj} className="px-2 py-3 font-bold text-center">{subj}</th>
                    ))}
                    <th className="px-3 py-3 font-bold text-center">Total</th>
                    <th className="px-3 py-3 font-bold text-center">%</th>
                    <th className="px-3 py-3 font-bold text-center">Grade</th>
                    <th className="px-3 py-3 font-bold print:hidden text-right">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {computedRows
                    .slice()
                    .sort((a, b) => a.rank - b.rank)
                    .map((r) => (
                      <tr key={r.student.id}>
                        <td className="px-3 py-2.5 font-black text-[#0b245b]">#{r.rank}</td>
                        <td className="px-3 py-2.5">{r.student.rollNo || '—'}</td>
                        <td className="px-3 py-2.5 font-bold text-[#0f1b33]">{r.student.name}</td>
                        {subjects.map((subj) => {
                          const v = r.parsedMap[subj];
                          return (
                            <td key={subj} className="px-2 py-2.5 text-center tabular-nums font-semibold">
                              {v === '' || v === undefined ? '—' : v}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2.5 text-center font-black tabular-nums">{r.totalObtained}/{r.totalMax}</td>
                        <td className="px-3 py-2.5 text-center font-bold tabular-nums">{r.percentage}%</td>
                        <td className="px-3 py-2.5 text-center font-black text-[#0b245b]">{r.grade}</td>
                        <td className="px-3 py-2.5 text-right print:hidden">
                          <button
                            type="button"
                            onClick={() => setShareStudentId(r.student.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold cursor-pointer"
                          >
                            <Share2 className="w-3 h-3" />
                            WhatsApp
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 3: REPORT CARDS (INDIVIDUAL & BULK CLASS A4 PRINT) */}
      {viewMode === 'individual' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setBulkPrintMode(false)}
                className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                  !bulkPrintMode ? 'bg-[#0b245b] text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                Single Student
              </button>
              <button
                type="button"
                onClick={() => setBulkPrintMode(true)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                  bulkPrintMode ? 'bg-[#0b245b] text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                All Class Reports ({computedRows.length})
              </button>

              {!bulkPrintMode && computedRows.length > 0 && (
                <div className="flex items-center gap-1 ml-2">
                  <button
                    type="button"
                    onClick={() => {
                      const idx = computedRows.findIndex((r) => r.student.id === selectedRow?.student.id);
                      const prev = (idx - 1 + computedRows.length) % computedRows.length;
                      setSelectedStudentId(computedRows[prev].student.id);
                    }}
                    className="p-1.5 rounded-lg border border-slate-200 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <select
                    value={selectedRow?.student.id || ''}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 font-bold"
                  >
                    {computedRows.map((r) => (
                      <option key={r.student.id} value={r.student.id}>
                        {r.student.rollNo ? `#${r.student.rollNo} — ` : ''}{r.student.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const idx = computedRows.findIndex((r) => r.student.id === selectedRow?.student.id);
                      const next = (idx + 1) % computedRows.length;
                      setSelectedStudentId(computedRows[next].student.id);
                    }}
                    className="p-1.5 rounded-lg border border-slate-200 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {!bulkPrintMode && selectedRow && (
                <button
                  type="button"
                  onClick={() => setShareStudentId(selectedRow.student.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Share Summary
                </button>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                {bulkPrintMode ? 'Print All A4 Cards' : 'Print A4 Report Card'}
              </button>
            </div>
          </div>

          {computedRows.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
              No students available for this class &amp; section.
            </div>
          ) : bulkPrintMode ? (
            <div>{computedRows.map((row) => renderSingleReportCard(row, true))}</div>
          ) : (
            selectedRow && renderSingleReportCard(selectedRow, false)
          )}
        </div>
      )}

      {/* VIEW 4: 1ST VS 15TH COMPARISON */}
      {viewMode === 'compare' && (
        <div className="space-y-4">
          {compareLoading ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
              Loading 1st Test vs 15th Test comparison...
            </div>
          ) : !comparisonData ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
              No comparison data available.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="text-[10px] font-bold uppercase text-slate-500">1st Test Class Avg</div>
                  <div className="text-xl font-black text-[#0b245b] mt-1 tabular-nums">{comparisonData.classAvg1}%</div>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="text-[10px] font-bold uppercase text-slate-500">15th Test Class Avg</div>
                  <div className="text-xl font-black text-[#0b245b] mt-1 tabular-nums">{comparisonData.classAvg2}%</div>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Overall Change</div>
                  <div
                    className={`text-xl font-black mt-1 tabular-nums ${
                      comparisonData.classPctDiff > 0
                        ? 'text-emerald-700'
                        : comparisonData.classPctDiff < 0
                          ? 'text-red-700'
                          : 'text-slate-700'
                    }`}
                  >
                    {comparisonData.classPctDiff > 0 ? '+' : ''}
                    {comparisonData.classPctDiff}%
                  </div>
                </div>
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
                  <div className="text-[10px] font-bold uppercase text-emerald-700">Improved Students</div>
                  <div className="text-xl font-black text-emerald-800 mt-1 tabular-nums">{comparisonData.improvedCount}</div>
                </div>
                <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4">
                  <div className="text-[10px] font-bold uppercase text-rose-700">Declined Students</div>
                  <div className="text-xl font-black text-rose-800 mt-1 tabular-nums">{comparisonData.declinedCount}</div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-black text-[#0f1b33]">
                      1st Test vs 15th Test Comparison — {selectedClass}-{selectedSection} ({formatMonthLabel(monthKey)})
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      Read-only analytical comparison; original 1st and 15th test marks are never overwritten.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 print:hidden">
                    <button
                      type="button"
                      onClick={handleExportComparisonExcel}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      Export Excel
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print A4 Comparison
                    </button>
                  </div>
                </div>

                {comparisonData.rows.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    Save at least one test (1st or 15th) for {formatMonthLabel(monthKey)} to view comparison.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                        <tr>
                          <th className="px-3 py-3 font-bold">Student</th>
                          {comparisonData.subjects.map((subj) => (
                            <th key={subj} className="px-2 py-3 font-bold text-center">{subj}<div className="text-[9px] text-slate-400">1st→15th</div></th>
                          ))}
                          <th className="px-3 py-3 font-bold text-center">1st Total</th>
                          <th className="px-3 py-3 font-bold text-center">15th Total</th>
                          <th className="px-3 py-3 font-bold text-center">Diff</th>
                          <th className="px-3 py-3 font-bold text-center">% Change</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {comparisonData.rows.map((row) => (
                          <tr key={row.studentId} className="hover:bg-slate-50/70">
                            <td className="px-3 py-2.5">
                              <div className="font-bold text-[#0f1b33]">{row.studentName}</div>
                              <div className="text-[10px] text-slate-500">Roll: {row.rollNo || '—'}</div>
                            </td>
                            {comparisonData.subjects.map((subj) => {
                              const d = row.subjectDeltas[subj];
                              return (
                                <td key={subj} className="px-2 py-2.5 text-center tabular-nums">
                                  <div className="text-[11px] font-semibold">
                                    {d?.t1 === '' ? '—' : d?.t1} → {d?.t2 === '' ? '—' : d?.t2}
                                  </div>
                                  {d?.diff !== null && d?.diff !== undefined && (
                                    <div
                                      className={`text-[10px] font-bold ${
                                        d.diff > 0 ? 'text-emerald-700' : d.diff < 0 ? 'text-red-600' : 'text-slate-400'
                                      }`}
                                    >
                                      {d.diff > 0 ? '+' : ''}{d.diff}
                                    </div>
                                  )}
                                </td>
                              );
                            })}
                            <td className="px-3 py-2.5 text-center tabular-nums font-bold">
                              {row.test1Total !== null ? `${row.test1Total}/${row.test1Max}` : '—'}
                            </td>
                            <td className="px-3 py-2.5 text-center tabular-nums font-bold">
                              {row.test2Total !== null ? `${row.test2Total}/${row.test2Max}` : '—'}
                            </td>
                            <td className="px-3 py-2.5 text-center tabular-nums font-black">
                              {row.totalDiff !== null ? (
                                <span className={row.totalDiff > 0 ? 'text-emerald-700' : row.totalDiff < 0 ? 'text-red-700' : 'text-slate-500'}>
                                  {row.totalDiff > 0 ? '+' : ''}{row.totalDiff}
                                </span>
                              ) : '—'}
                            </td>
                            <td className="px-3 py-2.5 text-center tabular-nums font-black">
                              {row.pctDiff !== null ? (
                                <span
                                  className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] ${
                                    row.pctDiff > 0
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : row.pctDiff < 0
                                        ? 'bg-red-50 text-red-700'
                                        : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {row.pctDiff > 0 ? <ArrowUpRight className="w-3 h-3" /> : row.pctDiff < 0 ? <ArrowDownRight className="w-3 h-3" /> : <Minus className="w-3 h-3" />}
                                  {row.pctDiff > 0 ? '+' : ''}{row.pctDiff}%
                                </span>
                              ) : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* WhatsApp Share Modal */}
      {shareStudentId && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 print:hidden"
          onClick={() => setShareStudentId(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-display text-base font-black text-[#0f1b33]">Share Report via WhatsApp</h3>
              <button type="button" onClick={() => setShareStudentId(null)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <pre className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] font-mono whitespace-pre-wrap max-h-72 overflow-y-auto text-slate-700">
                {shareText}
              </pre>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => void copyShareText()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copiedShare ? 'Copied!' : 'Copy Text'}
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Open WhatsApp
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
