import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  CalendarCheck,
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FileText,
  Home,
  IndianRupee,
  KeyRound,
  LogOut,
  Play,
  Printer,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  Trophy,
  User,
  Video,
  XCircle,
} from 'lucide-react';
import type { StudentAuthUser, StudentPortalPayload, StudentPortalVideoItem } from '../../types/studentAuth';
import { SCHOOL_EMBLEM_URL } from '../../types/school';
import {
  changeStudentPortalPasswordApi,
  fetchStudentPortalMeApi,
  logoutStudentApi,
  updateStudentPortalProfileApi,
} from '../../services/studentPortalApiClient';
import { VideoPlayerModal } from '../videos/VideoPlayerModal';

type StudentTab =
  | 'overview'
  | 'results'
  | 'achievements'
  | 'attendance'
  | 'videos'
  | 'homework'
  | 'fees'
  | 'profile';

interface StudentPortalWorkspaceProps {
  student: StudentAuthUser;
  onStudentUpdated: (next: StudentAuthUser) => void;
  onLogout: () => void;
}

const NAV_ITEMS: Array<{ id: StudentTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Dashboard', icon: Home },
  { id: 'results', label: 'My Results', icon: FileText },
  { id: 'achievements', label: 'Achievements', icon: Trophy },
  { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
  { id: 'videos', label: 'Class Videos', icon: Video },
  { id: 'homework', label: 'Homework & Schedule', icon: BookOpen },
  { id: 'fees', label: 'My Fees', icon: IndianRupee },
  { id: 'profile', label: 'Profile & Password', icon: User },
];

const MOBILE_BOTTOM_TABS: StudentTab[] = ['overview', 'results', 'videos', 'achievements', 'profile'];

function formatCurrency(val: number): string {
  return `₹${Number(val || 0).toLocaleString('en-IN')}`;
}

function getBadgeStyle(badge: string): string {
  switch (badge) {
    case 'Gold':
      return 'bg-amber-100 text-amber-800 border-amber-300';
    case 'Silver':
      return 'bg-slate-100 text-slate-700 border-slate-300';
    case 'Bronze':
      return 'bg-orange-100 text-orange-800 border-orange-300';
    case 'Merit':
      return 'bg-indigo-100 text-indigo-800 border-indigo-300';
    case 'Attendance':
      return 'bg-emerald-100 text-emerald-800 border-emerald-300';
    default:
      return 'bg-blue-100 text-blue-800 border-blue-300';
  }
}

export const StudentPortalWorkspace: React.FC<StudentPortalWorkspaceProps> = ({
  student,
  onStudentUpdated,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<StudentTab>('overview');
  const [data, setData] = useState<StudentPortalPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [emblemErr, setEmblemErr] = useState(false);

  const [playingVideo, setPlayingVideo] = useState<StudentPortalVideoItem | null>(null);
  const [selectedResultId, setSelectedResultId] = useState<string | null>(null);

  // Profile editor state
  const [phone, setPhone] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [address, setAddress] = useState('');
  const [dob, setDob] = useState('');
  const [photoPreview, setPhotoPreview] = useState('');
  const [photoChanged, setPhotoChanged] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [changingPass, setChangingPass] = useState(false);
  const [passMsg, setPassMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadPortal = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await fetchStudentPortalMeApi();
      setData(payload);
      setPhone(payload.profile.phone || '');
      setBloodGroup(payload.profile.bloodGroup || '');
      setAddress(payload.profile.address || '');
      setDob(payload.profile.dob || '');
      setPhotoPreview(payload.profile.photoDataUrl || '');
      setPhotoChanged(false);
      if (payload.results.length > 0 && !selectedResultId) {
        setSelectedResultId(payload.results[0].id);
      }
      onStudentUpdated({
        ...student,
        name: payload.profile.name,
        className: payload.profile.className,
        section: payload.profile.section,
        rollNo: payload.profile.rollNo,
        admissionNo: payload.profile.admissionNo,
        photoDataUrl: payload.profile.photoDataUrl || '',
        isCustomPassword: payload.profile.isCustomPassword,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your dashboard.');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadPortal();
  }, [loadPortal]);

  const handleLogout = async () => {
    await logoutStudentApi().catch(() => {});
    onLogout();
  };

  const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setProfileMsg({ type: 'err', text: 'Please choose a JPG, PNG, or WebP photo.' });
      return;
    }
    if (file.size > 1_800_000) {
      setProfileMsg({ type: 'err', text: 'Photo must be smaller than 1.8 MB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (result) {
        setPhotoPreview(result);
        setPhotoChanged(true);
        setProfileMsg(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg(null);
    try {
      const res = await updateStudentPortalProfileApi({
        phone: phone.trim(),
        bloodGroup: bloodGroup.trim().toUpperCase(),
        address: address.trim(),
        dob: dob.trim(),
        ...(photoChanged ? { photoDataUrl: photoPreview } : {}),
      });
      setPhotoChanged(false);
      setData((prev) => (prev ? { ...prev, profile: res.profile } : prev));
      if (res.student) {
        onStudentUpdated(res.student);
      }
      setPhotoPreview(res.profile.photoDataUrl || '');
      setProfileMsg({
        type: 'ok',
        text: photoChanged
          ? 'Photo Turso/ImageKit me aur profile details Supabase me save ho gayi!'
          : 'Profile details Supabase me successfully save ho gayi!',
      });
    } catch (err) {
      setProfileMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save profile.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassMsg(null);
    if (!currentPassword || !newPassword) {
      setPassMsg({ type: 'err', text: 'Please enter both current and new password.' });
      return;
    }
    if (newPassword.trim().length < 4) {
      setPassMsg({ type: 'err', text: 'New password must be at least 4 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPassMsg({ type: 'err', text: 'New password and confirm password do not match.' });
      return;
    }
    setChangingPass(true);
    try {
      const res = await changeStudentPortalPasswordApi({
        currentPassword,
        newPassword: newPassword.trim(),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setData((prev) =>
        prev
          ? {
              ...prev,
              profile: {
                ...prev.profile,
                isCustomPassword: true,
                passwordUpdatedAt: res.passwordUpdatedAt,
              },
            }
          : prev
      );
      setPassMsg({ type: 'ok', text: 'Password successfully change ho gaya! Agli baar naya password use karein.' });
    } catch (err) {
      setPassMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Password change failed.',
      });
    } finally {
      setChangingPass(false);
    }
  };

  const profile = data?.profile;
  const activePhoto = profile?.photoDataUrl || student.photoDataUrl || '';
  const selectedResult =
    data?.results.find((r) => r.id === selectedResultId) || data?.results[0] || null;
  const latestPct = data?.results[0]?.percentage;

  return (
    <div className="min-h-screen sibaq-page-canvas flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 bg-[#0b245b] text-white shrink-0 border-r border-[#e5a91f]/25">
        <div className="p-5 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-white p-0.5 border-2 border-[#e5a91f] shrink-0 overflow-hidden flex items-center justify-center">
              {!emblemErr ? (
                <img
                  src={SCHOOL_EMBLEM_URL}
                  alt="School Emblem"
                  referrerPolicy="no-referrer"
                  onError={() => setEmblemErr(true)}
                  className="w-full h-full object-contain rounded-full"
                />
              ) : (
                <BookOpen className="w-5 h-5 text-[#0b245b]" />
              )}
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm font-black tracking-tight truncate">
                {data?.schoolSettings.shortName || 'S.V.N. Gurukulam'}
              </div>
              <div className="text-[11px] text-[#fff1b8] font-semibold">Student Portal</div>
            </div>
          </div>

          <div className="mt-4 p-3 rounded-2xl bg-white/10 flex items-center gap-2.5">
            {activePhoto ? (
              <img
                src={activePhoto}
                alt={student.name}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-full object-cover border border-[#e5a91f] shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-[#e5a91f] text-[#0b245b] font-black text-sm flex items-center justify-center shrink-0">
                {(student.name || 'S').charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs font-extrabold truncate">{student.name}</div>
              <div className="text-[10px] text-blue-100 truncate">
                Class {student.className}
                {student.section ? `-${student.section}` : ''} · Roll {student.rollNo || '—'}
              </div>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#e5a91f] text-[#0b245b] shadow-xs'
                    : 'text-blue-100 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10">
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-red-600/90 text-xs font-bold text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-6">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-stone-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <div className="lg:hidden w-9 h-9 rounded-full bg-[#0b245b] text-[#e5a91f] flex items-center justify-center font-black text-xs shrink-0 overflow-hidden">
              {activePhoto ? (
                <img
                  src={activePhoto}
                  alt={student.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                (student.name || 'S').charAt(0).toUpperCase()
              )}
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-black text-[#0b245b] truncate">
                {NAV_ITEMS.find((n) => n.id === activeTab)?.label || 'Student Dashboard'}
              </h1>
              <p className="text-[11px] text-stone-500 truncate">
                {student.name} · Class {student.className} · Adm {student.admissionNo || '—'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadPortal()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-stone-100 hover:bg-stone-200 text-xs font-bold text-stone-700 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-50 hover:bg-red-100 text-xs font-bold text-red-700 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </header>

        {/* Secondary Horizontal Tab Strip on Tablet/Mobile for all tabs */}
        <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto px-4 py-2 bg-white/80 border-b border-stone-200 print:hidden">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#0b245b] text-white'
                    : 'bg-stone-100 text-stone-600'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">
          {loading && !data ? (
            <div className="py-20 text-center text-sm font-semibold text-stone-500">
              Loading your dashboard...
            </div>
          ) : error && !data ? (
            <div className="p-6 rounded-2xl bg-red-50 border border-red-200 text-center space-y-3">
              <div className="text-sm font-bold text-red-700">{error}</div>
              <button
                type="button"
                onClick={() => void loadPortal()}
                className="px-4 py-2 rounded-full bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : data && profile ? (
            <>
              {/* ---------- OVERVIEW ---------- */}
              {activeTab === 'overview' && (
                <div className="space-y-5">
                  <div className="rounded-3xl bg-gradient-to-br from-[#0b245b] via-[#13357a] to-[#1d4ed8] text-white p-5 sm:p-7 shadow-md flex flex-col sm:flex-row items-start sm:items-center gap-5">
                    {activePhoto ? (
                      <img
                        src={activePhoto}
                        alt={profile.name}
                        referrerPolicy="no-referrer"
                        className="w-20 h-20 rounded-2xl object-cover border-2 border-[#e5a91f] shadow-md shrink-0"
                      />
                    ) : (
                      <div className="w-20 h-20 rounded-2xl bg-[#e5a91f] text-[#0b245b] font-black text-3xl flex items-center justify-center shadow-md shrink-0">
                        {(profile.name || 'S').charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="text-[11px] font-bold text-[#fff1b8] uppercase tracking-wider">
                        Welcome Back
                      </div>
                      <h2 className="font-display text-2xl sm:text-3xl font-black tracking-tight truncate">
                        {profile.name}
                      </h2>
                      <div className="mt-2 flex flex-wrap gap-2 text-xs text-blue-100 font-semibold">
                        <span>Class {profile.className}{profile.section ? `-${profile.section}` : ''}</span>
                        <span>•</span>
                        <span>Roll No: {profile.rollNo || '—'}</span>
                        <span>•</span>
                        <span>Adm No: {profile.admissionNo || '—'}</span>
                        <span>•</span>
                        <span>Username: <strong className="text-[#fff1b8] font-mono">{profile.username}</strong></span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('profile')}
                      className="px-4 py-2 rounded-full bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b] text-xs font-extrabold cursor-pointer shrink-0"
                    >
                      Edit Profile / Password
                    </button>
                  </div>

                  {/* Real KPI Cards */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    <div className="rounded-2xl bg-white border border-stone-200 p-4 shadow-2xs">
                      <div className="text-[11px] font-bold text-stone-500">Attendance</div>
                      <div className="mt-1 font-display text-2xl font-black text-[#0b245b]">
                        {data.attendance.total > 0 ? `${data.attendance.percentage}%` : '—'}
                      </div>
                      <div className="text-[11px] text-stone-500 mt-0.5">
                        {data.attendance.present} Present / {data.attendance.total} Days
                      </div>
                    </div>
                    <div className="rounded-2xl bg-white border border-stone-200 p-4 shadow-2xs">
                      <div className="text-[11px] font-bold text-stone-500">Latest Result</div>
                      <div className="mt-1 font-display text-2xl font-black text-emerald-700">
                        {latestPct !== undefined ? `${Number(latestPct).toFixed(1)}%` : '—'}
                      </div>
                      <div className="text-[11px] text-stone-500 mt-0.5 truncate">
                        {data.results[0]?.examName || 'No result published yet'}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-white border border-stone-200 p-4 shadow-2xs">
                      <div className="text-[11px] font-bold text-stone-500">Achievements</div>
                      <div className="mt-1 font-display text-2xl font-black text-amber-600">
                        {data.achievements.length}
                      </div>
                      <div className="text-[11px] text-stone-500 mt-0.5">Earned badges & merits</div>
                    </div>
                    <div className="rounded-2xl bg-white border border-stone-200 p-4 shadow-2xs">
                      <div className="text-[11px] font-bold text-stone-500">Fee Balance</div>
                      <div
                        className={`mt-1 font-display text-2xl font-black ${
                          data.fees.dueAmount > 0 ? 'text-red-600' : 'text-emerald-700'
                        }`}
                      >
                        {formatCurrency(data.fees.dueAmount)}
                      </div>
                      <div className="text-[11px] text-stone-500 mt-0.5">{data.fees.status}</div>
                    </div>
                  </div>

                  {/* Quick Panels */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="rounded-2xl bg-white border border-stone-200 p-4 sm:p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="font-display text-sm font-black text-[#0b245b] flex items-center gap-2">
                          <Trophy className="w-4 h-4 text-[#e5a91f]" /> My Achievements
                        </h3>
                        <button
                          type="button"
                          onClick={() => setActiveTab('achievements')}
                          className="text-xs font-bold text-[#1d4ed8] hover:underline cursor-pointer"
                        >
                          View all
                        </button>
                      </div>
                      {data.achievements.length === 0 ? (
                        <p className="text-xs text-stone-500 py-4 text-center">
                          Jab aapke exam results aur attendance record honge, aapke achievements yahan dikhenge.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {data.achievements.slice(0, 3).map((ach) => (
                            <div
                              key={ach.id}
                              className="p-3 rounded-xl bg-stone-50 border border-stone-200 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-extrabold text-[#0b245b] truncate">
                                  {ach.title}
                                </div>
                                <div className="text-[11px] text-stone-500 truncate">{ach.subtitle}</div>
                              </div>
                              {ach.metric && (
                                <span
                                  className={`px-2.5 py-1 rounded-full border text-[10px] font-extrabold shrink-0 ${getBadgeStyle(
                                    ach.badge
                                  )}`}
                                >
                                  {ach.metric}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="rounded-2xl bg-white border border-stone-200 p-4 sm:p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="font-display text-sm font-black text-[#0b245b] flex items-center gap-2">
                          <Video className="w-4 h-4 text-[#1d4ed8]" /> Latest Class Videos
                        </h3>
                        <button
                          type="button"
                          onClick={() => setActiveTab('videos')}
                          className="text-xs font-bold text-[#1d4ed8] hover:underline cursor-pointer"
                        >
                          Watch all ({data.videos.length})
                        </button>
                      </div>
                      {data.videos.length === 0 ? (
                        <p className="text-xs text-stone-500 py-4 text-center">
                          Abhi aapki class ke liye koi video upload nahi hui hai.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {data.videos.slice(0, 3).map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => setPlayingVideo(v)}
                              className="w-full text-left p-2.5 rounded-xl bg-stone-50 hover:bg-blue-50 border border-stone-200 flex items-center gap-3 cursor-pointer"
                            >
                              <div className="w-10 h-10 rounded-lg bg-[#0b245b] text-[#e5a91f] flex items-center justify-center shrink-0">
                                <Play className="w-4 h-4" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-extrabold text-[#0b245b] truncate">
                                  {v.title}
                                </div>
                                <div className="text-[11px] text-stone-500 truncate">
                                  {v.scope === 'all' ? 'All School' : `Class ${v.className}`} · {v.category}
                                </div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* ---------- RESULTS ---------- */}
              {activeTab === 'results' && (
                <div className="space-y-4">
                  {data.results.length === 0 ? (
                    <div className="rounded-2xl bg-white border border-stone-200 p-10 text-center space-y-2">
                      <FileText className="w-10 h-10 text-stone-300 mx-auto" />
                      <div className="text-sm font-bold text-[#0b245b]">No Results Published Yet</div>
                      <p className="text-xs text-stone-500">
                        Jab teacher aapka result upload karenge, to aap yahan mark sheet dekh aur print kar payenge.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-2 print:hidden">
                        {data.results.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => setSelectedResultId(r.id)}
                            className={`px-3.5 py-2 rounded-full text-xs font-bold cursor-pointer border ${
                              selectedResult?.id === r.id
                                ? 'bg-[#0b245b] text-white border-[#0b245b]'
                                : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                            }`}
                          >
                            {r.examName} ({r.session})
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="ml-auto inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#e5a91f] text-[#0b245b] text-xs font-extrabold cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Print Result Card
                        </button>
                      </div>

                      {selectedResult && (
                        <div className="rounded-3xl bg-white border-2 border-[#0b245b]/20 p-5 sm:p-7 shadow-sm space-y-5">
                          <div className="border-b border-stone-200 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                              <div className="text-xs font-bold text-[#e5a91f] uppercase tracking-wider">
                                {data.schoolSettings.schoolName}
                              </div>
                              <h2 className="font-display text-xl font-black text-[#0b245b]">
                                {selectedResult.examName} · Session {selectedResult.session}
                              </h2>
                              <p className="text-xs text-stone-600 mt-0.5">
                                Student: <strong>{selectedResult.studentName}</strong> · Class{' '}
                                {selectedResult.className} · Roll {selectedResult.rollNo} · Adm{' '}
                                {selectedResult.admissionNo}
                              </p>
                            </div>
                            <div
                              className={`px-4 py-2 rounded-2xl text-center border font-extrabold text-sm ${
                                selectedResult.status === 'Pass'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-red-50 text-red-700 border-red-200'
                              }`}
                            >
                              {selectedResult.status} · Grade {selectedResult.grade}
                            </div>
                          </div>

                          <div className="overflow-x-auto">
                            <table className="w-full text-xs">
                              <thead>
                                <tr className="bg-[#0b245b] text-white">
                                  <th className="text-left px-3 py-2.5 rounded-tl-xl">Subject</th>
                                  <th className="text-right px-3 py-2.5">Max Marks</th>
                                  <th className="text-right px-3 py-2.5">Obtained</th>
                                  <th className="text-right px-3 py-2.5 rounded-tr-xl">Remarks</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-stone-200">
                                {(selectedResult.subjects || []).map((sub, idx) => (
                                  <tr key={`${sub.name}-${idx}`} className="hover:bg-stone-50">
                                    <td className="px-3 py-2.5 font-bold text-[#0b245b]">{sub.name}</td>
                                    <td className="px-3 py-2.5 text-right font-mono-num">{sub.maxMarks}</td>
                                    <td className="px-3 py-2.5 text-right font-mono-num font-bold">
                                      {sub.obtainedMarks}
                                    </td>
                                    <td className="px-3 py-2.5 text-right text-stone-500">
                                      {sub.maxMarks > 0
                                        ? `${Math.round((sub.obtainedMarks / sub.maxMarks) * 100)}%`
                                        : '—'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                              <tfoot>
                                <tr className="bg-stone-100 font-extrabold text-[#0b245b]">
                                  <td className="px-3 py-3 rounded-bl-xl">Total</td>
                                  <td className="px-3 py-3 text-right font-mono-num">
                                    {selectedResult.totalMax}
                                  </td>
                                  <td className="px-3 py-3 text-right font-mono-num">
                                    {selectedResult.totalObtained}
                                  </td>
                                  <td className="px-3 py-3 text-right rounded-br-xl font-mono-num">
                                    {Number(selectedResult.percentage || 0).toFixed(2)}%
                                  </td>
                                </tr>
                              </tfoot>
                            </table>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* ---------- ACHIEVEMENTS ---------- */}
              {activeTab === 'achievements' && (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-white border border-stone-200 p-4 sm:p-5 flex items-center gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                      <Award className="w-6 h-6" />
                    </div>
                    <div>
                      <h2 className="font-display text-base font-black text-[#0b245b]">
                        My Real Achievements & Badges
                      </h2>
                      <p className="text-xs text-stone-500">
                        Calculated automatically from your verified exam results, class rank, and attendance.
                      </p>
                    </div>
                  </div>

                  {data.achievements.length === 0 ? (
                    <div className="rounded-2xl bg-white border border-stone-200 p-10 text-center text-xs text-stone-500">
                      No badges earned yet. Keep attending school regularly and scoring well in exams!
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {data.achievements.map((ach) => (
                        <div
                          key={ach.id}
                          className="rounded-2xl bg-white border border-stone-200 p-5 shadow-2xs space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`px-2.5 py-1 rounded-full border text-[10px] font-extrabold ${getBadgeStyle(
                                ach.badge
                              )}`}
                            >
                              {ach.badge}
                            </span>
                            {ach.metric && (
                              <span className="font-mono-num text-sm font-black text-[#0b245b]">
                                {ach.metric}
                              </span>
                            )}
                          </div>
                          <div className="font-display text-sm font-black text-[#0b245b]">
                            {ach.title}
                          </div>
                          <p className="text-xs text-stone-600 leading-relaxed">{ach.subtitle}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ---------- ATTENDANCE ---------- */}
              {activeTab === 'attendance' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    <div className="rounded-2xl bg-white border border-stone-200 p-4 text-center">
                      <div className="text-[11px] font-bold text-stone-500">Percentage</div>
                      <div className="font-display text-2xl font-black text-[#0b245b]">
                        {data.attendance.total > 0 ? `${data.attendance.percentage}%` : '—'}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-center">
                      <div className="text-[11px] font-bold text-emerald-700">Present</div>
                      <div className="font-display text-2xl font-black text-emerald-700">
                        {data.attendance.present}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-center">
                      <div className="text-[11px] font-bold text-red-700">Absent</div>
                      <div className="font-display text-2xl font-black text-red-700">
                        {data.attendance.absent}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-center">
                      <div className="text-[11px] font-bold text-amber-700">Late</div>
                      <div className="font-display text-2xl font-black text-amber-700">
                        {data.attendance.late}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-blue-50 border border-blue-200 p-4 text-center">
                      <div className="text-[11px] font-bold text-blue-700">Leave</div>
                      <div className="font-display text-2xl font-black text-blue-700">
                        {data.attendance.leave}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-white border border-stone-200 p-4 sm:p-5">
                    <h3 className="font-display text-sm font-black text-[#0b245b] mb-3">
                      Recent Attendance Log
                    </h3>
                    {data.attendance.recent.length === 0 ? (
                      <p className="text-xs text-stone-500 py-6 text-center">
                        No attendance records found yet.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {data.attendance.recent.map((log) => (
                          <div
                            key={`${log.date}-${log.status}`}
                            className="p-3 rounded-xl border border-stone-200 flex items-center justify-between"
                          >
                            <span className="text-xs font-mono-num font-bold text-[#0b245b]">
                              {log.date}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                log.status === 'Present'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : log.status === 'Absent'
                                    ? 'bg-red-100 text-red-700'
                                    : log.status === 'Late'
                                      ? 'bg-amber-100 text-amber-700'
                                      : 'bg-blue-100 text-blue-700'
                              }`}
                            >
                              {log.status === 'Present' ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : log.status === 'Absent' ? (
                                <XCircle className="w-3 h-3" />
                              ) : (
                                <Clock className="w-3 h-3" />
                              )}
                              {log.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ---------- CLASS VIDEOS ---------- */}
              {activeTab === 'videos' && (
                <div className="space-y-4">
                  {data.videos.length === 0 ? (
                    <div className="rounded-2xl bg-white border border-stone-200 p-10 text-center text-xs text-stone-500">
                      Abhi aapki class ({profile.className}) ya All School ke liye koi video available nahi hai.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {data.videos.map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setPlayingVideo(v)}
                          className="text-left rounded-2xl bg-white border border-stone-200 overflow-hidden shadow-2xs hover:shadow-md transition-shadow cursor-pointer group"
                        >
                          <div className="relative h-40 bg-[#0b245b] flex items-center justify-center overflow-hidden">
                            {v.thumbnailUrl ? (
                              <img
                                src={v.thumbnailUrl}
                                alt={v.title}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                            ) : (
                              <Video className="w-10 h-10 text-blue-200/60" />
                            )}
                            <span className="absolute inset-0 bg-black/25 flex items-center justify-center">
                              <span className="w-12 h-12 rounded-full bg-[#e5a91f] text-[#0b245b] flex items-center justify-center shadow-lg">
                                <Play className="w-5 h-5 ml-0.5" />
                              </span>
                            </span>
                            <span className="absolute top-2 left-2 px-2.5 py-0.5 rounded-full bg-[#0b245b]/90 text-[#fff1b8] text-[10px] font-bold">
                              {v.scope === 'all' ? 'All School' : `Class ${v.className}`}
                            </span>
                          </div>
                          <div className="p-4 space-y-1">
                            <div className="font-display text-sm font-black text-[#0b245b] line-clamp-1">
                              {v.title}
                            </div>
                            <div className="text-[11px] text-stone-500">
                              {v.category}
                              {v.subject ? ` · ${v.subject}` : ''}
                            </div>
                            {v.description && (
                              <p className="text-xs text-stone-600 line-clamp-2 pt-1">
                                {v.description}
                              </p>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ---------- HOMEWORK & SCHEDULE ---------- */}
              {activeTab === 'homework' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <div className="rounded-2xl bg-white border border-stone-200 p-4 sm:p-5 space-y-3">
                    <h3 className="font-display text-sm font-black text-[#0b245b] flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-[#1d4ed8]" /> Class Homework
                    </h3>
                    {data.homework.length === 0 ? (
                      <p className="text-xs text-stone-500 py-4 text-center">No homework posted yet.</p>
                    ) : (
                      <div className="space-y-2.5">
                        {data.homework.map((hw) => (
                          <div key={hw.id} className="p-3 rounded-xl bg-stone-50 border border-stone-200 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-[#0b245b]">{hw.title}</span>
                              <span className="text-[10px] font-bold text-stone-500">{hw.subject}</span>
                            </div>
                            <p className="text-xs text-stone-600">{hw.description}</p>
                            <div className="text-[10px] text-stone-500 flex items-center justify-between">
                              <span>By: {hw.assignedBy}</span>
                              <span>Due: {hw.dueDate || '—'}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-5">
                    <div className="rounded-2xl bg-white border border-stone-200 p-4 sm:p-5 space-y-3">
                      <h3 className="font-display text-sm font-black text-[#0b245b] flex items-center gap-2">
                        <Clock className="w-4 h-4 text-[#e5a91f]" /> Class Timetable
                      </h3>
                      {data.timetable.length === 0 ? (
                        <p className="text-xs text-stone-500 py-4 text-center">No timetable added yet.</p>
                      ) : (
                        <div className="space-y-2 max-h-72 overflow-y-auto">
                          {data.timetable.map((slot) => (
                            <div
                              key={slot.id}
                              className="p-2.5 rounded-xl bg-stone-50 border border-stone-200 flex items-center justify-between text-xs"
                            >
                              <div>
                                <div className="font-bold text-[#0b245b]">
                                  {slot.dayOfWeek} · P{slot.periodNo} · {slot.subject}
                                </div>
                                <div className="text-[11px] text-stone-500">{slot.teacherName}</div>
                              </div>
                              <span className="font-mono-num text-[11px] text-stone-600">
                                {slot.startTime}–{slot.endTime}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="rounded-2xl bg-white border border-stone-200 p-4 sm:p-5 space-y-3">
                      <h3 className="font-display text-sm font-black text-[#0b245b] flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-emerald-600" /> Upcoming Events
                      </h3>
                      {data.upcomingEvents.length === 0 ? (
                        <p className="text-xs text-stone-500 py-4 text-center">No upcoming events.</p>
                      ) : (
                        <div className="space-y-2">
                          {data.upcomingEvents.slice(0, 6).map((ev) => (
                            <div
                              key={ev.id}
                              className="p-2.5 rounded-xl bg-stone-50 border border-stone-200 flex items-center justify-between text-xs"
                            >
                              <span className="font-bold text-[#0b245b] truncate">{ev.title}</span>
                              <span className="font-mono-num text-[11px] text-stone-500 shrink-0 ml-2">
                                {ev.startDate}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* ---------- FEES (READ ONLY) ---------- */}
              {activeTab === 'fees' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="rounded-2xl bg-white border border-stone-200 p-4">
                      <div className="text-xs font-bold text-stone-500">Total School Fee</div>
                      <div className="font-display text-2xl font-black text-[#0b245b]">
                        {formatCurrency(data.fees.totalFee)}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4">
                      <div className="text-xs font-bold text-emerald-700">Paid Amount</div>
                      <div className="font-display text-2xl font-black text-emerald-700">
                        {formatCurrency(data.fees.paidAmount)}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-red-50 border border-red-200 p-4">
                      <div className="text-xs font-bold text-red-700">Due Balance</div>
                      <div className="font-display text-2xl font-black text-red-700">
                        {formatCurrency(data.fees.dueAmount)}
                      </div>
                    </div>
                  </div>

                  {data.fees.hostelAllocated && (
                    <div className="rounded-2xl bg-blue-50 border border-blue-200 p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[#0b245b]">
                        Hostel Room: {data.fees.hostelRoom}
                      </span>
                      {data.fees.hostelFeeDue !== undefined && (
                        <span className="font-extrabold text-[#0b245b]">
                          Hostel Due: {formatCurrency(data.fees.hostelFeeDue)}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="rounded-2xl bg-white border border-stone-200 p-4 sm:p-5">
                    <h3 className="font-display text-sm font-black text-[#0b245b] mb-3">
                      Recent Payment Receipts
                    </h3>
                    {data.fees.payments.length === 0 ? (
                      <p className="text-xs text-stone-500 py-5 text-center">No payment entries yet.</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="bg-stone-100 text-stone-700">
                              <th className="text-left px-3 py-2">Date</th>
                              <th className="text-left px-3 py-2">Receipt No</th>
                              <th className="text-left px-3 py-2">Mode</th>
                              <th className="text-right px-3 py-2">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-stone-200">
                            {data.fees.payments.map((p, idx) => (
                              <tr key={`${p.date}-${idx}`}>
                                <td className="px-3 py-2.5 font-mono-num">{p.date}</td>
                                <td className="px-3 py-2.5">{p.receiptNo || '—'}</td>
                                <td className="px-3 py-2.5">{p.mode}</td>
                                <td className="px-3 py-2.5 text-right font-mono-num font-bold text-emerald-700">
                                  {formatCurrency(p.amount)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ---------- PROFILE & PASSWORD ---------- */}
              {activeTab === 'profile' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {/* Profile Details + Photo (Turso/ImageKit) */}
                  <form
                    onSubmit={handleSaveProfile}
                    className="rounded-3xl bg-white border border-stone-200 p-5 sm:p-6 space-y-4 shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h2 className="font-display text-base font-black text-[#0b245b]">
                          My Profile & Photo
                        </h2>
                        <p className="text-[11px] text-stone-500">
                          Photo saves in <strong>Turso / ImageKit</strong> · Details save in{' '}
                          <strong>Supabase</strong>
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-50 text-[#0b245b] text-[10px] font-bold">
                        <ShieldCheck className="w-3.5 h-3.5" /> Verified
                      </span>
                    </div>

                    <div className="flex items-center gap-4">
                      {photoPreview ? (
                        <img
                          src={photoPreview}
                          alt={profile.name}
                          referrerPolicy="no-referrer"
                          className="w-20 h-20 rounded-2xl object-cover border-2 border-[#e5a91f] shrink-0"
                        />
                      ) : (
                        <div className="w-20 h-20 rounded-2xl bg-[#0b245b] text-[#e5a91f] font-black text-2xl flex items-center justify-center shrink-0">
                          {(profile.name || 'S').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="space-y-2">
                        <input
                          ref={fileRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handlePhotoFileChange}
                          className="hidden"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => fileRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
                          >
                            <Camera className="w-3.5 h-3.5" />
                            Upload Photo
                          </button>
                          {photoPreview && (
                            <button
                              type="button"
                              onClick={() => {
                                setPhotoPreview('');
                                setPhotoChanged(true);
                              }}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-red-50 text-red-700 text-xs font-bold cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Remove
                            </button>
                          )}
                        </div>
                        <p className="text-[10px] text-stone-500">JPG, PNG or WebP (max 1.8 MB)</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs bg-stone-50 p-3.5 rounded-2xl border border-stone-200">
                      <div>
                        <div className="text-[10px] text-stone-500 font-bold">Full Name</div>
                        <div className="font-bold text-[#0b245b]">{profile.name}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-stone-500 font-bold">Username</div>
                        <div className="font-mono font-bold text-[#0b245b]">{profile.username}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-stone-500 font-bold">Class / Roll</div>
                        <div className="font-bold text-[#0b245b]">
                          {profile.className} · Roll {profile.rollNo || '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-stone-500 font-bold">Admission No</div>
                        <div className="font-bold text-[#0b245b]">{profile.admissionNo || '—'}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-stone-500 font-bold">Father&apos;s Name</div>
                        <div className="font-bold text-[#0b245b]">{profile.fatherName || '—'}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-stone-500 font-bold">Mother&apos;s Name</div>
                        <div className="font-bold text-[#0b245b]">{profile.motherName || '—'}</div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 mb-1">
                          Phone Number
                        </label>
                        <input
                          type="tel"
                          maxLength={20}
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="Mobile number"
                          className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl focus:outline-none focus:border-[#0b245b]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-stone-700 mb-1">
                          Blood Group
                        </label>
                        <input
                          type="text"
                          maxLength={8}
                          value={bloodGroup}
                          onChange={(e) => setBloodGroup(e.target.value)}
                          placeholder="e.g. O+"
                          className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl focus:outline-none focus:border-[#0b245b]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-stone-700 mb-1">
                        Date of Birth
                      </label>
                      <input
                        type="date"
                        value={dob}
                        onChange={(e) => setDob(e.target.value)}
                        className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl focus:outline-none focus:border-[#0b245b]"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-stone-700 mb-1">
                        Home Address
                      </label>
                      <textarea
                        rows={2}
                        maxLength={260}
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="Village / Post / District"
                        className="w-full p-3 text-xs border border-stone-300 rounded-xl focus:outline-none focus:border-[#0b245b]"
                      />
                    </div>

                    {profileMsg && (
                      <div
                        className={`p-3 rounded-xl text-xs font-bold ${
                          profileMsg.type === 'ok'
                            ? 'bg-emerald-50 border border-emerald-200 text-emerald-700'
                            : 'bg-red-50 border border-red-200 text-red-700'
                        }`}
                      >
                        {profileMsg.text}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="w-full h-11 rounded-full bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <Save className="w-4 h-4" />
                      {savingProfile ? 'Saving...' : 'Save My Profile'}
                    </button>
                  </form>

                  {/* Change Password Form */}
                  <form
                    onSubmit={handleChangePassword}
                    className="rounded-3xl bg-white border border-stone-200 p-5 sm:p-6 space-y-4 shadow-2xs h-fit"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                        <KeyRound className="w-5 h-5" />
                      </div>
                      <div>
                        <h2 className="font-display text-base font-black text-[#0b245b]">
                          Change My Password
                        </h2>
                        <p className="text-[11px] text-stone-500">
                          {profile.isCustomPassword
                            ? 'Custom password active (stored safely in Supabase)'
                            : 'Currently using default auto-generated password'}
                        </p>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-stone-700 mb-1">
                        Current Password
                      </label>
                      <div className="relative">
                        <input
                          type={showPass ? 'text' : 'password'}
                          required
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          placeholder="Enter current password"
                          className="w-full h-10 px-3 pr-10 text-xs border border-stone-300 rounded-xl focus:outline-none focus:border-[#0b245b]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPass((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 cursor-pointer"
                        >
                          {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-stone-700 mb-1">
                        New Password
                      </label>
                      <input
                        type={showPass ? 'text' : 'password'}
                        required
                        minLength={4}
                        maxLength={100}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Minimum 4 characters"
                        className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl focus:outline-none focus:border-[#0b245b]"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-stone-700 mb-1">
                        Confirm New Password
                      </label>
                      <input
                        type={showPass ? 'text' : 'password'}
                        required
                        minLength={4}
                        maxLength={100}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter new password"
                        className="w-full h-10 px-3 text-xs border border-stone-300 rounded-xl focus:outline-none focus:border-[#0b245b]"
                      />
                    </div>

                    {passMsg && (
                      <div
                        className={`p-3 rounded-xl text-xs font-bold ${
                          passMsg.type === 'ok'
                            ? 'bg-emerald-50 border border-emerald-200 text-emerald-700'
                            : 'bg-red-50 border border-red-200 text-red-700'
                        }`}
                      >
                        {passMsg.text}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={changingPass}
                      className="w-full h-11 rounded-full bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b] text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <KeyRound className="w-4 h-4" />
                      {changingPass ? 'Updating...' : 'Update My Password'}
                    </button>

                    <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-[11px] text-[#0b245b] leading-relaxed">
                      Agar kabhi password bhool jao to apni <strong>Class Teacher</strong> ya{' '}
                      <strong>Super Admin</strong> ke &ldquo;User&rdquo; section se apna username aur password
                      poochh sakte ho.
                    </div>
                  </form>
                </div>
              )}
            </>
          ) : null}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-stone-200 grid grid-cols-5 px-1 py-1.5 print:hidden">
        {MOBILE_BOTTOM_TABS.map((tabId) => {
          const item = NAV_ITEMS.find((n) => n.id === tabId)!;
          const Icon = item.icon;
          const active = activeTab === tabId;
          return (
            <button
              key={tabId}
              type="button"
              onClick={() => setActiveTab(tabId)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl text-[10px] font-bold cursor-pointer ${
                active ? 'text-[#0b245b] bg-blue-50' : 'text-stone-500'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-full">{item.label.split(' ')[0]}</span>
            </button>
          );
        })}
      </nav>

      {playingVideo && (
        <VideoPlayerModal video={playingVideo} onClose={() => setPlayingVideo(null)} />
      )}
    </div>
  );
};
