import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookMarked,
  Check,
  Copy,
  Loader2,
  Lock,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_SUBJECT_NAMES,
  getAllAvailableClasses,
  getSubjectPassMarks,
  normalizeClassName,
  SchoolClass,
  SchoolSettings,
  SubjectConfig,
} from '../types/school';
import { saveClassSubjectsApi } from '../services/apiClient';

interface SubjectsViewProps {
  classes: SchoolClass[];
  settings: SchoolSettings;
  onRefreshData: () => Promise<void>;
}

const QUICK_SUBJECT_SUGGESTIONS = [
  'English',
  'Hindi',
  'Maths',
  'Sanskrit',
  'Science',
  'Social Science',
  'Computer',
  'G.K',
  'E.V.S',
  'Art',
  'P.T',
  'Urdu',
  'Moral Science',
  'Drawing',
  'Rhymes',
  'Oral',
];

export const SubjectsView: React.FC<SubjectsViewProps> = ({
  classes,
  settings,
  onRefreshData,
}) => {
  const allClassNames = useMemo(() => getAllAvailableClasses(classes), [classes]);
  const [selectedClass, setSelectedClass] = useState<string>(allClassNames[0] || 'CLASS 1');
  const [rows, setRows] = useState<SubjectConfig[]>([]);
  const [copyToClasses, setCopyToClasses] = useState<string[]>([]);
  const [showCopyPanel, setShowCopyPanel] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const classMap = useMemo(() => {
    const map = new Map<string, SchoolClass>();
    for (const c of classes) {
      map.set(normalizeClassName(c.name), c);
    }
    return map;
  }, [classes]);

  const activeClassRecord = useMemo(
    () => classMap.get(normalizeClassName(selectedClass)),
    [classMap, selectedClass]
  );

  // Sync editor rows whenever selectedClass or classes data updates
  useEffect(() => {
    setFeedback(null);
    setCopyToClasses([]);
    setShowCopyPanel(false);

    if (
      activeClassRecord?.subjectConfigs &&
      activeClassRecord.subjectConfigs.length > 0
    ) {
      setRows(activeClassRecord.subjectConfigs.map((s) => ({ ...s })));
    } else if (
      activeClassRecord?.defaultSubjects &&
      activeClassRecord.defaultSubjects.length > 0
    ) {
      setRows(
        activeClassRecord.defaultSubjects.map((name) => ({
          name,
          maxMarks: 100,
          passMarks: getSubjectPassMarks(100, settings.passPercentage),
        }))
      );
    } else {
      setRows(
        DEFAULT_SUBJECT_NAMES.slice(0, 6).map((name) => ({
          name,
          maxMarks: 100,
          passMarks: getSubjectPassMarks(100, settings.passPercentage),
        }))
      );
    }
  }, [selectedClass, activeClassRecord, settings.passPercentage]);

  const totalMaxMarks = useMemo(
    () => rows.reduce((sum, r) => sum + (Number.isFinite(r.maxMarks) ? r.maxMarks : 0), 0),
    [rows]
  );

  const configuredClasses = useMemo(
    () =>
      allClassNames.filter((cn) => {
        const rec = classMap.get(normalizeClassName(cn));
        return Boolean(rec?.hasFixedSubjects && rec.subjectConfigs && rec.subjectConfigs.length > 0);
      }),
    [allClassNames, classMap]
  );

  const handleAddRow = () => {
    if (rows.length >= 25) return;
    setRows((prev) => [
      ...prev,
      {
        name: '',
        maxMarks: 100,
        passMarks: getSubjectPassMarks(100, settings.passPercentage),
      },
    ]);
  };

  const handleRemoveRow = (idx: number) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleMoveRow = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= rows.length) return;
    setRows((prev) => {
      const next = [...prev];
      const temp = next[idx];
      next[idx] = next[target];
      next[target] = temp;
      return next;
    });
  };

  const handleUpdateRow = (idx: number, patch: Partial<SubjectConfig>) => {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        // If maxMarks changed and passMarks matched the previous auto value, auto-adjust passMarks
        if (patch.maxMarks !== undefined) {
          const oldAuto = getSubjectPassMarks(row.maxMarks, settings.passPercentage);
          if (row.passMarks === oldAuto || row.passMarks > patch.maxMarks) {
            next.passMarks = getSubjectPassMarks(patch.maxMarks, settings.passPercentage);
          }
        }
        return next;
      })
    );
  };

  const handleCopyFromClass = (sourceClassName: string) => {
    if (!sourceClassName) return;
    const src = classMap.get(normalizeClassName(sourceClassName));
    if (src?.subjectConfigs && src.subjectConfigs.length > 0) {
      setRows(src.subjectConfigs.map((s) => ({ ...s })));
      setFeedback({
        type: 'success',
        text: `Loaded ${src.subjectConfigs.length} subjects from ${sourceClassName}. Click Save to apply to ${selectedClass}.`,
      });
    }
  };

  const toggleCopyTarget = (clsName: string) => {
    setCopyToClasses((prev) =>
      prev.includes(clsName) ? prev.filter((c) => c !== clsName) : [...prev, clsName]
    );
  };

  const handleSave = async () => {
    setFeedback(null);
    const cleaned = rows
      .map((r) => ({
        name: r.name.trim(),
        maxMarks: Math.max(1, Math.min(1000, Number(r.maxMarks) || 0)),
        passMarks: Math.max(0, Math.min(Number(r.maxMarks) || 100, Number(r.passMarks) || 0)),
      }))
      .filter((r) => r.name.length > 0);

    if (cleaned.length === 0) {
      setFeedback({ type: 'error', text: 'Kam se kam 1 subject ka naam aur marks dalein.' });
      return;
    }

    setSaving(true);
    try {
      const res = await saveClassSubjectsApi({
        className: selectedClass,
        subjects: cleaned,
        copyToClasses,
      });
      await onRefreshData();
      const savedNames = res.updatedClasses.map((c) => c.name).join(', ');
      setCopyToClasses([]);
      setShowCopyPanel(false);
      setFeedback({
        type: 'success',
        text: `Saved ${cleaned.length} fixed subject(s) for ${savedNames}. Create Result me ab sirf yahi subjects aur fixed Max/Pass marks dikhenge.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save subjects.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Subjects</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Set class-wise subjects, fixed Max Marks, and Pass Marks. Create Result will show only these subjects with locked marks for each class.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 tabular-nums">
            <Lock className="w-3.5 h-3.5 text-[#0e2a82]" />
            {configuredClasses.length}/{allClassNames.length} Classes Fixed
          </span>
        </div>
      </div>

      {/* Main Responsive Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-5 items-start">
        {/* Left: Class Selector List */}
        <div className="bg-white border border-slate-200/80 rounded-xl p-3 space-y-2">
          <div className="px-2 pt-1 pb-1.5 border-b border-slate-100 flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wide text-slate-500">
              Select Class
            </span>
            <span className="text-[11px] font-semibold text-slate-400">
              {allClassNames.length} classes
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-1.5 max-h-[460px] lg:max-h-[620px] overflow-y-auto pr-0.5">
            {allClassNames.map((clsName) => {
              const rec = classMap.get(normalizeClassName(clsName));
              const isFixed = Boolean(
                rec?.hasFixedSubjects && rec.subjectConfigs && rec.subjectConfigs.length > 0
              );
              const count = isFixed ? rec!.subjectConfigs!.length : 0;
              const clsMax = isFixed
                ? rec!.subjectConfigs!.reduce((acc, s) => acc + s.maxMarks, 0)
                : 0;
              const isActive = normalizeClassName(selectedClass) === normalizeClassName(clsName);

              return (
                <button
                  key={clsName}
                  type="button"
                  onClick={() => setSelectedClass(clsName)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                    isActive
                      ? 'bg-[#0e2a82] border-[#0e2a82] text-white'
                      : 'bg-slate-50/70 border-slate-200/80 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold truncate">{clsName}</div>
                    <div
                      className={`text-[10px] font-medium mt-0.5 tabular-nums truncate ${
                        isActive ? 'text-blue-100' : isFixed ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      {isFixed ? `${count} subjects · ${clsMax} max` : 'Not fixed yet'}
                    </div>
                  </div>
                  {isFixed && (
                    <Lock
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isActive ? 'text-amber-300' : 'text-emerald-600'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Subject Editor for Selected Class */}
        <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#0e2a82] text-white flex items-center justify-center shrink-0">
                <BookMarked className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                    {selectedClass}
                  </h2>
                  {activeClassRecord?.hasFixedSubjects ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700">
                      <Lock className="w-3 h-3" />
                      Fixed Active
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-700">
                      Draft — Click Save to Lock
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {rows.length} Subject{rows.length === 1 ? '' : 's'} · Total Max Marks:{' '}
                  <strong className="text-slate-800">{totalMaxMarks}</strong>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {configuredClasses.length > 0 && (
                <select
                  defaultValue=""
                  onChange={(e) => {
                    handleCopyFromClass(e.target.value);
                    e.target.value = '';
                  }}
                  aria-label="Copy subjects from another class"
                  className="h-9 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 focus:outline-none focus:border-[#0e2a82] cursor-pointer"
                >
                  <option value="">Copy from class...</option>
                  {configuredClasses
                    .filter((c) => normalizeClassName(c) !== normalizeClassName(selectedClass))
                    .map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                </select>
              )}

              <button
                type="button"
                onClick={handleAddRow}
                disabled={rows.length >= 25}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Subject
              </button>
            </div>
          </div>

          {feedback && (
            <div
              className={`mx-4 sm:mx-5 mt-4 px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-between gap-2 ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <span className="flex items-center gap-2">
                {feedback.type === 'success' && <Check className="w-4 h-4 shrink-0" />}
                {feedback.text}
              </span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="p-0.5 hover:opacity-70 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Subject Datalist for fast input */}
          <datalist id="school-subject-suggestions">
            {QUICK_SUBJECT_SUGGESTIONS.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>

          {/* Table of Subjects */}
          <div className="p-4 sm:p-5 space-y-3">
            <div className="hidden sm:grid grid-cols-[44px_1fr_110px_110px_96px] gap-2.5 px-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">
              <span>#</span>
              <span>Subject Name</span>
              <span className="text-center">Max Marks</span>
              <span className="text-center">Pass Marks</span>
              <span className="text-right">Order / Del</span>
            </div>

            <div className="space-y-2">
              {rows.map((row, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-1 sm:grid-cols-[44px_1fr_110px_110px_96px] gap-2.5 items-center p-2.5 sm:p-2 rounded-xl border border-slate-200/80 bg-slate-50/50"
                >
                  <div className="hidden sm:flex items-center justify-center w-7 h-7 rounded-lg bg-white border border-slate-200 text-xs font-extrabold text-[#0e2a82] tabular-nums">
                    {idx + 1}
                  </div>

                  <div>
                    <label className="sm:hidden block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Subject #{idx + 1}
                    </label>
                    <input
                      type="text"
                      list="school-subject-suggestions"
                      value={row.name}
                      onChange={(e) => handleUpdateRow(idx, { name: e.target.value })}
                      placeholder="e.g. English, Maths, P.T, Art..."
                      maxLength={80}
                      className="w-full h-9 px-3 text-sm font-semibold bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-[#0e2a82]"
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:contents gap-2.5">
                    <div>
                      <label className="sm:hidden block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Max Marks
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        value={row.maxMarks}
                        onChange={(e) =>
                          handleUpdateRow(idx, {
                            maxMarks: Math.max(1, Math.min(1000, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-full h-9 px-2.5 text-sm font-bold text-center bg-white border border-slate-200 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-[#0e2a82]"
                      />
                    </div>

                    <div>
                      <label className="sm:hidden block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Pass Marks
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={row.maxMarks || 1000}
                        value={row.passMarks}
                        onChange={(e) =>
                          handleUpdateRow(idx, {
                            passMarks: Math.max(
                              0,
                              Math.min(row.maxMarks || 1000, Number(e.target.value) || 0)
                            ),
                          })
                        }
                        className="w-full h-9 px-2.5 text-sm font-bold text-center bg-white border border-emerald-300 rounded-lg text-emerald-800 tabular-nums focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => handleMoveRow(idx, -1)}
                      disabled={idx === 0}
                      title="Move up"
                      className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveRow(idx, 1)}
                      disabled={idx === rows.length - 1}
                      title="Move down"
                      className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveRow(idx)}
                      disabled={rows.length <= 1}
                      title="Remove subject"
                      className="p-1.5 rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Quick Add Bar */}
            <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleAddRow}
                disabled={rows.length >= 25}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-dashed border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-[#0e2a82] cursor-pointer disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Another Subject ({rows.length}/25)
              </button>

              <button
                type="button"
                onClick={() => setShowCopyPanel((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                {copyToClasses.length > 0
                  ? `Also apply to ${copyToClasses.length} more class(es)`
                  : 'Apply same subjects to other classes'}
              </button>
            </div>

            {/* Optional Multi-Class Apply Panel */}
            {showCopyPanel && (
              <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200 space-y-2.5">
                <div className="text-xs font-bold text-[#0e2a82]">
                  Select additional classes to receive the exact same subjects &amp; marks:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {allClassNames
                    .filter((c) => normalizeClassName(c) !== normalizeClassName(selectedClass))
                    .map((clsName) => {
                      const checked = copyToClasses.includes(clsName);
                      return (
                        <button
                          key={clsName}
                          type="button"
                          onClick={() => toggleCopyTarget(clsName)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                            checked
                              ? 'bg-[#0e2a82] border-[#0e2a82] text-white'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {checked ? '✓ ' : ''}
                          {clsName}
                        </button>
                      );
                    })}
                </div>
              </div>
            )}
          </div>

          {/* Save Footer */}
          <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-600">
              <strong>Pass/Fail Rule:</strong> Any subject below its fixed <strong>Pass Marks</strong> automatically marks that subject and overall result as <strong>Fail</strong>.
            </p>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[42px] px-5 rounded-xl bg-[#0e2a82] hover:bg-[#0b2166] disabled:opacity-60 text-sm font-bold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              {saving
                ? 'Saving...'
                : copyToClasses.length > 0
                  ? `Save for ${selectedClass} + ${copyToClasses.length} more`
                  : `Save ${selectedClass} Subjects`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
