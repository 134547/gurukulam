import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarCheck,
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  Lock,
  Pencil,
  ScanFace,
  ShieldCheck,
  Trash2,
  User,
  VideoOff,
  X,
} from 'lucide-react';
import {
  AuthUser,
  evaluateAttendanceWindows,
  formatTime12h,
  SchoolSettings,
  TeacherAttendanceRecord,
  TeacherRecord,
  todayIsoDate,
} from '../types/school';
import { isSuperDesignation } from '../types/erp';
import {
  deleteTeacherAttendanceApi,
  editTeacherAttendanceApi,
  saveManualTeacherAttendanceApi,
  verifyTeacherFaceApi,
} from '../services/apiClient';
import { tryAutoSaveImageToDrive } from '../services/googleDriveService';

interface TeacherFaceAttendanceProps {
  authUser: AuthUser;
  teachers: TeacherRecord[];
  teacherAttendance: TeacherAttendanceRecord[];
  settings: SchoolSettings;
  onUpdated: () => Promise<void>;
  mode?: 'teacher' | 'officer';
}

export const TeacherFaceAttendance: React.FC<TeacherFaceAttendanceProps> = ({
  authUser,
  teachers,
  teacherAttendance,
  settings,
  onUpdated,
  mode = 'teacher',
}) => {
  const isOfficerMode = mode === 'officer';
  const personLabel = isOfficerMode ? 'Officer' : 'Teacher';
  const personPlural = isOfficerMode ? 'officers' : 'teachers';
  const isSuperAdmin =
    authUser.role === 'super_admin' ||
    Boolean(authUser.isDirectorOrPrincipal) ||
    isSuperDesignation(authUser.designation);
  const today = todayIsoDate();
  const [registerDate, setRegisterDate] = useState<string>(today);
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(teachers[0]?.id || '');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [resultMsg, setResultMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<'Present' | 'Absent' | 'Late'>('Present');
  const [savingEdit, setSavingEdit] = useState(false);
  const [markingTeacherId, setMarkingTeacherId] = useState<string | null>(null);
  const [viewingRecord, setViewingRecord] = useState<TeacherAttendanceRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [registerError, setRegisterError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [nowTick, setNowTick] = useState<Date>(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const windowStatus = useMemo(
    () =>
      evaluateAttendanceWindows(
        settings.attendanceWindows,
        settings.attendanceTimeEnabled,
        settings.attendanceStartTime,
        settings.attendanceEndTime,
        nowTick
      ),
    [
      settings.attendanceWindows,
      settings.attendanceTimeEnabled,
      settings.attendanceStartTime,
      settings.attendanceEndTime,
      nowTick,
    ]
  );

  const canMarkManually = windowStatus.open || isSuperAdmin;

  useEffect(() => {
    if (teachers.length === 0) {
      if (selectedTeacherId) setSelectedTeacherId('');
      return;
    }
    if (!selectedTeacherId || !teachers.some((t) => t.id === selectedTeacherId)) {
      setSelectedTeacherId(teachers[0].id);
    }
  }, [teachers, selectedTeacherId]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const selectedTeacher = useMemo(
    () => teachers.find((t) => t.id === selectedTeacherId) ?? null,
    [teachers, selectedTeacherId]
  );

  const todayRecords = useMemo(
    () => teacherAttendance.filter((a) => a.date === today),
    [teacherAttendance, today]
  );

  const dateRecordsMap = useMemo(() => {
    const map = new Map<string, TeacherAttendanceRecord>();
    teacherAttendance
      .filter((a) => a.date === registerDate)
      .forEach((rec) => map.set(rec.teacherId, rec));
    return map;
  }, [teacherAttendance, registerDate]);

  const dateRecordsList = useMemo(
    () => teacherAttendance.filter((a) => a.date === registerDate),
    [teacherAttendance, registerDate]
  );

  const selectedTodayRecord = useMemo(
    () => todayRecords.find((a) => a.teacherId === selectedTeacherId) ?? null,
    [todayRecords, selectedTeacherId]
  );

  const startCamera = async () => {
    setCameraError(null);
    setResultMsg(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setCameraError('Camera access denied or unavailable. Please allow camera permission.');
    }
  };

  const handleScanAndVerify = async () => {
    if (!selectedTeacher || !videoRef.current) return;
    setResultMsg(null);
    setVerifying(true);

    try {
      const video = videoRef.current;
      const canvas = document.createElement('canvas');
      const w = video.videoWidth || 480;
      const h = video.videoHeight || 360;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Could not capture camera frame.');
      ctx.drawImage(video, 0, 0, w, h);
      const capturedImageBase64 = canvas.toDataURL('image/jpeg', 0.82);

      void tryAutoSaveImageToDrive(
        { dataUrl: capturedImageBase64 },
        `${personLabel}Attendance_${selectedTeacher.name}`,
        `Face attendance scan for ${selectedTeacher.name}`
      );

      const res = await verifyTeacherFaceApi({
        teacherId: selectedTeacher.id,
        capturedImageBase64,
      });

      if (res.verified) {
        setResultMsg({
          type: 'success',
          text: `Face Verified (${res.confidence}% match)! ${selectedTeacher.name} marked Present automatically.`,
        });
        stopCamera();
        await onUpdated();
      } else {
        setResultMsg({
          type: 'error',
          text: `Face not matched (${res.confidence}%): ${res.reason}`,
        });
      }
    } catch (err) {
      setResultMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Face verification failed.',
      });
    } finally {
      setVerifying(false);
    }
  };

  const handleManualMark = async (teacherId: string, status: 'Present' | 'Absent' | 'Late') => {
    setRegisterError(null);
    setMarkingTeacherId(teacherId);
    try {
      await saveManualTeacherAttendanceApi({ teacherId, date: registerDate, status });
      await onUpdated();
    } catch (err) {
      setRegisterError(
        err instanceof Error ? err.message : `Failed to save ${personLabel.toLowerCase()} attendance.`
      );
    } finally {
      setMarkingTeacherId(null);
    }
  };

  const handleSaveEdit = async (id: string) => {
    setSavingEdit(true);
    setRegisterError(null);
    try {
      await editTeacherAttendanceApi(id, editStatus);
      setEditingRecordId(null);
      await onUpdated();
    } catch (err) {
      setRegisterError(err instanceof Error ? err.message : 'Failed to update teacher attendance.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteRecord = async (id: string) => {
    setRegisterError(null);
    try {
      await deleteTeacherAttendanceApi(id);
      setConfirmDeleteId(null);
      if (viewingRecord?.id === id) setViewingRecord(null);
      await onUpdated();
    } catch (err) {
      setRegisterError(err instanceof Error ? err.message : 'Failed to delete attendance record.');
    }
  };

  const presentCount = dateRecordsList.filter((r) => r.status === 'Present').length;
  const lateCount = dateRecordsList.filter((r) => r.status === 'Late').length;
  const absentCount = dateRecordsList.filter((r) => r.status === 'Absent').length;

  return (
    <div className="space-y-5">
      {/* Live Attendance Window Status Banner (IST Multi-Slot) */}
      <div
        className={`rounded-xl px-4 py-3 border space-y-2 ${
          windowStatus.open
            ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
            : isSuperAdmin
              ? 'bg-amber-50 border-amber-200 text-amber-950'
              : 'bg-red-50 border-red-200 text-red-950'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
            <Clock className="w-4 h-4 shrink-0" />
            <span>
              {!settings.attendanceTimeEnabled
                ? `${personLabel} Attendance is OPEN (Always Open)`
                : windowStatus.open && windowStatus.activeSlot
                  ? `${personLabel} Attendance is OPEN — ${windowStatus.activeSlot.label} (${formatTime12h(windowStatus.activeSlot.startTime)} – ${formatTime12h(windowStatus.activeSlot.endTime)})`
                  : `${personLabel} Attendance Window is CLOSED`}
            </span>
            {!windowStatus.open && isSuperAdmin && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-200/80 text-amber-950 text-[11px] font-bold">
                Super Admin Override Active
              </span>
            )}
          </div>
          <div className="text-xs font-bold tabular-nums opacity-85">
            Now: {windowStatus.currentTime12h}
          </div>
        </div>
        {settings.attendanceTimeEnabled && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
            {windowStatus.allSlots.map((slot) => {
              const isActiveNow = windowStatus.activeSlot?.id === slot.id;
              return (
                <span
                  key={slot.id}
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border tabular-nums ${
                    !slot.enabled
                      ? 'bg-slate-100 border-slate-200 text-slate-400 line-through'
                      : isActiveNow
                        ? 'bg-emerald-600 border-emerald-700 text-white'
                        : 'bg-white/80 border-slate-200 text-slate-700'
                  }`}
                >
                  {slot.label}: {formatTime12h(slot.startTime)} – {formatTime12h(slot.endTime)}
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* Daily Teacher Attendance Register (All Teachers — Manual Mark + View / Edit / Delete) */}
      <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CalendarCheck className="w-4 h-4 text-[#0b245b]" />
              Daily {personLabel} Attendance Register
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Present: <strong className="text-emerald-700">{presentCount}</strong> · Late:{' '}
              <strong className="text-amber-700">{lateCount}</strong> · Absent:{' '}
              <strong className="text-red-600">{absentCount}</strong> · Total Marked:{' '}
              <strong>{dateRecordsList.length}</strong> / {teachers.length}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-slate-500">Date:</label>
            <input
              type="date"
              value={registerDate}
              onChange={(e) => setRegisterDate(e.target.value)}
              className="h-9 px-3 text-xs font-mono-num bg-white border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        {registerError && (
          <div className="mx-5 mt-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
            {registerError}
          </div>
        )}

        {teachers.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            {isOfficerMode
              ? 'No officers found yet. Add Principal, Vice Principal, Director, or Admin accounts in Staff & Roles first.'
              : 'No teachers registered yet. Super Admin can add teachers in the Teachers section first.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                  <th className="py-3 px-4">{personLabel}</th>
                  <th className="py-3 px-4">{isOfficerMode ? 'Role / Designation' : 'Assigned Class'}</th>
                  <th className="py-3 px-4">Method / Time</th>
                  <th className="py-3 px-4">Mark Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {teachers.map((teacher) => {
                  const rec = dateRecordsMap.get(teacher.id);
                  const isBusy = markingTeacherId === teacher.id;
                  return (
                    <tr key={teacher.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                            {teacher.photoDataUrl ? (
                              <img
                                src={teacher.photoDataUrl}
                                alt={teacher.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <User className="w-4 h-4 text-slate-400" />
                            )}
                          </div>
                          <div>
                            <div className="font-semibold text-slate-900">{teacher.name}</div>
                            <div className="text-[11px] text-slate-500">{teacher.designation}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 font-medium">
                        {teacher.assignedClass || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {rec ? (
                          <div>
                            <span
                              className={`font-semibold ${
                                rec.verifiedByFace ? 'text-emerald-700' : 'text-slate-600'
                              }`}
                            >
                              {rec.verifiedByFace
                                ? `Face Verified (${rec.confidence ?? 90}%)`
                                : 'Manual'}
                            </span>
                            <div className="text-[11px] text-slate-400 font-mono-num">
                              {rec.markedAt}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">Not marked</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4">
                        {editingRecordId === rec?.id && rec ? (
                          <div className="inline-flex items-center gap-1.5">
                            <select
                              value={editStatus}
                              onChange={(e) =>
                                setEditStatus(e.target.value as 'Present' | 'Absent' | 'Late')
                              }
                              className="h-8 px-2 text-xs border border-slate-300 rounded-md bg-white"
                            >
                              <option value="Present">Present</option>
                              <option value="Late">Late</option>
                              <option value="Absent">Absent</option>
                            </select>
                            <button
                              type="button"
                              disabled={savingEdit}
                              onClick={() => handleSaveEdit(rec.id)}
                              className="px-2.5 py-1 text-xs font-bold bg-[#0b245b] text-white rounded cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRecordId(null)}
                              className="px-2 py-1 text-xs text-slate-600 hover:underline cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                            {(['Present', 'Late', 'Absent'] as const).map((st) => {
                              const active = rec?.status === st;
                              return (
                                <button
                                  key={st}
                                  type="button"
                                  disabled={!canMarkManually || isBusy}
                                  onClick={() => handleManualMark(teacher.id, st)}
                                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                                    active
                                      ? st === 'Present'
                                        ? 'bg-emerald-600 text-white'
                                        : st === 'Absent'
                                          ? 'bg-red-600 text-white'
                                          : 'bg-amber-600 text-white'
                                      : 'text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  {st}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {rec ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingRecord(rec)}
                              title="View Attendance Record"
                              className="p-1.5 rounded-md text-slate-600 hover:text-[#0b245b] hover:bg-blue-50 cursor-pointer"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRecordId(rec.id);
                                setEditStatus(rec.status === 'Leave' ? 'Absent' : rec.status);
                              }}
                              title="Edit Attendance"
                              className="p-1.5 rounded-md text-slate-600 hover:text-[#0b245b] hover:bg-blue-50 cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            {isSuperAdmin &&
                              (confirmDeleteId === rec.id ? (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRecord(rec.id)}
                                  className="px-2 py-1 text-xs font-bold bg-red-600 text-white rounded hover:bg-red-700 cursor-pointer"
                                >
                                  Confirm
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(rec.id)}
                                  title="Delete Attendance Record"
                                  className="p-1.5 rounded-md text-red-500 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              ))}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Live Face Scan Verification Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Left: Teacher Selection & Super-Admin Reference Photo */}
        <div className="bg-white border border-slate-200/80 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">1. Face Scan — Select {personLabel}</h2>
            <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
              <Lock className="w-3 h-3" /> Super Admin Photo Locked
            </span>
          </div>

          {teachers.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              No {personPlural} registered yet. Super Admin must add {personPlural} with their official photo first.
            </div>
          ) : (
            <>
              <select
                value={selectedTeacherId}
                onChange={(e) => {
                  setSelectedTeacherId(e.target.value);
                  setResultMsg(null);
                }}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg font-semibold text-slate-900 focus:outline-none focus:border-[#0b245b]"
              >
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {isOfficerMode
                      ? `${t.name} — ${t.designation}${t.specialization ? ` (${t.specialization})` : ''}`
                      : `${t.name} ${t.assignedClass ? `— ${t.assignedClass}` : ''} (${t.designation})`}
                  </option>
                ))}
              </select>

              {selectedTeacher && (
                <div className="flex items-center gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="w-24 h-24 rounded-xl overflow-hidden bg-slate-200 border border-slate-300 flex items-center justify-center shrink-0">
                    {selectedTeacher.photoDataUrl ? (
                      <img
                        src={selectedTeacher.photoDataUrl}
                        alt={selectedTeacher.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User className="w-10 h-10 text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0 space-y-1 text-xs">
                    <div className="text-base font-extrabold text-slate-900 truncate">
                      {selectedTeacher.name}
                    </div>
                    <div className="font-semibold text-[#0b245b]">
                      {selectedTeacher.assignedClass || 'General Faculty'} ·{' '}
                      {selectedTeacher.designation}
                    </div>
                    {selectedTeacher.qualification && (
                      <div className="text-slate-600">{selectedTeacher.qualification}</div>
                    )}
                    {!selectedTeacher.photoDataUrl ? (
                      <div className="text-red-600 font-bold flex items-center gap-1 pt-1">
                        <AlertCircle className="w-3.5 h-3.5" />
                        Reference photo missing (Super Admin must upload)
                      </div>
                    ) : (
                      <div className="text-emerald-700 font-semibold flex items-center gap-1 pt-1">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Official Reference Photo Registered
                      </div>
                    )}
                  </div>
                </div>
              )}

              {selectedTodayRecord && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    Already Marked Today ({selectedTodayRecord.status})
                  </div>
                  <div>
                    Marked at {selectedTodayRecord.markedAt}
                    {selectedTodayRecord.verifiedByFace && selectedTodayRecord.confidence
                      ? ` · Face Verified (${selectedTodayRecord.confidence}%)`
                      : ''}
                    . Use the register above to view, edit, or update status.
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Right: Live Camera Scanner */}
        <div className="bg-white border border-slate-200/80 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">2. Live Camera Face Scan</h2>
            {cameraActive && (
              <button
                type="button"
                onClick={stopCamera}
                className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline cursor-pointer"
              >
                <VideoOff className="w-3.5 h-3.5" /> Stop Camera
              </button>
            )}
          </div>

          <div className="aspect-[4/3] w-full bg-slate-900 rounded-xl overflow-hidden flex items-center justify-center relative">
            {cameraActive ? (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="text-center text-slate-400 p-6 space-y-2">
                <Camera className="w-10 h-10 mx-auto text-slate-500" />
                <div className="text-xs font-medium">
                  Open camera and look directly into the lens to verify your face.
                </div>
              </div>
            )}
          </div>

          {cameraError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {cameraError}
            </div>
          )}

          {resultMsg && (
            <div
              className={`p-3 rounded-lg text-xs font-semibold border ${
                resultMsg.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {resultMsg.text}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            {!cameraActive ? (
              <button
                type="button"
                disabled={
                  !canMarkManually ||
                  !selectedTeacher ||
                  !selectedTeacher.photoDataUrl ||
                  Boolean(selectedTodayRecord)
                }
                onClick={startCamera}
                className="flex-1 inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-[#0b245b] text-white text-sm font-bold hover:bg-[#081b45] cursor-pointer disabled:opacity-50"
              >
                <Camera className="w-4 h-4" />
                Open Camera
              </button>
            ) : (
              <button
                type="button"
                disabled={verifying || !canMarkManually || Boolean(selectedTodayRecord)}
                onClick={handleScanAndVerify}
                className="flex-1 inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
              >
                <ScanFace className="w-4 h-4" />
                {verifying ? 'Verifying Face...' : 'Scan Face & Mark Attendance'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* View Teacher Attendance Record Modal */}
      {viewingRecord && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 bg-[#0b245b] text-white flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold">{viewingRecord.teacherName}</h3>
                <p className="text-xs text-blue-100">
                  {personLabel} Attendance · {viewingRecord.date}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingRecord(null)}
                className="p-1.5 rounded-lg text-white/80 hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-2 gap-3.5 text-sm">
              <div>
                <div className="text-[11px] font-bold uppercase text-slate-400">Status</div>
                <div
                  className={`font-extrabold mt-0.5 ${
                    viewingRecord.status === 'Present'
                      ? 'text-emerald-700'
                      : viewingRecord.status === 'Late'
                        ? 'text-amber-700'
                        : 'text-red-600'
                  }`}
                >
                  {viewingRecord.status}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase text-slate-400">
                  {isOfficerMode ? 'Designation / Role' : 'Assigned Class'}
                </div>
                <div className="font-semibold text-slate-800 mt-0.5">
                  {viewingRecord.assignedClass || (isOfficerMode ? 'Officer' : 'General Faculty')}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase text-slate-400">Verification</div>
                <div className="font-semibold text-slate-800 mt-0.5">
                  {viewingRecord.verifiedByFace
                    ? `Face Verified (${viewingRecord.confidence ?? 90}%)`
                    : 'Manual Register'}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase text-slate-400">Marked At</div>
                <div className="font-semibold text-slate-800 mt-0.5 font-mono-num text-xs">
                  {viewingRecord.markedAt}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase text-slate-400">Marked By</div>
                <div className="font-semibold text-slate-800 mt-0.5">{viewingRecord.markedBy}</div>
              </div>
              {viewingRecord.editedAt && (
                <div>
                  <div className="text-[11px] font-bold uppercase text-slate-400">Last Edited</div>
                  <div className="font-semibold text-amber-700 mt-0.5 font-mono-num text-xs">
                    {viewingRecord.editedAt}
                  </div>
                </div>
              )}
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setViewingRecord(null)}
                className="px-4 py-1.5 text-xs font-bold rounded-lg bg-[#0b245b] text-white cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
