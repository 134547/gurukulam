import React, { useMemo, useState } from 'react';
import {
  Award,
  Download,
  ExternalLink,
  LayoutGrid,
  Search,
  Table2,
  X,
} from 'lucide-react';
import {
  ALL_GRADES,
  AuthUser,
  DEFAULT_CLASS_NAMES,
  GradeValue,
  ResultCardRecord,
  SchoolClass,
} from '../types/school';

const GRADE_META: Record<
  GradeValue,
  {
    label: string;
    range: string;
    headerBg: string;
    headerBorder: string;
    badgeBg: string;
    badgeText: string;
    accentText: string;
    ringBorder: string;
  }
> = {
  'A+': {
    label: 'A+ Grade',
    range: '80% – 100%',
    headerBg: 'bg-emerald-50',
    headerBorder: 'border-emerald-200',
    badgeBg: 'bg-emerald-600 text-white',
    badgeText: 'text-emerald-800',
    accentText: 'text-emerald-700',
    ringBorder: 'border-emerald-500 ring-2 ring-emerald-100',
  },
  A: {
    label: 'A Grade',
    range: '70% – 79%',
    headerBg: 'bg-teal-50',
    headerBorder: 'border-teal-200',
    badgeBg: 'bg-teal-600 text-white',
    badgeText: 'text-teal-800',
    accentText: 'text-teal-700',
    ringBorder: 'border-teal-500 ring-2 ring-teal-100',
  },
  'B+': {
    label: 'B+ Grade',
    range: '60% – 69%',
    headerBg: 'bg-sky-50',
    headerBorder: 'border-sky-200',
    badgeBg: 'bg-sky-600 text-white',
    badgeText: 'text-sky-800',
    accentText: 'text-sky-700',
    ringBorder: 'border-sky-500 ring-2 ring-sky-100',
  },
  B: {
    label: 'B Grade',
    range: '50% – 59%',
    headerBg: 'bg-amber-50',
    headerBorder: 'border-amber-200',
    badgeBg: 'bg-amber-600 text-white',
    badgeText: 'text-amber-800',
    accentText: 'text-amber-700',
    ringBorder: 'border-amber-500 ring-2 ring-amber-100',
  },
  C: {
    label: 'C Grade',
    range: '40% – 49%',
    headerBg: 'bg-orange-50',
    headerBorder: 'border-orange-200',
    badgeBg: 'bg-orange-600 text-white',
    badgeText: 'text-orange-800',
    accentText: 'text-orange-700',
    ringBorder: 'border-orange-500 ring-2 ring-orange-100',
  },
  D: {
    label: 'D Grade',
    range: 'Below 40%',
    headerBg: 'bg-rose-50',
    headerBorder: 'border-rose-200',
    badgeBg: 'bg-rose-600 text-white',
    badgeText: 'text-rose-800',
    accentText: 'text-rose-700',
    ringBorder: 'border-rose-500 ring-2 ring-rose-100',
  },
};

interface GradeViewProps {
  authUser: AuthUser;
  results: ResultCardRecord[];
  classes: SchoolClass[];
  onOpenResult: (res: ResultCardRecord) => void;
}

export const GradeView: React.FC<GradeViewProps> = ({
  authUser,
  results,
  classes,
  onOpenResult,
}) => {
  const isSuperAdmin = authUser.role === 'super_admin';
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [examFilter, setExamFilter] = useState<string>('ALL');
  const [focusedGrade, setFocusedGrade] = useState<GradeValue | 'ALL'>('ALL');
  const [viewMode, setViewMode] = useState<'columns' | 'table'>('columns');

  const orderedClassNames = useMemo(() => {
    const base =
      classes.length > 0
        ? [...classes].sort((a, b) => a.order - b.order).map((c) => c.name)
        : DEFAULT_CLASS_NAMES;
    const set = new Set<string>(base);
    results.forEach((r) => {
      if (r.className) set.add(r.className);
    });
    return Array.from(set);
  }, [classes, results]);

  const availableExams = useMemo(() => {
    const set = new Set<string>();
    results.forEach((r) => {
      if (r.examName) set.add(r.examName);
    });
    return Array.from(set);
  }, [results]);

  const filteredResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    return results.filter((r) => {
      if (
        isSuperAdmin &&
        classFilter !== 'ALL' &&
        r.className.toLowerCase() !== classFilter.toLowerCase()
      ) {
        return false;
      }
      if (examFilter !== 'ALL' && r.examName !== examFilter) {
        return false;
      }
      if (q) {
        const hay =
          `${r.studentName} ${r.rollNo} ${r.admissionNo} ${r.fatherName} ${r.className} ${r.grade}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [results, isSuperAdmin, classFilter, examFilter, search]);

  const buckets = useMemo(() => {
    const map: Record<GradeValue, ResultCardRecord[]> = {
      'A+': [],
      A: [],
      'B+': [],
      B: [],
      C: [],
      D: [],
    };
    for (const r of filteredResults) {
      if (r.grade in map) {
        map[r.grade].push(r);
      } else {
        map.D.push(r);
      }
    }
    for (const g of ALL_GRADES) {
      map[g].sort((a, b) => b.percentage - a.percentage);
    }
    return map;
  }, [filteredResults]);

  const tableRows = useMemo(() => {
    if (focusedGrade !== 'ALL') {
      return buckets[focusedGrade];
    }
    return ALL_GRADES.flatMap((g) => buckets[g]);
  }, [buckets, focusedGrade]);

  const handleExportCsv = () => {
    const headers = [
      'Grade',
      'Student Name',
      'Class',
      'Section',
      'Roll No',
      'Father Name',
      'Exam',
      'Obtained Marks',
      'Max Marks',
      'Percentage',
      'Status',
    ];
    const escapeCell = (val: string | number) => {
      const s = String(val ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rowsToExport = focusedGrade === 'ALL' ? ALL_GRADES.flatMap((g) => buckets[g]) : buckets[focusedGrade];
    const lines = [
      headers.join(','),
      ...rowsToExport.map((r) =>
        [
          r.grade,
          r.studentName,
          r.className,
          r.section,
          r.rollNo,
          r.fatherName,
          r.examName,
          r.totalObtained,
          r.totalMax,
          `${r.percentage.toFixed(2)}%`,
          r.status,
        ]
          .map(escapeCell)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const suffix = focusedGrade === 'ALL' ? 'all-grades' : `grade-${focusedGrade}`;
    a.download = `sv-gurukulam-${suffix}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Sticky Header Bar */}
      <div className="sticky top-14 lg:top-0 z-20 -mx-5 sm:-mx-7 px-5 sm:px-7 py-3 bg-[#f4f6fa]/95 backdrop-blur-xs border-b border-slate-200/80">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0e2a82] text-white flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-slate-900 tracking-tight leading-tight">
                Grade
              </h1>
              <p className="text-xs text-slate-500">
                {isSuperAdmin
                  ? `A+ se D tak sabhi students ka grade-wise list · ${filteredResults.length} results`
                  : `${authUser.assignedClass} ke students ka A+ se D tak grade-wise list · ${filteredResults.length} results`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, roll, class..."
                className="pl-8 pr-3 h-9 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:border-[#0e2a82] w-48"
              />
            </div>

            {isSuperAdmin && (
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                aria-label="Filter by class"
                className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:border-[#0e2a82]"
              >
                <option value="ALL">All Classes</option>
                {orderedClassNames.map((cn) => (
                  <option key={cn} value={cn}>
                    {cn}
                  </option>
                ))}
              </select>
            )}

            {availableExams.length > 0 && (
              <select
                value={examFilter}
                onChange={(e) => setExamFilter(e.target.value)}
                aria-label="Filter by exam"
                className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:border-[#0e2a82]"
              >
                <option value="ALL">All Exams</option>
                {availableExams.map((ex) => (
                  <option key={ex} value={ex}>
                    {ex}
                  </option>
                ))}
              </select>
            )}

            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => {
                  setViewMode('columns');
                  setFocusedGrade('ALL');
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                  viewMode === 'columns'
                    ? 'bg-[#0e2a82] text-white'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Columns
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-[#0e2a82] text-white'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                Table
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredResults.length === 0}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5 text-[#0e2a82]" />
              Export CSV
            </button>
          </div>
        </div>
      </div>

      {/* Top Grade Summary Cards (A+ to D) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {ALL_GRADES.map((grade) => {
          const meta = GRADE_META[grade];
          const count = buckets[grade].length;
          const pct =
            filteredResults.length > 0 ? Math.round((count / filteredResults.length) * 100) : 0;
          const isSelected = viewMode === 'table' && focusedGrade === grade;

          return (
            <button
              key={grade}
              type="button"
              onClick={() => {
                if (isSelected) {
                  setFocusedGrade('ALL');
                  setViewMode('columns');
                } else {
                  setFocusedGrade(grade);
                  setViewMode('table');
                }
              }}
              className={`bg-white border rounded-xl p-3.5 text-left transition-all cursor-pointer ${
                isSelected ? meta.ringBorder : 'border-slate-200/80 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center justify-center min-w-[32px] px-2 py-0.5 rounded-md text-xs font-black ${meta.badgeBg}`}
                >
                  {grade}
                </span>
                <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                  {pct}%
                </span>
              </div>
              <div className="mt-2.5 flex items-baseline justify-between gap-1">
                <span className="text-2xl font-extrabold text-slate-900 tabular-nums leading-none">
                  {count}
                </span>
                <span className="text-[11px] text-slate-500">{meta.range}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Main Content: 6 Side-by-Side Grade Columns (A+, A, B+, B, C, D) OR Focused Table View */}
      {viewMode === 'columns' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5 items-start">
          {ALL_GRADES.map((grade) => {
            const meta = GRADE_META[grade];
            const list = buckets[grade];

            return (
              <div
                key={grade}
                className="bg-white border border-slate-200/90 rounded-xl overflow-hidden flex flex-col"
              >
                {/* Grade Column Header */}
                <div
                  className={`px-3.5 py-3 border-b ${meta.headerBg} ${meta.headerBorder} flex items-center justify-between gap-2`}
                >
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-flex items-center justify-center min-w-[30px] px-1.5 py-0.5 rounded-md text-xs font-black ${meta.badgeBg}`}
                      >
                        {grade}
                      </span>
                      <span className={`text-xs font-extrabold ${meta.badgeText}`}>
                        {grade === 'A+' ? 'Toppers' : 'Grade'}
                      </span>
                    </div>
                    <div className="text-[10px] font-medium text-slate-500 mt-0.5">
                      {meta.range}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-base font-extrabold text-slate-900 tabular-nums leading-none">
                      {list.length}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {list.length === 1 ? 'student' : 'students'}
                    </div>
                  </div>
                </div>

                {/* Students in this Grade Column */}
                <div className="p-2 space-y-2 max-h-[620px] overflow-y-auto bg-slate-50/40">
                  {list.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400">
                      No students in {grade}
                    </div>
                  ) : (
                    list.map((row, idx) => (
                      <button
                        key={row.id}
                        type="button"
                        onClick={() => onOpenResult(row)}
                        title="Open Result Card"
                        className="w-full text-left bg-white border border-slate-200/80 hover:border-[#0e2a82]/45 hover:bg-blue-50/30 rounded-lg p-2.5 transition-colors cursor-pointer space-y-1"
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <span className="text-xs font-bold text-slate-900 leading-snug line-clamp-1">
                            {idx + 1}. {row.studentName}
                          </span>
                          <span
                            className={`text-[11px] font-extrabold tabular-nums shrink-0 ${meta.accentText}`}
                          >
                            {row.percentage.toFixed(1)}%
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1 text-[10px] text-slate-500 tabular-nums">
                          <span className="truncate">
                            {row.className}
                            {row.section ? ` (${row.section})` : ''}
                            {row.rollNo ? ` · Roll ${row.rollNo}` : ''}
                          </span>
                          <span className="font-semibold text-slate-600 shrink-0">
                            {row.totalObtained}/{row.totalMax}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1 pt-0.5 text-[10px]">
                          <span className="text-slate-400 truncate">
                            {row.fatherName ? `S/O ${row.fatherName}` : row.examName}
                          </span>
                          <span
                            className={`font-bold shrink-0 ${
                              row.status === 'Pass' ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {row.status}
                          </span>
                        </div>
                      </button>
                    ))
                  )}
                </div>

                {list.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setFocusedGrade(grade);
                      setViewMode('table');
                    }}
                    className="w-full py-2 px-3 border-t border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-bold text-[#0e2a82] text-center cursor-pointer"
                  >
                    Open {grade} Table ({list.length})
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFocusedGrade('ALL')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  focusedGrade === 'ALL'
                    ? 'bg-[#0e2a82] text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                All ({filteredResults.length})
              </button>
              {ALL_GRADES.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setFocusedGrade(g)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    focusedGrade === g
                      ? GRADE_META[g].badgeBg
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {g} ({buckets[g].length})
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setFocusedGrade('ALL');
                setViewMode('columns');
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Back to A+ – D Columns
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-4">#</th>
                  <th className="py-3 px-4">Grade</th>
                  <th className="py-3 px-4">Student Name</th>
                  <th className="py-3 px-4">Class &amp; Roll</th>
                  <th className="py-3 px-4">Father&apos;s Name</th>
                  <th className="py-3 px-4">Exam</th>
                  <th className="py-3 px-4 text-right">Marks</th>
                  <th className="py-3 px-4 text-right">%</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tableRows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-slate-400">
                      No matching student results found.
                    </td>
                  </tr>
                ) : (
                  tableRows.map((row, idx) => {
                    const meta = GRADE_META[row.grade] ?? GRADE_META.D;
                    return (
                      <tr key={row.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 text-slate-500 tabular-nums">{idx + 1}</td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`inline-flex items-center justify-center min-w-[28px] px-1.5 py-0.5 rounded-md text-[11px] font-black ${meta.badgeBg}`}
                          >
                            {row.grade}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 font-bold text-slate-900">{row.studentName}</td>
                        <td className="py-2.5 px-4 text-slate-600 tabular-nums">
                          {row.className}
                          {row.section ? ` (${row.section})` : ''}
                          {row.rollNo ? ` · Roll ${row.rollNo}` : ''}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600">{row.fatherName || '—'}</td>
                        <td className="py-2.5 px-4 text-slate-600">{row.examName}</td>
                        <td className="py-2.5 px-4 text-right font-semibold text-slate-800 tabular-nums">
                          {row.totalObtained}/{row.totalMax}
                        </td>
                        <td className={`py-2.5 px-4 text-right font-extrabold tabular-nums ${meta.accentText}`}>
                          {row.percentage.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-4 text-center">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold ${
                              row.status === 'Pass'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-red-50 text-red-700'
                            }`}
                          >
                            {row.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => onOpenResult(row)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-blue-50 text-[#0e2a82] font-semibold cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" />
                            View
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
