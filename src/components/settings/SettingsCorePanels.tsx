import React, { useEffect, useState } from 'react';
import { ExternalLink, Plus, RefreshCw, Send, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import {
  CustomFormFieldItem,
  FeeHeadItem,
  PORTAL_SETTINGS_MODULES,
  PortalSettingsConfig,
  RolePermissionMatrixRow,
  SENSITIVE_SETTINGS_MODULES,
  SettingsModuleKey,
  TransportRouteItem,
} from '../../types/portalSettings';
import {
  AttendanceTimeSlot,
  DEFAULT_ATTENDANCE_WINDOWS,
  formatTime12h,
  NavTab,
  sanitizeAttendanceWindows,
  SCHOOL_EMBLEM_URL,
} from '../../types/school';
import {
  fetchAutoSmsOverviewApi,
  runAutoMonthlySmsApi,
  sendTestSmsApi,
  type AutoSmsOverviewResponse,
} from '../../services/erpApiClient';
import {
  SelectInputField,
  SettingsCard,
  TextareaInputField,
  TextInputField,
  ToggleSwitch,
} from './SettingsPrimitives';

interface CorePanelsProps {
  moduleKey: SettingsModuleKey;
  draft: PortalSettingsConfig;
  canEdit: boolean;
  isSuperAdmin: boolean;
  onPatchSection: <K extends SettingsModuleKey>(
    key: K,
    patch: Partial<PortalSettingsConfig[K]>
  ) => void;
  onNavigate?: (tab: NavTab) => void;
}

const WEEK_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const SettingsCorePanels: React.FC<CorePanelsProps> = ({
  moduleKey,
  draft,
  canEdit,
  isSuperAdmin,
  onPatchSection,
  onNavigate,
}) => {
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldTarget, setNewFieldTarget] = useState<'Student' | 'Staff' | 'Both'>('Student');
  const [newFieldType, setNewFieldType] = useState<'Text' | 'Dropdown' | 'Date' | 'Number'>('Text');
  const [newFieldRequired, setNewFieldRequired] = useState(false);

  const [newFeeHeadName, setNewFeeHeadName] = useState('');
  const [newFeeHeadFreq, setNewFeeHeadFreq] = useState<FeeHeadItem['frequency']>('Monthly');

  const [newExamCategory, setNewExamCategory] = useState('');

  const [newRouteName, setNewRouteName] = useState('');
  const [newVehicleNo, setNewVehicleNo] = useState('');
  const [newDriverName, setNewDriverName] = useState('');
  const [newDriverPhone, setNewDriverPhone] = useState('');
  const [newStops, setNewStops] = useState('');
  const [newRouteFee, setNewRouteFee] = useState('600');

  const [smsOverview, setSmsOverview] = useState<AutoSmsOverviewResponse | null>(null);
  const [smsStatusMsg, setSmsStatusMsg] = useState<string | null>(null);
  const [smsBusy, setSmsBusy] = useState(false);
  const [testSmsPhone, setTestSmsPhone] = useState('');

  useEffect(() => {
    if (moduleKey !== 'notification') return;
    let active = true;
    fetchAutoSmsOverviewApi()
      .then((res) => {
        if (active) setSmsOverview(res);
      })
      .catch(() => {
        // Ignore silent status fetch error in settings
      });
    return () => {
      active = false;
    };
  }, [moduleKey]);

  const dis = !canEdit;

  // 1. GENERAL SETTINGS
  if (moduleKey === 'general') {
    const g = draft.general;
    return (
      <div className="space-y-5">
        <SettingsCard
          title="School Profile & Official Identity"
          description="Synced automatically to fee receipts, ID cards, report cards, and portal headers."
          badge="Synced with Live School Profile"
        >
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-4 rounded-2xl bg-[#eef1f6]/80 border border-slate-200/80">
            <div className="w-16 h-16 rounded-full bg-white border-2 border-[#e5a91f] p-1 flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
              <img
                src={SCHOOL_EMBLEM_URL}
                alt="School Logo"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain rounded-full"
              />
            </div>
            <div className="min-w-0">
              <div className="font-display text-base font-black text-[#0b245b] truncate">
                {g.schoolName}
              </div>
              <div className="text-xs text-slate-600 font-semibold mt-0.5">
                {g.boardType} · Affiliation No. {g.affiliationNo || '—'} · {g.motto}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 truncate">{g.address}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <TextInputField
              label="Official School Name *"
              value={g.schoolName}
              disabled={dis}
              onChange={(v) => onPatchSection('general', { schoolName: v })}
            />
            <TextInputField
              label="Short Brand Name *"
              value={g.shortName}
              disabled={dis}
              onChange={(v) => onPatchSection('general', { shortName: v })}
            />
            <TextInputField
              label="School Motto"
              value={g.motto}
              disabled={dis}
              onChange={(v) => onPatchSection('general', { motto: v })}
            />
            <TextInputField
              label="Affiliation / Registration Number"
              value={g.affiliationNo}
              disabled={dis}
              onChange={(v) => onPatchSection('general', { affiliationNo: v })}
            />
            <SelectInputField
              label="Board / School Pattern"
              value={g.boardType}
              disabled={dis}
              options={[
                { value: 'Residential Gurukul', label: 'Residential Gurukul' },
                { value: 'CBSE', label: 'CBSE' },
                { value: 'ICSE', label: 'ICSE' },
                { value: 'State Board (JAC)', label: 'State Board (JAC)' },
              ]}
              onChange={(v) =>
                onPatchSection('general', {
                  boardType: v as PortalSettingsConfig['general']['boardType'],
                })
              }
            />
            <TextInputField
              label="Principal Name"
              value={g.principalName}
              disabled={dis}
              onChange={(v) => onPatchSection('general', { principalName: v })}
            />
            <TextInputField
              label="Office Contact Phone"
              value={g.phone}
              disabled={dis}
              onChange={(v) => onPatchSection('general', { phone: v })}
            />
            <TextInputField
              label="Official Email"
              type="email"
              value={g.email}
              disabled={dis}
              onChange={(v) => onPatchSection('general', { email: v })}
            />
            <TextInputField
              label="School Website URL"
              type="url"
              value={g.website}
              disabled={dis}
              onChange={(v) => onPatchSection('general', { website: v })}
            />
            <TextInputField
              label="Principal Digital Signature Label"
              value={g.principalSignatureLabel}
              disabled={dis}
              onChange={(v) => onPatchSection('general', { principalSignatureLabel: v })}
            />
          </div>

          <TextareaInputField
            label="Full Campus Address"
            rows={2}
            value={g.address}
            disabled={dis}
            onChange={(v) => onPatchSection('general', { address: v })}
          />
        </SettingsCard>

        <SettingsCard
          title="Document Branding & Watermark Controls"
          description="Control how school branding appears on receipts, marksheets, and official PDFs."
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <ToggleSwitch
              label="Show School Watermark on Documents"
              description="Adds subtle official emblem watermark on printed PDFs & certificates"
              checked={g.showWatermarkOnDocs}
              disabled={dis}
              onChange={(v) => onPatchSection('general', { showWatermarkOnDocs: v })}
            />
            <ToggleSwitch
              label="Auto-Sync Branding to Receipts & ID Cards"
              description="Keep school name, motto, and contact details unified across modules"
              checked={g.syncBrandingToDocuments}
              disabled={dis}
              onChange={(v) => onPatchSection('general', { syncBrandingToDocuments: v })}
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <TextInputField
              label="Header Banner Tagline"
              value={g.headerBannerNote}
              disabled={dis}
              onChange={(v) => onPatchSection('general', { headerBannerNote: v })}
            />
            <TextInputField
              label="Footer Receipt / Document Note"
              value={g.footerReceiptNote}
              disabled={dis}
              onChange={(v) => onPatchSection('general', { footerReceiptNote: v })}
            />
          </div>
        </SettingsCard>
      </div>
    );
  }

  // 2. ACADEMIC SETTINGS
  if (moduleKey === 'academic') {
    const a = draft.academic;
    const sampleAdmNo = `${a.admissionPrefix}${String(a.admissionNextNumber).padStart(
      Math.max(1, Math.min(6, a.admissionNumberDigits)),
      '0'
    )}`;

    const handleAddCustomField = () => {
      const label = newFieldLabel.trim();
      if (!label) return;
      const next: CustomFormFieldItem = {
        id: `cf_${Date.now().toString(36)}`,
        label,
        target: newFieldTarget,
        type: newFieldType,
        required: newFieldRequired,
      };
      onPatchSection('academic', {
        customFormFields: [...a.customFormFields, next],
      });
      setNewFieldLabel('');
      setNewFieldRequired(false);
    };

    return (
      <div className="space-y-5">
        <SettingsCard
          title="Academic Session & Promotion Rules"
          description="Manage active school year, past-session archive lock, and student promotion criteria."
          badge={`Active: ${a.activeSession}`}
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <TextInputField
              label="Active Academic Session *"
              value={a.activeSession}
              disabled={dis}
              placeholder="2026-27"
              onChange={(v) => onPatchSection('academic', { activeSession: v })}
            />
            <TextInputField
              label="Session Start Date"
              type="date"
              value={a.sessionStartDate}
              disabled={dis}
              onChange={(v) => onPatchSection('academic', { sessionStartDate: v })}
            />
            <TextInputField
              label="Session End Date"
              type="date"
              value={a.sessionEndDate}
              disabled={dis}
              onChange={(v) => onPatchSection('academic', { sessionEndDate: v })}
            />
            <TextInputField
              label="Min Attendance % for Promotion"
              type="number"
              min={0}
              max={100}
              value={a.minAttendanceForPromotion}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('academic', { minAttendanceForPromotion: Number(v) || 0 })
              }
            />
            <TextInputField
              label="Min Passing % for Promotion"
              type="number"
              min={0}
              max={100}
              value={a.minPassPercentageForPromotion}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('academic', { minPassPercentageForPromotion: Number(v) || 0 })
              }
            />
            <TextInputField
              label="Max Failed Subjects (Compartment)"
              type="number"
              min={0}
              max={10}
              value={a.maxFailedSubjectsAllowed}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('academic', { maxFailedSubjectsAllowed: Number(v) || 0 })
              }
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <ToggleSwitch
              label="Lock & Archive Past Academic Sessions"
              description="Prevent accidental edits to archived previous-year results"
              checked={a.lockPastSessions}
              disabled={dis}
              onChange={(v) => onPatchSection('academic', { lockPastSessions: v })}
            />
            <ToggleSwitch
              label="Enable Automated Promotion Criteria"
              description="Evaluate attendance and passing rules automatically during promotion"
              checked={a.autoPromoteEnabled}
              disabled={dis}
              onChange={(v) => onPatchSection('academic', { autoPromoteEnabled: v })}
            />
          </div>
        </SettingsCard>

        <SettingsCard
          title="Admission & Roll Number Auto-Generation"
          description="Set custom admission number format and class roll number sorting behavior."
          badge={`Preview: ${sampleAdmNo}`}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <TextInputField
              label="Admission Prefix"
              value={a.admissionPrefix}
              disabled={dis}
              placeholder="SVN/2026/"
              onChange={(v) => onPatchSection('academic', { admissionPrefix: v })}
            />
            <TextInputField
              label="Next Counter Number"
              type="number"
              min={1}
              value={a.admissionNextNumber}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('academic', { admissionNextNumber: Math.max(1, Number(v) || 1) })
              }
            />
            <TextInputField
              label="Zero Padding Digits"
              type="number"
              min={2}
              max={6}
              value={a.admissionNumberDigits}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('academic', {
                  admissionNumberDigits: Math.max(2, Math.min(6, Number(v) || 3)),
                })
              }
            />
            <TextInputField
              label="Default Max Class Capacity"
              type="number"
              min={10}
              max={150}
              value={a.defaultMaxClassCapacity}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('academic', { defaultMaxClassCapacity: Number(v) || 40 })
              }
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <SelectInputField
              label="Roll Number Assignment Rule"
              value={a.rollNumberRule}
              disabled={dis}
              options={[
                { value: 'merit', label: 'Merit-Based (Highest Marks = Roll 1)' },
                { value: 'alphabetical', label: 'Alphabetical (A → Z by Student Name)' },
                { value: 'admission_date', label: 'Admission Order (First Come First Served)' },
              ]}
              onChange={(v) =>
                onPatchSection('academic', {
                  rollNumberRule: v as PortalSettingsConfig['academic']['rollNumberRule'],
                })
              }
            />
            {onNavigate && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('classes')}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#0b245b]/10 hover:bg-[#0b245b] hover:text-white text-[#0b245b] text-xs font-bold transition-colors cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Manage Classes &amp; Sections
                </button>
                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => onNavigate('subjects')}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#e5a91f]/25 hover:bg-[#e5a91f] text-[#0b245b] text-xs font-bold transition-colors cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Subject Mapping
                  </button>
                )}
              </div>
            )}
          </div>
        </SettingsCard>

        <SettingsCard
          title="Custom Form Fields Builder"
          description="Add extra dynamic fields (Blood Group, Aadhaar, Category, etc.) for student admission and staff onboarding."
          badge={`${a.customFormFields.length} Fields`}
        >
          <div className="space-y-2">
            {a.customFormFields.map((field) => (
              <div
                key={field.id}
                className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80"
              >
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-[#0f1b33] flex items-center gap-2">
                    <span>{field.label}</span>
                    <span className="px-2 py-0.5 rounded-full bg-[#0b245b]/10 text-[#0b245b] text-[10px] font-extrabold">
                      {field.type}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                      {field.target}
                    </span>
                  </div>
                  {field.options && (
                    <div className="text-[11px] text-slate-500 mt-0.5">Options: {field.options}</div>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={dis}
                    onClick={() =>
                      onPatchSection('academic', {
                        customFormFields: a.customFormFields.map((f) =>
                          f.id === field.id ? { ...f, required: !f.required } : f
                        ),
                      })
                    }
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer disabled:opacity-50 ${
                      field.required
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-slate-200/80 text-slate-600'
                    }`}
                  >
                    {field.required ? 'Mandatory' : 'Optional'}
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() =>
                        onPatchSection('academic', {
                          customFormFields: a.customFormFields.filter((f) => f.id !== field.id),
                        })
                      }
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      aria-label={`Remove ${field.label}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {canEdit && (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-2 border-t border-slate-100 items-end">
              <div className="sm:col-span-4">
                <TextInputField
                  label="New Field Label"
                  value={newFieldLabel}
                  placeholder="e.g. Father Occupation"
                  onChange={setNewFieldLabel}
                />
              </div>
              <div className="sm:col-span-3">
                <SelectInputField
                  label="Form Target"
                  value={newFieldTarget}
                  options={[
                    { value: 'Student', label: 'Student Form' },
                    { value: 'Staff', label: 'Staff Form' },
                    { value: 'Both', label: 'Both Forms' },
                  ]}
                  onChange={(v) => setNewFieldTarget(v as 'Student' | 'Staff' | 'Both')}
                />
              </div>
              <div className="sm:col-span-2">
                <SelectInputField
                  label="Input Type"
                  value={newFieldType}
                  options={[
                    { value: 'Text', label: 'Text' },
                    { value: 'Dropdown', label: 'Dropdown' },
                    { value: 'Date', label: 'Date' },
                    { value: 'Number', label: 'Number' },
                  ]}
                  onChange={(v) => setNewFieldType(v as 'Text' | 'Dropdown' | 'Date' | 'Number')}
                />
              </div>
              <div className="sm:col-span-3 flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newFieldRequired}
                    onChange={(e) => setNewFieldRequired(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Required
                </label>
                <button
                  type="button"
                  onClick={handleAddCustomField}
                  className="ml-auto inline-flex items-center gap-1 px-3.5 py-2.5 rounded-full bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 text-[#e5a91f]" />
                  Add Field
                </button>
              </div>
            </div>
          )}
        </SettingsCard>
      </div>
    );
  }

  // 3. USER & ROLE MANAGEMENT
  if (moduleKey === 'userRole') {
    const u = draft.userRole;
    const sensitiveSet = new Set<string>(SENSITIVE_SETTINGS_MODULES);

    const toggleTeacherAccess = (
      targetKey: SettingsModuleKey,
      listKey: 'teacherViewableModules' | 'teacherEditableModules'
    ) => {
      if (dis) return;
      if (listKey === 'teacherEditableModules' && sensitiveSet.has(targetKey)) return;
      const currentList = u[listKey];
      const exists = currentList.includes(targetKey);
      const nextList = exists
        ? currentList.filter((k) => k !== targetKey)
        : [...currentList, targetKey];

      if (listKey === 'teacherEditableModules' && !exists) {
        const nextView = u.teacherViewableModules.includes(targetKey)
          ? u.teacherViewableModules
          : [...u.teacherViewableModules, targetKey];
        onPatchSection('userRole', {
          teacherEditableModules: nextList,
          teacherViewableModules: nextView,
        });
      } else if (listKey === 'teacherViewableModules' && exists) {
        onPatchSection('userRole', {
          teacherViewableModules: nextList,
          teacherEditableModules: u.teacherEditableModules.filter((k) => k !== targetKey),
        });
      } else {
        onPatchSection('userRole', { [listKey]: nextList });
      }
    };

    const updateRoleMatrixCell = (
      roleName: string,
      col: keyof Omit<RolePermissionMatrixRow, 'role' | 'description'>,
      value: string
    ) => {
      onPatchSection('userRole', {
        roleMatrix: u.roleMatrix.map((row) =>
          row.role === roleName ? { ...row, [col]: value } : row
        ),
      });
    };

    return (
      <div className="space-y-5">
        <SettingsCard
          title="Role-Based Access Control (RBAC) Policies"
          description="Principal (Super Admin) retains full control while Class Admins / Teachers access only assigned settings."
          badge="Server-Enforced RBAC"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <ToggleSwitch
              label="Enforce Granular Permissions"
              description="Verify role authorization on every settings save API call"
              checked={u.enforceRolePermissions}
              disabled={dis}
              onChange={(v) => onPatchSection('userRole', { enforceRolePermissions: v })}
            />
            <ToggleSwitch
              label="Principal Full Control"
              description="Super Admin / Principal can view & edit all 20 modules"
              checked={u.principalFullControl}
              disabled={dis}
              onChange={(v) => onPatchSection('userRole', { principalFullControl: v })}
            />
            <ToggleSwitch
              label="Restrict Cross-Class Edits"
              description="Class Admins only modify their assigned class records"
              checked={u.restrictTeacherCrossClassEdit}
              disabled={dis}
              onChange={(v) => onPatchSection('userRole', { restrictTeacherCrossClassEdit: v })}
            />
          </div>

          {isSuperAdmin && onNavigate && (
            <div className="pt-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#eef1f6] p-3.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0b245b]">
                <ShieldCheck className="w-4 h-4 text-[#0b245b]" />
                Manage Class Admin Login Accounts &amp; Passwords in Super Admin Portal
              </div>
              <button
                type="button"
                onClick={() => onNavigate('super-admin')}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#e5a91f]" />
                Open User Accounts
              </button>
            </div>
          )}
        </SettingsCard>

        <SettingsCard
          title="Teacher / Class Admin Settings Access Assignment"
          description="Choose which non-sensitive Settings modules Teachers can view or edit. Sensitive security, fee, and backup modules stay Principal-only."
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {PORTAL_SETTINGS_MODULES.map((mod) => {
              const isSensitive = sensitiveSet.has(mod.key);
              const canView = u.teacherViewableModules.includes(mod.key);
              const canEditMod = !isSensitive && u.teacherEditableModules.includes(mod.key);
              return (
                <div
                  key={mod.key}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200/80 bg-slate-50/60"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-[#0f1b33] truncate">
                      {mod.number}. {mod.shortTitle}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {isSensitive ? 'Sensitive — Principal Only Edit' : mod.category}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={dis}
                      onClick={() => toggleTeacherAccess(mod.key, 'teacherViewableModules')}
                      className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold cursor-pointer disabled:opacity-50 ${
                        canView
                          ? 'bg-[#0b245b] text-white'
                          : 'bg-white border border-slate-200 text-slate-500'
                      }`}
                    >
                      {canView ? 'View ✓' : 'Hidden'}
                    </button>
                    <button
                      type="button"
                      disabled={dis || isSensitive}
                      onClick={() => toggleTeacherAccess(mod.key, 'teacherEditableModules')}
                      className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        canEditMod
                          ? 'bg-[#e5a91f] text-[#0b245b]'
                          : 'bg-white border border-slate-200 text-slate-500'
                      }`}
                    >
                      {isSensitive ? 'Locked' : canEditMod ? 'Edit ✓' : 'Read-Only'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </SettingsCard>

        <SettingsCard
          title="Portal Roles & Module-Level Permissions Matrix"
          description="Configure module-level View, Edit, and Full control access for every institutional role."
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="bg-[#0b245b] text-white text-[11px] font-bold uppercase tracking-wider">
                  <th className="py-2.5 px-3">Role</th>
                  <th className="py-2.5 px-3">Students</th>
                  <th className="py-2.5 px-3">Results</th>
                  <th className="py-2.5 px-3">Fees</th>
                  <th className="py-2.5 px-3">Attendance</th>
                  <th className="py-2.5 px-3">Settings</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {u.roleMatrix.map((row) => {
                  const lockedPrincipal = row.role.toLowerCase().includes('principal');
                  return (
                    <tr key={row.role} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3">
                        <div className="font-extrabold text-[#0b245b]">{row.role}</div>
                        <div className="text-[11px] text-slate-500">{row.description}</div>
                      </td>
                      {(['students', 'results', 'fees', 'attendance'] as const).map((col) => (
                        <td key={col} className="py-2.5 px-3">
                          <select
                            value={row[col]}
                            disabled={dis || lockedPrincipal}
                            onChange={(e) => updateRoleMatrixCell(row.role, col, e.target.value)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 disabled:bg-slate-100"
                          >
                            <option value="full">Full (CRUD)</option>
                            <option value="edit">View + Edit</option>
                            <option value="view">View Only</option>
                            <option value="none">No Access</option>
                          </select>
                        </td>
                      ))}
                      <td className="py-2.5 px-3">
                        <select
                          value={row.settings}
                          disabled={dis || lockedPrincipal}
                          onChange={(e) => updateRoleMatrixCell(row.role, 'settings', e.target.value)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 disabled:bg-slate-100"
                        >
                          <option value="full">Full</option>
                          <option value="assigned">Assigned</option>
                          <option value="view">View Only</option>
                          <option value="none">No Access</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SettingsCard>
      </div>
    );
  }

  // 4. ATTENDANCE SETTINGS
  if (moduleKey === 'attendance') {
    const att = draft.attendance;
    const slots = sanitizeAttendanceWindows(att.attendanceWindows);

    const patchSlots = (nextSlots: AttendanceTimeSlot[]) => {
      const enabled = nextSlots.filter((s) => s.enabled);
      const firstStart = enabled[0]?.startTime || nextSlots[0]?.startTime || att.attendanceStartTime;
      const lastEnd =
        enabled[enabled.length - 1]?.endTime ||
        nextSlots[nextSlots.length - 1]?.endTime ||
        att.attendanceEndTime;
      onPatchSection('attendance', {
        attendanceWindows: nextSlots,
        attendanceStartTime: firstStart,
        attendanceEndTime: lastEnd,
      });
    };

    const enabledBadge = att.attendanceTimeEnabled
      ? slots
          .filter((s) => s.enabled)
          .map((s) => `${s.label} ${formatTime12h(s.startTime)}–${formatTime12h(s.endTime)}`)
          .join(' · ') || 'No active slots'
      : 'Always Open';

    return (
      <div className="space-y-5">
        <SettingsCard
          title="Attendance Mode & Daily Timing Windows (IST)"
          description="Configure Morning, Afternoon, and Evening attendance windows (IST). Syncs live with both Student & Teacher Attendance registers."
          badge={enabledBadge}
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <SelectInputField
              label="Attendance Marking Mode"
              value={att.mode}
              disabled={dis}
              options={[
                { value: 'daily', label: 'Daily Sessions (Morning / Afternoon / Evening)' },
                { value: 'period_wise', label: 'Period-Wise Attendance' },
              ]}
              onChange={(v) =>
                onPatchSection('attendance', {
                  mode: v as PortalSettingsConfig['attendance']['mode'],
                })
              }
            />
            <TextInputField
              label="Late Entry Threshold (Mins)"
              type="number"
              min={0}
              max={120}
              value={att.lateThresholdMinutes}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('attendance', { lateThresholdMinutes: Number(v) || 0 })
              }
            />
            <TextInputField
              label="Half-Day Cutoff Time"
              type="time"
              value={att.halfDayCutoffTime}
              disabled={dis}
              onChange={(v) => onPatchSection('attendance', { halfDayCutoffTime: v })}
            />
          </div>

          <ToggleSwitch
            label="Enforce Daily Attendance Time Windows (IST)"
            description="Restrict teachers to marking attendance only during the enabled time slots below (Super Admin can always override)"
            checked={att.attendanceTimeEnabled}
            disabled={dis}
            onChange={(v) => onPatchSection('attendance', { attendanceTimeEnabled: v })}
          />

          {/* Multi-Slot Editor */}
          <div className="space-y-2.5 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                Daily Attendance Time Slots (India Standard Time — IST)
              </div>
              {!dis && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      patchSlots(DEFAULT_ATTENDANCE_WINDOWS.map((s) => ({ ...s })))
                    }
                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Reset 3 Defaults
                  </button>
                  <button
                    type="button"
                    disabled={slots.length >= 8}
                    onClick={() =>
                      patchSlots([
                        ...slots,
                        {
                          id: `slot_${Date.now()}`,
                          label: `Session ${slots.length + 1}`,
                          startTime: '10:00',
                          endTime: '10:30',
                          enabled: true,
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0b245b] text-white text-[11px] font-bold hover:bg-[#081b45] cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-3 h-3" /> Add Slot
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-2">
              {slots.map((slot, idx) => (
                <div
                  key={slot.id}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center bg-slate-50 border border-slate-200/80 rounded-xl p-3"
                >
                  <div className="sm:col-span-4 flex items-center gap-2">
                    <input
                      type="checkbox"
                      disabled={dis}
                      checked={slot.enabled}
                      onChange={(e) =>
                        patchSlots(
                          slots.map((s, i) =>
                            i === idx ? { ...s, enabled: e.target.checked } : s
                          )
                        )
                      }
                      className="w-4 h-4 accent-[#0b245b] shrink-0"
                    />
                    <input
                      type="text"
                      disabled={dis}
                      value={slot.label}
                      onChange={(e) =>
                        patchSlots(
                          slots.map((s, i) =>
                            i === idx ? { ...s, label: e.target.value } : s
                          )
                        )
                      }
                      className="w-full h-9 px-2.5 text-xs font-bold bg-white border border-slate-200 rounded-lg text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-3 flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-500">Start</span>
                    <input
                      type="time"
                      disabled={dis}
                      value={slot.startTime}
                      onChange={(e) =>
                        patchSlots(
                          slots.map((s, i) =>
                            i === idx ? { ...s, startTime: e.target.value } : s
                          )
                        )
                      }
                      className="flex-1 h-9 px-2 text-xs font-mono-num bg-white border border-slate-200 rounded-lg disabled:bg-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-3 flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-500">End</span>
                    <input
                      type="time"
                      disabled={dis}
                      value={slot.endTime}
                      onChange={(e) =>
                        patchSlots(
                          slots.map((s, i) =>
                            i === idx ? { ...s, endTime: e.target.value } : s
                          )
                        )
                      }
                      className="flex-1 h-9 px-2 text-xs font-mono-num bg-white border border-slate-200 rounded-lg disabled:bg-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-2 flex items-center justify-between sm:justify-end gap-2">
                    <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                      {formatTime12h(slot.startTime)}–{formatTime12h(slot.endTime)}
                    </span>
                    {!dis && slots.length > 1 && (
                      <button
                        type="button"
                        onClick={() => patchSlots(slots.filter((_, i) => i !== idx))}
                        title="Remove slot"
                        className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <ToggleSwitch
              label="Auto-Mark Absent After Cutoff"
              description="Unmarked students become Absent after cutoff"
              checked={att.autoMarkAbsentAfterCutoff}
              disabled={dis}
              onChange={(v) => onPatchSection('attendance', { autoMarkAbsentAfterCutoff: v })}
            />
            <ToggleSwitch
              label="Require Teacher Face Verification"
              description="Verify teacher live selfie during check-in"
              checked={att.requireTeacherFaceVerification}
              disabled={dis}
              onChange={(v) => onPatchSection('attendance', { requireTeacherFaceVerification: v })}
            />
            <ToggleSwitch
              label="Auto-Alert Parents on Absent"
              description="Trigger absentee SMS/WhatsApp notification"
              checked={att.autoAlertParentsOnAbsent}
              disabled={dis}
              onChange={(v) => onPatchSection('attendance', { autoAlertParentsOnAbsent: v })}
            />
          </div>
        </SettingsCard>

        <SettingsCard
          title="Biometric & RFID Hardware Sync"
          description="Connect campus fingerprint/RFID attendance terminals to the school portal."
        >
          <ToggleSwitch
            label="Enable Biometric / RFID Device Sync"
            description="Accept automatic check-in logs from biometric attendance machines"
            checked={att.biometricSyncEnabled}
            disabled={dis}
            onChange={(v) => onPatchSection('attendance', { biometricSyncEnabled: v })}
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <SelectInputField
              label="Biometric / RFID Vendor"
              value={att.biometricVendor}
              disabled={dis || !att.biometricSyncEnabled}
              options={[
                { value: 'eSSL', label: 'eSSL Biometric' },
                { value: 'ZKTeco', label: 'ZKTeco Push Protocol' },
                { value: 'Matrix', label: 'Matrix COSEC' },
                { value: 'RFID Smart Gate', label: 'RFID Smart Gate Reader' },
              ]}
              onChange={(v) =>
                onPatchSection('attendance', {
                  biometricVendor: v as PortalSettingsConfig['attendance']['biometricVendor'],
                })
              }
            />
            <TextInputField
              label="Device Sync Webhook / Host URL"
              type="url"
              value={att.biometricEndpointUrl}
              disabled={dis || !att.biometricSyncEnabled}
              placeholder="https://biometric.school-lan/push"
              onChange={(v) => onPatchSection('attendance', { biometricEndpointUrl: v })}
            />
          </div>
        </SettingsCard>
      </div>
    );
  }

  // 5. FEES & PAYMENT SETTINGS
  if (moduleKey === 'feesPayment') {
    const f = draft.feesPayment;
    const handleAddFeeHead = () => {
      const name = newFeeHeadName.trim();
      if (!name) return;
      onPatchSection('feesPayment', {
        feeHeads: [
          ...f.feeHeads,
          { id: `fh_${Date.now().toString(36)}`, name, frequency: newFeeHeadFreq, active: true },
        ],
      });
      setNewFeeHeadName('');
    };

    return (
      <div className="space-y-5">
        <SettingsCard
          title="Installment Schedule, Receipts & Discount Rules"
          description="Configure fee billing cycle, receipt numbering, and sibling/merit concessions."
          badge={`Next Receipt: ${f.receiptPrefix}${f.nextReceiptNo}`}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <SelectInputField
              label="Installment Billing Cycle"
              value={f.installmentCycle}
              disabled={dis}
              options={[
                { value: 'Monthly', label: 'Monthly' },
                { value: 'Quarterly', label: 'Quarterly (4 Installments)' },
                { value: 'Half-Yearly', label: 'Half-Yearly (2 Installments)' },
                { value: 'Annual', label: 'Annual One-Time' },
              ]}
              onChange={(v) =>
                onPatchSection('feesPayment', {
                  installmentCycle: v as PortalSettingsConfig['feesPayment']['installmentCycle'],
                })
              }
            />
            <TextInputField
              label="Monthly Fee Due Day (1–28)"
              type="number"
              min={1}
              max={28}
              value={f.dueDayOfMonth}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('feesPayment', {
                  dueDayOfMonth: Math.max(1, Math.min(28, Number(v) || 10)),
                })
              }
            />
            <TextInputField
              label="Receipt Prefix"
              value={f.receiptPrefix}
              disabled={dis}
              onChange={(v) => onPatchSection('feesPayment', { receiptPrefix: v })}
            />
            <TextInputField
              label="Next Receipt Sequence"
              type="number"
              min={1}
              value={f.nextReceiptNo}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('feesPayment', { nextReceiptNo: Math.max(1, Number(v) || 1) })
              }
            />
            <TextInputField
              label="Sibling Discount (%)"
              type="number"
              min={0}
              max={100}
              value={f.siblingDiscountPercent}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('feesPayment', { siblingDiscountPercent: Number(v) || 0 })
              }
            />
            <TextInputField
              label="Merit Scholarship Discount (%)"
              type="number"
              min={0}
              max={100}
              value={f.meritScholarshipPercent}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('feesPayment', { meritScholarshipPercent: Number(v) || 0 })
              }
            />
          </div>
        </SettingsCard>

        <SettingsCard
          title="Fee Heads Configuration"
          description="Define active school fee heads (Tuition, Lab, Transport, Hostel, Exam)."
          badge={`${f.feeHeads.filter((h) => h.active).length} Active`}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {f.feeHeads.map((head) => (
              <div
                key={head.id}
                className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80"
              >
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-[#0f1b33] truncate">
                    {head.name}
                  </div>
                  <div className="text-[11px] text-slate-500">{head.frequency}</div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={dis}
                    onClick={() =>
                      onPatchSection('feesPayment', {
                        feeHeads: f.feeHeads.map((h) =>
                          h.id === head.id ? { ...h, active: !h.active } : h
                        ),
                      })
                    }
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                      head.active
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {head.active ? 'Active' : 'Paused'}
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() =>
                        onPatchSection('feesPayment', {
                          feeHeads: f.feeHeads.filter((h) => h.id !== head.id),
                        })
                      }
                      className="p-1 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                      aria-label={`Remove ${head.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {canEdit && (
            <div className="flex flex-wrap items-end gap-2.5 pt-2 border-t border-slate-100">
              <div className="flex-1 min-w-[180px]">
                <TextInputField
                  label="Add Fee Head"
                  value={newFeeHeadName}
                  placeholder="e.g. Sports & Activity Fee"
                  onChange={setNewFeeHeadName}
                />
              </div>
              <div className="w-40">
                <SelectInputField
                  label="Frequency"
                  value={newFeeHeadFreq}
                  options={[
                    { value: 'Monthly', label: 'Monthly' },
                    { value: 'Quarterly', label: 'Quarterly' },
                    { value: 'Annual', label: 'Annual' },
                    { value: 'One-Time', label: 'One-Time' },
                  ]}
                  onChange={(v) => setNewFeeHeadFreq(v as FeeHeadItem['frequency'])}
                />
              </div>
              <button
                type="button"
                onClick={handleAddFeeHead}
                className="inline-flex items-center gap-1 px-4 py-2.5 rounded-full bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#e5a91f]" />
                Add Head
              </button>
            </div>
          )}
        </SettingsCard>

        <SettingsCard
          title="Late Fine Rules & Online Payment Gateway (UPI / Cards / Net Banking)"
          description="Set automated post-due-date fine calculations and payment provider preferences. Secret keys remain securely configured on the server environment."
        >
          <ToggleSwitch
            label="Enable Automated Late Fine Calculation"
            description="Automatically add late fee after grace period days expire"
            checked={f.lateFineEnabled}
            disabled={dis}
            onChange={(v) => onPatchSection('feesPayment', { lateFineEnabled: v })}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <TextInputField
              label="Grace Period (Days)"
              type="number"
              min={0}
              max={60}
              value={f.lateFineGraceDays}
              disabled={dis || !f.lateFineEnabled}
              onChange={(v) => onPatchSection('feesPayment', { lateFineGraceDays: Number(v) || 0 })}
            />
            <SelectInputField
              label="Fine Calculation Type"
              value={f.lateFineType}
              disabled={dis || !f.lateFineEnabled}
              options={[
                { value: 'per_day', label: 'Per Day Fine (₹/day)' },
                { value: 'fixed', label: 'Fixed One-Time Fine (₹)' },
              ]}
              onChange={(v) =>
                onPatchSection('feesPayment', {
                  lateFineType: v as PortalSettingsConfig['feesPayment']['lateFineType'],
                })
              }
            />
            <TextInputField
              label="Fine Amount (₹)"
              type="number"
              min={0}
              value={f.lateFineAmount}
              disabled={dis || !f.lateFineEnabled}
              onChange={(v) => onPatchSection('feesPayment', { lateFineAmount: Number(v) || 0 })}
            />
            <TextInputField
              label="Maximum Fine Cap (₹)"
              type="number"
              min={0}
              value={f.lateFineMaxCap}
              disabled={dis || !f.lateFineEnabled}
              onChange={(v) => onPatchSection('feesPayment', { lateFineMaxCap: Number(v) || 0 })}
            />
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <ToggleSwitch
                label="Enable Online Fee Payment Gateway"
                description="Allow UPI, Net Banking, and Card fee collection"
                checked={f.onlinePaymentEnabled}
                disabled={dis}
                onChange={(v) => onPatchSection('feesPayment', { onlinePaymentEnabled: v })}
              />
              <ToggleSwitch
                label="Auto-Send Digital Fee Receipt Email"
                description="Send confirmation receipt automatically after payment"
                checked={f.autoEmailReceipt}
                disabled={dis}
                onChange={(v) => onPatchSection('feesPayment', { autoEmailReceipt: v })}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <SelectInputField
                label="Payment Gateway Provider"
                value={f.gatewayProvider}
                disabled={dis || !f.onlinePaymentEnabled}
                options={[
                  { value: 'Razorpay', label: 'Razorpay' },
                  { value: 'PayU', label: 'PayU India' },
                  { value: 'PhonePe UPI', label: 'PhonePe Business UPI' },
                  { value: 'Cashfree', label: 'Cashfree Payments' },
                ]}
                onChange={(v) =>
                  onPatchSection('feesPayment', {
                    gatewayProvider: v as PortalSettingsConfig['feesPayment']['gatewayProvider'],
                  })
                }
              />
              <SelectInputField
                label="Environment Mode"
                value={f.gatewayMode}
                disabled={dis || !f.onlinePaymentEnabled}
                options={[
                  { value: 'Test', label: 'Sandbox / Test Mode' },
                  { value: 'Live', label: 'Production Live Mode' },
                ]}
                onChange={(v) =>
                  onPatchSection('feesPayment', {
                    gatewayMode: v as 'Test' | 'Live',
                  })
                }
              />
              <TextInputField
                label="Merchant / Public Account ID"
                value={f.merchantId}
                disabled={dis || !f.onlinePaymentEnabled}
                placeholder="e.g. MID_SVGURUKULAM"
                onChange={(v) => onPatchSection('feesPayment', { merchantId: v })}
              />
              <TextInputField
                label="School UPI VPA ID"
                value={f.upiVpaId}
                disabled={dis}
                placeholder="svgurukulam@sbi"
                onChange={(v) => onPatchSection('feesPayment', { upiVpaId: v })}
              />
            </div>
          </div>
        </SettingsCard>
      </div>
    );
  }

  // 6. EXAMINATION SETTINGS
  if (moduleKey === 'examination') {
    const ex = draft.examination;
    const totalWeight = ex.unitTestWeightage + ex.halfYearlyWeightage + ex.finalExamWeightage;

    const handleAddExamCat = () => {
      const cat = newExamCategory.trim().toUpperCase();
      if (!cat || ex.examCategories.includes(cat)) return;
      onPatchSection('examination', { examCategories: [...ex.examCategories, cat] });
      setNewExamCategory('');
    };

    return (
      <div className="space-y-5">
        <SettingsCard
          title="Examination Rules, Passing Criteria & Weightage"
          description="Default exam and pass percentage sync live with Result Card calculations."
          badge={totalWeight === 100 ? 'Weightage: 100% ✓' : `Weightage: ${totalWeight}% (Must be 100%)`}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <TextInputField
              label="Default Active Examination"
              value={ex.defaultExam}
              disabled={dis}
              onChange={(v) => onPatchSection('examination', { defaultExam: v })}
            />
            <TextInputField
              label="Passing Percentage (%) *"
              type="number"
              min={0}
              max={100}
              value={ex.passPercentage}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('examination', { passPercentage: Number(v) || 0 })
              }
            />
            <TextInputField
              label="Max Grace Marks"
              type="number"
              min={0}
              max={25}
              value={ex.maxGraceMarks}
              disabled={dis || !ex.graceMarksEnabled}
              onChange={(v) =>
                onPatchSection('examination', { maxGraceMarks: Number(v) || 0 })
              }
            />
            <TextInputField
              label="Max Subjects for Grace"
              type="number"
              min={0}
              max={6}
              value={ex.maxSubjectsForGrace}
              disabled={dis || !ex.graceMarksEnabled}
              onChange={(v) =>
                onPatchSection('examination', { maxSubjectsForGrace: Number(v) || 0 })
              }
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <TextInputField
              label="Unit Test Weightage (%)"
              type="number"
              min={0}
              max={100}
              value={ex.unitTestWeightage}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('examination', { unitTestWeightage: Number(v) || 0 })
              }
            />
            <TextInputField
              label="Half Yearly Weightage (%)"
              type="number"
              min={0}
              max={100}
              value={ex.halfYearlyWeightage}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('examination', { halfYearlyWeightage: Number(v) || 0 })
              }
            />
            <TextInputField
              label="Final Exam Weightage (%)"
              type="number"
              min={0}
              max={100}
              value={ex.finalExamWeightage}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('examination', { finalExamWeightage: Number(v) || 0 })
              }
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <ToggleSwitch
              label="Enable Grace Marks Rule"
              description="Allow awarding grace marks to borderline students"
              checked={ex.graceMarksEnabled}
              disabled={dis}
              onChange={(v) => onPatchSection('examination', { graceMarksEnabled: v })}
            />
            <ToggleSwitch
              label="Include Co-Scholastic & Discipline Grades"
              description="Show Uniform, Hair, Nail, Shoes, Homework & Handwriting on marksheets"
              checked={ex.includeCoScholasticGrades}
              disabled={dis}
              onChange={(v) => onPatchSection('examination', { includeCoScholasticGrades: v })}
            />
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-2">
            <div className="text-xs font-bold text-slate-700">Configured Exam Categories</div>
            <div className="flex flex-wrap gap-2">
              {ex.examCategories.map((cat) => (
                <span
                  key={cat}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#eef1f6] text-[#0b245b] text-xs font-bold"
                >
                  {cat}
                  {canEdit && ex.examCategories.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        onPatchSection('examination', {
                          examCategories: ex.examCategories.filter((c) => c !== cat),
                        })
                      }
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
            </div>
            {canEdit && (
              <div className="flex items-center gap-2 max-w-md pt-1">
                <input
                  type="text"
                  value={newExamCategory}
                  onChange={(e) => setNewExamCategory(e.target.value)}
                  placeholder="Add exam type (e.g. UNIT TEST 1)"
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#0b245b]"
                />
                <button
                  type="button"
                  onClick={handleAddExamCat}
                  className="px-3.5 py-2 rounded-full bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
                >
                  + Add
                </button>
              </div>
            )}
          </div>
        </SettingsCard>

        <SettingsCard
          title="Custom Grading Scale Setup"
          description="Define marks-to-grade percentage ranges and remarks."
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[520px]">
              <thead>
                <tr className="bg-[#0b245b] text-white text-[11px] font-bold uppercase tracking-wider">
                  <th className="py-2.5 px-3">Grade</th>
                  <th className="py-2.5 px-3">Min %</th>
                  <th className="py-2.5 px-3">Max %</th>
                  <th className="py-2.5 px-3">Performance Remark</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {ex.gradingScale.map((band, idx) => (
                  <tr key={band.grade}>
                    <td className="py-2 px-3 font-black text-[#0b245b]">{band.grade}</td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        disabled={dis}
                        value={band.minPercent}
                        onChange={(e) => {
                          const val = Number(e.target.value) || 0;
                          onPatchSection('examination', {
                            gradingScale: ex.gradingScale.map((b, i) =>
                              i === idx ? { ...b, minPercent: val } : b
                            ),
                          });
                        }}
                        className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-200 font-bold tabular-nums"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        disabled={dis}
                        value={band.maxPercent}
                        onChange={(e) => {
                          const val = Number(e.target.value) || 0;
                          onPatchSection('examination', {
                            gradingScale: ex.gradingScale.map((b, i) =>
                              i === idx ? { ...b, maxPercent: val } : b
                            ),
                          });
                        }}
                        className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-200 font-bold tabular-nums"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="text"
                        disabled={dis}
                        value={band.remark}
                        onChange={(e) => {
                          const val = e.target.value;
                          onPatchSection('examination', {
                            gradingScale: ex.gradingScale.map((b, i) =>
                              i === idx ? { ...b, remark: val } : b
                            ),
                          });
                        }}
                        className="w-full max-w-xs px-2.5 py-1.5 rounded-lg border border-slate-200 font-medium"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SettingsCard>
      </div>
    );
  }

  // 7. TIMETABLE SETTINGS
  if (moduleKey === 'timetable') {
    const t = draft.timetable;
    const toggleDay = (day: string) => {
      if (dis) return;
      const exists = t.workingDays.includes(day);
      onPatchSection('timetable', {
        workingDays: exists
          ? t.workingDays.filter((d) => d !== day)
          : [...t.workingDays, day],
      });
    };

    return (
      <div className="space-y-5">
        <SettingsCard
          title="School Timings, Periods & Breaks"
          description="Configure active teaching days, bell schedule, and lunch breaks."
          badge={`${t.periodsPerDay} Periods · ${t.periodDurationMins}m`}
        >
          <div>
            <div className="text-xs font-bold text-slate-700 mb-2">Active Working Days</div>
            <div className="flex flex-wrap gap-2">
              {WEEK_DAYS.map((day) => {
                const active = t.workingDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    disabled={dis}
                    onClick={() => toggleDay(day)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-60 ${
                      active
                        ? 'bg-[#0b245b] text-white'
                        : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <TextInputField
              label="School Start Time"
              type="time"
              value={t.schoolStartTime}
              disabled={dis}
              onChange={(v) => onPatchSection('timetable', { schoolStartTime: v })}
            />
            <TextInputField
              label="School End Time"
              type="time"
              value={t.schoolEndTime}
              disabled={dis}
              onChange={(v) => onPatchSection('timetable', { schoolEndTime: v })}
            />
            <TextInputField
              label="Assembly Duration (Mins)"
              type="number"
              min={0}
              max={60}
              value={t.assemblyDurationMins}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('timetable', { assemblyDurationMins: Number(v) || 0 })
              }
            />
            <TextInputField
              label="Periods Per Day"
              type="number"
              min={1}
              max={12}
              value={t.periodsPerDay}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('timetable', { periodsPerDay: Math.max(1, Number(v) || 8) })
              }
            />
            <TextInputField
              label="Period Duration (Mins)"
              type="number"
              min={15}
              max={90}
              value={t.periodDurationMins}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('timetable', { periodDurationMins: Number(v) || 40 })
              }
            />
            <TextInputField
              label="Lunch Break After Period #"
              type="number"
              min={1}
              max={10}
              value={t.lunchBreakAfterPeriod}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('timetable', { lunchBreakAfterPeriod: Number(v) || 4 })
              }
            />
            <TextInputField
              label="Lunch Break Duration (Mins)"
              type="number"
              min={10}
              max={90}
              value={t.lunchDurationMins}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('timetable', { lunchDurationMins: Number(v) || 30 })
              }
            />
            <TextInputField
              label="Max Proxy Periods / Teacher / Day"
              type="number"
              min={0}
              max={6}
              value={t.maxProxyPeriodsPerDay}
              disabled={dis}
              onChange={(v) =>
                onPatchSection('timetable', { maxProxyPeriodsPerDay: Number(v) || 0 })
              }
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <ToggleSwitch
              label="Automated Teacher Substitution / Proxy Suggestions"
              description="Suggest free teachers automatically when a teacher is marked Absent"
              checked={t.autoProxyEnabled}
              disabled={dis}
              onChange={(v) => onPatchSection('timetable', { autoProxyEnabled: v })}
            />
            <ToggleSwitch
              label="Prioritize Same-Subject Substitute Teachers"
              description="Prefer available teachers specializing in the same subject first"
              checked={t.prioritizeSameSubjectProxy}
              disabled={dis}
              onChange={(v) => onPatchSection('timetable', { prioritizeSameSubjectProxy: v })}
            />
          </div>
        </SettingsCard>
      </div>
    );
  }

  // 8. NOTIFICATION SETTINGS
  if (moduleKey === 'notification') {
    const n = draft.notification;
    return (
      <div className="space-y-5">
        <SettingsCard
          title="SMS, WhatsApp & Email Gateway Setup"
          description="Configure provider IDs, DLT template identifiers, and SMTP sender details."
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <ToggleSwitch
              label="SMS Gateway"
              description="Send transactional SMS alerts"
              checked={n.smsEnabled}
              disabled={dis}
              onChange={(v) => onPatchSection('notification', { smsEnabled: v })}
            />
            <ToggleSwitch
              label="WhatsApp Business"
              description="Send fee & absentee updates"
              checked={n.whatsappEnabled}
              disabled={dis}
              onChange={(v) => onPatchSection('notification', { whatsappEnabled: v })}
            />
            <ToggleSwitch
              label="Email SMTP"
              description="Send report cards & receipts"
              checked={n.emailEnabled}
              disabled={dis}
              onChange={(v) => onPatchSection('notification', { emailEnabled: v })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <SelectInputField
              label="SMS Provider"
              value={n.smsProvider}
              disabled={dis}
              options={[
                { value: 'Fast2SMS', label: 'Fast2SMS (India)' },
                { value: 'MSG91', label: 'MSG91 (India DLT)' },
                { value: 'Textlocal', label: 'Textlocal' },
                { value: 'Twilio', label: 'Twilio (Global SMS)' },
                { value: 'Custom Webhook', label: 'Custom SMS Webhook (HTTPS)' },
              ]}
              onChange={(v) =>
                onPatchSection('notification', {
                  smsProvider: v as PortalSettingsConfig['notification']['smsProvider'],
                })
              }
            />
            <TextInputField
              label="SMS Sender ID (6 chars, DLT)"
              value={n.smsSenderId}
              disabled={dis}
              placeholder="SVGRKL"
              helper="India MSG91/Fast2SMS requires exact 6-letter approved DLT header (not used by Twilio)."
              onChange={(v) => onPatchSection('notification', { smsSenderId: v })}
            />
            <TextInputField
              label="DLT Entity ID"
              value={n.dltEntityId}
              disabled={dis}
              placeholder="1101XXXXXXXXXXXX"
              onChange={(v) => onPatchSection('notification', { dltEntityId: v })}
            />
            <TextInputField
              label="DLT Template ID"
              value={n.dltTemplateId}
              disabled={dis}
              placeholder="1107XXXXXXXXXXXX"
              onChange={(v) => onPatchSection('notification', { dltTemplateId: v })}
            />
            <TextInputField
              label="WhatsApp Business Number"
              value={n.whatsappBusinessNumber}
              disabled={dis}
              placeholder="+91 98350 XXXXX"
              onChange={(v) => onPatchSection('notification', { whatsappBusinessNumber: v })}
            />
            <TextInputField
              label="From Email Address"
              type="email"
              value={n.fromEmail}
              disabled={dis}
              onChange={(v) => onPatchSection('notification', { fromEmail: v })}
            />
            <TextInputField
              label="SMTP Host"
              value={n.smtpHost}
              disabled={dis}
              onChange={(v) => onPatchSection('notification', { smtpHost: v })}
            />
            <TextInputField
              label="SMTP Port"
              type="number"
              value={n.smtpPort}
              disabled={dis}
              onChange={(v) => onPatchSection('notification', { smtpPort: Number(v) || 587 })}
            />
          </div>
        </SettingsCard>

        <SettingsCard
          title="Automated Alert Triggers & Pre-Approved Message Templates"
          description="Use dynamic placeholders: {student_name}, {class}, {due_amount}, {date}"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            <ToggleSwitch
              label="Absentee Alert"
              checked={n.triggerAbsenteeAlert}
              disabled={dis}
              onChange={(v) => onPatchSection('notification', { triggerAbsenteeAlert: v })}
            />
            <ToggleSwitch
              label="Fee Due Reminder"
              checked={n.triggerFeeReminder}
              disabled={dis}
              onChange={(v) => onPatchSection('notification', { triggerFeeReminder: v })}
            />
            <ToggleSwitch
              label="Fee Receipt Confirmation"
              checked={n.triggerFeeReceipt}
              disabled={dis}
              onChange={(v) => onPatchSection('notification', { triggerFeeReceipt: v })}
            />
            <ToggleSwitch
              label="Exam Schedule Notice"
              checked={n.triggerExamSchedule}
              disabled={dis}
              onChange={(v) => onPatchSection('notification', { triggerExamSchedule: v })}
            />
            <ToggleSwitch
              label="Result Published Alert"
              checked={n.triggerResultPublished}
              disabled={dis}
              onChange={(v) => onPatchSection('notification', { triggerResultPublished: v })}
            />
            <ToggleSwitch
              label="Emergency Broadcast"
              checked={n.triggerEmergencyNotice}
              disabled={dis}
              onChange={(v) => onPatchSection('notification', { triggerEmergencyNotice: v })}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <TextareaInputField
              label="Absentee Alert Template"
              rows={3}
              value={n.absenteeTemplate}
              disabled={dis}
              onChange={(v) => onPatchSection('notification', { absenteeTemplate: v })}
            />
            <TextareaInputField
              label="Fee Reminder Template"
              rows={3}
              value={n.feeReminderTemplate}
              disabled={dis}
              onChange={(v) => onPatchSection('notification', { feeReminderTemplate: v })}
            />
          </div>
        </SettingsCard>

        <SettingsCard
          title="Automatic 1-Month Admission Fee SMS (School & Hostel)"
          description="Admission date se 1 month pura hone par parent/student ke phone par automatic fee reminder SMS bhejne ka setup."
          badge={
            smsOverview?.gatewayStatus.gatewayConfigured && n.smsEnabled
              ? `Live: ${n.smsProvider}`
              : 'Outbox / Server Key Setup'
          }
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <ToggleSwitch
              label="Auto 1-Month Admission SMS"
              description="Automatically send/queue SMS on each student's 1-month admission anniversary"
              checked={n.autoMonthlySmsEnabled}
              disabled={dis}
              onChange={(v) => onPatchSection('notification', { autoMonthlySmsEnabled: v })}
            />
            <ToggleSwitch
              label="Send Only If Fee Balance Is Pending"
              description="Skip automatic SMS if student has already paid/cleared the month's fee"
              checked={n.autoMonthlySmsOnlyIfPending}
              disabled={dis}
              onChange={(v) => onPatchSection('notification', { autoMonthlySmsOnlyIfPending: v })}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <SelectInputField
              label="Auto SMS Fee Scope"
              value={n.autoMonthlySmsScope}
              disabled={dis}
              options={[
                { value: 'both', label: 'Both (School Fee & Hostel Fee)' },
                { value: 'school', label: 'School Fee Only' },
                { value: 'hostel', label: 'Hostel Fee Only' },
              ]}
              onChange={(v) =>
                onPatchSection('notification', {
                  autoMonthlySmsScope: v as 'both' | 'school' | 'hostel',
                })
              }
            />
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1.5">
              <div className="font-bold text-[#0b245b]">Gateway Key Status (Server Secrets)</div>
              <div className="text-slate-600">
                {smsOverview?.gatewayStatus.msg91DltMissing ? (
                  <span className="text-amber-800 font-semibold">
                    {smsOverview.gatewayStatus.missingEnvHint}
                  </span>
                ) : smsOverview?.gatewayStatus.gatewayConfigured ? (
                  <span>
                    Server secret configured for {smsOverview.gatewayStatus.provider}
                    {smsOverview.gatewayStatus.provider === 'Twilio' &&
                    smsOverview.gatewayStatus.statusCallbackConfigured
                      ? ' (Webhook StatusCallback active).'
                      : '.'}
                  </span>
                ) : (
                  smsOverview?.gatewayStatus.missingEnvHint ||
                  'Add SMS_API_KEY (or Twilio / Webhook vars) in AI Studio Settings -> Secrets for live SMS delivery.'
                )}
              </div>
              {n.smsProvider === 'MSG91' && smsOverview?.gatewayStatus.twilioConfigured && !dis && (
                <button
                  type="button"
                  onClick={() => onPatchSection('notification', { smsProvider: 'Twilio' })}
                  className="inline-flex items-center rounded-lg bg-[#0b245b] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#081b45] cursor-pointer"
                >
                  Switch SMS Provider to Twilio (then click Save)
                </button>
              )}
            </div>
          </div>

          <TextareaInputField
            label="1-Month Completion SMS Message Template"
            rows={3}
            value={n.autoMonthlySmsTemplate}
            disabled={dis}
            helper="Placeholders: {student_name}, {parent_name}, {class}, {admission_date}, {cycle_date}, {month_count}, {fee_type}, {due_amount}, {school_name}"
            onChange={(v) => onPatchSection('notification', { autoMonthlySmsTemplate: v })}
          />

          <div className="rounded-2xl bg-[#eef1f6]/70 border border-slate-200 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-slate-700">
                <strong>Due Now:</strong> {smsOverview?.candidatesDue.length ?? 0} student(s) •{' '}
                <strong>Upcoming (7d):</strong> {smsOverview?.upcomingCandidates.length ?? 0} •{' '}
                <strong>Logs:</strong> {smsOverview?.logs.length ?? 0}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={smsBusy}
                  onClick={async () => {
                    setSmsBusy(true);
                    setSmsStatusMsg(null);
                    try {
                      const data = await fetchAutoSmsOverviewApi();
                      setSmsOverview(data);
                      setSmsStatusMsg('Refreshed 1-month fee SMS status.');
                    } catch (err) {
                      setSmsStatusMsg(err instanceof Error ? err.message : 'Failed to refresh.');
                    } finally {
                      setSmsBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Refresh Status
                </button>
                <button
                  type="button"
                  disabled={smsBusy || dis}
                  onClick={async () => {
                    setSmsBusy(true);
                    setSmsStatusMsg(null);
                    try {
                      const res = await runAutoMonthlySmsApi();
                      setSmsOverview(res.overview);
                      setSmsStatusMsg(
                        `Checked & processed ${res.processedCount} student(s): ${res.sentCount} Sent, ${res.queuedCount} Queued, ${res.failedCount} Failed.`
                      );
                    } catch (err) {
                      setSmsStatusMsg(err instanceof Error ? err.message : 'Auto SMS run failed.');
                    } finally {
                      setSmsBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b245b] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#081b45] disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#e5a91f]" />
                  Run 1-Month Fee Check Now
                </button>
              </div>
            </div>

            {isSuperAdmin && (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-200/80">
                <input
                  type="text"
                  value={testSmsPhone}
                  onChange={(e) => setTestSmsPhone(e.target.value)}
                  placeholder="Enter 10-digit mobile for Test SMS"
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={smsBusy || !testSmsPhone.trim()}
                  onClick={async () => {
                    setSmsBusy(true);
                    setSmsStatusMsg(null);
                    try {
                      const res = await sendTestSmsApi({ phone: testSmsPhone.trim() });
                      setSmsOverview(res.overview);
                      setSmsStatusMsg(
                        `Test SMS (${res.log.phone}): ${res.log.deliveryStatus}${
                          res.log.errorDetail ? ` — ${res.log.errorDetail}` : ''
                        }`
                      );
                    } catch (err) {
                      setSmsStatusMsg(err instanceof Error ? err.message : 'Test SMS failed.');
                    } finally {
                      setSmsBusy(false);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send Test SMS
                </button>
              </div>
            )}

            {smsStatusMsg && (
              <div className="rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs font-semibold text-[#0b245b]">
                {smsStatusMsg}
              </div>
            )}
          </div>
        </SettingsCard>
      </div>
    );
  }

  // 9. PARENT & STUDENT SETTINGS
  if (moduleKey === 'parentStudent') {
    const p = draft.parentStudent;
    return (
      <SettingsCard
        title="Parent & Student Portal Visibility Controls"
        description="Toggle which school modules, results, and fee records are visible on parent & student views."
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <ToggleSwitch
            label="Public Result Portal Lookup"
            description="Allow parents/students to check results via Class + Roll No on home page"
            checked={p.allowPublicResultLookup}
            disabled={dis}
            onChange={(v) => onPatchSection('parentStudent', { allowPublicResultLookup: v })}
          />
          <ToggleSwitch
            label="Exam Marks & A4 Report Card Download"
            description="Permit downloading official A4 marksheet PDFs"
            checked={p.showMarksAndReportPdf}
            disabled={dis}
            onChange={(v) => onPatchSection('parentStudent', { showMarksAndReportPdf: v })}
          />
          <ToggleSwitch
            label="Fee Ledger Visibility"
            description="Show paid receipts and pending fee dues on parent portal"
            checked={p.showFeeLedger}
            disabled={dis}
            onChange={(v) => onPatchSection('parentStudent', { showFeeLedger: v })}
          />
          <ToggleSwitch
            label="Online Fee Payment Toggle"
            description="Enable Pay Online button for parents when gateway is active"
            checked={p.allowOnlineFeePayment}
            disabled={dis}
            onChange={(v) => onPatchSection('parentStudent', { allowOnlineFeePayment: v })}
          />
          <ToggleSwitch
            label="Daily Attendance Status"
            description="Display student present/absent attendance history"
            checked={p.showAttendanceStatus}
            disabled={dis}
            onChange={(v) => onPatchSection('parentStudent', { showAttendanceStatus: v })}
          />
          <ToggleSwitch
            label="Homework & Assignments Feed"
            description="Allow students to view and submit digital homework"
            checked={p.showHomeworkPanel}
            disabled={dis}
            onChange={(v) => onPatchSection('parentStudent', { showHomeworkPanel: v })}
          />
          <ToggleSwitch
            label="Live Bus GPS Tracking"
            description="Show live bus stop arrival & route status"
            checked={p.showLiveBusTracking}
            disabled={dis}
            onChange={(v) => onPatchSection('parentStudent', { showLiveBusTracking: v })}
          />
          <ToggleSwitch
            label="Holiday & PTM Calendar"
            description="Display gazetted holidays, exams, and PTM dates"
            checked={p.showHolidayCalendar}
            disabled={dis}
            onChange={(v) => onPatchSection('parentStudent', { showHolidayCalendar: v })}
          />
          <ToggleSwitch
            label="Class Teacher Contact Info"
            description="Display assigned class teacher name & school contact"
            checked={p.showTeacherContacts}
            disabled={dis}
            onChange={(v) => onPatchSection('parentStudent', { showTeacherContacts: v })}
          />
          <ToggleSwitch
            label="Result Publish Lock"
            description="Hide draft results until Principal approves publication"
            checked={p.lockResultsUntilPublished}
            disabled={dis}
            onChange={(v) => onPatchSection('parentStudent', { lockResultsUntilPublished: v })}
          />
        </div>
      </SettingsCard>
    );
  }

  // 10. TRANSPORT SETTINGS
  if (moduleKey === 'transport') {
    const tr = draft.transport;
    const handleAddRoute = () => {
      if (!newRouteName.trim() || !newVehicleNo.trim()) return;
      const item: TransportRouteItem = {
        id: `rt_${Date.now().toString(36)}`,
        routeName: newRouteName.trim(),
        vehicleNo: newVehicleNo.trim().toUpperCase(),
        driverName: newDriverName.trim() || 'Assigned Driver',
        driverPhone: newDriverPhone.trim(),
        stops: newStops.trim(),
        monthlyFee: Math.max(0, Number(newRouteFee) || 0),
      };
      onPatchSection('transport', { routes: [...tr.routes, item] });
      setNewRouteName('');
      setNewVehicleNo('');
      setNewDriverName('');
      setNewDriverPhone('');
      setNewStops('');
      setNewRouteFee('600');
    };

    return (
      <div className="space-y-5">
        <SettingsCard
          title="Transport & Live GPS Tracking Rules"
          description="Configure school bus GPS integration and stop arrival alerts."
          badge={`${tr.routes.length} Routes`}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <ToggleSwitch
              label="Enable School Transport Module"
              checked={tr.enabled}
              disabled={dis}
              onChange={(v) => onPatchSection('transport', { enabled: v })}
            />
            <ToggleSwitch
              label="Enable Real-Time GPS Vehicle Tracking"
              checked={tr.gpsTrackingEnabled}
              disabled={dis || !tr.enabled}
              onChange={(v) => onPatchSection('transport', { gpsTrackingEnabled: v })}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <SelectInputField
              label="GPS Hardware / Fleet Provider"
              value={tr.gpsProvider}
              disabled={dis || !tr.gpsTrackingEnabled}
              options={[
                { value: 'TrackSolid', label: 'TrackSolid Pro' },
                { value: 'Fleetx', label: 'Fleetx School GPS' },
                { value: 'Loconav', label: 'LocoNav' },
                { value: 'Custom GPS', label: 'Custom AIS-140 Device' },
              ]}
              onChange={(v) =>
                onPatchSection('transport', {
                  gpsProvider: v as PortalSettingsConfig['transport']['gpsProvider'],
                })
              }
            />
            <TextInputField
              label="Stop Arrival Alert Lead Time (Minutes)"
              type="number"
              min={1}
              max={45}
              value={tr.stopArrivalAlertMinutes}
              disabled={dis || !tr.enabled}
              onChange={(v) =>
                onPatchSection('transport', { stopArrivalAlertMinutes: Number(v) || 10 })
              }
            />
          </div>
        </SettingsCard>

        <SettingsCard
          title="Bus Routes, Vehicles & Driver Profiles"
          description="Manage route-wise monthly transport fees, vehicles, and driver contact numbers."
        >
          <div className="space-y-2.5">
            {tr.routes.map((rt) => (
              <div
                key={rt.id}
                className="flex flex-wrap items-start justify-between gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs sm:text-sm font-extrabold text-[#0b245b]">
                    {rt.routeName}{' '}
                    <span className="ml-1.5 px-2 py-0.5 rounded-full bg-[#e5a91f]/30 text-[#0b245b] text-[10px] font-extrabold">
                      {rt.vehicleNo}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600">
                    Driver: <span className="font-bold">{rt.driverName}</span>
                    {rt.driverPhone ? ` · ${rt.driverPhone}` : ''} · Monthly Fee:{' '}
                    <span className="font-extrabold text-emerald-700">₹{rt.monthlyFee}</span>
                  </div>
                  {rt.stops && <div className="text-[11px] text-slate-500">Stops: {rt.stops}</div>}
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() =>
                      onPatchSection('transport', {
                        routes: tr.routes.filter((x) => x.id !== rt.id),
                      })
                    }
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    aria-label={`Remove ${rt.routeName}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {canEdit && (
            <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <TextInputField
                label="Route Name"
                value={newRouteName}
                placeholder="Route 3 — Garhwa Highway"
                onChange={setNewRouteName}
              />
              <TextInputField
                label="Vehicle / Bus Number"
                value={newVehicleNo}
                placeholder="JH-03-EF-9012"
                onChange={setNewVehicleNo}
              />
              <TextInputField
                label="Driver Name"
                value={newDriverName}
                placeholder="Driver full name"
                onChange={setNewDriverName}
              />
              <TextInputField
                label="Driver Phone"
                value={newDriverPhone}
                placeholder="9835XXXXXX"
                onChange={setNewDriverPhone}
              />
              <TextInputField
                label="Monthly Route Fee (₹)"
                type="number"
                min={0}
                value={newRouteFee}
                onChange={setNewRouteFee}
              />
              <TextInputField
                label="Pickup / Drop Stops"
                value={newStops}
                placeholder="Stop A, Stop B, Campus"
                onChange={setNewStops}
              />
              <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
                <button
                  type="button"
                  onClick={handleAddRoute}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#e5a91f]" />
                  Add Bus Route
                </button>
              </div>
            </div>
          )}
        </SettingsCard>
      </div>
    );
  }

  return null;
};
