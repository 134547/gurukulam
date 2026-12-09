import React, { useState } from 'react';
import { Check, KeyRound, ShieldCheck, UserCircle2 } from 'lucide-react';
import { AuthUser } from '../types/school';
import { changeOwnPassword } from '../services/apiClient';

interface ProfileViewProps {
  user: AuthUser;
}

export const ProfileView: React.FC<ProfileViewProps> = ({ user }) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (newPassword.length < 6) {
      setFeedback({ type: 'error', text: 'New password must be at least 6 characters long.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ type: 'error', text: 'New password and confirm password do not match.' });
      return;
    }

    setSaving(true);
    try {
      await changeOwnPassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFeedback({ type: 'success', text: 'Password changed successfully.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update password.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">My Profile</h1>
        <p className="text-sm text-slate-500">
          View your account assignment and update your login password
        </p>
      </div>

      <div className="bg-white border border-slate-200/80 rounded-xl p-5">
        <div className="flex items-start gap-4">
          <div className="w-14 h-14 rounded-xl bg-[#0e2a82] text-white flex items-center justify-center shrink-0">
            <UserCircle2 className="w-8 h-8" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-extrabold text-slate-900">
                {user.classTeacherName || user.name}
              </h2>
              <span
                className={`text-xs font-bold px-2.5 py-0.5 rounded-md ${
                  user.role === 'super_admin'
                    ? 'bg-amber-100 text-amber-900'
                    : 'bg-blue-100 text-[#0e2a82]'
                }`}
              >
                {user.role === 'super_admin' ? 'Super Admin' : 'Class Admin'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 pt-4 border-t border-slate-100 text-sm">
              <div>
                <div className="text-xs font-semibold text-slate-500">Username</div>
                <div className="font-bold text-slate-900 font-mono-num mt-0.5">{user.username}</div>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-500">Assigned Class</div>
                <div className="font-bold text-[#0e2a82] mt-0.5">
                  {user.role === 'super_admin' ? 'All Classes (Full Control)' : user.assignedClass}
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-500">Permissions</div>
                <div className="text-xs font-medium text-slate-700 mt-0.5">
                  {user.role === 'super_admin'
                    ? 'Manage school, admins, teachers, students & results'
                    : `Manage ${user.assignedClass} results & students; take any class attendance`}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <form
        onSubmit={handleChangePassword}
        className="bg-white border border-slate-200/80 rounded-xl p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#0e2a82]" />
          <h2 className="text-base font-bold text-slate-900">Change Password</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Current Password *
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0e2a82]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              New Password *
            </label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0e2a82]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Confirm New Password *
            </label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0e2a82]"
            />
          </div>
        </div>

        {feedback && (
          <div
            className={`text-xs font-semibold px-3.5 py-2.5 rounded-lg flex items-center gap-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-red-50 text-red-700 border border-red-200'
            }`}
          >
            {feedback.type === 'success' && <Check className="w-4 h-4 shrink-0" />}
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="flex items-center justify-between pt-1">
          <span className="text-xs text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            Password is stored using salted cryptographic hashing.
          </span>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-[#0e2a82] text-white text-sm font-semibold hover:bg-[#0b2166] cursor-pointer disabled:opacity-60"
          >
            {saving ? 'Updating...' : 'Update Password'}
          </button>
        </div>
      </form>
    </div>
  );
};
