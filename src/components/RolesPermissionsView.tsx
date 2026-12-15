import React, { useMemo, useState } from 'react';
import { Check, Loader2, Lock, Plus, Save, ShieldCheck, Trash2, UserCog, X } from 'lucide-react';
import type {
  DepartmentScope,
  PermissionKey,
  RoleCategory,
  RoleDefinition,
  StaffAccountRecord,
} from '../types/erp';
import {
  ALL_PERMISSIONS,
  isSuperDesignation,
  PRESET_ROLE_DEFINITIONS,
} from '../types/erp';
import {
  deleteCustomRoleApi,
  saveRoleDefinitionApi,
  updateStaffAccountApi,
} from '../services/erpApiClient';

interface RolesPermissionsViewProps {
  roles: RoleDefinition[];
  staffAccounts: StaffAccountRecord[];
  onRefreshData: () => Promise<void>;
}

export const RolesPermissionsView: React.FC<RolesPermissionsViewProps> = ({
  roles,
  staffAccounts,
  onRefreshData,
}) => {
  const effectiveRoles = roles.length > 0 ? roles : PRESET_ROLE_DEFINITIONS;
  const [tab, setTab] = useState<'roles' | 'individual'>('roles');
  const [selectedRoleId, setSelectedRoleId] = useState<string>(effectiveRoles[0]?.id || 'role_director');
  const [draftPerms, setDraftPerms] = useState<PermissionKey[] | null>(null);
  const [draftDept, setDraftDept] = useState<DepartmentScope | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Create custom role modal
  const [showNewRole, setShowNewRole] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleCategory, setNewRoleCategory] = useState<RoleCategory>('Custom');
  const [newRoleDept, setNewRoleDept] = useState<DepartmentScope>('School Management');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [newRolePerms, setNewRolePerms] = useState<PermissionKey[]>(['view']);

  // Individual staff override
  const [selectedStaffId, setSelectedStaffId] = useState<string>(staffAccounts[0]?.id || '');
  const [staffOverrideEnabled, setStaffOverrideEnabled] = useState<boolean>(false);
  const [staffDraftPerms, setStaffDraftPerms] = useState<PermissionKey[]>(['view']);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 4000);
  };

  const selectedRole = useMemo(
    () => effectiveRoles.find((r) => r.id === selectedRoleId) || effectiveRoles[0],
    [effectiveRoles, selectedRoleId]
  );

  const activePerms = draftPerms ?? selectedRole?.permissions ?? ['view'];
  const activeDept = draftDept ?? selectedRole?.department ?? 'School Management';
  const isLockedSuper = Boolean(selectedRole?.isSuperRole || isSuperDesignation(selectedRole?.name));

  const selectRole = (role: RoleDefinition) => {
    setSelectedRoleId(role.id);
    setDraftPerms(null);
    setDraftDept(null);
  };

  const togglePermission = (key: PermissionKey) => {
    if (isLockedSuper) return;
    const base = draftPerms ?? selectedRole?.permissions ?? ['view'];
    const next = base.includes(key) ? base.filter((p) => p !== key) : [...base, key];
    setDraftPerms(next);
  };

  const handleSaveRole = async () => {
    if (!selectedRole) return;
    setSaving(true);
    try {
      await saveRoleDefinitionApi({
        id: selectedRole.id,
        name: selectedRole.name,
        category: selectedRole.category,
        department: activeDept,
        isSystem: selectedRole.isSystem,
        permissions: activePerms,
        description: selectedRole.description,
      });
      setDraftPerms(null);
      setDraftDept(null);
      showToast(`Saved permissions for ${selectedRole.name}.`);
      await onRefreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save role permissions.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCustomRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) return;
    setSaving(true);
    try {
      const res = await saveRoleDefinitionApi({
        name: newRoleName.trim(),
        category: newRoleCategory,
        department: newRoleDept,
        isSystem: false,
        permissions: newRolePerms,
        description: newRoleDesc.trim(),
      });
      setShowNewRole(false);
      setNewRoleName('');
      setNewRoleDesc('');
      setNewRolePerms(['view']);
      setSelectedRoleId(res.role.id);
      setDraftPerms(null);
      setDraftDept(null);
      showToast(`Created custom designation "${res.role.name}".`);
      await onRefreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create role.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCustomRole = async (role: RoleDefinition) => {
    if (role.isSystem) return;
    setSaving(true);
    try {
      await deleteCustomRoleApi(role.id);
      setSelectedRoleId(effectiveRoles[0]?.id || 'role_director');
      showToast(`Deleted custom role "${role.name}".`);
      await onRefreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete role.');
    } finally {
      setSaving(false);
    }
  };

  const selectedStaff = useMemo(
    () => staffAccounts.find((s) => s.id === selectedStaffId) || staffAccounts[0] || null,
    [staffAccounts, selectedStaffId]
  );

  const selectStaffForOverride = (s: StaffAccountRecord) => {
    setSelectedStaffId(s.id);
    setStaffOverrideEnabled(s.useCustomPermissions);
    const roleDef = effectiveRoles.find((r) => r.name === s.designation);
    setStaffDraftPerms(
      s.useCustomPermissions && s.customPermissions.length > 0
        ? [...s.customPermissions]
        : [...(roleDef?.permissions || ['view'])]
    );
  };

  const handleSaveStaffOverride = async () => {
    if (!selectedStaff) return;
    setSaving(true);
    try {
      await updateStaffAccountApi(selectedStaff.id, {
        useCustomPermissions: staffOverrideEnabled,
        customPermissions: staffDraftPerms,
      });
      showToast(`Updated individual permissions for ${selectedStaff.fullName}.`);
      await onRefreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save staff permissions.');
    } finally {
      setSaving(false);
    }
  };

  const groupedPermissions = useMemo(() => {
    const map = new Map<string, typeof ALL_PERMISSIONS>();
    for (const p of ALL_PERMISSIONS) {
      const list = map.get(p.group) || [];
      list.push(p);
      map.set(p.group, list);
    }
    return Array.from(map.entries());
  }, []);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#0b245b]">
            Roles & Permissions Governance
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Control exact School and Hostel permissions for every designation or customize individual
            access for Vice Principal, School Admin, Hostel Admin, and staff. Enforced on both UI and backend.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNewRole(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-sm font-bold cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 text-[#e5a91f]" />
          Create Custom Role
        </button>
      </div>

      {toast && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm font-medium text-emerald-800 flex items-center justify-between">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setTab('roles')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'roles' ? 'bg-white text-[#0b245b] shadow-2xs' : 'text-slate-600'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Designation Defaults ({effectiveRoles.length})
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('individual');
            if (staffAccounts[0] && !selectedStaffId) {
              selectStaffForOverride(staffAccounts[0]);
            }
          }}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'individual' ? 'bg-white text-[#0b245b] shadow-2xs' : 'text-slate-600'
          }`}
        >
          <UserCog className="w-3.5 h-3.5" />
          Individual Staff Overrides ({staffAccounts.length})
        </button>
      </div>

      {tab === 'roles' && selectedRole && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Role Selector */}
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 text-xs font-bold text-slate-600">
              Select Designation
            </div>
            <div className="max-h-[600px] overflow-y-auto divide-y divide-slate-100">
              {effectiveRoles.map((role) => {
                const isSelected = role.id === selectedRole.id;
                return (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => selectRole(role)}
                    className={`w-full text-left px-4 py-3 transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      isSelected ? 'bg-[#0b245b] text-white' : 'hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{role.name}</div>
                      <div
                        className={`text-[11px] truncate ${
                          isSelected ? 'text-blue-200' : 'text-slate-500'
                        }`}
                      >
                        {role.department} · {role.permissions.length} perms
                      </div>
                    </div>
                    {role.isSuperRole && (
                      <Lock
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isSelected ? 'text-[#e5a91f]' : 'text-slate-400'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Permission Controls */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-200">
              <div>
                <h3 className="font-display text-lg font-bold text-[#0b245b]">
                  {selectedRole.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedRole.description || `${selectedRole.category} role`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!selectedRole.isSystem && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteCustomRole(selectedRole)}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Role
                  </button>
                )}
                {!isLockedSuper && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveRole()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {saving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    Save Permissions
                  </button>
                )}
              </div>
            </div>

            {isLockedSuper ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
                <strong>{selectedRole.name}</strong> has permanent Super Admin access to both{' '}
                <strong>School Management</strong> and <strong>Hostel Management</strong>, including
                all permissions and approvals.
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <label className="text-xs font-bold text-slate-700">Department Scope:</label>
                <select
                  value={activeDept}
                  onChange={(e) => setDraftDept(e.target.value as DepartmentScope)}
                  className="h-9 px-3 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
                >
                  <option value="School Management">School Management</option>
                  <option value="Hostel Management">Hostel Management</option>
                  <option value="Both (School & Hostel)">Both (School & Hostel)</option>
                </select>
              </div>
            )}

            <div className="space-y-5">
              {groupedPermissions.map(([groupName, perms]) => (
                <div key={groupName} className="space-y-2">
                  <div className="text-xs font-bold text-slate-500">{groupName} Permissions</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {perms.map((p) => {
                      const enabled = isLockedSuper || activePerms.includes(p.key);
                      return (
                        <button
                          key={p.key}
                          type="button"
                          disabled={isLockedSuper}
                          onClick={() => togglePermission(p.key)}
                          className={`text-left p-3 rounded-xl border transition-colors flex items-start justify-between gap-3 ${
                            enabled
                              ? 'border-[#0b245b]/35 bg-blue-50/40'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          } ${isLockedSuper ? 'opacity-80 cursor-default' : 'cursor-pointer'}`}
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900">{p.label}</div>
                            <div className="text-xs text-slate-500 mt-0.5">{p.description}</div>
                          </div>
                          <span
                            className={`w-5 h-5 rounded flex items-center justify-center shrink-0 mt-0.5 ${
                              enabled ? 'bg-[#0b245b] text-white' : 'border border-slate-300 bg-white'
                            }`}
                          >
                            {enabled && <Check className="w-3.5 h-3.5" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'individual' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
          {staffAccounts.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              Create staff accounts first in <strong>Staff & User Management</strong> to customize
              individual permissions for Vice Principal, School Admin, Hostel Admin, or teachers.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-4 border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
                {staffAccounts.map((s) => {
                  const activeItem = selectedStaff?.id === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => selectStaffForOverride(s)}
                      className={`w-full text-left px-3.5 py-3 cursor-pointer ${
                        activeItem ? 'bg-[#0b245b] text-white' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-sm font-semibold">{s.fullName}</div>
                      <div
                        className={`text-xs ${activeItem ? 'text-blue-200' : 'text-slate-500'}`}
                      >
                        {s.designation} · {s.useCustomPermissions ? 'Custom' : 'Role Default'}
                      </div>
                    </button>
                  );
                })}
              </div>

              {selectedStaff && (
                <div className="lg:col-span-8 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                    <div>
                      <div className="font-display text-lg font-bold text-[#0b245b]">
                        {selectedStaff.fullName}
                      </div>
                      <div className="text-xs text-slate-500">
                        {selectedStaff.designation} · {selectedStaff.department} · @
                        {selectedStaff.username || 'no-login'}
                      </div>
                    </div>
                    {!isSuperDesignation(selectedStaff.designation) && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleSaveStaffOverride()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        Save Individual Access
                      </button>
                    )}
                  </div>

                  {isSuperDesignation(selectedStaff.designation) ? (
                    <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">
                      Director and Principal accounts automatically retain complete access across all
                      School and Hostel modules.
                    </div>
                  ) : (
                    <>
                      <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={staffOverrideEnabled}
                          onChange={(e) => setStaffOverrideEnabled(e.target.checked)}
                          className="w-4 h-4 accent-[#0b245b]"
                        />
                        Use custom individual permissions (instead of {selectedStaff.designation}{' '}
                        defaults)
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {ALL_PERMISSIONS.map((p) => {
                          const checked = staffDraftPerms.includes(p.key);
                          return (
                            <label
                              key={p.key}
                              className={`flex items-center justify-between gap-2 p-3 rounded-xl border text-sm ${
                                staffOverrideEnabled
                                  ? 'cursor-pointer hover:bg-slate-50 border-slate-200'
                                  : 'opacity-55 cursor-not-allowed border-slate-100'
                              }`}
                            >
                              <div>
                                <div className="font-semibold text-slate-800">{p.label}</div>
                                <div className="text-xs text-slate-500">{p.description}</div>
                              </div>
                              <input
                                type="checkbox"
                                disabled={!staffOverrideEnabled}
                                checked={checked}
                                onChange={() =>
                                  setStaffDraftPerms((prev) =>
                                    prev.includes(p.key)
                                      ? prev.filter((x) => x !== p.key)
                                      : [...prev, p.key]
                                  )
                                }
                                className="w-4 h-4 accent-[#0b245b]"
                              />
                            </label>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* CREATE CUSTOM ROLE MODAL */}
      {showNewRole && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleCreateCustomRole}
            className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#0b245b]">
                Create Custom Designation / Role
              </h3>
              <button
                type="button"
                onClick={() => setShowNewRole(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Designation Name *
                </label>
                <input
                  type="text"
                  required
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  placeholder="e.g. Mess Manager, Exam Coordinator"
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Department</label>
                <select
                  value={newRoleDept}
                  onChange={(e) => setNewRoleDept(e.target.value as DepartmentScope)}
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="School Management">School Management</option>
                  <option value="Hostel Management">Hostel Management</option>
                  <option value="Both (School & Hostel)">Both (School & Hostel)</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                <select
                  value={newRoleCategory}
                  onChange={(e) => setNewRoleCategory(e.target.value as RoleCategory)}
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Management & Administration">Management & Administration</option>
                  <option value="Teaching Staff">Teaching Staff</option>
                  <option value="Other Staff">Other Staff</option>
                  <option value="Custom">Custom</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
                <input
                  type="text"
                  value={newRoleDesc}
                  onChange={(e) => setNewRoleDesc(e.target.value)}
                  placeholder="Brief role scope"
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-700 mb-2">Default Permissions</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto">
                {ALL_PERMISSIONS.map((p) => (
                  <label
                    key={p.key}
                    className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={newRolePerms.includes(p.key)}
                      onChange={() =>
                        setNewRolePerms((prev) =>
                          prev.includes(p.key) ? prev.filter((x) => x !== p.key) : [...prev, p.key]
                        )
                      }
                      className="accent-[#0b245b]"
                    />
                    <span>{p.label}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowNewRole(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
              >
                Create Role
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
