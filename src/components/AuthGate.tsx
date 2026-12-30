import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Eye,
  EyeOff,
  GraduationCap,
  IndianRupee,
  KeyRound,
  Lock,
  ShieldCheck,
  User,
} from 'lucide-react';
import { AuthUser, SCHOOL_EMBLEM_URL } from '../types/school';
import type { StudentAuthUser } from '../types/studentAuth';
import { loginStudentApi } from '../services/studentPortalApiClient';
import {
  AuthStatusResponse,
  fetchAuthStatus,
  loginToFeePortal,
  loginWithPassword,
  setupSuperAdmin,
} from '../services/apiClient';
import { WhatsAppActionLink } from './WhatsAppActionLink';

interface AuthGateProps {
  onAuthenticated: (user: AuthUser) => void;
  onStudentAuthenticated?: (payload: { token: string; student: StudentAuthUser }) => void;
  onBackToHome?: () => void;
  initialLoginMode?: 'school' | 'fee' | 'student';
}

export const AuthGate: React.FC<AuthGateProps> = ({
  onAuthenticated,
  onStudentAuthenticated,
  onBackToHome,
  initialLoginMode = 'school',
}) => {
  const [status, setStatus] = useState<AuthStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [loginMode, setLoginMode] = useState<'school' | 'fee' | 'student'>(initialLoginMode);
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('Shamshad Ansari');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emblemErr, setEmblemErr] = useState(false);

  useEffect(() => {
    setLoginMode(initialLoginMode);
  }, [initialLoginMode]);

  const loadAuthStatus = React.useCallback(() => {
    setLoadingStatus(true);
    setStatusError(null);
    return fetchAuthStatus()
      .then((res) => {
        setStatus(res);
        if (res.needsSuperAdminSetup && initialLoginMode === 'school') {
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
  }, [initialLoginMode]);

  useEffect(() => {
    loadAuthStatus();
  }, [loadAuthStatus]);

  const isStudentLoginEnabled = status?.studentLoginEnabled !== false;
  const isSetupMode = Boolean(status?.needsSuperAdminSetup) && loginMode === 'school';

  useEffect(() => {
    if (status && status.studentLoginEnabled === false && loginMode === 'student') {
      setLoginMode('school');
      setError(null);
      setPassword('');
    }
  }, [status, loginMode]);

  const handleSwitchMode = (nextMode: 'school' | 'fee' | 'student') => {
    setLoginMode(nextMode);
    setError(null);
    setPassword('');
    setConfirmPassword('');
    if (nextMode === 'school' && status?.needsSuperAdminSetup) {
      setUsername(status.defaultUsername || 'shamshad');
      setFullName(status.defaultName || 'Shamshad Ansari');
    } else {
      setUsername('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isSetupMode) {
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
      if (loginMode === 'student') {
        const res = await loginStudentApi({ username: username.trim(), password });
        onStudentAuthenticated?.(res);
      } else {
        const res =
          loginMode === 'fee'
            ? await loginToFeePortal({ username: username.trim(), password })
            : await loginWithPassword({ username: username.trim(), password });
        onAuthenticated(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid username or password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh sibaq-page-canvas flex flex-col items-center justify-center p-3 sm:p-6 pt-safe pb-safe">
      {onBackToHome && (
        <div className="w-full max-w-[460px] mb-3.5 sm:mb-4 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBackToHome}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-1.5 rounded-full bg-[#eef1f6] hover:bg-stone-200 text-xs font-bold text-[#0f1b33] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#0b245b]" />
            Back to School Home
          </button>
          <WhatsAppActionLink variant="inline" />
        </div>
      )}

      <div className="w-full max-w-[460px] rounded-[26px] sm:rounded-[30px] overflow-hidden shadow-xl border border-stone-200 bg-white">
        {/* Top Notched Header */}
        <div
          className={`relative px-4 sm:px-6 pt-12 pb-6 sm:pb-7 text-center text-white ${
            loginMode === 'fee'
              ? 'bg-gradient-to-br from-[#0f2042] via-[#0b245b] to-[#064e3b]'
              : loginMode === 'student'
                ? 'bg-gradient-to-br from-[#0b245b] via-[#173b82] to-[#1d4ed8]'
                : 'sibaq-hero-pattern'
          }`}
        >
          <div className="absolute top-0 left-1/2 -translate-x-1/2">
            <div className="sibaq-header-notch px-6 h-9 flex items-center justify-center font-display text-xs font-black tracking-tight whitespace-nowrap">
              {isSetupMode
                ? 'Admin Setup'
                : loginMode === 'fee'
                  ? 'Fee Dashboard Login'
                  : loginMode === 'student'
                    ? 'Student Login'
                    : 'Portal Login'}
            </div>
          </div>

          <div
            className={`w-20 h-20 mx-auto mb-3 rounded-full bg-white p-1 border-2 flex items-center justify-center overflow-hidden shadow-md ${
              loginMode === 'fee'
                ? 'border-emerald-400'
                : loginMode === 'student'
                  ? 'border-amber-300'
                  : 'border-[#e5a91f]'
            }`}
          >
            {!emblemErr ? (
              <img
                src={SCHOOL_EMBLEM_URL}
                alt="Gurukulam School Crest"
                referrerPolicy="no-referrer"
                onError={() => setEmblemErr(true)}
                className="w-full h-full object-contain rounded-full"
              />
            ) : (
              <BookOpen className="w-8 h-8 text-[#0b245b]" />
            )}
          </div>
          <h1 className="font-display text-xl font-black tracking-tight leading-snug">
            {status?.schoolName || 'Swami Vivekanand Gurukulam Residential School'}
          </h1>
          <p className="text-xs text-[#fff1b8] mt-1 font-semibold">
            {isSetupMode
              ? 'One-Time Super Admin Account Setup'
              : loginMode === 'fee'
                ? 'Dedicated Student-Wise Fee Control, Bills & Ledger Dashboard'
                : loginMode === 'student'
                  ? 'View My Results, Achievements, Attendance, Class Videos, Fees & Profile'
                  : 'President, Vice President, Director, Principal, Hostel & Staff Login'}
          </p>
        </div>

        <div className="p-6 sm:p-7 bg-[#eef1f6]/55">
          {loadingStatus ? (
            <div className="py-10 text-center text-sm text-stone-500">Connecting to portal...</div>
          ) : statusError ? (
            <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-sm text-red-700 text-center space-y-3">
              <div>{statusError}</div>
              <button
                type="button"
                onClick={loadAuthStatus}
                className="inline-flex items-center justify-center px-4 py-1.5 rounded-full bg-[#0b245b] text-white text-xs font-bold hover:bg-[#081b45] cursor-pointer"
              >
                Retry Connection
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Portal Mode Switcher: School Portal vs Fee Dashboard (vs Student when enabled by Super Admin) */}
              <div
                className={`grid gap-1 p-1 rounded-2xl bg-white border border-stone-200 shadow-2xs ${
                  isStudentLoginEnabled ? 'grid-cols-3' : 'grid-cols-2'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSwitchMode('school')}
                  className={`inline-flex items-center justify-center gap-1 min-h-[42px] px-2 rounded-xl text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    loginMode === 'school'
                      ? 'bg-[#0b245b] text-white shadow-xs'
                      : 'text-stone-600 hover:text-[#0f1b33]'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  School
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchMode('fee')}
                  className={`inline-flex items-center justify-center gap-1 min-h-[42px] px-2 rounded-xl text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    loginMode === 'fee'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-stone-600 hover:text-emerald-700'
                  }`}
                >
                  <IndianRupee className="w-3.5 h-3.5 shrink-0" />
                  Fees
                </button>
                {isStudentLoginEnabled && (
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('student')}
                    className={`inline-flex items-center justify-center gap-1 min-h-[42px] px-2 rounded-xl text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      loginMode === 'student'
                        ? 'bg-[#1d4ed8] text-white shadow-xs'
                        : 'text-stone-600 hover:text-[#1d4ed8]'
                    }`}
                  >
                    <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                    Student
                  </button>
                )}
              </div>

              {loginMode === 'student' && (
                <div className="p-3 rounded-2xl bg-blue-50/90 border border-blue-200 text-[11px] text-[#0b245b] leading-relaxed">
                  <strong className="font-bold">Student Login Hint:</strong> Username ={' '}
                  <span className="font-mono font-bold">apna naam</span> (e.g.{' '}
                  <code className="font-mono font-bold">rahulkumar</code>). Default password ={' '}
                  <span className="font-bold">naam ke pehle 4 letter + admission no ke pehle 2 digit</span>{' '}
                  (e.g. <code className="font-mono font-bold">rahu56</code>). Bhool gaye to apni Class Teacher se poochhein.
                </div>
              )}

              {isSetupMode && (
                <div className="p-3.5 rounded-2xl bg-[#fff8e6] border border-[#e5a91f] text-xs text-[#0f1b33] space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#0b245b]" />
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
                    className="w-full h-11 px-3.5 text-sm bg-white border border-stone-300 rounded-xl text-[#0f1b33] focus:outline-none focus:border-[#0b245b]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1.5">Username</label>
                <div className="relative">
                  <User className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    maxLength={50}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={
                      loginMode === 'student' ? 'Enter student name (e.g. rahulkumar)' : 'Enter username'
                    }
                    className="w-full h-11 pl-10 pr-3.5 text-sm bg-white border border-stone-300 rounded-xl text-[#0f1b33] focus:outline-none focus:border-[#0b245b]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1.5">
                  {isSetupMode ? 'Create Super Admin Password' : 'Password'}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    autoComplete={isSetupMode ? 'new-password' : 'current-password'}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isSetupMode ? 'Minimum 6 characters' : 'Enter your password'}
                    className="w-full h-11 pl-10 pr-10 text-sm bg-white border border-stone-300 rounded-xl text-[#0f1b33] focus:outline-none focus:border-[#0b245b]"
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
                    <KeyRound className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPass ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      maxLength={128}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full h-11 pl-10 pr-3.5 text-sm bg-white border border-stone-300 rounded-xl text-[#0f1b33] focus:outline-none focus:border-[#0b245b]"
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
                className={`w-full h-12 px-5 rounded-full text-white text-sm font-extrabold transition-colors cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-2.5 ${
                  loginMode === 'fee'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : loginMode === 'student'
                      ? 'bg-[#1d4ed8] hover:bg-[#1e40af]'
                      : 'bg-[#0b245b] hover:bg-[#081b45]'
                }`}
              >
                <span>
                  {submitting
                    ? isSetupMode
                      ? 'Activating Super Admin...'
                      : 'Signing in...'
                    : isSetupMode
                      ? 'Activate Super Admin & Enter Portal'
                      : loginMode === 'fee'
                        ? 'Enter Fee Control Dashboard'
                        : loginMode === 'student'
                          ? 'Enter My Student Dashboard'
                          : 'Sign In to Portal'}
                </span>
                {!submitting && (
                  <span className="w-6 h-6 rounded-full bg-[#e5a91f] text-[#0f1b33] flex items-center justify-center">
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                )}
              </button>
            </form>
          )}
        </div>
      </div>

      <div className="mt-4">
        <WhatsAppActionLink variant="inline" />
      </div>
    </div>
  );
};
