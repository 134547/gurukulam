import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileSpreadsheet,
  FileText,
  MessageCircle,
  Plus,
  Printer,
  Save,
  Share2,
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
  type MonthlyTestFetchResponse,
  saveMonthlyTestApi,
} from '../services/biometricAndTestsApi';

interface MonthlyTestReportsViewProps {
  authUser: AuthUser;
  settings: SchoolSettings;
  classes: SchoolClass[];
  students: StudentRecord[];
}

type ViewMode = 'entry' | 'consolidated' | 'individual';

const SESSION_OPTIONS = ['2025-26', '2026-27', '2027-28', '2028-29'];

export const MonthlyTestReportsView: React.FC<MonthlyTestReportsViewProps> = ({
  authUser,
  settings,
  classes,
  students,
}) => {
  const classOptions = useMemo(() => getAllAvailableClasses(classes), [classes]);

  const defaultClass = useMemo(() => {
    if (authUser.role === 'class_admin' && authUser.assignedClass && authUser.assignedClass !== 'ALL') {
      return normalizeClassName(authUser.assignedClass);
    }
    return classOptions[0] || 'CLASS 1';
  }, [authUser, classOptions]);

  const [session, setSession] = useState(settings.defaultSession || '2026-27');
  const [monthKey, setMonthKey] = useState(todayIsoDate().slice(0, 7));
  const [testDay, setTestDay] = useState<MonthlyTestDay>('1');
  const [selectedClass, setSelectedClass] = useState(defaultClass);
  const [selectedSection, setSelectedSection] = useState('A');
  const [viewMode, setViewMode] = useState<ViewMode>('entry');

  const [subjects, setSubjects] = useState<string[]>(['English', 'Hindi', 'Maths', 'Science', 'Social Science']);
  const [newSubjectInput, setNewSubjectInput] = useState('');
  const [draftMarks, setDraftMarks] = useState<Record<string, Record<string, string>>>({});
  const [savedTest, setSavedTest] = useState<MonthlyTestRecord | null>(null);
  const [allTestsSummary, setAllTestsSummary] = useState<MonthlyTestFetchResponse['allTestsSummary']>([]);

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
    return students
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

      if (res.test && res.test.subjects.length > 0) {
        setSubjects(res.test.subjects);
      } else if (selectedClassObj?.defaultSubjects?.length) {
        setSubjects(selectedClassObj.defaultSubjects.slice(0, 10));
      } else {
        setSubjects(['English', 'Hindi', 'Maths', 'Science', 'Social Science']);
      }

      const map: Record<string, Record<string, string>> = {};
      for (const m of res.marks || []) {
        const subjMap: Record<string, string> = {};
        for (const [k, v] of Object.entries(m.subjectMarks || {})) {
          subjMap[k] = v === '' || v === null || v === undefined ? '' : String(v);
        }
        map[m.studentId] = subjMap;
      }
      setDraftMarks(map);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load monthly test data.');
    } finally {
      setLoading(false);
    }
  }, [session, monthKey, testDay, selectedClass, selectedSection, selectedClassObj]);

  useEffect(() => {
    void loadTest();
  }, [loadTest]);

  const parseCellValue = (raw: string): SubjectTestMarkValue | 'INVALID' => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    if (trimmed.toUpperCase() === 'AB' || trimmed.toUpperCase() === 'A') return 'AB';
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0 || num > MAX_MONTHLY_TEST_MARK) return 'INVALID';
    return Math.round(num * 10) / 10;
  };

  const handleMarkChange = (studentId: string, subject: string, value: string) => {
    setDraftMarks((prev) => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || {}),
        [subject]: value,
      },
    }));
  };

  const handleAddSubject = () => {
    const clean = newSubjectInput.trim();
    if (!clean) return;
    if (subjects.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setNewSubjectInput('');
      return;
    }
    setSubjects((prev) => [...prev, clean]);
    setNewSubjectInput('');
  };

  const handleTogglePresetSubject = (subj: string) => {
    setSubjects((prev) =>
      prev.includes(subj) ? prev.filter((s) => s !== subj) : [...prev, subj]
    );
  };

  const computedRows = useMemo(() => {
    const list = filteredStudents.map((stu) => {
      const stuDraft = draftMarks[stu.id] || {};
      const subjectMarks: Record<string, SubjectTestMarkValue> = {};
      const invalidSubjects: string[] = [];

      for (const subj of subjects) {
        const parsed = parseCellValue(stuDraft[subj] ?? '');
        if (parsed === 'INVALID') {
          invalidSubjects.push(subj);
          subjectMarks[subj] = '';
        } else {
          subjectMarks[subj] = parsed;
        }
      }

      const totals = computeStudentMonthlyTestTotals(subjects, subjectMarks, MAX_MONTHLY_TEST_MARK);
      const record: MonthlyTestMarkRecord = {
        id: `${savedTest?.id || 'draft'}__${stu.id}`,
        testId: savedTest?.id || 'draft',
        studentId: stu.id,
        studentName: stu.name,
        rollNo: stu.rollNo,
        className: selectedClass,
        section: selectedSection,
        subjectMarks,
        totalObtained: totals.totalObtained,
        totalMax: totals.totalMax,
        percentage: totals.percentage,
        grade: totals.grade,
        remarks: totals.remarks,
        absentSubjectsCount: totals.absentSubjectsCount,
        updatedBy: authUser.name,
        updatedAt: savedTest?.updatedAt || '',
      };
      return { student: stu, record, invalidSubjects, rank: 0 };
    });

    // Compute competition rank based on totalObtained (descending)
    const sorted = [...list].sort((a, b) => b.record.totalObtained - a.record.totalObtained);
    const rankMap = new Map<string, number>();
    let currentRank = 0;
    let prevScore = -1;
    sorted.forEach((item, idx) => {
      if (item.record.totalObtained > 0 || item.record.absentSubjectsCount > 0) {
        if (item.record.totalObtained !== prevScore) {
          currentRank = idx + 1;
          prevScore = item.record.totalObtained;
        }
        rankMap.set(item.student.id, currentRank);
      }
    });

    return list.map((item) => ({ ...item, rank: rankMap.get(item.student.id) || 0 }));
  }, [filteredStudents, draftMarks, subjects, savedTest, selectedClass, selectedSection, authUser.name]);

  const invalidCellCount = useMemo(
    () => computedRows.reduce((acc, r) => acc + r.invalidSubjects.length, 0),
    [computedRows]
  );

  const handleSaveAll = async () => {
    setError(null);
    setNotice(null);
    if (subjects.length === 0) {
      setError('Select at least one subject before saving marks.');
      return;
    }
    if (invalidCellCount > 0) {
      setError(`Please fix ${invalidCellCount} invalid mark cell(s). Values must be 0–20 or "AB".`);
      return;
    }
    if (filteredStudents.length === 0) {
      setError('No active students found in the selected class and section.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        session,
        monthKey,
        testDay,
        className: selectedClass,
        section: selectedSection,
        subjects,
        rows: computedRows.map((r) => ({
          studentId: r.student.id,
          studentName: r.student.name,
          rollNo: r.student.rollNo,
          subjectMarks: r.record.subjectMarks,
        })),
      };
      const res = await saveMonthlyTestApi(payload);
      setSavedTest(res.test);
      setNotice(
        `Saved marks for ${res.marks.length} student(s) — ${formatMonthLabel(monthKey)} (${testDay === '1' ? '1 Tarik' : '15 Tarik'}).`
      );
      await loadTest();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save monthly test marks.');
    } finally {
      setSaving(false);
    }
  };

  const activeTestObject: MonthlyTestRecord = useMemo(
    () =>
      savedTest || {
        id: 'draft',
        session,
        monthKey,
        testDay,
        testDate: `${monthKey}-${testDay === '1' ? '01' : '15'}`,
        className: selectedClass,
        section: selectedSection,
        subjects,
        maxMarksPerSubject: MAX_MONTHLY_TEST_MARK,
        totalMaxMarks: subjects.length * MAX_MONTHLY_TEST_MARK,
        title: `${formatMonthLabel(monthKey)} — ${testDay === '1' ? '1st Test (1 Tarik)' : '2nd Test (15 Tarik)'}`,
        updatedBy: authUser.name,
        createdAt: '',
        updatedAt: '',
      },
    [savedTest, session, monthKey, testDay, selectedClass, selectedSection, subjects, authUser.name]
  );

  const selectedStudentRow = useMemo(
    () => computedRows.find((r) => r.student.id === selectedStudentId) || computedRows[0] || null,
    [computedRows, selectedStudentId]
  );

  const shareRow = useMemo(
    () => computedRows.find((r) => r.student.id === shareStudentId) || null,
    [computedRows, shareStudentId]
  );

  const shareText = useMemo(() => {
    if (!shareRow) return '';
    return buildMonthlyTestWhatsAppSummary({
      schoolName: settings.schoolName || 'S.V.N Gurukulam Residential School',
      test: activeTestObject,
      mark: shareRow.record,
      rank: shareRow.rank || undefined,
    });
  }, [shareRow, settings.schoolName, activeTestObject]);

  const handleCopyShare = async () => {
    if (!shareText) return;
    try {
      await navigator.clipboard.writeText(shareText);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      // ignore
    }
  };

  const whatsappHref = useMemo(() => {
    if (!shareRow) return '';
    const digits = String(shareRow.student.phone || '').replace(/\D/g, '');
    const phone = digits.length === 10 ? `91${digits}` : digits;
    const encoded = encodeURIComponent(shareText);
    return phone ? `https://wa.me/${phone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
  }, [shareRow, shareText]);

  const activeIdx = computedRows.findIndex((r) => r.student.id === selectedStudentRow?.student.id);

  return (
    <div className="space-y-5">
      {/* Header & Top Filters (Hidden in print) */}
      <div className="print:hidden bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#0b245b] uppercase tracking-wider">
              <FileSpreadsheet className="w-4 h-4 text-[#e5a91f]" />
              Bi-Monthly Assessment · Max 20 Marks / Subject
            </div>
            <h1 className="font-display text-xl font-black text-[#0f1b33] mt-0.5">
              Monthly Test Reports (1st &amp; 15th)
            </h1>
            <p className="text-xs text-slate-600 mt-0.5">
              Fixed schedule on 1 Tarik and 15 Tarik every month with auto-totals, rank, printable A4 report cards &amp; WhatsApp parent summary.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode('entry')}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl text-xs font-bold cursor-pointer ${
                viewMode === 'entry'
                  ? 'bg-[#0b245b] text-white'
                  : 'bg-slate-50 border border-slate-200 text-slate-700'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Marks Entry
            </button>
            <button
              type="button"
              onClick={() => setViewMode('consolidated')}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl text-xs font-bold cursor-pointer ${
                viewMode === 'consolidated'
                  ? 'bg-[#0b245b] text-white'
                  : 'bg-slate-50 border border-slate-200 text-slate-700'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              Class Sheet (A4)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('individual')}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl text-xs font-bold cursor-pointer ${
                viewMode === 'individual'
                  ? 'bg-[#0b245b] text-white'
                  : 'bg-slate-50 border border-slate-200 text-slate-700'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Student Report
            </button>
          </div>
        </div>

        {/* Filters Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-3 border-t border-slate-100">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Session / Year</label>
            <select
              value={session}
              onChange={(e) => setSession(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-bold bg-white"
            >
              {SESSION_OPTIONS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Month</label>
            <input
              type="month"
              value={monthKey}
              onChange={(e) => setMonthKey(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-bold bg-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Test Date</label>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 h-10">
              <button
                type="button"
                onClick={() => setTestDay('1')}
                className={`rounded-lg text-[11px] font-extrabold cursor-pointer transition-colors ${
                  testDay === '1' ? 'bg-[#0b245b] text-white shadow-xs' : 'text-slate-600'
                }`}
              >
                1 Tarik
              </button>
              <button
                type="button"
                onClick={() => setTestDay('15')}
                className={`rounded-lg text-[11px] font-extrabold cursor-pointer transition-colors ${
                  testDay === '15' ? 'bg-[#0b245b] text-white shadow-xs' : 'text-slate-600'
                }`}
              >
                15 Tarik
              </button>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Class</label>
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-bold bg-white"
            >
              {classOptions.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Section</label>
            <select
              value={selectedSection}
              onChange={(e) => setSelectedSection(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-bold bg-white"
            >
              {sectionOptions.map((s) => (
                <option key={s} value={s}>Section {s}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Feedback */}
        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-800 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2"><AlertTriangle className="w-4 h-4 shrink-0" />{error}</span>
            <button type="button" onClick={() => setError(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
        )}
        {notice && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 shrink-0" />{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
          </div>
        )}
      </div>

      {/* VIEW 1: SPREADSHEET MARKS ENTRY GRID */}
      {viewMode === 'entry' && (
        <div className="space-y-4">
          {/* Subject Configuration Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-[#0f1b33]">
                Test Subjects ({subjects.length} × 20 = {subjects.length * MAX_MONTHLY_TEST_MARK} Max Marks)
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  maxLength={40}
                  value={newSubjectInput}
                  onChange={(e) => setNewSubjectInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddSubject();
                    }
                  }}
                  placeholder="Add custom subject..."
                  className="h-8 px-2.5 rounded-lg border border-slate-200 text-xs w-40"
                />
                <button
                  type="button"
                  onClick={handleAddSubject}
                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {Array.from(new Set([...DEFAULT_SUBJECT_NAMES, ...subjects])).map((subj) => {
                const active = subjects.includes(subj);
                return (
                  <button
                    key={subj}
                    type="button"
                    onClick={() => handleTogglePresetSubject(subj)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0b245b] text-white border-[#0b245b]'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {subj}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Spreadsheet Grid */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-[#0f1b33]">
                  {selectedClass} (Sec {selectedSection}) · {formatMonthLabel(monthKey)} ·{' '}
                  {testDay === '1' ? '1st Test (1 Tarik)' : '2nd Test (15 Tarik)'}
                </h2>
                <p className="text-[11px] text-slate-500">
                  Enter marks out of <strong>20</strong> (or type <strong>AB</strong> for Absent). Auto-calculated totals update live.
                  {savedTest?.updatedAt ? ` · Last saved: ${savedTest.updatedAt}` : ''}
                </p>
              </div>
              <button
                type="button"
                disabled={saving || loading}
                onClick={handleSaveAll}
                className="inline-flex items-center gap-2 min-h-[42px] px-5 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4 text-[#e5a91f]" />
                {saving ? 'Saving Marks...' : 'Save All Marks'}
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-600">
                  <tr>
                    <th className="px-3 py-3 font-bold sticky left-0 bg-slate-50 z-10 min-w-[54px]">Roll</th>
                    <th className="px-3 py-3 font-bold sticky left-[54px] bg-slate-50 z-10 min-w-[165px]">Student Name</th>
                    {subjects.map((subj) => (
                      <th key={subj} className="px-2 py-3 font-bold text-center min-w-[82px]">
                        <div>{subj}</div>
                        <div className="text-[10px] font-normal text-slate-400">/ 20</div>
                      </th>
                    ))}
                    <th className="px-3 py-3 font-bold text-center bg-slate-100/80 min-w-[78px]">Total</th>
                    <th className="px-3 py-3 font-bold text-center bg-slate-100/80 min-w-[68px]">Max</th>
                    <th className="px-3 py-3 font-bold text-center bg-slate-100/80 min-w-[68px]">%</th>
                    <th className="px-3 py-3 font-bold text-center bg-slate-100/80 min-w-[110px]">Grade / Remarks</th>
                    <th className="px-3 py-3 font-bold text-center min-w-[64px]">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={subjects.length + 7} className="px-4 py-8 text-center text-slate-500">
                        Loading student marks sheet...
                      </td>
                    </tr>
                  ) : filteredStudents.length === 0 ? (
                    <tr>
                      <td colSpan={subjects.length + 7} className="px-4 py-8 text-center text-slate-500">
                        No active students found in {selectedClass} — Section {selectedSection}.
                      </td>
                    </tr>
                  ) : (
                    computedRows.map(({ student, record, invalidSubjects }) => (
                      <tr key={student.id} className="hover:bg-slate-50/60">
                        <td className="px-3 py-2 font-bold tabular-nums sticky left-0 bg-white z-10">
                          {student.rollNo || '—'}
                        </td>
                        <td className="px-3 py-2 font-bold text-[#0f1b33] sticky left-[54px] bg-white z-10 whitespace-nowrap">
                          {student.name}
                        </td>
                        {subjects.map((subj) => {
                          const raw = draftMarks[student.id]?.[subj] ?? '';
                          const isInvalid = invalidSubjects.includes(subj);
                          const isAbsent = raw.trim().toUpperCase() === 'AB';
                          return (
                            <td key={subj} className="px-1.5 py-1.5 text-center">
                              <input
                                type="text"
                                inputMode="decimal"
                                value={raw}
                                onChange={(e) => handleMarkChange(student.id, subj, e.target.value)}
                                placeholder="0-20"
                                className={`w-16 h-9 px-1.5 text-center rounded-lg border text-xs font-bold tabular-nums focus:outline-none focus:ring-2 ${
                                  isInvalid
                                    ? 'border-red-500 bg-red-50 text-red-700 focus:ring-red-300'
                                    : isAbsent
                                      ? 'border-amber-300 bg-amber-50 text-amber-800 focus:ring-amber-200'
                                      : 'border-slate-200 bg-white text-[#0f1b33] focus:ring-[#0b245b]/20 focus:border-[#0b245b]'
                                }`}
                              />
                            </td>
                          );
                        })}
                        <td className="px-3 py-2 text-center font-black tabular-nums bg-slate-50/80 text-[#0b245b]">
                          {record.totalObtained}
                        </td>
                        <td className="px-3 py-2 text-center tabular-nums bg-slate-50/80 text-slate-500">
                          {record.totalMax}
                        </td>
                        <td className="px-3 py-2 text-center font-extrabold tabular-nums bg-slate-50/80 text-[#0f1b33]">
                          {record.percentage}%
                        </td>
                        <td className="px-3 py-2 text-center bg-slate-50/80 whitespace-nowrap">
                          <span className="font-black text-[#0b245b]">{record.grade}</span>
                          <span className="text-[10px] text-slate-500 block">{record.remarks}</span>
                        </td>
                        <td className="px-3 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => setShareStudentId(student.id)}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 cursor-pointer"
                            title="WhatsApp Summary"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Recently Saved Monthly Tests Quick Jump */}
          {allTestsSummary.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#0f1b33]">
                <Calendar className="w-4 h-4 text-[#0b245b]" />
                Saved Monthly Tests History
              </div>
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
                    className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-[#0b245b] hover:text-white text-[11px] font-bold transition-colors cursor-pointer"
                  >
                    {t.className}-{t.section} · {formatMonthLabel(t.monthKey)} ({t.testDay} Tarik) · {t.studentsCount} stu
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: CONSOLIDATED A4 CLASS SHEET */}
      {viewMode === 'consolidated' && (
        <div className="space-y-4">
          <div className="print:hidden flex justify-end">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 min-h-[42px] px-5 rounded-xl bg-[#0b245b] text-white text-xs font-extrabold cursor-pointer"
            >
              <Printer className="w-4 h-4 text-[#e5a91f]" />
              Print / Export A4 PDF
            </button>
          </div>

          <div className="bg-white border border-slate-300 rounded-2xl print:rounded-none print:border-0 p-5 sm:p-8 space-y-5 shadow-xs print:shadow-none">
            <div className="border-b-2 border-[#0b245b] pb-4 flex items-center justify-between gap-4">
              <img
                src={SCHOOL_EMBLEM_URL}
                alt="School Crest"
                className="w-14 h-14 object-contain rounded-full shrink-0"
                referrerPolicy="no-referrer"
              />
              <div className="text-center flex-1">
                <h2 className="font-display text-lg sm:text-xl font-black text-[#0b245b] uppercase">
                  {settings.schoolName || 'S.V.N Gurukulam Residential School'}
                </h2>
                <p className="text-xs text-slate-600">{settings.address}</p>
                <div className="mt-1 inline-block px-3 py-0.5 rounded-full bg-[#e5a91f]/25 text-[#0b245b] text-xs font-extrabold">
                  Bi-Monthly Test Consolidated Sheet — {formatMonthLabel(monthKey)} ({testDay === '1' ? '1st Test / 1 Tarik' : '2nd Test / 15 Tarik'})
                </div>
                <div className="text-[11px] font-bold text-slate-700 mt-1">
                  Session: {session} · Class: {selectedClass} (Sec {selectedSection}) · Test Date: {activeTestObject.testDate} · Max 20 Marks / Subject
                </div>
              </div>
              <div className="w-14 shrink-0" />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border border-slate-400 border-collapse">
                <thead className="bg-[#0b245b] text-white print:bg-slate-200 print:text-black">
                  <tr>
                    <th className="border border-slate-400 px-2 py-2 text-center">Rank</th>
                    <th className="border border-slate-400 px-2 py-2 text-center">Roll</th>
                    <th className="border border-slate-400 px-2 py-2 text-left">Student Name</th>
                    {subjects.map((subj) => (
                      <th key={subj} className="border border-slate-400 px-1.5 py-2 text-center">
                        {subj}<br /><span className="text-[9px] font-normal">(20)</span>
                      </th>
                    ))}
                    <th className="border border-slate-400 px-2 py-2 text-center">Total</th>
                    <th className="border border-slate-400 px-2 py-2 text-center">%</th>
                    <th className="border border-slate-400 px-2 py-2 text-center">Grade</th>
                  </tr>
                </thead>
                <tbody>
                  {computedRows.map(({ student, record, rank }) => (
                    <tr key={student.id}>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-extrabold">
                        {rank > 0 ? `#${rank}` : '—'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center tabular-nums">
                        {student.rollNo || '—'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 font-bold whitespace-nowrap">
                        {student.name}
                      </td>
                      {subjects.map((subj) => {
                        const v = record.subjectMarks[subj];
                        return (
                          <td key={subj} className="border border-slate-300 px-1.5 py-1.5 text-center tabular-nums">
                            {v === '' || v === undefined ? '—' : v}
                          </td>
                        );
                      })}
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-black tabular-nums">
                        {record.totalObtained}/{record.totalMax}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-bold tabular-nums">
                        {record.percentage}%
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-extrabold">
                        {record.grade}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pt-8 grid grid-cols-3 gap-6 text-center text-xs font-bold text-slate-700">
              <div><div className="border-t border-slate-400 pt-1">Class Teacher</div></div>
              <div><div className="border-t border-slate-400 pt-1">Exam Controller</div></div>
              <div><div className="border-t border-slate-400 pt-1">Principal</div></div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 3: INDIVIDUAL STUDENT TEST REPORT CARD (A4) */}
      {viewMode === 'individual' && (
        <div className="space-y-4">
          <div className="print:hidden bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={activeIdx <= 0}
                onClick={() => activeIdx > 0 && setSelectedStudentId(computedRows[activeIdx - 1].student.id)}
                className="w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <select
                value={selectedStudentRow?.student.id || ''}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-bold bg-white"
              >
                {computedRows.map(({ student }) => (
                  <option key={student.id} value={student.id}>
                    Roll {student.rollNo || '—'} — {student.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={activeIdx < 0 || activeIdx >= computedRows.length - 1}
                onClick={() =>
                  activeIdx >= 0 &&
                  activeIdx < computedRows.length - 1 &&
                  setSelectedStudentId(computedRows[activeIdx + 1].student.id)
                }
                className="w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {selectedStudentRow && (
                <button
                  type="button"
                  onClick={() => setShareStudentId(selectedStudentRow.student.id)}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  Send / Share Summary
                </button>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-xl bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
              >
                <Printer className="w-4 h-4 text-[#e5a91f]" />
                Print Report Card
              </button>
            </div>
          </div>

          {selectedStudentRow ? (
            <div className="max-w-2xl mx-auto bg-white border-2 border-[#0b245b] rounded-2xl print:rounded-none p-6 sm:p-8 space-y-5">
              <div className="border-b-2 border-[#e5a91f] pb-4 flex items-center gap-4">
                <img
                  src={SCHOOL_EMBLEM_URL}
                  alt="School Crest"
                  className="w-16 h-16 object-contain rounded-full shrink-0"
                  referrerPolicy="no-referrer"
                />
                <div className="text-center flex-1">
                  <h2 className="font-display text-xl font-black text-[#0b245b] uppercase">
                    {settings.schoolName || 'S.V.N Gurukulam Residential School'}
                  </h2>
                  <p className="text-xs text-slate-600">{settings.address}</p>
                  <div className="mt-1.5 inline-block px-4 py-1 rounded-full bg-[#0b245b] text-[#e5a91f] text-xs font-extrabold">
                    Monthly Test Progress Report ({testDay === '1' ? '1 Tarik Test' : '15 Tarik Test'})
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 rounded-xl p-4 border border-slate-200">
                <div><span className="text-slate-500">Student Name:</span> <strong className="text-[#0f1b33]">{selectedStudentRow.student.name}</strong></div>
                <div><span className="text-slate-500">Roll No:</span> <strong className="text-[#0f1b33]">{selectedStudentRow.student.rollNo || '—'}</strong></div>
                <div><span className="text-slate-500">Class / Section:</span> <strong className="text-[#0f1b33]">{selectedClass} — {selectedSection}</strong></div>
                <div><span className="text-slate-500">Father&apos;s Name:</span> <strong className="text-[#0f1b33]">{selectedStudentRow.student.fatherName || '—'}</strong></div>
                <div><span className="text-slate-500">Test Date:</span> <strong className="text-[#0f1b33]">{activeTestObject.testDate}</strong></div>
                <div><span className="text-slate-500">Session / Month:</span> <strong className="text-[#0f1b33]">{session} · {formatMonthLabel(monthKey)}</strong></div>
              </div>

              <table className="w-full text-xs border border-slate-400 border-collapse">
                <thead className="bg-[#0b245b] text-white print:bg-slate-200 print:text-black">
                  <tr>
                    <th className="border border-slate-400 px-3 py-2.5 text-left">Subject</th>
                    <th className="border border-slate-400 px-3 py-2.5 text-center">Max Marks</th>
                    <th className="border border-slate-400 px-3 py-2.5 text-center">Marks Obtained</th>
                    <th className="border border-slate-400 px-3 py-2.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {subjects.map((subj) => {
                    const v = selectedStudentRow.record.subjectMarks[subj];
                    const isAb = v === 'AB';
                    return (
                      <tr key={subj}>
                        <td className="border border-slate-300 px-3 py-2 font-bold">{subj}</td>
                        <td className="border border-slate-300 px-3 py-2 text-center tabular-nums">{MAX_MONTHLY_TEST_MARK}</td>
                        <td className="border border-slate-300 px-3 py-2 text-center font-extrabold tabular-nums">
                          {v === '' || v === undefined ? '—' : v}
                        </td>
                        <td className="border border-slate-300 px-3 py-2 text-center font-semibold">
                          {isAb ? 'Absent' : v === '' || v === undefined ? '—' : Number(v) >= 7 ? 'Pass' : 'Needs Help'}
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="bg-[#fff8e6] font-black">
                    <td className="border border-slate-400 px-3 py-2.5">Grand Total</td>
                    <td className="border border-slate-400 px-3 py-2.5 text-center tabular-nums">{selectedStudentRow.record.totalMax}</td>
                    <td className="border border-slate-400 px-3 py-2.5 text-center tabular-nums text-[#0b245b]">
                      {selectedStudentRow.record.totalObtained}
                    </td>
                    <td className="border border-slate-400 px-3 py-2.5 text-center">
                      {selectedStudentRow.record.percentage}% · {selectedStudentRow.record.grade}
                    </td>
                  </tr>
                </tbody>
              </table>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <div className="text-[11px] text-slate-500">Percentage</div>
                  <div className="text-lg font-black text-[#0b245b] tabular-nums">{selectedStudentRow.record.percentage}%</div>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <div className="text-[11px] text-slate-500">Grade / Remarks</div>
                  <div className="text-sm font-black text-[#0f1b33]">{selectedStudentRow.record.grade} — {selectedStudentRow.record.remarks}</div>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                  <div className="text-[11px] text-slate-500">Class Rank</div>
                  <div className="text-lg font-black text-[#0b245b]">{selectedStudentRow.rank > 0 ? `#${selectedStudentRow.rank}` : '—'}</div>
                </div>
              </div>

              <div className="pt-10 grid grid-cols-3 gap-6 text-center text-xs font-bold text-slate-700">
                <div><div className="border-t border-slate-400 pt-1">Parent Signature</div></div>
                <div><div className="border-t border-slate-400 pt-1">Class Teacher</div></div>
                <div><div className="border-t border-slate-400 pt-1">Principal</div></div>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-500">
              No students found in {selectedClass} — Section {selectedSection}.
            </div>
          )}
        </div>
      )}

      {/* WhatsApp Share Summary Modal */}
      {shareRow && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 print:hidden"
          onClick={() => setShareStudentId(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="font-display text-base font-black text-[#0f1b33]">
                WhatsApp Test Summary
              </div>
              <button
                type="button"
                onClick={() => setShareStudentId(null)}
                className="p-1 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <pre className="whitespace-pre-wrap font-sans text-xs bg-emerald-50/60 border border-emerald-200 rounded-xl p-3.5 text-[#0f1b33] leading-relaxed max-h-[300px] overflow-y-auto">
                {shareText}
              </pre>
              <div className="flex flex-wrap gap-2 justify-end">
                <button
                  type="button"
                  onClick={handleCopyShare}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl border border-slate-200 text-xs font-bold text-[#0f1b33] cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copiedShare ? 'Copied!' : 'Copy Text'}
                </button>
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold"
                >
                  <MessageCircle className="w-4 h-4" />
                  Open in WhatsApp
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
