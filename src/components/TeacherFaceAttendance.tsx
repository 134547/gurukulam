import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  Lock,
  Pencil,
  ScanFace,
  ShieldCheck,
  User,
  VideoOff,
} from 'lucide-react';
import {
  isWithinAttendanceWindow,
  SchoolSettings,
  TeacherAttendanceRecord,
  TeacherRecord,
  todayIsoDate,
} from '../types/school';
import { editTeacherAttendanceApi, verifyTeacherFaceApi } from '../services/apiClient';

interface TeacherFaceAttendanceProps {
  teachers: TeacherRecord[];
  teacherAttendance: TeacherAttendanceRecord[];
  settings: SchoolSettings;
  onUpdated: () => Promise<void>;
}

export const TeacherFaceAttendance: React.FC<TeacherFaceAttendanceProps> = ({
  teachers,
  teacherAttendance,
  settings,
  onUpdated,
}) => {
  const today = todayIsoDate();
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

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const windowStatus = isWithinAttendanceWindow(
    settings.attendanceStartTime,
    settings.attendanceEndTime,
    settings.attendanceTimeEnabled
  );

  useEffect(() => {
    if (!selectedTeacherId && teachers.length > 0) {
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

  const handleSaveEdit = async (id: string) => {
    setSavingEdit(true);
    try {
      await editTeacherAttendanceApi(id, editStatus);
      setEditingRecordId(null);
      await onUpdated();
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Live Attendance Window Status Banner */}
      <div
        className={`rounded-xl px-4 py-3 border flex flex-wrap items-center justify-between gap-3 ${
          windowStatus.open
            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
            : 'bg-red-50 border-red-200 text-red-900'
        }`}
      >
        <div className="flex items-center gap-2.5 text-sm font-bold">
          <Clock className="w-4 h-4 shrink-0" />
          <span>
            {windowStatus.open
              ? 'Teacher Face Attendance is OPEN'
              : 'Attendance Time Closed (OFF) — Marking Disabled'}
          </span>
        </div>
        <div className="text-xs font-semibold tabular-nums">
          Allowed Window: {settings.attendanceStartTime} – {settings.attendanceEndTime} · Now:{' '}
          {windowStatus.currentTime}
        </div>
      </div>

      {/* Main Scanner Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Left: Teacher Selection & Super-Admin Reference Photo */}
        <div className="bg-white border border-slate-200/80 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">1. Select Registered Teacher</h2>
            <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
              <Lock className="w-3 h-3" /> Super Admin Photo Locked
            </span>
          </div>

          {teachers.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              No teachers registered yet. Super Admin must add teachers with their official photo
              first.
            </div>
          ) : (
            <>
              <select
                value={selectedTeacherId}
                onChange={(e) => {
                  setSelectedTeacherId(e.target.value);
                  setResultMsg(null);
                }}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg font-semibold text-slate-900 focus:outline-none focus:border-[#0e2a82]"
              >
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} {t.assignedClass ? `— ${t.assignedClass}` : ''} ({t.designation})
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
                    <div className="font-semibold text-[#0e2a82]">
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
                    . Duplicate attendance is locked — use the Edit option below to modify.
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
                  !windowStatus.open ||
                  !selectedTeacher ||
                  !selectedTeacher.photoDataUrl ||
                  Boolean(selectedTodayRecord)
                }
                onClick={startCamera}
                className="flex-1 inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg bg-[#0e2a82] text-white text-sm font-bold hover:bg-[#0b2166] cursor-pointer disabled:opacity-50"
              >
                <Camera className="w-4 h-4" />
                Open Camera
              </button>
            ) : (
              <button
                type="button"
                disabled={verifying || !windowStatus.open || Boolean(selectedTodayRecord)}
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

      {/* Today's Teacher Attendance Log (with Edit option) */}
      <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            Today&apos;s Teacher Attendance ({today})
          </h3>
          <span className="text-xs font-semibold text-slate-500 tabular-nums">
            {todayRecords.length} marked
          </span>
        </div>

        {todayRecords.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            No teacher face attendance marked yet today.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                  <th className="py-3 px-4">Teacher</th>
                  <th className="py-3 px-4">Class</th>
                  <th className="py-3 px-4">Verification</th>
                  <th className="py-3 px-4">Time</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {todayRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-semibold text-slate-900">{rec.teacherName}</td>
                    <td className="py-3 px-4 text-slate-700">{rec.assignedClass || '—'}</td>
                    <td className="py-3 px-4 text-xs">
                      {rec.verifiedByFace ? (
                        <span className="text-emerald-700 font-semibold">
                          Face Verified ({rec.confidence ?? 90}%)
                        </span>
                      ) : (
                        <span className="text-slate-500">Manual</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono-num text-slate-600">
                      {rec.markedAt}
                      {rec.editedAt && (
                        <span className="block text-[10px] text-amber-700">
                          Edited {rec.editedAt}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {editingRecordId === rec.id ? (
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
                      ) : (
                        <span
                          className={`text-xs font-bold ${
                            rec.status === 'Present'
                              ? 'text-emerald-700'
                              : rec.status === 'Late'
                                ? 'text-amber-700'
                                : 'text-red-600'
                          }`}
                        >
                          {rec.status}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {editingRecordId === rec.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={() => handleSaveEdit(rec.id)}
                            className="px-2.5 py-1 text-xs font-bold bg-[#0e2a82] text-white rounded cursor-pointer"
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
                        <button
                          type="button"
                          onClick={() => {
                            setEditingRecordId(rec.id);
                            setEditStatus(rec.status);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
