import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Award,
  Crown,
  ExternalLink,
  FileSpreadsheet,
  Medal,
  Printer,
  Search,
  Trophy,
  X,
} from 'lucide-react';
import {
  DEFAULT_CLASS_NAMES,
  ExaminationRecord,
  normalizeClassName,
  ResultCardRecord,
  SchoolClass,
  SchoolSettings,
  STANDARD_EXAMS,
  StudentRecord,
} from '../types/school';
import { CircularProgressRing } from './CircularProgressRing';
import { formatOrdinalRank } from './CertificatePreview';
import { MobileActionMenu } from './MobileActionMenu';

interface RankHoldersViewProps {
  students: StudentRecord[];
  results: ResultCardRecord[];
  classes: SchoolClass[];
  exams: ExaminationRecord[];
  settings: SchoolSettings;
  onOpenResult: (res: ResultCardRecord) => void;
  onOpenCertificate: (studentName: string, className: string) => void;
}

type ViewMode = 'class-wise' | 'overall' | 'podium-grid';
type TopLimit = 'top3' | 'top5' | 'top10' | 'all';

interface RankedEntry {
  key: string;
  result: ResultCardRecord;
  studentName: string;
  fatherName: string;
  motherName: string;
  className: string;
  section: string;
  rollNo: string;
  admissionNo: string;
  examName: string;
  session: string;
  totalObtained: number;
  totalMax: number;
  percentage: number;
  grade: ResultCardRecord['grade'];
  status: ResultCardRecord['status'];
  classRank: number;
  classTotal: number;
  overallRank: number;
}

function sortByMerit(a: ResultCardRecord, b: ResultCardRecord): number {
  if (b.percentage !== a.percentage) return b.percentage - a.percentage;
  if (b.totalObtained !== a.totalObtained) return b.totalObtained - a.totalObtained;
  return a.studentName.localeCompare(b.studentName);
}

function makeStudentDedupKey(r: ResultCardRecord): string {
  if (r.studentId && r.studentId.trim()) return `id:${r.studentId.trim()}`;
  const cls = normalizeClassName(r.className);
  const name = r.studentName.trim().toLowerCase().replace(/\s+/g, ' ');
  const father = r.fatherName.trim().toLowerCase().replace(/\s+/g, ' ');
  return `name:${cls}|${name}|${father}`;
}

function formatExamShort(examName: string): string {
  const up = examName.trim().toUpperCase();
  if (up === 'HALF YEARLY EXAMINATION') return 'Half Yearly';
  if (up === 'FINAL YEAR EXAMINATION') return 'Final Year';
  if (up === 'MIDDLE EXAMINATION') return 'Middle Exam';
  return examName;
}

export const RankHoldersView: React.FC<RankHoldersViewProps> = ({
  students,
  results,
  classes,
  exams,
  settings,
  onOpenResult,
  onOpenCertificate,
}) => {
  const [viewMode, setViewMode] = useState<ViewMode>('class-wise');
  const [selectedClass, setSelectedClass] = useState<string>('ALL');
  const [selectedExam, setSelectedExam] = useState<string>('ALL');
  const [topLimit, setTopLimit] = useState<TopLimit>('top3');
  const [passOnly, setPassOnly] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  // Ordered class list matching school class hierarchy
  const orderedClassNames = useMemo(() => {
    const base =
      classes.length > 0
        ? [...classes].sort((a, b) => a.order - b.order).map((c) => normalizeClassName(c.name))
        : DEFAULT_CLASS_NAMES.map((c) => normalizeClassName(c));
    const set = new Set<string>(base);
    results.forEach((r) => set.add(normalizeClassName(r.className)));
    return Array.from(set);
  }, [classes, results]);

  const classOrderMap = useMemo(() => {
    const map = new Map<string, number>();
    orderedClassNames.forEach((cls, idx) => map.set(cls, idx));
    return map;
  }, [orderedClassNames]);

  const examOptions = useMemo(() => {
    const set = new Set<string>(STANDARD_EXAMS);
    exams.forEach((e) => {
      if (e.name.trim()) set.add(e.name.trim().toUpperCase());
    });
    results.forEach((r) => {
      if (r.examName.trim()) set.add(r.examName.trim().toUpperCase());
    });
    return Array.from(set);
  }, [exams, results]);

  // Quick lookup of directory student for father/mother/admission fallback
  const studentById = useMemo(() => {
    const map = new Map<string, StudentRecord>();
    students.forEach((s) => map.set(s.id, s));
    return map;
  }, [students]);

  // Compute deduplicated live ranked entries (both Class Rank & Overall School Rank)
  const allRankedEntries = useMemo<RankedEntry[]>(() => {
    const examFiltered = results.filter((r) => {
      if (selectedExam !== 'ALL' && r.examName.trim().toUpperCase() !== selectedExam) {
        return false;
      }
      if (passOnly && r.status !== 'Pass') {
        return false;
      }
      return true;
    });

    // Deduplicate per student when All Exams is selected (keep highest scoring result)
    const bestByStudent = new Map<string, ResultCardRecord>();
    for (const r of examFiltered) {
      const key = makeStudentDedupKey(r);
      const prev = bestByStudent.get(key);
      if (!prev || sortByMerit(r, prev) < 0) {
        bestByStudent.set(key, r);
      }
    }

    const deduped = Array.from(bestByStudent.values());

    // Overall school ranking
    const overallSorted = [...deduped].sort(sortByMerit);
    const overallRankMap = new Map<string, number>();
    overallSorted.forEach((r, idx) => {
      overallRankMap.set(r.id, idx + 1);
    });

    // Per-class ranking
    const byClass = new Map<string, ResultCardRecord[]>();
    for (const r of deduped) {
      const cls = normalizeClassName(r.className);
      const arr = byClass.get(cls) ?? [];
      arr.push(r);
      byClass.set(cls, arr);
    }

    const entries: RankedEntry[] = [];
    for (const [cls, list] of byClass.entries()) {
      list.sort(sortByMerit);
      const classTotal = list.length;
      list.forEach((res, idx) => {
        const stu = res.studentId ? studentById.get(res.studentId) : undefined;
        entries.push({
          key: res.id,
          result: res,
          studentName: res.studentName || stu?.name || 'Student',
          fatherName: res.fatherName || stu?.fatherName || '',
          motherName: res.motherName || stu?.motherName || '',
          className: cls,
          section: res.section || stu?.section || 'A',
          rollNo: res.rollNo || stu?.rollNo || '—',
          admissionNo: res.admissionNo || stu?.admissionNo || '',
          examName: res.examName,
          session: res.session || settings.defaultSession,
          totalObtained: res.totalObtained,
          totalMax: res.totalMax,
          percentage: res.percentage,
          grade: res.grade,
          status: res.status,
          classRank: idx + 1,
          classTotal,
          overallRank: overallRankMap.get(res.id) ?? idx + 1,
        });
      });
    }

    return entries;
  }, [results, selectedExam, passOnly, studentById, settings.defaultSession]);

  const numericLimit =
    topLimit === 'top3' ? 3 : topLimit === 'top5' ? 5 : topLimit === 'top10' ? 10 : Infinity;

  // Filtered entries for table & podium
  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const classScoped =
      selectedClass === 'ALL'
        ? allRankedEntries
        : allRankedEntries.filter((e) => e.className === selectedClass);

    const searchScoped = q
      ? classScoped.filter((e) =>
          `${e.studentName} ${e.fatherName} ${e.motherName} ${e.className} ${e.rollNo} ${e.admissionNo} ${e.grade}`
            .toLowerCase()
            .includes(q)
        )
      : classScoped;

    if (viewMode === 'overall') {
      return [...searchScoped]
        .sort((a, b) => a.overallRank - b.overallRank)
        .slice(0, numericLimit === Infinity ? searchScoped.length : numericLimit);
    }

    // Class-wise & Podium Grid: limit by classRank <= numericLimit
    return [...searchScoped]
      .filter((e) => e.classRank <= numericLimit)
      .sort((a, b) => {
        const orderA = classOrderMap.get(a.className) ?? 999;
        const orderB = classOrderMap.get(b.className) ?? 999;
        if (orderA !== orderB) return orderA - orderB;
        return a.classRank - b.classRank;
      });
  }, [allRankedEntries, selectedClass, searchQuery, viewMode, numericLimit, classOrderMap]);

  // Top 3 podium entries for hero highlight (based on selected class or overall school)
  const podiumTop3 = useMemo(() => {
    const pool =
      selectedClass === 'ALL'
        ? [...allRankedEntries].sort((a, b) => a.overallRank - b.overallRank)
        : allRankedEntries
            .filter((e) => e.className === selectedClass)
            .sort((a, b) => a.classRank - b.classRank);
    return pool.slice(0, 3);
  }, [allRankedEntries, selectedClass]);

  // Class-wise grouped cards for Podium Grid mode
  const groupedByClass = useMemo(() => {
    const map = new Map<string, RankedEntry[]>();
    for (const entry of filteredEntries) {
      const arr = map.get(entry.className) ?? [];
      arr.push(entry);
      map.set(entry.className, arr);
    }
    return Array.from(map.entries()).sort((a, b) => {
      const oa = classOrderMap.get(a[0]) ?? 999;
      const ob = classOrderMap.get(b[0]) ?? 999;
      return oa - ob;
    });
  }, [filteredEntries, classOrderMap]);

  // KPI summary metrics
  const kpi = useMemo(() => {
    const pool =
      selectedClass === 'ALL'
        ? allRankedEntries
        : allRankedEntries.filter((e) => e.className === selectedClass);
    const firstRankCount = pool.filter((e) => e.classRank === 1).length;
    const top3Count = pool.filter((e) => e.classRank <= 3).length;
    const topEntry = [...pool].sort((a, b) => a.overallRank - b.overallRank)[0] ?? null;
    return {
      totalRanked: pool.length,
      firstRankCount,
      top3Count,
      topEntry,
    };
  }, [allRankedEntries, selectedClass]);

  const handleExportExcel = () => {
    if (filteredEntries.length === 0) {
      showToast('Export ke liye koi rank holder data nahi hai.');
      return;
    }

    const wb = XLSX.utils.book_new();

    const rows = filteredEntries.map((e) => ({
      'Class Rank': formatOrdinalRank(e.classRank),
      'School Rank': formatOrdinalRank(e.overallRank),
      'Student Name': e.studentName,
      "Father's Name": e.fatherName || '—',
      Class: e.className,
      Section: e.section,
      'Roll No': e.rollNo,
      'Admission No': e.admissionNo || '—',
      Examination: e.examName,
      Session: e.session,
      'Marks Obtained': e.totalObtained,
      'Max Marks': e.totalMax,
      'Percentage (%)': Number(e.percentage.toFixed(2)),
      Grade: e.grade,
      Status: e.status,
    }));

    const wsMain = XLSX.utils.json_to_sheet(rows);
    wsMain['!cols'] = [
      { wch: 11 },
      { wch: 12 },
      { wch: 24 },
      { wch: 22 },
      { wch: 13 },
      { wch: 8 },
      { wch: 10 },
      { wch: 15 },
      { wch: 24 },
      { wch: 11 },
      { wch: 14 },
      { wch: 11 },
      { wch: 14 },
      { wch: 8 },
      { wch: 9 },
    ];
    XLSX.utils.book_append_sheet(wb, wsMain, 'Rank Holders');

    // Summary Sheet per class
    const summaryRows = orderedClassNames
      .map((cls) => {
        const list = allRankedEntries
          .filter((e) => e.className === cls)
          .sort((a, b) => a.classRank - b.classRank);
        if (list.length === 0) return null;
        return {
          Class: cls,
          'Total Ranked': list.length,
          '1st Rank Holder': list[0] ? `${list[0].studentName} (${list[0].percentage.toFixed(1)}%)` : '—',
          '2nd Rank Holder': list[1] ? `${list[1].studentName} (${list[1].percentage.toFixed(1)}%)` : '—',
          '3rd Rank Holder': list[2] ? `${list[2].studentName} (${list[2].percentage.toFixed(1)}%)` : '—',
        };
      })
      .filter(Boolean);

    if (summaryRows.length > 0) {
      const wsSum = XLSX.utils.json_to_sheet(summaryRows);
      wsSum['!cols'] = [{ wch: 14 }, { wch: 13 }, { wch: 28 }, { wch: 28 }, { wch: 28 }];
      XLSX.utils.book_append_sheet(wb, wsSum, 'Class Toppers Summary');
    }

    const scopeLabel = selectedClass === 'ALL' ? 'All_Classes' : selectedClass.replace(/\s+/g, '_');
    const fileName = `SV_Gurukulam_Rank_Holders_${scopeLabel}_${settings.defaultSession || '2026-27'}.xlsx`;
    XLSX.writeFile(wb, fileName);
    showToast(`Rank Holders Excel exported (${filteredEntries.length} students).`);
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="no-print flex items-start sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-xl sm:text-2xl font-black text-[#0b245b] tracking-tight">
            Rank Holders &amp; Merit List
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500">
            <span>Session {settings.defaultSession || '2026-27'}</span>
            <span className="hidden sm:inline" aria-hidden="true">·</span>
            <span className="hidden sm:inline">Super Admin Merit Directory</span>
            <span className="hidden sm:inline" aria-hidden="true">·</span>
            <span className="hidden sm:inline">{settings.schoolName}</span>
          </div>
        </div>

        {/* Mobile 3-Dots Menu */}
        <MobileActionMenu
          label="Rank holders options"
          items={[
            {
              id: 'export-rank-excel',
              label: 'Export Excel (.xlsx)',
              icon: <FileSpreadsheet className="w-4 h-4 text-emerald-700" />,
              tone: 'emerald',
              disabled: filteredEntries.length === 0,
              onClick: handleExportExcel,
            },
            {
              id: 'print-merit-list',
              label: 'Print Merit List',
              icon: <Printer className="w-4 h-4 text-[#0b245b]" />,
              disabled: filteredEntries.length === 0,
              onClick: () => window.print(),
            },
          ]}
        />

        {/* Desktop Full Actions */}
        <div className="hidden sm:flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={filteredEntries.length === 0}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Export Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={filteredEntries.length === 0}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            Print Merit List
          </button>
        </div>
      </div>

      {toast && (
        <div className="no-print flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-0.5 text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 4-Column Flat KPI Summary Strip */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
          <div className="text-xs font-semibold text-slate-500">Total Ranked Students</div>
          <div className="mt-1.5 font-display text-2xl font-black text-[#0b245b] tabular-nums">
            {kpi.totalRanked}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {selectedClass === 'ALL' ? 'Across all classes' : selectedClass}
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
          <div className="text-xs font-semibold text-slate-500">1st Rank Holders</div>
          <div className="mt-1.5 font-display text-2xl font-black text-[#b8800c] tabular-nums">
            {kpi.firstRankCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Class-wise #1 merit toppers</div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
          <div className="text-xs font-semibold text-slate-500">Top 3 Merit Scholars</div>
          <div className="mt-1.5 font-display text-2xl font-black text-emerald-700 tabular-nums">
            {kpi.top3Count}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Eligible for appreciation honors</div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
          <div className="text-xs font-semibold text-slate-500">Highest Score</div>
          <div className="mt-1.5 font-display text-2xl font-black text-[#0b245b] tabular-nums">
            {kpi.topEntry ? `${kpi.topEntry.percentage.toFixed(1)}%` : '—'}
          </div>
          <div className="mt-1 text-[11px] text-slate-600 font-semibold truncate">
            {kpi.topEntry ? `${kpi.topEntry.studentName} · ${kpi.topEntry.className}` : 'No results yet'}
          </div>
        </div>
      </div>

      {/* Filter & View Mode Toolbar */}
      <div className="no-print bg-white border border-slate-200/90 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Segmented View Mode Control */}
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100">
            {(
              [
                { id: 'class-wise', label: 'Class-Wise Ranks' },
                { id: 'overall', label: 'Overall Toppers' },
                { id: 'podium-grid', label: 'All Classes Podium' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewMode(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === tab.id
                    ? 'bg-[#0b245b] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Segmented Top Limit Control */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100">
              {(
                [
                  { id: 'top3', label: 'Top 3' },
                  { id: 'top5', label: 'Top 5' },
                  { id: 'top10', label: 'Top 10' },
                  { id: 'all', label: 'All Ranks' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTopLimit(opt.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    topLimit === opt.id
                      ? 'bg-white text-[#0b245b] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setPassOnly((p) => !p)}
              className={`h-9 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                passOnly
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {passOnly ? 'Passed Only' : 'Include All'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student, father name, roll..."
              className="w-full h-10 pl-9 pr-8 text-xs font-medium bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:border-[#0b245b]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            aria-label="Filter Rank Holders by Class"
            className="h-10 px-3 text-xs font-semibold bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:border-[#0b245b] cursor-pointer"
          >
            <option value="ALL">All Classes ({orderedClassNames.length})</option>
            {orderedClassNames.map((cls) => (
              <option key={cls} value={cls}>
                {cls}
              </option>
            ))}
          </select>

          <select
            value={selectedExam}
            onChange={(e) => setSelectedExam(e.target.value)}
            aria-label="Filter Rank Holders by Examination"
            className="h-10 px-3 text-xs font-semibold bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:border-[#0b245b] cursor-pointer"
          >
            <option value="ALL">All Examinations (Best Score)</option>
            {examOptions.map((ex) => (
              <option key={ex} value={ex}>
                {ex}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Print-Ready Container */}
      <div className="print-only-container space-y-6">
        {/* Official Print Header */}
        <div className="hidden print:block text-center pb-3 border-b-2 border-[#0b245b]">
          <h2 className="text-xl font-black text-[#0b245b]">{settings.schoolName}</h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Rank Holders &amp; Merit List · {selectedClass === 'ALL' ? 'All Classes' : selectedClass} ·{' '}
            {selectedExam === 'ALL' ? 'All Examinations' : selectedExam} · Session{' '}
            {settings.defaultSession || '2026-27'}
          </p>
        </div>

        {/* Top 3 Ceremonial Podium Highlight */}
        {podiumTop3.length > 0 && viewMode !== 'podium-grid' && (
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
              <div>
                <h2 className="font-display text-base sm:text-lg font-black text-[#0b245b]">
                  {selectedClass === 'ALL'
                    ? 'Overall School Top 3 Rank Holders'
                    : `${selectedClass} — Top 3 Rank Holders`}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedExam === 'ALL'
                    ? 'Highest verified academic scores across examinations'
                    : selectedExam}
                </p>
              </div>
              <span className="text-xs font-semibold text-slate-500">
                Auto-ranked by Percentage &amp; Total Marks
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
              {/* Order visually: 2nd, 1st (featured), 3rd on desktop */}
              {[1, 0, 2].map((posIdx) => {
                const entry = podiumTop3[posIdx];
                if (!entry) return <div key={posIdx} className="hidden md:block" />;
                const rankNumber = posIdx + 1;
                const isFirst = rankNumber === 1;
                return (
                  <div
                    key={entry.key}
                    className={`rounded-2xl p-5 flex flex-col justify-between transition-transform ${
                      isFirst
                        ? 'bg-[#0b245b] text-white border-2 border-[#e5a91f] md:-mt-3 shadow-md order-first md:order-none'
                        : 'bg-slate-50/90 text-[#0f1b33] border border-slate-200'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-extrabold ${
                            isFirst ? 'text-[#e5a91f]' : 'text-[#0b245b]'
                          }`}
                        >
                          {isFirst ? (
                            <Crown className="w-4 h-4" />
                          ) : (
                            <Trophy className="w-4 h-4 text-[#b8800c]" />
                          )}
                          {formatOrdinalRank(rankNumber)} Rank
                        </span>
                        <span
                          className={`text-xs font-bold tabular-nums ${
                            isFirst ? 'text-blue-100' : 'text-slate-500'
                          }`}
                        >
                          Grade {entry.grade}
                        </span>
                      </div>

                      <div
                        className={`mt-3 font-display text-lg font-black leading-snug ${
                          isFirst ? 'text-white' : 'text-[#0b245b]'
                        }`}
                      >
                        {entry.studentName}
                      </div>
                      <div
                        className={`mt-1 text-xs font-medium ${
                          isFirst ? 'text-blue-100/90' : 'text-slate-600'
                        }`}
                      >
                        {entry.fatherName ? `S/o / D/o ${entry.fatherName}` : 'Guardian not listed'}
                      </div>
                      <div
                        className={`mt-1.5 text-xs tabular-nums ${
                          isFirst ? 'text-[#fff1b8]' : 'text-slate-500'
                        }`}
                      >
                        {entry.className} ({entry.section}) · Roll {entry.rollNo}
                      </div>

                      <div
                        className={`mt-4 pt-3 border-t flex items-baseline justify-between gap-2 tabular-nums ${
                          isFirst ? 'border-white/15' : 'border-slate-200'
                        }`}
                      >
                        <div>
                          <div
                            className={`text-2xl font-black font-display ${
                              isFirst ? 'text-[#e5a91f]' : 'text-[#0b245b]'
                            }`}
                          >
                            {entry.percentage.toFixed(2)}%
                          </div>
                          <div
                            className={`text-[11px] font-medium ${
                              isFirst ? 'text-blue-200' : 'text-slate-500'
                            }`}
                          >
                            {entry.totalObtained} / {entry.totalMax} Marks
                          </div>
                        </div>
                        <div
                          className={`text-right text-[11px] font-semibold ${
                            isFirst ? 'text-blue-100' : 'text-slate-500'
                          }`}
                        >
                          {formatExamShort(entry.examName)}
                        </div>
                      </div>
                    </div>

                    <div className="no-print mt-4 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenResult(entry.result)}
                        className={`flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                          isFirst
                            ? 'bg-white/15 hover:bg-white/25 text-white'
                            : 'bg-white border border-slate-200 hover:bg-slate-100 text-[#0b245b]'
                        }`}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Result
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenCertificate(entry.studentName, entry.className)}
                        className={`flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                          isFirst
                            ? 'bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b]'
                            : 'bg-[#0b245b] hover:bg-[#081b45] text-white'
                        }`}
                      >
                        <Medal className="w-3.5 h-3.5" />
                        Certificate
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Empty State */}
        {filteredEntries.length === 0 ? (
          <div className="bg-white border border-slate-200/90 rounded-2xl py-16 px-6 text-center space-y-2">
            <Award className="w-9 h-9 text-slate-300 mx-auto" />
            <div className="text-base font-bold text-slate-800">No Rank Holders Found</div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Selected class, examination ya filter ke liye abhi koi result record nahi mila. Results
              create karne ke baad yahan automatic ranks aur toppers show honge.
            </p>
          </div>
        ) : viewMode === 'podium-grid' ? (
          /* All Classes Podium Cards View */
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {groupedByClass.map(([clsName, entries]) => (
              <div
                key={clsName}
                className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden flex flex-col"
              >
                <div className="px-4 py-3 bg-[#0b245b] text-white flex items-center justify-between gap-2">
                  <div className="font-display text-sm font-black">{clsName}</div>
                  <div className="text-[11px] font-semibold text-[#fff1b8] tabular-nums">
                    Top {entries.length} of {entries[0]?.classTotal ?? entries.length}
                  </div>
                </div>
                <div className="divide-y divide-slate-100">
                  {entries.map((entry) => (
                    <div
                      key={entry.key}
                      className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black tabular-nums shrink-0 ${
                            entry.classRank === 1
                              ? 'bg-[#e5a91f] text-[#0b245b]'
                              : entry.classRank === 2
                                ? 'bg-[#0b245b] text-white'
                                : entry.classRank === 3
                                  ? 'bg-slate-800 text-[#e5a91f]'
                                  : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {entry.classRank}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-slate-900 truncate">
                            {entry.studentName}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {entry.fatherName ? `F: ${entry.fatherName} · ` : ''}
                            Roll {entry.rollNo} · {entry.totalObtained}/{entry.totalMax}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right tabular-nums">
                          <div className="text-xs font-black text-[#0b245b]">
                            {entry.percentage.toFixed(1)}%
                          </div>
                          <div className="text-[10px] font-bold text-emerald-700">{entry.grade}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenCertificate(entry.studentName, entry.className)}
                          title="Generate Appreciation Certificate"
                          className="no-print p-1.5 rounded-lg border border-slate-200 text-[#0b245b] hover:bg-[#e5a91f]/20 cursor-pointer"
                        >
                          <Medal className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          /* Detailed Merit Rank Table */
          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-[#0b245b]">
                {viewMode === 'overall'
                  ? 'Overall School Merit Leaderboard'
                  : 'Class-Wise Rank Holders Table'}
              </h2>
              <span className="text-xs font-semibold text-slate-500 tabular-nums">
                Showing {filteredEntries.length} rank holder{filteredEntries.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#0b245b] text-white text-xs font-bold">
                    <th className="py-3 px-4">
                      {viewMode === 'overall' ? 'School Rank' : 'Class Rank'}
                    </th>
                    <th className="py-3 px-4">Student Name</th>
                    <th className="py-3 px-4">Father&apos;s Name</th>
                    <th className="py-3 px-4">Class &amp; Roll</th>
                    <th className="py-3 px-4">Exam</th>
                    <th className="py-3 px-4 text-right">Marks</th>
                    <th className="py-3 px-4 text-center">Percentage</th>
                    <th className="py-3 px-4">Grade</th>
                    <th className="py-3 px-4 text-right no-print">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                  {filteredEntries.map((entry) => {
                    const displayRank =
                      viewMode === 'overall' ? entry.overallRank : entry.classRank;
                    return (
                      <tr key={entry.key} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <span
                              className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black tabular-nums ${
                                displayRank === 1
                                  ? 'bg-[#e5a91f] text-[#0b245b]'
                                  : displayRank === 2
                                    ? 'bg-[#0b245b] text-white'
                                    : displayRank === 3
                                      ? 'bg-slate-800 text-[#e5a91f]'
                                      : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {displayRank}
                            </span>
                            <span className="font-bold text-[#0b245b] tabular-nums">
                              {formatOrdinalRank(displayRank)}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900">{entry.studentName}</div>
                          {entry.admissionNo && (
                            <div className="text-[11px] text-slate-500 font-mono-num">
                              Adm: {entry.admissionNo}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-700 font-medium">
                          {entry.fatherName || '—'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-bold text-slate-800">
                            {entry.className} ({entry.section})
                          </div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            Roll {entry.rollNo}
                            {viewMode === 'class-wise'
                              ? ` · School #${entry.overallRank}`
                              : ` · Class #${entry.classRank}`}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {formatExamShort(entry.examName)}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                          {entry.totalObtained}/{entry.totalMax}
                        </td>
                        <td className="py-2 px-4 text-center">
                          <CircularProgressRing
                            percentage={entry.percentage}
                            size={38}
                            strokeWidth={4}
                            fontSize={9}
                          />
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-extrabold text-[#0b245b]">{entry.grade}</div>
                          <div
                            className={`text-[11px] font-bold ${
                              entry.status === 'Pass' ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {entry.status}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right no-print whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenResult(entry.result)}
                              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-bold text-[#0b245b] cursor-pointer"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              Result
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenCertificate(entry.studentName, entry.className)}
                              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer"
                            >
                              <Medal className="w-3.5 h-3.5 text-[#e5a91f]" />
                              Certificate
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
