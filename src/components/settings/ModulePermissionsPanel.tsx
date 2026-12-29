import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  GraduationCap,
  IdCard,
  KeyRound,
  Loader2,
  Lock,
  MessageCircle,
  Power,
  RefreshCw,
  ShieldCheck,
  Trophy,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import {
  DEFAULT_MODULE_PERMISSIONS,
  MODULE_PERMISSION_LIST,
  type ModulePermissionKey,
  type StoredModulePermissions,
} from '../../types/modulePermissions';
import {
  fetchModulePermissionsApi,
  setStudentResultPublishApi,
  updateModulePermissionsApi,
} from '../../services/apiClient';

interface ModulePermissionsPanelProps {
  isSuperAdmin: boolean;
  initialState?: StoredModulePermissions | null;
  onPermissionsChanged?: (next: StoredModulePermissions) => void;
}

const ICON_MAP: Record<ModulePermissionKey, React.ComponentType<{ className?: string }>> = {
  roles: KeyRound,
  uploadPdf: Upload,
  idCards: IdCard,
  certificates: Award,
  rankHolders: Trophy,
  reports: BarChart3,
  approvals: UserCheck,
  grades: GraduationCap,
  results: FileText,
  onlineAdmission: ClipboardCheck,
  chat: MessageCircle,
  examination: CheckCircle2,
};

export const ModulePermissionsPanel: React.FC<ModulePermissionsPanelProps> = ({
  isSuperAdmin,
  initialState = null,
  onPermissionsChanged,
}) => {
  const [state, setState] = useState<StoredModulePermissions>(
    initialState || DEFAULT_MODULE_PERMISSIONS
  );
  const [loading, setLoading] = useState(!initialState);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const onChangedRef = useRef(onPermissionsChanged);
  useEffect(() => {
    onChangedRef.current = onPermissionsChanged;
  }, [onPermissionsChanged]);

  const notify = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4000);
  };

  const loadPermissions = useCallback(async () => {
    setLoading(true);
    try {
      const fresh = await fetchModulePermissionsApi();
      setState(fresh);
      onChangedRef.current?.(fresh);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Permissions load nahi ho payi.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPermissions();
  }, [loadPermissions]);

  const handleToggleModule = async (key: ModulePermissionKey, nextVal: boolean) => {
    if (!isSuperAdmin) {
      notify('err', 'Sirf Super Admin module permissions ON/OFF kar sakte hain.');
      return;
    }
    setBusyKey(key);
    try {
      const updated = await updateModulePermissionsApi({
        permissions: { [key]: nextVal },
      });
      setState(updated);
      onPermissionsChanged?.(updated);
      const label = MODULE_PERMISSION_LIST.find((m) => m.key === key)?.label || key;
      notify('ok', `${label} ab ${nextVal ? 'ON' : 'OFF'} ho gaya hai.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Permission update fail hua.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleResultPublish = async (nextVal: boolean) => {
    if (!isSuperAdmin) {
      notify('err', 'Sirf Super Admin ya authorized Teachers results publish kar sakte hain.');
      return;
    }
    setBusyKey('studentResultPublished');
    try {
      const res = await setStudentResultPublishApi(nextVal);
      const updated: StoredModulePermissions = {
        ...state,
        studentResultPublished: res.studentResultPublished,
        updatedBy: res.updatedBy,
        updatedAt: res.updatedAt,
      };
      setState(updated);
      onPermissionsChanged?.(updated);
      notify(
        'ok',
        nextVal
          ? 'Student Dashboard Results Publish button ON ho gaya! Ab uploaded results students ko dikhenge.'
          : 'Student Dashboard Results ab OFF (hidden) hain.'
      );
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Publish status update fail hua.');
    } finally {
      setBusyKey(null);
    }
  };

  const enabledCount = MODULE_PERMISSION_LIST.filter(
    (m) => Boolean(state.permissions[m.key])
  ).length;
  const studentCanSeeResults =
    Boolean(state.permissions.results) && Boolean(state.studentResultPublished);

  return (
    <div className="space-y-5">
      {/* Inline Status Banner */}
      {toast && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs sm:text-sm font-bold flex items-center justify-between gap-3 border ${
            toast.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-1 rounded-full hover:bg-black/5 cursor-pointer"
            aria-label="Close message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Prominent Student Result Publish Gate Card */}
      <div
        className={`rounded-[24px] p-5 border shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 ${
          studentCanSeeResults
            ? 'bg-emerald-50 border-emerald-300'
            : 'bg-amber-50 border-amber-300'
        }`}
      >
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
              studentCanSeeResults
                ? 'bg-emerald-600 text-white'
                : 'bg-amber-500 text-white'
            }`}
          >
            {studentCanSeeResults ? (
              <CheckCircle2 className="w-6 h-6" />
            ) : (
              <Lock className="w-6 h-6" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-base sm:text-lg font-black text-[#0b245b]">
                Student Result Publish Button
              </h3>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                  studentCanSeeResults
                    ? 'bg-emerald-600 text-white'
                    : 'bg-amber-600 text-white'
                }`}
              >
                {studentCanSeeResults ? 'LIVE ON PORTAL' : 'HIDDEN FROM STUDENTS'}
              </span>
            </div>
            <p className="text-xs text-slate-700 mt-1 max-w-2xl leading-relaxed">
              Student Dashboard me result <strong>tabhi dikhega</strong> jab Super Admin ya Teacher
              result upload karega <strong>AUR</strong> ye button <strong>ON</strong> karega.
              {!state.permissions.results && (
                <span className="block text-rose-700 font-bold mt-1">
                  Note: Niche &ldquo;Result&rdquo; module abhi OFF hai — student ko result dikhane ke
                  liye dono ON rakhein.
                </span>
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={!isSuperAdmin || busyKey === 'studentResultPublished' || loading}
          onClick={() => void handleToggleResultPublish(!state.studentResultPublished)}
          className={`inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full text-xs sm:text-sm font-extrabold transition-colors cursor-pointer disabled:opacity-60 shrink-0 shadow-xs ${
            state.studentResultPublished
              ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
              : 'bg-[#0b245b] hover:bg-[#103075] text-[#fff1b8]'
          }`}
        >
          {busyKey === 'studentResultPublished' ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Power className="w-4 h-4" />
          )}
          {state.studentResultPublished ? 'Result Publish: ON' : 'Result Publish: OFF'}
        </button>
      </div>

      {/* Header Row for 12 Module Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div>
          <h3 className="font-display text-base font-black text-[#0b245b] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#e5a91f]" />
            Portal Module Permissions ({enabledCount}/{MODULE_PERMISSION_LIST.length} ON)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Har module ko ek click me ON ya OFF karein. Changes Turant Supabase me save hote hain.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadPermissions()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white border border-slate-200 hover:border-[#0b245b]/40 text-xs font-bold text-[#0b245b] cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* 12 Module ON/OFF Grid */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-[24px] py-16 text-center text-xs font-bold text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0b245b]" />
          Loading module permissions...
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {MODULE_PERMISSION_LIST.map((mod) => {
            const Icon = ICON_MAP[mod.key];
            const isOn = Boolean(state.permissions[mod.key]);
            const isBusy = busyKey === mod.key;

            return (
              <div
                key={mod.key}
                className={`rounded-2xl p-4 border transition-all flex items-start justify-between gap-3 bg-white shadow-2xs ${
                  isOn ? 'border-emerald-200' : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      isOn
                        ? 'bg-[#0b245b] text-[#e5a91f]'
                        : 'bg-slate-200 text-slate-500'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-[#0b245b] truncate">
                      {mod.label}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      {mod.description}
                    </p>
                    <div className="mt-2">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                          isOn
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {isOn ? 'ON · Active' : 'OFF · Disabled'}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={isOn}
                  aria-label={`Toggle ${mod.label}`}
                  disabled={!isSuperAdmin || isBusy}
                  onClick={() => void handleToggleModule(mod.key, !isOn)}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                    isOn ? 'bg-emerald-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                      isOn ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {state.updatedAt && (
        <p className="text-[11px] text-slate-500 px-1">
          Last updated: {state.updatedAt}
          {state.updatedBy ? ` by ${state.updatedBy}` : ''}
        </p>
      )}
    </div>
  );
};
