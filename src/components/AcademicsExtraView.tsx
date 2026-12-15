import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  AuthUser,
  DEFAULT_CLASS_NAMES,
  SchoolClass,
  TeacherRecord,
  todayIsoDate,
} from '../types/school';
import {
  hasAnyPermission,
  hasUserPermission,
  HomeworkRecord,
  SCHOOL_WEEK_DAYS,
  TimetableSlot,
  WeekDay,
} from '../types/erp';
import {
  deleteHomeworkApi,
  deleteTimetableSlotApi,
  saveHomeworkApi,
  saveTimetableSlotApi,
} from '../services/erpApiClient';

// ============================================================
// TIMETABLE VIEW
// ============================================================

interface TimetableViewProps {
  authUser: AuthUser;
  classes: SchoolClass[];
  teachers: TeacherRecord[];
  timetable: TimetableSlot[];
  onRefreshData: () => Promise<void>;
}

export const TimetableView: React.FC<TimetableViewProps> = ({
  authUser,
  classes,
  teachers,
  timetable,
  onRefreshData,
}) => {
  const canManageTimetable = hasAnyPermission(authUser, ['manage_school', 'manage_teachers', 'add']);
  const canDelete = hasAnyPermission(authUser, ['manage_school', 'delete']);

  const classOptions = useMemo(() => {
    const base = classes.length > 0 ? classes.map((c) => c.name) : [...DEFAULT_CLASS_NAMES];
    return Array.from(new Set(base));
  }, [classes]);

  const [selectedClass, setSelectedClass] = useState<string>(
    authUser.assignedClass && authUser.assignedClass !== 'ALL'
      ? authUser.assignedClass
      : classOptions[0] || 'CLASS 1'
  );
  const [teacherFilter, setTeacherFilter] = useState<string>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [form, setForm] = useState({
    className: selectedClass,
    section: 'A',
    dayOfWeek: 'Monday' as WeekDay,
    periodNo: 1,
    startTime: '08:30',
    endTime: '09:15',
    subject: '',
    teacherName: teachers[0]?.name || '',
    room: 'Room 1',
  });

  const filteredSlots = useMemo(() => {
    return timetable
      .filter((s) => {
        if (selectedClass !== 'ALL' && s.className.toLowerCase() !== selectedClass.toLowerCase()) {
          return false;
        }
        if (teacherFilter !== 'ALL' && s.teacherName.toLowerCase() !== teacherFilter.toLowerCase()) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.periodNo - b.periodNo);
  }, [timetable, selectedClass, teacherFilter]);

  const teacherNames = useMemo(() => {
    const set = new Set<string>(teachers.map((t) => t.name));
    timetable.forEach((s) => {
      if (s.teacherName) set.add(s.teacherName);
    });
    return Array.from(set);
  }, [teachers, timetable]);

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.subject.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      await saveTimetableSlotApi({
        className: form.className,
        section: form.section.trim() || 'A',
        dayOfWeek: form.dayOfWeek,
        periodNo: Number(form.periodNo) || 1,
        startTime: form.startTime,
        endTime: form.endTime,
        subject: form.subject.trim(),
        teacherName: form.teacherName.trim() || 'Assigned Teacher',
        room: form.room.trim() || 'Main Block',
      });
      await onRefreshData();
      setModalOpen(false);
      setNotice(`Period ${form.periodNo} saved for ${form.className} (${form.dayOfWeek}).`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to save timetable slot.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSlot = async (id: string) => {
    setBusy(true);
    try {
      await deleteTimetableSlotApi(id);
      await onRefreshData();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-[#0b245b] uppercase tracking-wider">
            <CalendarClock className="w-4 h-4 text-[#e5a91f]" />
            Academic Schedule
          </div>
          <h1 className="font-display text-xl font-black text-[#0f1b33] mt-0.5">
            Class &amp; Teacher Timetable
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Weekly period-wise schedule across classes, subjects, and assigned teachers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-white"
          >
            <option value="ALL">All Classes</option>
            {classOptions.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select
            value={teacherFilter}
            onChange={(e) => setTeacherFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-white"
          >
            <option value="ALL">All Teachers</option>
            {teacherNames.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          {canManageTimetable && (
            <button
              type="button"
              onClick={() => {
                setForm((p) => ({
                  ...p,
                  className: selectedClass === 'ALL' ? classOptions[0] || 'CLASS 1' : selectedClass,
                }));
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#e5a91f]" />
              Add Period
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-semibold text-emerald-900 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Weekly 6-day Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {SCHOOL_WEEK_DAYS.map((day) => {
          const daySlots = filteredSlots.filter((s) => s.dayOfWeek === day);
          return (
            <div key={day} className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
              <div className="px-4 py-3 bg-[#0b245b] text-white flex items-center justify-between">
                <span className="font-display text-sm font-black">{day}</span>
                <span className="text-[11px] font-bold text-[#fff1b8] tabular-nums">
                  {daySlots.length} {daySlots.length === 1 ? 'period' : 'periods'}
                </span>
              </div>
              <div className="p-3 space-y-2 flex-1">
                {daySlots.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">No periods scheduled</div>
                ) : (
                  daySlots.map((slot) => (
                    <div key={slot.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-[#0f1b33]">
                          P{slot.periodNo} · {slot.subject}
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5">
                          {slot.className} ({slot.section}) · {slot.teacherName}
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5 tabular-nums flex items-center gap-1.5">
                          <Clock className="w-3 h-3" />
                          {slot.startTime} – {slot.endTime} · {slot.room}
                        </div>
                      </div>
                      {canDelete && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeleteSlot(slot.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                          title="Delete Period"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Period Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={() => setModalOpen(false)}>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-display text-base font-black text-[#0f1b33]">Add Timetable Period</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 text-slate-500 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveSlot} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Class</label>
                  <select
                    value={form.className}
                    onChange={(e) => setForm((p) => ({ ...p, className: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  >
                    {classOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Section</label>
                  <input
                    type="text"
                    value={form.section}
                    onChange={(e) => setForm((p) => ({ ...p, section: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Day</label>
                  <select
                    value={form.dayOfWeek}
                    onChange={(e) => setForm((p) => ({ ...p, dayOfWeek: e.target.value as WeekDay }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  >
                    {SCHOOL_WEEK_DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Period No.</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={form.periodNo}
                    onChange={(e) => setForm((p) => ({ ...p, periodNo: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Start Time</label>
                  <input
                    type="time"
                    value={form.startTime}
                    onChange={(e) => setForm((p) => ({ ...p, startTime: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">End Time</label>
                  <input
                    type="time"
                    value={form.endTime}
                    onChange={(e) => setForm((p) => ({ ...p, endTime: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Subject *</label>
                <input
                  type="text"
                  required
                  value={form.subject}
                  onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))}
                  placeholder="e.g., Mathematics, English, Science"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Teacher</label>
                  <input
                    type="text"
                    list="tt-teachers-list"
                    value={form.teacherName}
                    onChange={(e) => setForm((p) => ({ ...p, teacherName: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                  <datalist id="tt-teachers-list">
                    {teacherNames.map((t) => <option key={t} value={t} />)}
                  </datalist>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Room</label>
                  <input
                    type="text"
                    value={form.room}
                    onChange={(e) => setForm((p) => ({ ...p, room: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-700 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl bg-[#0b245b] text-white font-bold cursor-pointer">
                  {busy ? 'Saving...' : 'Save Period'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================
// HOMEWORK VIEW
// ============================================================

interface HomeworkViewProps {
  authUser: AuthUser;
  classes: SchoolClass[];
  homework: HomeworkRecord[];
  onRefreshData: () => Promise<void>;
}

export const HomeworkView: React.FC<HomeworkViewProps> = ({
  authUser,
  classes,
  homework,
  onRefreshData,
}) => {
  const canAddHomework = hasUserPermission(authUser, 'add');
  const canDelete = hasAnyPermission(authUser, ['delete', 'manage_school']);

  const classOptions = useMemo(() => {
    const base = classes.length > 0 ? classes.map((c) => c.name) : [...DEFAULT_CLASS_NAMES];
    return Array.from(new Set(base));
  }, [classes]);

  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Active' | 'Completed'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({
    className:
      authUser.assignedClass && authUser.assignedClass !== 'ALL'
        ? authUser.assignedClass
        : classOptions[0] || 'CLASS 1',
    section: 'A',
    subject: authUser.assignedSubjects?.[0] || '',
    title: '',
    description: '',
    assignedDate: todayIsoDate(),
    dueDate: todayIsoDate(),
  });

  const filtered = useMemo(() => {
    return homework.filter((h) => {
      if (classFilter !== 'ALL' && h.className.toLowerCase() !== classFilter.toLowerCase()) return false;
      if (statusFilter !== 'ALL' && h.status !== statusFilter) return false;
      return true;
    });
  }, [homework, classFilter, statusFilter]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.subject.trim()) return;
    setBusy(true);
    try {
      await saveHomeworkApi({
        className: form.className,
        section: form.section.trim() || 'A',
        subject: form.subject.trim(),
        title: form.title.trim(),
        description: form.description.trim(),
        assignedDate: form.assignedDate,
        dueDate: form.dueDate,
        status: 'Active',
      });
      await onRefreshData();
      setForm((p) => ({ ...p, title: '', description: '' }));
      setModalOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleStatus = async (hw: HomeworkRecord) => {
    setBusy(true);
    try {
      await saveHomeworkApi({
        id: hw.id,
        className: hw.className,
        section: hw.section,
        subject: hw.subject,
        title: hw.title,
        description: hw.description,
        assignedDate: hw.assignedDate,
        dueDate: hw.dueDate,
        status: hw.status === 'Active' ? 'Completed' : 'Active',
      });
      await onRefreshData();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    try {
      await deleteHomeworkApi(id);
      await onRefreshData();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-[#0b245b] uppercase tracking-wider">
            <BookOpen className="w-4 h-4 text-[#e5a91f]" />
            Daily Academic Assignments
          </div>
          <h1 className="font-display text-xl font-black text-[#0f1b33] mt-0.5">
            Homework &amp; Classwork
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Assign daily homework by class and subject, track due dates, and mark assignments completed.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold bg-white"
          >
            <option value="ALL">All Classes</option>
            {classOptions.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'Active' | 'Completed')}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold bg-white"
          >
            <option value="ALL">All Status</option>
            <option value="Active">Active</option>
            <option value="Completed">Completed</option>
          </select>
          {canAddHomework && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#e5a91f]" />
              Assign Homework
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <BookOpen className="w-10 h-10 text-slate-300 mx-auto" />
          <div className="text-sm font-bold text-slate-800">No Homework Assigned Yet</div>
          <p className="text-xs text-slate-500">
            Teachers and academic coordinators can assign subject-wise daily homework here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((hw) => (
            <div key={hw.id} className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold text-[#0b245b] uppercase tracking-wide">
                      {hw.className} ({hw.section}) · {hw.subject}
                    </div>
                    <h3 className="text-sm font-extrabold text-[#0f1b33] mt-0.5">{hw.title}</h3>
                  </div>
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-md shrink-0 ${
                      hw.status === 'Active'
                        ? 'bg-amber-50 text-amber-800'
                        : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {hw.status}
                  </span>
                </div>
                {hw.description && (
                  <p className="text-xs text-slate-600 whitespace-pre-line">{hw.description}</p>
                )}
              </div>

              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span className="tabular-nums">
                  Assigned {hw.assignedDate} · Due <strong className="text-[#0f1b33]">{hw.dueDate}</strong> · By {hw.assignedBy}
                </span>
                <div className="flex items-center gap-1.5">
                  {canAddHomework && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggleStatus(hw)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 font-bold text-slate-700 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      {hw.status === 'Active' ? 'Mark Done' : 'Reopen'}
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDelete(hw.id)}
                      className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                      title="Delete Homework"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={() => setModalOpen(false)}>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-display text-base font-black text-[#0f1b33]">Assign Daily Homework</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 text-slate-500 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Class</label>
                  <select
                    value={form.className}
                    onChange={(e) => setForm((p) => ({ ...p, className: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  >
                    {classOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Section</label>
                  <input
                    type="text"
                    value={form.section}
                    onChange={(e) => setForm((p) => ({ ...p, section: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Subject *</label>
                <input
                  type="text"
                  required
                  value={form.subject}
                  onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))}
                  placeholder="e.g., Mathematics"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Homework Title *</label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="e.g., Exercise 4.2 Questions 1 to 10"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Instructions / Details</label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Write chapter notes, textbook pages, or submission guidelines..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Assigned Date</label>
                  <input
                    type="date"
                    value={form.assignedDate}
                    onChange={(e) => setForm((p) => ({ ...p, assignedDate: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={form.dueDate}
                    onChange={(e) => setForm((p) => ({ ...p, dueDate: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-700 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl bg-[#0b245b] text-white font-bold cursor-pointer">
                  {busy ? 'Saving...' : 'Assign Homework'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
