import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  CheckSquare,
  Download,
  Eye,
  Image as ImageIcon,
  Medal,
  Printer,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Square,
  Trophy,
} from 'lucide-react';
import {
  DEFAULT_CLASS_NAMES,
  ExaminationRecord,
  findAllMatchingStudentResults,
  normalizeClassName,
  ResultCardRecord,
  SchoolClass,
  SchoolSettings,
  StudentRecord,
  todayIsoDate,
} from '../types/school';
import { PortalSettingsConfig } from '../types/portalSettings';
import {
  CERTIFICATE_TEMPLATE_PRESETS,
  CertificatePreview,
  CertificateStudentEntry,
  CertificateTemplateConfig,
  CertificateTemplateType,
  formatOrdinalRank,
} from './CertificatePreview';
import {
  downloadBulkCertificatesPdf,
  downloadSingleCertificatePdf,
  downloadSingleCertificatePng,
} from '../utils/certificatePdf';
import { MobileActionMenu } from './MobileActionMenu';
import { tryAutoSaveImageToDrive } from '../services/googleDriveService';

interface CertificatesViewProps {
  students: StudentRecord[];
  results: ResultCardRecord[];
  classes: SchoolClass[];
  exams: ExaminationRecord[];
  settings: SchoolSettings;
  portalSettings?: PortalSettingsConfig;
  initialStudentSearch?: string;
  initialClassName?: string;
}

type AwardeeFilter = 'all' | 'top3' | 'top5' | 'pass';

function makeClassCode(className: string): string {
  const clean = className.replace(/^CLASS\s+/i, '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return clean.slice(0, 4) || 'GEN';
}

export const CertificatesView: React.FC<CertificatesViewProps> = ({
  students,
  results,
  classes,
  exams,
  settings,
  portalSettings,
  initialStudentSearch = '',
  initialClassName = 'ALL',
}) => {
  const [selectedClass, setSelectedClass] = useState<string>(initialClassName || 'ALL');
  const [selectedExam, setSelectedExam] = useState<string>('ALL');
  const [awardeeFilter, setAwardeeFilter] = useState<AwardeeFilter>('all');
  const [searchQuery, setSearchQuery] = useState(initialStudentSearch || '');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [activeKey, setActiveKey] = useState<string>('');
  const [showCustomize, setShowCustomize] = useState(true);

  useEffect(() => {
    if (initialClassName) {
      setSelectedClass(initialClassName);
    }
    if (initialStudentSearch !== undefined) {
      setSearchQuery(initialStudentSearch);
    }
  }, [initialStudentSearch, initialClassName]);

  const [config, setConfig] = useState<CertificateTemplateConfig>(() => ({
    templateType: 'appreciation',
    customTitle: '',
    customCitation: '',
    issueDate: todayIsoDate(),
    principalName: portalSettings?.general?.principalName || 'Shamshad Ansari',
    directorLabel: 'Class Teacher / Coordinator',
    showMarksDetails: true,
    showRankMedallion: true,
  }));

  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<{
    current: number;
    total: number;
    name: string;
  } | null>(null);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // Responsive scale for live 1123x794 A4 Landscape preview
  const previewWrapRef = useRef<HTMLDivElement | null>(null);
  const [previewScale, setPreviewScale] = useState(0.56);

  useEffect(() => {
    const el = previewWrapRef.current;
    if (!el) return;
    const updateScale = () => {
      const w = el.clientWidth;
      if (w > 0) {
        setPreviewScale(Math.min(1, Math.max(0.24, (w - 4) / 1123)));
      }
    };
    updateScale();
    const obs = new ResizeObserver(updateScale);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const showToast = (tone: 'success' | 'error', text: string) => {
    setToast({ tone, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  };

  // Ordered class options from database
  const orderedClassNames = useMemo(() => {
    const base =
      classes.length > 0
        ? [...classes].sort((a, b) => a.order - b.order).map((c) => normalizeClassName(c.name))
        : DEFAULT_CLASS_NAMES.map((n) => normalizeClassName(n));
    const set = new Set<string>(base);
    students.forEach((s) => s.className && set.add(normalizeClassName(s.className)));
    results.forEach((r) => r.className && set.add(normalizeClassName(r.className)));
    return Array.from(set).filter(Boolean);
  }, [classes, students, results]);

  const examOptions = useMemo(() => {
    const set = new Set<string>();
    exams.forEach((e) => e.name?.trim() && set.add(e.name.trim()));
    results.forEach((r) => r.examName?.trim() && set.add(r.examName.trim()));
    return Array.from(set).sort();
  }, [exams, results]);

  const classTeacherMap = useMemo(() => {
    const map = new Map<string, string>();
    classes.forEach((c) => {
      if (c.classTeacher?.trim()) {
        map.set(normalizeClassName(c.name), c.classTeacher.trim());
      }
    });
    return map;
  }, [classes]);

  // Build complete merged student+result dataset with AUTOMATIC per-class rank calculation
  const allEntries = useMemo<CertificateStudentEntry[]>(() => {
    const examArg = selectedExam !== 'ALL' ? selectedExam : undefined;
    const filteredResults = examArg
      ? results.filter((r) => r.examName.trim().toLowerCase() === examArg.trim().toLowerCase())
      : results;

    interface RawEntry {
      key: string;
      studentId: string;
      studentName: string;
      fatherName: string;
      motherName: string;
      gender: 'Male' | 'Female' | 'Other';
      className: string;
      section: string;
      rollNo: string;
      admissionNo: string;
      session: string;
      result: ResultCardRecord | null;
    }

    const matchedResultIds = new Set<string>();
    const rawList: RawEntry[] = [];

    for (const stu of students) {
      const cn = normalizeClassName(stu.className);
      const matches = findAllMatchingStudentResults(stu, filteredResults, examArg);
      const bestResult =
        matches.length > 0
          ? [...matches].sort((a, b) => b.percentage - a.percentage)[0]
          : null;
      if (bestResult) matchedResultIds.add(bestResult.id);

      rawList.push({
        key: `stu_${stu.id}`,
        studentId: stu.id,
        studentName: stu.name || bestResult?.studentName || 'Student',
        fatherName: stu.fatherName || bestResult?.fatherName || '',
        motherName: stu.motherName || bestResult?.motherName || '',
        gender: stu.gender || 'Male',
        className: cn,
        section: stu.section || bestResult?.section || 'A',
        rollNo: stu.rollNo || bestResult?.rollNo || '',
        admissionNo: stu.admissionNo || bestResult?.admissionNo || '',
        session: bestResult?.session || stu.session || settings.defaultSession || '2026-27',
        result: bestResult,
      });
    }

    // Also include result-only records whose student wasn't in the students directory yet
    const extraResultMap = new Map<string, ResultCardRecord>();
    for (const res of filteredResults) {
      if (matchedResultIds.has(res.id)) continue;
      const cn = normalizeClassName(res.className);
      const dedupKey = `${cn}__${res.studentName.trim().toLowerCase()}__${res.rollNo.trim().toLowerCase()}`;
      const prev = extraResultMap.get(dedupKey);
      if (!prev || res.percentage > prev.percentage) {
        extraResultMap.set(dedupKey, res);
      }
    }

    for (const res of extraResultMap.values()) {
      const cn = normalizeClassName(res.className);
      rawList.push({
        key: `res_${res.id}`,
        studentId: res.studentId || res.id,
        studentName: res.studentName,
        fatherName: res.fatherName || '',
        motherName: res.motherName || '',
        gender: 'Male',
        className: cn,
        section: res.section || 'A',
        rollNo: res.rollNo || '',
        admissionNo: res.admissionNo || '',
        session: res.session || settings.defaultSession || '2026-27',
        result: res,
      });
    }

    // Group by class to compute automatic per-class ranks based on percentage & total marks
    const byClass = new Map<string, RawEntry[]>();
    for (const item of rawList) {
      const arr = byClass.get(item.className) || [];
      arr.push(item);
      byClass.set(item.className, arr);
    }

    const finalEntries: CertificateStudentEntry[] = [];
    const classOrderIndex = new Map<string, number>();
    orderedClassNames.forEach((cn, idx) => classOrderIndex.set(cn, idx));

    const sortedClassKeys = Array.from(byClass.keys()).sort((a, b) => {
      const ia = classOrderIndex.get(a) ?? 999;
      const ib = classOrderIndex.get(b) ?? 999;
      return ia !== ib ? ia - ib : a.localeCompare(b);
    });

    for (const cn of sortedClassKeys) {
      const group = byClass.get(cn) || [];
      const withResults = group
        .filter((g) => g.result !== null)
        .sort((a, b) => {
          const pctDiff = (b.result?.percentage ?? 0) - (a.result?.percentage ?? 0);
          if (Math.abs(pctDiff) > 0.001) return pctDiff;
          return (b.result?.totalObtained ?? 0) - (a.result?.totalObtained ?? 0);
        });

      const withoutResults = group
        .filter((g) => g.result === null)
        .sort((a, b) => {
          const rA = parseInt(a.rollNo, 10);
          const rB = parseInt(b.rollNo, 10);
          if (!Number.isNaN(rA) && !Number.isNaN(rB) && rA !== rB) return rA - rB;
          return a.studentName.localeCompare(b.studentName);
        });

      const rankByKey = new Map<string, number>();
      withResults.forEach((item, idx) => {
        rankByKey.set(item.key, idx + 1);
      });

      const orderedGroup = [...withResults, ...withoutResults];
      const classCode = makeClassCode(cn);
      const classTeacher = classTeacherMap.get(cn) || '';

      orderedGroup.forEach((item, idx) => {
        const rank = rankByKey.get(item.key) ?? null;
        const seqStr = String(idx + 1).padStart(3, '0');
        finalEntries.push({
          key: item.key,
          studentId: item.studentId,
          studentName: item.studentName,
          fatherName: item.fatherName,
          motherName: item.motherName,
          gender: item.gender,
          className: cn,
          section: item.section,
          rollNo: item.rollNo,
          admissionNo: item.admissionNo,
          session: item.session,
          examName: item.result?.examName || settings.defaultExam || 'Annual Evaluation',
          rank,
          classTotalRanked: withResults.length,
          totalObtained: item.result ? item.result.totalObtained : null,
          totalMax: item.result ? item.result.totalMax : null,
          percentage: item.result ? item.result.percentage : null,
          grade: item.result ? item.result.grade : null,
          status: item.result ? item.result.status : null,
          classTeacher,
          certificateNo: `SVN/CERT/${item.session}/${classCode}-${seqStr}`,
        });
      });
    }

    return finalEntries;
  }, [students, results, selectedExam, orderedClassNames, classTeacherMap, settings]);

  // Apply UI filters
  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allEntries.filter((entry) => {
      if (selectedClass !== 'ALL' && entry.className !== selectedClass) return false;
      if (awardeeFilter === 'top3' && (entry.rank === null || entry.rank > 3)) return false;
      if (awardeeFilter === 'top5' && (entry.rank === null || entry.rank > 5)) return false;
      if (awardeeFilter === 'pass' && entry.status !== 'Pass') return false;
      if (q) {
        const hay = `${entry.studentName} ${entry.fatherName} ${entry.motherName} ${entry.className} ${entry.rollNo} ${entry.admissionNo}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allEntries, selectedClass, awardeeFilter, searchQuery]);

  // Active preview student
  const activeEntry = useMemo(() => {
    return (
      filteredEntries.find((e) => e.key === activeKey) ||
      filteredEntries[0] ||
      allEntries[0] ||
      null
    );
  }, [filteredEntries, allEntries, activeKey]);

  const rankedCount = useMemo(
    () => filteredEntries.filter((e) => e.rank !== null).length,
    [filteredEntries]
  );
  const top3Count = useMemo(
    () => filteredEntries.filter((e) => e.rank !== null && e.rank <= 3).length,
    [filteredEntries]
  );

  // Selected entries for bulk download (defaults to all filtered if none specifically checked)
  const checkedInFiltered = useMemo(
    () => filteredEntries.filter((e) => selectedKeys.has(e.key)),
    [filteredEntries, selectedKeys]
  );
  const targetBulkEntries =
    checkedInFiltered.length > 0 ? checkedInFiltered : filteredEntries;

  const allFilteredChecked =
    filteredEntries.length > 0 && checkedInFiltered.length === filteredEntries.length;

  const toggleSelectAll = () => {
    if (allFilteredChecked) {
      setSelectedKeys(new Set());
    } else {
      setSelectedKeys(new Set(filteredEntries.map((e) => e.key)));
    }
  };

  const toggleRowSelect = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleDownloadSingle = async (entry: CertificateStudentEntry) => {
    if (exporting) return;
    setExporting(true);
    setExportProgress({ current: 1, total: 1, name: entry.studentName });
    try {
      await downloadSingleCertificatePdf(entry, settings, config);
      showToast('success', `A4 Certificate PDF downloaded for ${entry.studentName}.`);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Unable to generate certificate PDF.'
      );
    } finally {
      setExporting(false);
      setExportProgress(null);
    }
  };

  const handleDownloadSinglePng = async (entry: CertificateStudentEntry) => {
    if (exporting) return;
    setExporting(true);
    setExportProgress({ current: 1, total: 1, name: entry.studentName });
    try {
      const { dataUrl, fileName } = await downloadSingleCertificatePng(entry, settings, config);
      const driveRes = await tryAutoSaveImageToDrive(
        { dataUrl },
        fileName.replace(/\.png$/i, ''),
        `Certificate PNG for ${entry.studentName} (${entry.className})`
      );
      if (driveRes.uploaded) {
        showToast(
          'success',
          `HD Certificate PNG downloaded & saved to Google Drive for ${entry.studentName}.`
        );
      } else {
        showToast('success', `HD Certificate PNG image downloaded for ${entry.studentName}.`);
      }
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Unable to generate certificate PNG.'
      );
    } finally {
      setExporting(false);
      setExportProgress(null);
    }
  };

  const handleDownloadBulk = async () => {
    if (exporting || targetBulkEntries.length === 0) return;
    setExporting(true);
    const scopeLabel =
      selectedClass !== 'ALL' ? selectedClass.replace(/\s+/g, '_') : 'All_Classes';
    const fileName = `SV_Gurukulam_Certificates_${scopeLabel}_${awardeeFilter.toUpperCase()}_${todayIsoDate()}`;
    try {
      await downloadBulkCertificatesPdf(
        targetBulkEntries,
        settings,
        config,
        fileName,
        (current, total, name) => setExportProgress({ current, total, name })
      );
      showToast(
        'success',
        `${targetBulkEntries.length} A4 Appreciation Certificates downloaded in one PDF.`
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Bulk certificate PDF export failed.'
      );
    } finally {
      setExporting(false);
      setExportProgress(null);
    }
  };

  const handleResetFilters = () => {
    setSelectedClass('ALL');
    setSelectedExam('ALL');
    setAwardeeFilter('all');
    setSearchQuery('');
    setSelectedKeys(new Set());
  };

  return (
    <div className="space-y-5">
      {/* Inline Toast Feedback */}
      {toast && (
        <div
          className={`no-print rounded-2xl px-4 py-3 border text-xs sm:text-sm font-bold flex items-center justify-between gap-3 ${
            toast.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {toast.text}
          </span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-xs underline opacity-80 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Header Strip */}
      <div className="no-print bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5 sm:gap-4">
        <div className="flex items-start justify-between gap-3 min-w-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#0b245b] text-[#e5a91f] flex items-center justify-center shrink-0">
              <Medal className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-2xl font-black text-[#0b245b] tracking-tight leading-tight">
                <span className="sm:hidden">Certificates</span>
                <span className="hidden sm:inline">Student Appreciation Certificates</span>
              </h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 font-medium tabular-nums">
                <span>{filteredEntries.length} ready</span>
                <span aria-hidden="true">·</span>
                <span>{top3Count} Top-3</span>
                <span className="hidden sm:inline" aria-hidden="true">·</span>
                <span className="hidden sm:inline">{rankedCount} auto-ranked from results</span>
              </div>
            </div>
          </div>

          {/* Mobile Compact Actions: Primary PDF + 3-Dots */}
          <div className="flex sm:hidden items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={exporting || targetBulkEntries.length === 0}
              onClick={handleDownloadBulk}
              className="inline-flex items-center gap-1.5 h-10 px-3 rounded-xl bg-[#0b245b] hover:bg-[#081b45] disabled:opacity-50 text-white text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#e5a91f]" />
              {exporting && exportProgress
                ? `${exportProgress.current}/${exportProgress.total}`
                : checkedInFiltered.length > 0
                  ? `PDF (${checkedInFiltered.length})`
                  : `PDF (${filteredEntries.length})`}
            </button>
            <MobileActionMenu
              label="Certificate options"
              items={[
                {
                  id: 'toggle-customize',
                  label: showCustomize ? 'Hide Text Options' : 'Customize Text & Signatories',
                  icon: <SlidersHorizontal className="w-4 h-4 text-[#0b245b]" />,
                  onClick: () => setShowCustomize((v) => !v),
                },
                {
                  id: 'filter-all',
                  label: 'Filter: All Students',
                  active: awardeeFilter === 'all',
                  dividerBefore: true,
                  onClick: () => {
                    setAwardeeFilter('all');
                    setSelectedKeys(new Set());
                  },
                },
                {
                  id: 'filter-top3',
                  label: 'Filter: Top 3 Rankers',
                  active: awardeeFilter === 'top3',
                  onClick: () => {
                    setAwardeeFilter('top3');
                    setSelectedKeys(new Set());
                  },
                },
                {
                  id: 'filter-top5',
                  label: 'Filter: Top 5 Rankers',
                  active: awardeeFilter === 'top5',
                  onClick: () => {
                    setAwardeeFilter('top5');
                    setSelectedKeys(new Set());
                  },
                },
                {
                  id: 'filter-pass',
                  label: 'Filter: Passed Only',
                  active: awardeeFilter === 'pass',
                  onClick: () => {
                    setAwardeeFilter('pass');
                    setSelectedKeys(new Set());
                  },
                },
                {
                  id: 'reset-filters',
                  label: 'Reset All Filters',
                  icon: <RotateCcw className="w-4 h-4 text-slate-600" />,
                  dividerBefore: true,
                  onClick: handleResetFilters,
                },
              ]}
            />
          </div>
        </div>

        {/* Desktop Full Actions */}
        <div className="hidden sm:flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowCustomize((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[#0b245b] text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {showCustomize ? 'Hide Options' : 'Customize Text'}
          </button>

          <button
            type="button"
            disabled={exporting || targetBulkEntries.length === 0}
            onClick={handleDownloadBulk}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0b245b] hover:bg-[#081b45] disabled:opacity-50 text-white text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-[#e5a91f]" />
            {exporting && exportProgress
              ? `Exporting ${exportProgress.current}/${exportProgress.total}...`
              : checkedInFiltered.length > 0
                ? `Download Selected (${checkedInFiltered.length}) A4 PDF`
                : `Download All (${filteredEntries.length}) A4 PDF`}
          </button>
        </div>
      </div>

      {/* Live Bulk Export Progress Bar */}
      {exporting && exportProgress && (
        <div className="no-print bg-white border border-slate-200/90 rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-[#0b245b]">
            <span>
              Generating A4 Certificate {exportProgress.current} of {exportProgress.total}:{' '}
              <span className="font-extrabold">{exportProgress.name}</span>
            </span>
            <span className="tabular-nums">
              {Math.round((exportProgress.current / Math.max(1, exportProgress.total)) * 100)}%
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-[#eef1f6] overflow-hidden">
            <div
              className="h-full bg-[#0b245b] transition-all duration-150"
              style={{
                width: `${Math.round((exportProgress.current / Math.max(1, exportProgress.total)) * 100)}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Filter & Awardee Selection Bar */}
      <div className="no-print bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 space-y-3">
        <div className="hidden sm:flex flex-wrap items-center justify-between gap-3">
          {/* Interactive Awardee Segmented Filter */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#eef1f6] rounded-xl">
            {(
              [
                { id: 'all', label: 'All Students' },
                { id: 'top3', label: 'Top 3 Rankers' },
                { id: 'top5', label: 'Top 5 Rankers' },
                { id: 'pass', label: 'Passed Only' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setAwardeeFilter(tab.id);
                  setSelectedKeys(new Set());
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  awardeeFilter === tab.id
                    ? 'bg-[#0b245b] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-[#0b245b]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-600 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="space-y-1">
            <span className="block text-[11px] font-bold text-slate-500">Class</span>
            <select
              value={selectedClass}
              onChange={(e) => {
                setSelectedClass(e.target.value);
                setSelectedKeys(new Set());
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b] focus:outline-none focus:border-[#0b245b]"
            >
              <option value="ALL">All Classes ({orderedClassNames.length})</option>
              {orderedClassNames.map((cn) => (
                <option key={cn} value={cn}>
                  {cn}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="block text-[11px] font-bold text-slate-500">Examination (for Auto-Rank)</span>
            <select
              value={selectedExam}
              onChange={(e) => setSelectedExam(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b] focus:outline-none focus:border-[#0b245b]"
            >
              <option value="ALL">Best / Latest Result per Student</option>
              {examOptions.map((ex) => (
                <option key={ex} value={ex}>
                  {ex}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="block text-[11px] font-bold text-slate-500">Certificate Type</span>
            <select
              value={config.templateType}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  templateType: e.target.value as CertificateTemplateType,
                }))
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b] focus:outline-none focus:border-[#0b245b]"
            >
              {(Object.keys(CERTIFICATE_TEMPLATE_PRESETS) as CertificateTemplateType[]).map(
                (key) => (
                  <option key={key} value={key}>
                    {CERTIFICATE_TEMPLATE_PRESETS[key].label}
                  </option>
                )
              )}
            </select>
          </label>

          <label className="space-y-1">
            <span className="block text-[11px] font-bold text-slate-500">Search Student</span>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Name, Father name, Roll..."
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-semibold text-[#0b245b] focus:outline-none focus:border-[#0b245b]"
              />
            </div>
          </label>
        </div>
      </div>

      {/* Certificate Customization Drawer */}
      {showCustomize && (
        <div className="no-print bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <h2 className="text-sm font-extrabold text-[#0b245b]">
              Certificate Details &amp; Signatories
            </h2>
            <span className="text-xs text-slate-500">
              Applies to live preview and bulk PDF download
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="space-y-1">
              <span className="block text-[11px] font-bold text-slate-500">Issue Date</span>
              <input
                type="date"
                value={config.issueDate}
                onChange={(e) => setConfig((prev) => ({ ...prev, issueDate: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b]"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] font-bold text-slate-500">Principal Name</span>
              <input
                type="text"
                value={config.principalName}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, principalName: e.target.value }))
                }
                placeholder="Principal Name"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b]"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] font-bold text-slate-500">Center Signature Label</span>
              <input
                type="text"
                value={config.directorLabel}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, directorLabel: e.target.value }))
                }
                placeholder="Class Teacher / Director"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b]"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] font-bold text-slate-500">
                Custom Heading (Optional)
              </span>
              <input
                type="text"
                value={config.customTitle}
                onChange={(e) => setConfig((prev) => ({ ...prev, customTitle: e.target.value }))}
                placeholder={CERTIFICATE_TEMPLATE_PRESETS[config.templateType].heading}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 items-end">
            <label className="lg:col-span-2 space-y-1">
              <span className="block text-[11px] font-bold text-slate-500">
                Custom Appreciation Message (Leave blank for automatic rank &amp; marks message)
              </span>
              <input
                type="text"
                value={config.customCitation}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, customCitation: e.target.value }))
                }
                placeholder="Auto-fills each student's Rank, Class, Exam, Marks & Grade automatically..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-medium text-[#0b245b]"
              />
            </label>

            <div className="flex flex-wrap items-center gap-4 py-1.5 text-xs font-bold text-[#0b245b]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.showMarksDetails}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, showMarksDetails: e.target.checked }))
                  }
                  className="rounded border-slate-300"
                />
                Show Rank &amp; Score
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.showRankMedallion}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, showRankMedallion: e.target.checked }))
                  }
                  className="rounded border-slate-300"
                />
                Gold Seal Medallion
              </label>
            </div>
          </div>
        </div>
      )}

      {/* Main Split Workspace: Student Auto-Rank Queue + Live A4 Certificate Preview */}
      {filteredEntries.length === 0 ? (
        <div className="no-print bg-white border border-slate-200/90 rounded-2xl py-14 px-6 text-center space-y-3">
          <Award className="w-10 h-10 text-slate-300 mx-auto" />
          <div className="text-base font-extrabold text-[#0b245b]">
            No students match the selected certificate filters
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Switch to All Students or reset filters to generate appreciation certificates from your enrolled students and results.
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className="px-4 py-2 rounded-lg bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
          >
            Show All Students
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[440px_1fr] gap-5 items-start">
          {/* Left: Student Auto-Rank List & Bulk Selection */}
          <div className="no-print bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={toggleSelectAll}
                className="inline-flex items-center gap-2 text-xs font-extrabold text-[#0b245b] cursor-pointer"
              >
                {allFilteredChecked ? (
                  <CheckSquare className="w-4 h-4 text-[#0b245b]" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400" />
                )}
                {checkedInFiltered.length > 0
                  ? `${checkedInFiltered.length} of ${filteredEntries.length} selected`
                  : `Select All (${filteredEntries.length})`}
              </button>
              <span className="text-[11px] font-semibold text-slate-500">
                Click row to preview
              </span>
            </div>

            <div className="max-h-[620px] overflow-y-auto divide-y divide-slate-100">
              {filteredEntries.map((entry) => {
                const isSelected = activeEntry?.key === entry.key;
                const isChecked = selectedKeys.has(entry.key);
                return (
                  <div
                    key={entry.key}
                    onClick={() => setActiveKey(entry.key)}
                    className={`px-3.5 py-3 flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                      isSelected ? 'bg-[#eef1f6]' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleRowSelect(entry.key);
                        }}
                        aria-label={`Select ${entry.studentName}`}
                        className="mt-0.5 text-[#0b245b] cursor-pointer shrink-0"
                      >
                        {isChecked ? (
                          <CheckSquare className="w-4 h-4 text-[#0b245b]" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-300 hover:text-slate-500" />
                        )}
                      </button>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-extrabold text-[#0b245b] truncate">
                            {entry.studentName}
                          </span>
                          {entry.rank !== null && (
                            <span
                              className={`text-[11px] font-black tabular-nums shrink-0 ${
                                entry.rank === 1
                                  ? 'text-[#b8820e]'
                                  : entry.rank <= 3
                                    ? 'text-emerald-700'
                                    : 'text-slate-500'
                              }`}
                            >
                              {formatOrdinalRank(entry.rank)}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          Father: {entry.fatherName || '—'}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                          {entry.className}
                          {entry.rollNo ? ` · Roll ${entry.rollNo}` : ''}
                          {entry.percentage !== null
                            ? ` · ${entry.percentage.toFixed(1)}% (${entry.grade})`
                            : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveKey(entry.key);
                        }}
                        title="Preview Certificate"
                        className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-[#0b245b] hover:text-white text-[#0b245b] transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={exporting}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDownloadSinglePng(entry);
                        }}
                        title="Download HD PNG Image"
                        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 disabled:opacity-50 text-[#0b245b] text-[11px] font-bold cursor-pointer"
                      >
                        <ImageIcon className="w-3 h-3 text-sky-600" />
                        PNG
                      </button>
                      <button
                        type="button"
                        disabled={exporting}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDownloadSingle(entry);
                        }}
                        title="Download A4 PDF"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0b245b] hover:bg-[#081b45] disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                      >
                        <Download className="w-3 h-3 text-[#e5a91f]" />
                        PDF
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Live Scaled A4 Landscape Certificate Preview */}
          {activeEntry && (
            <div className="space-y-3 min-w-0">
              <div className="no-print bg-white border border-slate-200/90 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-[#e5a91f] shrink-0" />
                    <span className="text-sm font-extrabold text-[#0b245b] truncate">
                      {activeEntry.studentName}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {activeEntry.className} · Father: {activeEntry.fatherName || '—'} ·{' '}
                    {activeEntry.rank !== null
                      ? `${formatOrdinalRank(activeEntry.rank)} Rank (${activeEntry.percentage?.toFixed(1)}%)`
                      : 'Appreciation Certificate'}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[#0b245b] text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print A4
                  </button>
                  <button
                    type="button"
                    disabled={exporting}
                    onClick={() => handleDownloadSinglePng(activeEntry)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 disabled:opacity-50 text-[#0b245b] text-xs font-extrabold cursor-pointer whitespace-nowrap"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-sky-600" />
                    Download PNG
                  </button>
                  <button
                    type="button"
                    disabled={exporting}
                    onClick={() => handleDownloadSingle(activeEntry)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#e5a91f] hover:bg-[#f2ba34] disabled:opacity-50 text-[#0b245b] text-xs font-extrabold cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download A4 PDF
                  </button>
                </div>
              </div>

              {/* Screen Scaled Preview Stage */}
              <div
                ref={previewWrapRef}
                className="no-print bg-[#eef1f6] border border-slate-200/90 rounded-2xl p-3 sm:p-4 overflow-hidden flex justify-center"
              >
                <div
                  style={{
                    width: `${Math.round(1123 * previewScale)}px`,
                    height: `${Math.round(794 * previewScale)}px`,
                    position: 'relative',
                  }}
                >
                  <div
                    style={{
                      transform: `scale(${previewScale})`,
                      transformOrigin: 'top left',
                      width: '1123px',
                      height: '794px',
                    }}
                  >
                    <CertificatePreview
                      entry={activeEntry}
                      settings={settings}
                      config={config}
                    />
                  </div>
                </div>
              </div>

              {/* Print-Only Exact A4 Landscape Certificate */}
              <div className="hidden print:block">
                <CertificatePreview
                  entry={activeEntry}
                  settings={settings}
                  config={config}
                  a4Mode
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
