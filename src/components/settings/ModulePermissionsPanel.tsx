import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  GraduationCap,
  IdCard,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  MessageCircle,
  Plus,
  Power,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Trophy,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import {
  DEFAULT_MODULE_PERMISSIONS,
  EXTRA_PORTAL_MODULE_CATALOG,
  MODULE_PERMISSION_LIST,
  type CustomModulePermission,
  type ModulePermissionKey,
  type StoredModulePermissions,
} from '../../types/modulePermissions';
import {
  addModulePermissionApi,
  fetchModulePermissionsApi,
  removeModulePermissionApi,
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
  studentLogin: GraduationCap,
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

  // Add Permission form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [addMode, setAddMode] = useState<'portal' | 'custom'>('portal');
  const [selectedCatalogTab, setSelectedCatalogTab] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newNavTabId, setNewNavTabId] = useState('');
  const [newEnabled, setNewEnabled] = useState(true);
  const [adding, setAdding] = useState(false);
  const [confirmRemoveKey, setConfirmRemoveKey] = useState<string | null>(null);

  const onChangedRef = useRef(onPermissionsChanged);
  useEffect(() => {
    onChangedRef.current = onPermissionsChanged;
  }, [onPermissionsChanged]);

  const notify = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4500);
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

  const customModules: CustomModulePermission[] = state.customModules || [];

  const availableCatalog = useMemo(() => {
    const usedTabs = new Set<string>([
      ...MODULE_PERMISSION_LIST.map((m) => m.navTabId || '').filter(Boolean),
      ...customModules.map((m) => m.navTabId || '').filter(Boolean),
    ]);
    return EXTRA_PORTAL_MODULE_CATALOG.filter((item) => !usedTabs.has(item.navTabId));
  }, [customModules]);

  useEffect(() => {
    if (!selectedCatalogTab && availableCatalog.length > 0) {
      setSelectedCatalogTab(availableCatalog[0].navTabId);
    } else if (
      selectedCatalogTab &&
      !availableCatalog.some((c) => c.navTabId === selectedCatalogTab)
    ) {
      setSelectedCatalogTab(availableCatalog[0]?.navTabId || '');
    }
  }, [availableCatalog, selectedCatalogTab]);

  const allModules: Array<{
    key: string;
    label: string;
    description: string;
    navTabId?: string;
    isCustom: boolean;
  }> = useMemo(
    () => [
      ...MODULE_PERMISSION_LIST.map((m) => ({ ...m, isCustom: false })),
      ...customModules.map((m) => ({ ...m, isCustom: true })),
    ],
    [customModules]
  );

  const handleToggleModule = async (key: string, label: string, nextVal: boolean) => {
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
      onChangedRef.current?.(updated);
      notify('ok', `${label} ab ${nextVal ? 'ON' : 'OFF'} ho gaya hai.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Permission update fail hua.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddPermission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) {
      notify('err', 'Sirf Super Admin nayi permission add kar sakte hain.');
      return;
    }

    let label = '';
    let description = '';
    let navTabId = '';

    if (addMode === 'portal') {
      const picked = availableCatalog.find((c) => c.navTabId === selectedCatalogTab);
      if (!picked) {
        notify('err', 'Pehle koi portal module select karein.');
        return;
      }
      label = picked.label;
      description = picked.description;
      navTabId = picked.navTabId;
    } else {
      label = newLabel.trim();
      description = newDescription.trim();
      navTabId = newNavTabId.trim();
      if (label.length < 2) {
        notify('err', 'Permission ka naam kam se kam 2 characters ka likhein.');
        return;
      }
    }

    setAdding(true);
    try {
      const updated = await addModulePermissionApi({
        label,
        description: description || undefined,
        navTabId: navTabId || undefined,
        enabled: newEnabled,
      });
      setState(updated);
      onChangedRef.current?.(updated);
      setNewLabel('');
      setNewDescription('');
      setNewNavTabId('');
      setNewEnabled(true);
      setShowAddForm(false);
      notify('ok', `"${label}" Permission list me add ho gaya (${newEnabled ? 'ON' : 'OFF'}).`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Permission add nahi ho payi.');
    } finally {
      setAdding(false);
    }
  };

  const handleRemoveCustom = async (key: string, label: string) => {
    if (!isSuperAdmin) return;
    setBusyKey(key);
    try {
      const updated = await removeModulePermissionApi(key);
      setState(updated);
      onChangedRef.current?.(updated);
      setConfirmRemoveKey(null);
      notify('ok', `"${label}" Permission list se hata diya gaya.`);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Permission remove nahi ho payi.');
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
      onChangedRef.current?.(updated);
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

  const enabledCount = allModules.filter((m) => Boolean(state.permissions[m.key])).length;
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

      {/* Header Row for Module Controls + Add Button */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div>
          <h3 className="font-display text-base font-black text-[#0b245b] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#e5a91f]" />
            Portal Module Permissions ({enabledCount}/{allModules.length} ON)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Har module ko ON/OFF karein ya <strong>Add Permission</strong> se yahin se naya module add karein.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b] text-xs font-extrabold cursor-pointer shadow-xs"
            >
              {showAddForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              {showAddForm ? 'Close' : 'Add Permission'}
            </button>
          )}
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
      </div>

      {/* Inline Add Module / Permission Form */}
      {isSuperAdmin && showAddForm && (
        <form
          onSubmit={handleAddPermission}
          className="rounded-3xl bg-white border-2 border-[#e5a91f]/70 p-5 space-y-4 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="font-display text-sm sm:text-base font-black text-[#0b245b]">
                Naya Module / Permission Add Karein
              </h4>
              <p className="text-[11px] text-slate-500">
                Yahan se add kiya gaya module turant isi Permission panel me ON/OFF control ke saath aa jayega.
              </p>
            </div>
            <div className="inline-flex rounded-full bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setAddMode('portal')}
                className={`px-3 py-1.5 rounded-full text-[11px] font-extrabold cursor-pointer transition-colors ${
                  addMode === 'portal'
                    ? 'bg-[#0b245b] text-white'
                    : 'text-slate-600 hover:text-[#0b245b]'
                }`}
              >
                Portal Module
              </button>
              <button
                type="button"
                onClick={() => setAddMode('custom')}
                className={`px-3 py-1.5 rounded-full text-[11px] font-extrabold cursor-pointer transition-colors ${
                  addMode === 'custom'
                    ? 'bg-[#0b245b] text-white'
                    : 'text-slate-600 hover:text-[#0b245b]'
                }`}
              >
                Custom Name
              </button>
            </div>
          </div>

          {addMode === 'portal' ? (
            availableCatalog.length === 0 ? (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800">
                Saare built-in portal modules pehle se add ho chuke hain. Naya naam banane ke liye &ldquo;Custom Name&rdquo; tab chunein.
              </div>
            ) : (
              <div className="space-y-2">
                <label className="block text-[11px] font-bold text-slate-700">
                  Portal Section Select Karein *
                </label>
                <select
                  value={selectedCatalogTab}
                  onChange={(e) => setSelectedCatalogTab(e.target.value)}
                  className="w-full h-10 px-3 text-xs font-bold text-[#0b245b] bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-[#0b245b]"
                >
                  {availableCatalog.map((item) => (
                    <option key={item.navTabId} value={item.navTabId}>
                      {item.label} — {item.description}
                    </option>
                  ))}
                </select>
              </div>
            )
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Permission Naam *
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="e.g. Library / Transport"
                  className="w-full h-10 px-3 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-[#0b245b]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Short Description
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Is permission ka short detail..."
                  className="w-full h-10 px-3 text-xs border border-slate-300 rounded-xl focus:outline-none focus:border-[#0b245b]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Link Portal Tab (Optional)
                </label>
                <select
                  value={newNavTabId}
                  onChange={(e) => setNewNavTabId(e.target.value)}
                  className="w-full h-10 px-3 text-xs font-semibold text-[#0b245b] bg-white border border-slate-300 rounded-xl focus:outline-none focus:border-[#0b245b]"
                >
                  <option value="">None (Standalone Toggle)</option>
                  {availableCatalog.map((item) => (
                    <option key={item.navTabId} value={item.navTabId}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-[#0b245b] cursor-pointer">
              <input
                type="checkbox"
                checked={newEnabled}
                onChange={(e) => setNewEnabled(e.target.checked)}
                className="w-4 h-4 accent-emerald-600 cursor-pointer"
              />
              Add hote hi ON (Active) rakhein
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-4 py-2 rounded-full bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={adding || (addMode === 'portal' && availableCatalog.length === 0)}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                {adding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5 text-[#e5a91f]" />}
                {adding ? 'Adding...' : 'Save & Add Permission'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Built-in + Added Module ON/OFF Grid */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-[24px] py-16 text-center text-xs font-bold text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#0b245b]" />
          Loading module permissions...
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {allModules.map((mod) => {
            const Icon =
              mod.key in ICON_MAP ? ICON_MAP[mod.key as ModulePermissionKey] : Layers;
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
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                          isOn
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {isOn ? 'ON · Active' : 'OFF · Hidden'}
                      </span>
                      {mod.isCustom && isSuperAdmin && (
                        confirmRemoveKey === mod.key ? (
                          <span className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRemoveCustom(mod.key, mod.label)}
                              className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Remove?
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveKey(null)}
                              className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveKey(mod.key)}
                            title="Remove added permission"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 hover:bg-rose-100 text-slate-600 hover:text-rose-700 text-[10px] font-bold cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            Remove
                          </button>
                        )
                      )}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={isOn}
                  aria-label={`Toggle ${mod.label}`}
                  disabled={!isSuperAdmin || isBusy}
                  onClick={() => void handleToggleModule(mod.key, mod.label, !isOn)}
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
