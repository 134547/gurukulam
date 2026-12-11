import React, { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, Eye, EyeOff, KeyRound, Lock, ShieldCheck, User } from 'lucide-react';
import { AuthUser, SCHOOL_EMBLEM_URL } from '../types/school';
import {
  AuthStatusResponse,
  fetchAuthStatus,
  loginWithPassword,
  setupSuperAdmin,
} from '../services/apiClient';

interface AuthGateProps {
  onAuthenticated: (user: AuthUser) => void;
  onBackToHome?: () => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({ onAuthenticated, onBackToHome }) => {
  const [status, setStatus] = useState<AuthStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('Shamshad Ansari');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emblemErr, setEmblemErr] = useState(false);

  const loadAuthStatus = React.useCallback(() => {
    setLoadingStatus(true);
    setStatusError(null);
    return fetchAuthStatus()
      .then((res) => {
        setStatus(res);
        if (res.needsSuperAdminSetup) {
          setUsername(res.defaultUsername || 'shamshad');
          setFullName(res.defaultName || 'Shamshad Ansari');
        } else {
          setUsername('');
        }
      })
      .catch((err) => {
        setStatusError(err instanceof Error ? err.message : 'Unable to reach school server.');
      })
      .finally(() => {
        setLoadingStatus(false);
      });
  }, []);

  useEffect(() => {
    loadAuthStatus();
  }, [loadAuthStatus]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (status?.needsSuperAdminSetup) {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await setupSuperAdmin({
          username: username.trim(),
          name: fullName.trim() || 'Shamshad Ansari',
          password,
        });
        onAuthenticated(res.user);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Setup failed.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!username.trim() || !password) {
      setError('Please enter both username and password.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await loginWithPassword({ username: username.trim(), password });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid username or password.');
    } finally {
      setSubmitting(false);
    }
  };

  const isSetupMode = Boolean(status?.needsSuperAdminSetup);

  return (
    <div className="min-h-screen bg-[#f6f5f2] flex flex-col items-center justify-center p-4">
      {onBackToHome && (
        <div className="w-full max-w-[440px] mb-3">
          <button
            type="button"
            onClick={onBackToHome}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-600 hover:text-[#e64e24] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to School Home
          </button>
        </div>
      )}
      <div className="w-full max-w-[440px] bg-white border border-stone-200 rounded-[28px] shadow-xl overflow-hidden">
        <div className="bg-[#e64e24] sibaq-hero-pattern px-6 py-7 text-center text-white">
          <div className="w-20 h-20 mx-auto mb-3 rounded-full bg-white p-1 border-2 border-[#f3b91a] flex items-center justify-center overflow-hidden shadow-md">
            {!emblemErr ? (
              <img
                src={SCHOOL_EMBLEM_URL}
                alt="Gurukulam School Crest"
                referrerPolicy="no-referrer"
                onError={() => setEmblemErr(true)}
                className="w-full h-full object-contain rounded-full"
              />
            ) : (
              <BookOpen className="w-8 h-8 text-[#e64e24]" />
            )}
          </div>
          <h1 className="font-display text-xl font-black tracking-tight leading-snug">
            {status?.schoolName || 'Swami Vivekanand Gurukulam Residential School'}
          </h1>
          <p className="text-xs text-[#fff1b8] mt-1 font-semibold">
            {isSetupMode
              ? 'One-Time Super Admin Account Setup'
              : 'Super Admin & Class Admin Portal Sign In'}
          </p>
        </div>

        <div className="p-6">
          {loadingStatus ? (
            <div className="py-10 text-center text-sm text-stone-500">Connecting to portal...</div>
          ) : statusError ? (
            <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-sm text-red-700 text-center space-y-3">
              <div>{statusError}</div>
              <button
                type="button"
                onClick={loadAuthStatus}
                className="inline-flex items-center justify-center px-4 py-1.5 rounded-xl bg-[#e64e24] text-white text-xs font-bold hover:bg-[#cf431b] cursor-pointer"
              >
                Retry Connection
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {isSetupMode && (
                <div className="p-3.5 rounded-2xl bg-[#fff8e6] border border-[#f3b91a] text-xs text-[#2b2b2b] space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#e64e24]" />
                    First-Time Super Admin Activation
                  </div>
                  <p className="text-stone-700 leading-relaxed">
                    Set the Super Admin password for <strong>{fullName}</strong> (username:{' '}
                    <code className="font-mono font-bold">{username}</code>). Only the Super Admin
                    can create Class Admin accounts and manage school-wide settings.
                  </p>
                </div>
              )}

              {isSetupMode && (
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    Super Admin Full Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full h-10 px-3 text-sm border border-stone-300 rounded-xl text-[#2b2b2b] focus:outline-none focus:border-[#e64e24]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1.5">Username</label>
                <div className="relative">
                  <User className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    maxLength={50}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter username"
                    className="w-full h-10 pl-9 pr-3 text-sm border border-stone-300 rounded-xl text-[#2b2b2b] focus:outline-none focus:border-[#e64e24]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1.5">
                  {isSetupMode ? 'Create Super Admin Password' : 'Password'}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    autoComplete={isSetupMode ? 'new-password' : 'current-password'}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isSetupMode ? 'Minimum 6 characters' : 'Enter your password'}
                    className="w-full h-10 pl-9 pr-10 text-sm border border-stone-300 rounded-xl text-[#2b2b2b] focus:outline-none focus:border-[#e64e24]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-400 hover:text-stone-700 cursor-pointer"
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {isSetupMode && (
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1.5">
                    Confirm Super Admin Password
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPass ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      maxLength={128}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full h-10 pl-9 pr-3 text-sm border border-stone-300 rounded-xl text-[#2b2b2b] focus:outline-none focus:border-[#e64e24]"
                    />
                  </div>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 rounded-full bg-[#e64e24] text-white text-sm font-extrabold hover:bg-[#cf431b] transition-colors cursor-pointer disabled:opacity-60"
              >
                {submitting
                  ? isSetupMode
                    ? 'Activating Super Admin...'
                    : 'Signing in...'
                  : isSetupMode
                    ? 'Activate Super Admin & Enter Portal'
                    : 'Sign In'}
              </button>

              {!isSetupMode && (
                <p className="text-[11px] text-center text-stone-500 pt-1">
                  Class Admins receive their username &amp; password from the Super Admin.
                </p>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
