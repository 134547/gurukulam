import React, { useMemo, useState } from 'react';
import {
  Check,
  KeyRound,
  Pencil,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  AuthUser,
  ClassAdminAccount,
  getAllAvailableClasses,
  SchoolClass,
} from '../types/school';
import {
  createClassAdminApi,
  deleteClassAdminApi,
  updateClassAdminApi,
} from '../services/apiClient';

interface UsernameControlSectionProps {
  authUser: AuthUser;
  classes: SchoolClass[];
  classAdmins: ClassAdminAccount[];
  onRefreshData: () => Promise<void>;
  compact?: boolean;
}

export const UsernameControlSection: React.FC<UsernameControlSectionProps> = ({
  authUser,
  classes,
  classAdmins,
  onRefreshData,
  compact = false,
}) => {
  const [adminForm, setAdminForm] = useState({
    username: '',
    password: '',
    assignedClass: 'CLASS 1',
    classTeacherName: '',
  });
  const [creatingAdmin, setCreatingAdmin] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Inline edit state for username / teacher / class
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    username: '',
    classTeacherName: '',
    assignedClass: 'CLASS 1',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  // Inline password reset state
  const [resetPassId, setResetPassId] = useState<string | null>(null);
  const [resetPassValue, setResetPassValue] = useState('');

  const classOptions = useMemo(() => getAllAvailableClasses(classes), [classes]);

  const filteredAdmins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return classAdmins;
    return classAdmins.filter(
      (a) =>
        a.username.toLowerCase().includes(q) ||
        a.classTeacherName.toLowerCase().includes(q) ||
        a.assignedClass.toLowerCase().includes(q)
    );
  }, [classAdmins, searchQuery]);

  const activeCount = useMemo(
    () => classAdmins.filter((a) => a.active).length,
    [classAdmins]
  );

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!adminForm.username.trim() || !adminForm.password || !adminForm.classTeacherName.trim()) {
      return;
    }
    setCreatingAdmin(true);
    try {
      await createClassAdminApi({
        username: adminForm.username.trim(),
        password: adminForm.password,
        assignedClass: adminForm.assignedClass,
        classTeacherName: adminForm.classTeacherName.trim(),
      });
      setAdminForm({
        username: '',
        password: '',
        assignedClass: 'CLASS 1',
        classTeacherName: '',
      });
      setFeedback({
        type: 'success',
        text: 'Username account created successfully.',
      });
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to create username account.',
      });
    } finally {
      setCreatingAdmin(false);
    }
  };

  const handleStartEdit = (adm: ClassAdminAccount) => {
    setResetPassId(null);
    setFeedback(null);
    setEditingId(adm.id);
    setEditForm({
      username: adm.username,
      classTeacherName: adm.classTeacherName,
      assignedClass: adm.assignedClass,
    });
  };

  const handleSaveEdit = async (id: string) => {
    setFeedback(null);
    if (!editForm.username.trim() || !editForm.classTeacherName.trim()) {
      setFeedback({ type: 'error', text: 'Username and Class Teacher Name are required.' });
      return;
    }
    setSavingEdit(true);
    try {
      await updateClassAdminApi(id, {
        username: editForm.username.trim(),
        classTeacherName: editForm.classTeacherName.trim(),
        assignedClass: editForm.assignedClass,
      });
      setEditingId(null);
      setFeedback({ type: 'success', text: 'Username & class assignment updated.' });
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update account.',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleActive = async (admin: ClassAdminAccount) => {
    setFeedback(null);
    try {
      await updateClassAdminApi(admin.id, { active: !admin.active });
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to change account status.',
      });
    }
  };

  const handleResetAdminPassword = async (id: string) => {
    setFeedback(null);
    if (resetPassValue.length < 6) {
      setFeedback({ type: 'error', text: 'New password must be at least 6 characters.' });
      return;
    }
    try {
      await updateClassAdminApi(id, { password: resetPassValue });
      setResetPassId(null);
      setResetPassValue('');
      setFeedback({ type: 'success', text: 'Password reset successfully.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to reset password.',
      });
    }
  };

  const handleDeleteAdmin = async (id: string) => {
    setFeedback(null);
    try {
      await deleteClassAdminApi(id);
      if (editingId === id) setEditingId(null);
      if (resetPassId === id) setResetPassId(null);
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete account.',
      });
    }
  };

  return (
    <div className="bg-white border border-slate-200/80 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#0e2a82]/10 text-[#0e2a82] flex items-center justify-center shrink-0 mt-0.5">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Usernames &amp; Access Control
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Super Admin controls all login usernames, assigned classes, passwords, and active status.
            </p>
          </div>
        </div>

        {/* Super Admin Primary Username Summary */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="px-3 py-1.5 rounded-lg bg-[#0e2a82]/5 border border-[#0e2a82]/20 text-[#0e2a82] font-semibold">
            Super Admin: <span className="font-mono-num font-bold">@{authUser.username}</span> ({authUser.name})
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 font-semibold tabular-nums">
            {activeCount}/{classAdmins.length} Class Admins Active
          </div>
        </div>
      </div>

      {/* Create New Username Form */}
      <form
        onSubmit={handleCreateAdmin}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Username *
          </label>
          <input
            required
            type="text"
            minLength={3}
            maxLength={50}
            placeholder="e.g. class1admin"
            value={adminForm.username}
            onChange={(e) => setAdminForm({ ...adminForm, username: e.target.value })}
            className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-lg font-mono-num"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Class Teacher Name *
          </label>
          <input
            required
            type="text"
            maxLength={100}
            placeholder="e.g. Rakesh Sharma"
            value={adminForm.classTeacherName}
            onChange={(e) => setAdminForm({ ...adminForm, classTeacherName: e.target.value })}
            className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            Assigned Class *
          </label>
          <select
            value={adminForm.assignedClass}
            onChange={(e) => setAdminForm({ ...adminForm, assignedClass: e.target.value })}
            className="w-full h-9 px-2.5 text-sm bg-white border border-slate-200 rounded-lg font-semibold"
          >
            {classOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Password *</label>
          <input
            required
            type="password"
            minLength={6}
            maxLength={128}
            placeholder="Min 6 chars"
            value={adminForm.password}
            onChange={(e) => setAdminForm({ ...adminForm, password: e.target.value })}
            className="w-full h-9 px-3 text-sm bg-white border border-slate-200 rounded-lg"
          />
        </div>
        <div className="flex items-end">
          <button
            type="submit"
            disabled={creatingAdmin}
            className="w-full inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg bg-[#0e2a82] text-white text-xs font-bold hover:bg-[#0b2166] cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            {creatingAdmin ? 'Creating...' : 'Add Username'}
          </button>
        </div>
      </form>

      {feedback && (
        <div
          className={`text-xs font-semibold px-3.5 py-2.5 rounded-lg border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Search bar when there are accounts */}
      {classAdmins.length > 0 && !compact && (
        <div className="relative max-w-xs">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search username, teacher, class..."
            className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0e2a82]"
          />
        </div>
      )}

      {/* Managed Usernames Table */}
      {classAdmins.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
          No Class Admin usernames created yet. Use the form above to assign usernames &amp; classes.
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                <th className="py-2.5 px-4">Username</th>
                <th className="py-2.5 px-4">Class Teacher</th>
                <th className="py-2.5 px-4">Assigned Class</th>
                <th className="py-2.5 px-4">Access Status</th>
                <th className="py-2.5 px-4 text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAdmins.map((adm) => {
                const isEditing = editingId === adm.id;
                const isResetting = resetPassId === adm.id;
                return (
                  <tr key={adm.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editForm.username}
                          onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
                          className="h-8 px-2 text-xs font-mono-num border border-slate-300 rounded w-36 bg-white"
                        />
                      ) : (
                        <span className="font-mono-num text-xs font-bold text-[#0e2a82]">
                          @{adm.username}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editForm.classTeacherName}
                          onChange={(e) =>
                            setEditForm({ ...editForm, classTeacherName: e.target.value })
                          }
                          className="h-8 px-2 text-xs border border-slate-300 rounded w-40 bg-white"
                        />
                      ) : (
                        <span className="font-semibold text-slate-900">
                          {adm.classTeacherName}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {isEditing ? (
                        <select
                          value={editForm.assignedClass}
                          onChange={(e) =>
                            setEditForm({ ...editForm, assignedClass: e.target.value })
                          }
                          className="h-8 px-2 text-xs border border-slate-300 rounded bg-white font-semibold"
                        >
                          {classOptions.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="font-bold text-slate-800">{adm.assignedClass}</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(adm)}
                        title="Click to enable or block this username"
                        className={`text-xs font-bold px-2.5 py-1 rounded cursor-pointer transition-colors ${
                          adm.active
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                            : 'bg-red-100 text-red-700 hover:bg-red-200'
                        }`}
                      >
                        {adm.active ? 'Active' : 'Blocked'}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={() => handleSaveEdit(adm.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold bg-[#0e2a82] text-white rounded cursor-pointer disabled:opacity-60"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                            title="Cancel"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ) : isResetting ? (
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="password"
                            placeholder="New password"
                            value={resetPassValue}
                            onChange={(e) => setResetPassValue(e.target.value)}
                            className="h-8 px-2 text-xs border border-slate-300 rounded w-32 bg-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleResetAdminPassword(adm.id)}
                            className="px-2.5 py-1 text-xs font-bold bg-[#0e2a82] text-white rounded cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetPassId(null);
                              setResetPassValue('');
                            }}
                            className="px-1.5 py-1 text-xs text-slate-500 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleStartEdit(adm)}
                            title="Edit Username / Class / Name"
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-slate-700 border border-slate-200 rounded hover:bg-slate-50 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setResetPassId(adm.id);
                              setResetPassValue('');
                            }}
                            title="Reset Password"
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-slate-700 border border-slate-200 rounded hover:bg-slate-50 cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            Pass
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAdmin(adm.id)}
                            title="Delete Username"
                            className="p-1.5 text-red-500 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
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
  );
};
