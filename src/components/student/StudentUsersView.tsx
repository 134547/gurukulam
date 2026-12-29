import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import type { AuthUser } from '../../types/school';
import type { StudentAccountDirectoryEntry } from '../../types/studentAuth';
import {
  fetchStudentUsersDirectoryApi,
  resetStudentPasswordApi,
  syncStudentUsersApi,
} from '../../services/studentPortalApiClient';
import { AdminChatControlPanel } from './AdminChatControlPanel';

interface StudentUsersViewProps {
  currentUser: AuthUser;
}

function escapeCsvCell(value: unknown): string {
  const s = String(value ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export const StudentUsersView: React.FC<StudentUsersViewProps> = ({ currentUser }) => {
  const [entries, setEntries] = useState<StudentAccountDirectoryEntry[]>([]);
  const [availableClasses, setAvailableClasses] = useState<string[]>([]);
  const [scope, setScope] = useState<'ALL' | 'CLASS'>('CLASS');
  const [selectedClass, setSelectedClass] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [revealAll, setRevealAll] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Custom password modal
  const [customTarget, setCustomTarget] = useState<StudentAccountDirectoryEntry | null>(null);
  const [customPassword, setCustomPassword] = useState('');
  const [customErr, setCustomErr] = useState<string | null>(null);

  const isSuper = currentUser.role === 'super_admin' || Boolean(currentUser.isDirectorOrPrincipal);

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchStudentUsersDirectoryApi({
        className: selectedClass,
      });
      setEntries(res.entries || []);
      setAvailableClasses(res.availableClasses || []);
      setScope(res.scope || (isSuper ? 'ALL' : 'CLASS'));
      if (res.syncedCreated > 0) {
        setNotice(`${res.syncedCreated} naye student login automatic generate ho gaye!`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load student login credentials.');
    } finally {
      setLoading(false);
    }
  }, [selectedClass, isSuper]);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) =>
      [e.name, e.username, e.admissionNo, e.rollNo, e.className, e.fatherName]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [entries, search]);

  const customCount = useMemo(
    () => entries.filter((e) => e.isCustomPassword).length,
    [entries]
  );

  const activeLoginCount = useMemo(
    () => entries.filter((e) => Boolean(e.lastLoginAt)).length,
    [entries]
  );

  const handleSyncMissing = async () => {
    setSyncing(true);
    setNotice(null);
    setError(null);
    try {
      const res = await syncStudentUsersApi();
      setNotice(
        `Sync complete! Total: ${res.totalStudents}, New created: ${res.created}, Updated: ${res.updated}.`
      );
      await loadDirectory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  const handleCopy = async (entry: StudentAccountDirectoryEntry) => {
    const text = `Student: ${entry.name}\nClass: ${entry.className}\nUsername: ${entry.username}\nPassword: ${entry.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(entry.studentId);
      setTimeout(() => setCopiedId((cur) => (cur === entry.studentId ? null : cur)), 2000);
    } catch {
      setNotice(`Username: ${entry.username} | Password: ${entry.password}`);
    }
  };

  const handleResetDefault = async (entry: StudentAccountDirectoryEntry) => {
    setBusyId(entry.studentId);
    setNotice(null);
    setError(null);
    try {
      const res = await resetStudentPasswordApi(entry.studentId);
      setEntries((prev) =>
        prev.map((item) =>
          item.studentId === entry.studentId
            ? {
                ...item,
                password: res.password,
                isCustomPassword: false,
                passwordUpdatedAt: res.passwordUpdatedAt,
              }
            : item
        )
      );
      setNotice(`${entry.name} ka password default (${res.password}) par reset ho gaya.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveCustomPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTarget) return;
    if (customPassword.trim().length < 4) {
      setCustomErr('Password must be at least 4 characters.');
      return;
    }
    setBusyId(customTarget.studentId);
    setCustomErr(null);
    try {
      const res = await resetStudentPasswordApi(customTarget.studentId, customPassword.trim());
      setEntries((prev) =>
        prev.map((item) =>
          item.studentId === customTarget.studentId
            ? {
                ...item,
                password: res.password,
                isCustomPassword: true,
                passwordUpdatedAt: res.passwordUpdatedAt,
              }
            : item
        )
      );
      setNotice(`${customTarget.name} ka naya custom password save ho gaya.`);
      setCustomTarget(null);
      setCustomPassword('');
    } catch (err) {
      setCustomErr(err instanceof Error ? err.message : 'Unable to save custom password.');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    const header = [
      'Class',
      'Section',
      'Roll No',
      'Admission No',
      'Student Name',
      'Father Name',
      'Username',
      'Password',
      'Password Type',
      'Last Login',
    ];
    const rows = filtered.map((e) =>
      [
        e.className,
        e.section,
        e.rollNo,
        e.admissionNo,
        e.name,
        e.fatherName,
        e.username,
        e.password,
        e.isCustomPassword ? 'Custom' : 'Default',
        e.lastLoginAt || '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `svn_student_users_${selectedClass === 'ALL' ? 'all' : selectedClass}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-[#0b245b] via-[#13357a] to-[#1d4ed8] text-white p-5 sm:p-6 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#fff1b8] uppercase tracking-wider">
            <KeyRound className="w-3.5 h-3.5" />
            {scope === 'ALL' ? 'Super Admin · All Classes' : 'Class Teacher · My Class Only'}
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-black tracking-tight">
            Student User IDs &amp; Passwords
          </h2>
          <p className="text-xs text-blue-100 max-w-2xl">
            Har student ka username sirf <strong className="text-[#fff1b8]">first name</strong> (surname/title ke bina, jaise{' '}
            <code className="font-mono text-[#fff1b8]">abhay</code>) aur default password{' '}
            <strong className="text-[#fff1b8]">username + admission no ke first 2 digit</strong> (jaise{' '}
            <code className="font-mono text-[#fff1b8]">abhay56</code>) se automatic banta hai. Agar koi student bhool jaye to yahan se dekh kar bata sakte hain.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleSyncMissing()}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b] text-xs font-extrabold cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Sync Missing Logins'}
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Super Admin Class Chat Permission Controls & Teacher Group Monitor */}
      <AdminChatControlPanel
        currentUser={currentUser}
        availableClasses={availableClasses}
      />

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white border border-stone-200 p-4">
          <div className="text-[11px] font-bold text-stone-500 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[#0b245b]" /> Total Accounts
          </div>
          <div className="font-display text-2xl font-black text-[#0b245b] mt-1">{entries.length}</div>
        </div>
        <div className="rounded-2xl bg-white border border-stone-200 p-4">
          <div className="text-[11px] font-bold text-stone-500">Default Passwords</div>
          <div className="font-display text-2xl font-black text-blue-700 mt-1">
            {entries.length - customCount}
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-stone-200 p-4">
          <div className="text-[11px] font-bold text-stone-500">Custom Changed</div>
          <div className="font-display text-2xl font-black text-amber-600 mt-1">{customCount}</div>
        </div>
        <div className="rounded-2xl bg-white border border-stone-200 p-4">
          <div className="text-[11px] font-bold text-stone-500">Logged In Once</div>
          <div className="font-display text-2xl font-black text-emerald-700 mt-1">
            {activeLoginCount}
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="rounded-2xl bg-white border border-stone-200 p-3.5 sm:p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by student name, username, admission no, roll..."
            className="w-full h-10 pl-9 pr-3 text-xs bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-[#0b245b]"
          />
        </div>

        {(scope === 'ALL' || availableClasses.length > 1) && (
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="h-10 px-3 text-xs font-bold bg-stone-50 border border-stone-200 rounded-xl text-[#0b245b] focus:outline-none focus:border-[#0b245b]"
          >
            <option value="ALL">All Allowed Classes</option>
            {availableClasses.map((cls) => (
              <option key={cls} value={cls}>
                Class {cls}
              </option>
            ))}
          </select>
        )}

        <button
          type="button"
          onClick={() => setRevealAll((v) => !v)}
          className={`inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl text-xs font-bold border cursor-pointer ${
            revealAll
              ? 'bg-[#0b245b] text-white border-[#0b245b]'
              : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
          }`}
        >
          {revealAll ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          {revealAll ? 'Hide All Passwords' : 'Show All Passwords'}
        </button>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-700 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
          {error}
        </div>
      )}

      {/* Table */}
      <div className="rounded-2xl bg-white border border-stone-200 overflow-hidden shadow-2xs">
        {loading ? (
          <div className="py-16 text-center text-xs font-semibold text-stone-500">
            Loading student user accounts...
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-xs text-stone-500">
            No student accounts match your filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#0b245b] text-white text-left">
                  <th className="px-4 py-3">Student</th>
                  <th className="px-3 py-3">Class / Roll</th>
                  <th className="px-3 py-3">Adm No</th>
                  <th className="px-3 py-3">Username</th>
                  <th className="px-3 py-3">Password</th>
                  <th className="px-3 py-3">Type</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {filtered.map((entry) => {
                  const shown = revealAll || Boolean(revealedIds[entry.studentId]);
                  const isBusy = busyId === entry.studentId;
                  return (
                    <tr key={entry.studentId} className="hover:bg-stone-50/80">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          {entry.photoDataUrl ? (
                            <img
                              src={entry.photoDataUrl}
                              alt={entry.name}
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded-full object-cover border border-stone-200 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-blue-100 text-[#0b245b] font-black text-[11px] flex items-center justify-center shrink-0">
                              {(entry.name || 'S').charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-bold text-[#0b245b] truncate">{entry.name}</div>
                            <div className="text-[10px] text-stone-500 truncate">
                              {entry.fatherName || '—'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 font-semibold text-stone-700 whitespace-nowrap">
                        {entry.className}
                        {entry.section ? `-${entry.section}` : ''} · Roll {entry.rollNo || '—'}
                      </td>
                      <td className="px-3 py-3 font-mono-num text-stone-600 whitespace-nowrap">
                        {entry.admissionNo || '—'}
                      </td>
                      <td className="px-3 py-3">
                        <span className="font-mono font-bold text-[#0b245b] bg-blue-50 px-2 py-0.5 rounded-md">
                          {entry.username}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="inline-flex items-center gap-1.5">
                          <span className="font-mono font-bold text-stone-800 bg-stone-100 px-2 py-0.5 rounded-md">
                            {shown ? entry.password : '••••••'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedIds((prev) => ({
                                ...prev,
                                [entry.studentId]: !prev[entry.studentId],
                              }))
                            }
                            className="p-1 text-stone-400 hover:text-[#0b245b] cursor-pointer"
                            title={shown ? 'Hide password' : 'Show password'}
                          >
                            {shown ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            entry.isCustomPassword
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {entry.isCustomPassword ? 'Custom' : 'Auto Default'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleCopy(entry)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold cursor-pointer"
                            title="Copy username & password"
                          >
                            {copiedId === entry.studentId ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            Copy
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setCustomTarget(entry);
                              setCustomPassword(entry.password);
                              setCustomErr(null);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#0b245b] font-bold cursor-pointer disabled:opacity-50"
                            title="Set custom password"
                          >
                            <KeyRound className="w-3 h-3" />
                            Set
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleResetDefault(entry)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold cursor-pointer disabled:opacity-50"
                            title={`Reset to default (${entry.defaultPassword})`}
                          >
                            <RotateCcw className="w-3 h-3" />
                            Reset
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-200 text-[11px] text-[#0b245b] flex items-start gap-2">
        <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#1d4ed8]" />
        <span>
          Security Note: Sabhi student passwords Supabase me salted hash + AES-256-GCM encryption ke sath safe
          rakhe gaye hain. Class Teacher ko sirf apni assigned class ke students ka login dikhta hai, jabki Super
          Admin ko sabhi classes ke students dikhte hain.
        </span>
      </div>

      {/* Custom Password Modal */}
      {customTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setCustomTarget(null)}
        >
          <form
            onSubmit={handleSaveCustomPassword}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-white p-5 space-y-4 shadow-2xl border border-stone-200"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-black text-[#0b245b]">
                  Set Student Password
                </h3>
                <p className="text-xs text-stone-500">
                  {customTarget.name} · Class {customTarget.className} ·{' '}
                  <code className="font-mono font-bold">{customTarget.username}</code>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomTarget(null)}
                className="text-stone-400 hover:text-stone-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1">
                New Password (min 4 chars)
              </label>
              <input
                type="text"
                required
                minLength={4}
                maxLength={100}
                value={customPassword}
                onChange={(e) => setCustomPassword(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono border border-stone-300 rounded-xl focus:outline-none focus:border-[#0b245b]"
              />
              <p className="text-[11px] text-stone-500 mt-1">
                Default auto password: <code className="font-mono font-bold">{customTarget.defaultPassword}</code>
              </p>
            </div>

            {customErr && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-bold text-red-700">
                {customErr}
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCustomTarget(null)}
                className="px-4 py-2 rounded-full bg-stone-100 text-xs font-bold text-stone-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === customTarget.studentId}
                className="px-4 py-2 rounded-full bg-[#0b245b] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
              >
                Save Password
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
