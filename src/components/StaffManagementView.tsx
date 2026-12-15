import React, { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  History,
  KeyRound,
  Loader2,
  Power,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  SchoolClass,
  TeacherAttendanceRecord,
} from '../types/school';
import {
  DEFAULT_SUBJECT_NAMES,
  getAllAvailableClasses,
  todayIsoDate,
} from '../types/school';
import type {
  DepartmentScope,
  LoginHistoryRecord,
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
  createStaffAccountApi,
  deleteStaffAccountApi,
  fetchNextEmployeeIdApi,
  resetStaffPasswordApi,
  toggleStaffStatusApi,
  updateStaffAccountApi,
} from '../services/erpApiClient';
import { tryAutoSaveImageToDrive } from '../services/googleDriveService';

interface StaffManagementViewProps {
  authUser: AuthUser;
  staffAccounts: StaffAccountRecord[];
  roles: RoleDefinition[];
  loginHistory: LoginHistoryRecord[];
  classes: SchoolClass[];
  teacherAttendance: TeacherAttendanceRecord[];
  onRefreshData: () => Promise<void>;
}

function generateSecurePassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%&*!';
  const all = upper + lower + digits + symbols;
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  const chars: string[] = [
    upper[bytes[0] % upper.length],
    lower[bytes[1] % lower.length],
    digits[bytes[2] % digits.length],
    symbols[bytes[3] % symbols.length],
  ];
  for (let i = 4; i < length; i += 1) {
    chars.push(all[bytes[i] % all.length]);
  }
  return chars.join('');
}

function suggestUsername(fullName: string, designation: string): string {
  const cleanName = fullName
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .join('.');
  if (cleanName.length >= 3) return cleanName.slice(0, 32);
  const cleanRole = designation
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
  return (cleanRole || 'staff').slice(0, 24);
}

function compressPhotoToDataUrl(file: File, maxDim = 420): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Image processing failed.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Failed to read image.'));
    reader.readAsDataURL(file);
  });
}

const LEADERSHIP_PRESETS: Array<{
  label: string;
  designation: string;
  department: DepartmentScope;
  defaultUsername: string;
  defaultFullName: string;
  hint: string;
}> = [
  {
    label: 'President',
    designation: 'President',
    department: 'Both (School & Hostel)',
    defaultUsername: 'president',
    defaultFullName: 'School President',
    hint: 'Top Governance · School & Hostel Super Admin',
  },
  {
    label: 'Vice President',
    designation: 'Vice President',
    department: 'Both (School & Hostel)',
    defaultUsername: 'vice.president',
    defaultFullName: 'Vice President',
    hint: 'Executive Governance & Approvals (School + Hostel)',
  },
  {
    label: 'Director',
    designation: 'Director',
    department: 'Both (School & Hostel)',
    defaultUsername: 'director',
    defaultFullName: 'School Director',
    hint: 'Full Super Admin (School + Hostel)',
  },
  {
    label: 'Principal',
    designation: 'Principal',
    department: 'Both (School & Hostel)',
    defaultUsername: 'principal',
    defaultFullName: 'School Principal',
    hint: 'Academic & Campus Super Admin (School + Hostel)',
  },
  {
    label: 'Vice Principal',
    designation: 'Vice Principal',
    department: 'Both (School & Hostel)',
    defaultUsername: 'vice.principal',
    defaultFullName: 'Vice Principal',
    hint: 'Academic, Teacher & Attendance Monitoring',
  },
  {
    label: 'School Admin',
    designation: 'School Admin',
    department: 'School Management',
    defaultUsername: 'school.admin',
    defaultFullName: 'School Admin',
    hint: 'All Super Admin Options + Dedicated School Dashboard',
  },
  {
    label: 'Hostel Admin',
    designation: 'Hostel Admin',
    department: 'Hostel Management',
    defaultUsername: 'hostel.admin',
    defaultFullName: 'Hostel Admin',
    hint: 'All Super Admin Options + Dedicated Hostel Dashboard',
  },
  {
    label: 'Hostel Warden',
    designation: 'Hostel Warden',
    department: 'Hostel Management',
    defaultUsername: 'hostel.warden',
    defaultFullName: 'Hostel Warden',
    hint: 'Rooms, Roll Call, Mess, Visitors & Leaves',
  },
  {
    label: 'Accountant',
    designation: 'Accountant',
    department: 'Both (School & Hostel)',
    defaultUsername: 'accountant',
    defaultFullName: 'School Accountant',
    hint: 'School & Hostel Fees, Dues & Financial Reports',
  },
  {
    label: 'Office Assistant',
    designation: 'Office Assistant',
    department: 'School Management',
    defaultUsername: 'office.assistant',
    defaultFullName: 'Office Assistant',
    hint: 'Student Admissions, Fees & Certificates',
  },
  {
    label: 'Class Teacher',
    designation: 'Class Teacher',
    department: 'School Management',
    defaultUsername: 'class.teacher',
    defaultFullName: 'Class Teacher',
    hint: 'Assigned Class Attendance, Homework & Results',
  },
  {
    label: 'Assistant Teacher',
    designation: 'Assistant Teacher',
    department: 'School Management',
    defaultUsername: 'assistant.teacher',
    defaultFullName: 'Assistant Teacher',
    hint: 'Attendance, Homework, Timetable & Students',
  },
];

interface BatchRoleDraft {
  selected: boolean;
  designation: string;
  department: DepartmentScope;
  fullName: string;
  username: string;
  password: string;
}

interface BatchCreatedCredential {
  designation: string;
  department: DepartmentScope;
  fullName: string;
  employeeId: string;
  username: string;
  password: string;
}

export const StaffManagementView: React.FC<StaffManagementViewProps> = ({
  authUser,
  staffAccounts,
  roles,
  loginHistory,
  classes,
  teacherAttendance,
  onRefreshData,
}) => {
  const effectiveRoles = roles.length > 0 ? roles : PRESET_ROLE_DEFINITIONS;
  const availableClasses = useMemo(() => getAllAvailableClasses(classes), [classes]);

  const [subTab, setSubTab] = useState<'directory' | 'login-history' | 'attendance'>('directory');
  const [search, setSearch] = useState('');
  const [designationFilter, setDesignationFilter] = useState('ALL');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Active' | 'Inactive'>('ALL');

  // Create / Edit modal state
  const [showForm, setShowForm] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffAccountRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const [employeeId, setEmployeeId] = useState('');
  const [fullName, setFullName] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [designation, setDesignation] = useState('Assistant Teacher');
  const [isCustomDesignation, setIsCustomDesignation] = useState(false);
  const [customDesignation, setCustomDesignation] = useState('');
  const [department, setDepartment] = useState<DepartmentScope>('School Management');
  const [assignedClass, setAssignedClass] = useState('');
  const [assignedClasses, setAssignedClasses] = useState<string[]>([]);
  const [assignedSubjects, setAssignedSubjects] = useState<string[]>([]);
  const [joiningDate, setJoiningDate] = useState(todayIsoDate());
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [hasLoginAccount, setHasLoginAccount] = useState(true);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [active, setActive] = useState(true);
  const [useCustomPermissions, setUseCustomPermissions] = useState(false);
  const [customPermissions, setCustomPermissions] = useState<PermissionKey[]>(['view']);
  const [syncToTeachersDirectory, setSyncToTeachersDirectory] = useState(true);

  // One-time secure credential share dialog (never stored in plain text)
  const [shareCreds, setShareCreds] = useState<{
    fullName: string;
    employeeId: string;
    designation: string;
    department: string;
    username: string;
    password: string;
    mode: 'created' | 'reset';
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Reset password modal
  const [resetTarget, setResetTarget] = useState<StaffAccountRecord | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<StaffAccountRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Batch Multi-Role Admin ID & Password Setup modal
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchDrafts, setBatchDrafts] = useState<BatchRoleDraft[]>([]);
  const [batchCreating, setBatchCreating] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [batchCreatedSheet, setBatchCreatedSheet] = useState<BatchCreatedCredential[] | null>(null);
  const [copiedBatchAll, setCopiedBatchAll] = useState(false);

  const openBatchSetupModal = () => {
    setBatchError(null);
    const existingDesignations = new Set(
      staffAccounts.filter((s) => s.hasLoginAccount).map((s) => s.designation.toLowerCase())
    );
    const existingUsernames = new Set(
      staffAccounts.map((s) => s.username.toLowerCase()).filter(Boolean)
    );
    const drafts: BatchRoleDraft[] = LEADERSHIP_PRESETS.map((preset) => {
      const alreadyExists = existingDesignations.has(preset.designation.toLowerCase());
      let candidateUser = preset.defaultUsername;
      let suffix = 2;
      while (existingUsernames.has(candidateUser.toLowerCase())) {
        candidateUser = `${preset.defaultUsername}${suffix}`;
        suffix += 1;
      }
      return {
        selected: !alreadyExists,
        designation: preset.designation,
        department: preset.department,
        fullName: preset.defaultFullName,
        username: candidateUser,
        password: generateSecurePassword(10),
      };
    });
    setBatchDrafts(drafts);
    setBatchModalOpen(true);
  };

  const handleBatchCreateAccounts = async (e: React.FormEvent) => {
    e.preventDefault();
    setBatchError(null);
    const chosen = batchDrafts.filter((d) => d.selected);
    if (chosen.length === 0) {
      setBatchError('Please select at least one role to create.');
      return;
    }
    for (const row of chosen) {
      if (!row.fullName.trim()) {
        setBatchError(`Full Name is required for ${row.designation}.`);
        return;
      }
      if (!row.username.trim() || row.username.trim().length < 3) {
        setBatchError(`Username must be at least 3 characters for ${row.designation}.`);
        return;
      }
      if (row.password.length < 6) {
        setBatchError(`Password must be at least 6 characters for ${row.designation}.`);
        return;
      }
    }

    setBatchCreating(true);
    const createdList: BatchCreatedCredential[] = [];
    const failures: string[] = [];
    try {
      for (const row of chosen) {
        const matchedRole = effectiveRoles.find(
          (r) => r.name.toLowerCase() === row.designation.toLowerCase()
        );
        try {
          const res = await createStaffAccountApi({
            fullName: row.fullName.trim(),
            fatherName: '',
            mobile: '',
            email: '',
            designation: row.designation,
            roleCategory: matchedRole?.category || 'Management & Administration',
            department: row.department,
            assignedClass: isSuperDesignation(row.designation) ? 'ALL' : '',
            assignedClasses: [],
            assignedSubjects: [],
            joiningDate: todayIsoDate(),
            username: row.username.trim().toLowerCase(),
            password: row.password,
            hasLoginAccount: true,
            active: true,
            useCustomPermissions: false,
            customPermissions: matchedRole ? [...matchedRole.permissions] : ['view'],
            syncToTeachersDirectory: matchedRole?.category === 'Teaching Staff',
          });
          createdList.push({
            designation: res.staff.designation,
            department: res.staff.department,
            fullName: res.staff.fullName,
            employeeId: res.staff.employeeId,
            username: res.staff.username,
            password: row.password,
          });
        } catch (err) {
          failures.push(
            `${row.designation}: ${err instanceof Error ? err.message : 'Failed to create'}`
          );
        }
      }

      if (createdList.length > 0) {
        await onRefreshData();
        setBatchCreatedSheet(createdList);
        setBatchModalOpen(false);
        showToast(
          `Created ${createdList.length} role login account(s).${
            failures.length > 0 ? ` (${failures.length} skipped)` : ''
          }`
        );
      }
      if (failures.length > 0 && createdList.length === 0) {
        setBatchError(failures.join(' | '));
      }
    } finally {
      setBatchCreating(false);
    }
  };

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 4000);
  };

  const rolesByCategory = useMemo(() => {
    const groups: Record<RoleCategory, RoleDefinition[]> = {
      'Management & Administration': [],
      'Teaching Staff': [],
      'Other Staff': [],
      Custom: [],
    };
    for (const r of effectiveRoles) {
      const cat = groups[r.category] ? r.category : 'Custom';
      groups[cat].push(r);
    }
    return groups;
  }, [effectiveRoles]);

  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staffAccounts.filter((s) => {
      if (designationFilter !== 'ALL' && s.designation !== designationFilter) return false;
      if (departmentFilter !== 'ALL' && s.department !== departmentFilter) return false;
      if (statusFilter === 'Active' && !s.active) return false;
      if (statusFilter === 'Inactive' && s.active) return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.employeeId.toLowerCase().includes(q) ||
        s.username.toLowerCase().includes(q) ||
        s.designation.toLowerCase().includes(q) ||
        s.mobile.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q)
      );
    });
  }, [staffAccounts, search, designationFilter, departmentFilter, statusFilter]);

  const openCreateModal = async (preset?: {
    designation: string;
    department: DepartmentScope;
    defaultUsername?: string;
    defaultFullName?: string;
  }) => {
    setEditingStaff(null);
    setFormError(null);
    setFullName(preset?.defaultFullName || '');
    setFatherName('');
    setMobile('');
    setEmail('');
    const initDesignation = preset?.designation || 'Assistant Teacher';
    setDesignation(initDesignation);
    setIsCustomDesignation(false);
    setCustomDesignation('');
    const matchedRole = effectiveRoles.find((r) => r.name === initDesignation);
    setDepartment(preset?.department || matchedRole?.department || 'School Management');
    setAssignedClass(isSuperDesignation(initDesignation) ? 'ALL' : '');
    setAssignedClasses([]);
    setAssignedSubjects([]);
    setJoiningDate(todayIsoDate());
    setPhotoDataUrl('');
    setHasLoginAccount(true);
    setUsername(preset?.defaultUsername || '');
    const genPass = generateSecurePassword(10);
    setPassword(genPass);
    setConfirmPassword(genPass);
    setActive(true);
    setUseCustomPermissions(false);
    setCustomPermissions(matchedRole ? [...matchedRole.permissions] : ['view']);
    setSyncToTeachersDirectory(matchedRole?.category === 'Teaching Staff');
    setShowForm(true);
    try {
      const res = await fetchNextEmployeeIdApi();
      setEmployeeId(res.employeeId);
    } catch {
      setEmployeeId(`EMP-${new Date().getFullYear()}-${String(staffAccounts.length + 1).padStart(3, '0')}`);
    }
  };

  const openEditModal = (s: StaffAccountRecord) => {
    setEditingStaff(s);
    setFormError(null);
    setEmployeeId(s.employeeId);
    setFullName(s.fullName);
    setFatherName(s.fatherName);
    setMobile(s.mobile);
    setEmail(s.email);
    const known = effectiveRoles.some((r) => r.name === s.designation);
    setIsCustomDesignation(!known);
    setDesignation(known ? s.designation : '__CUSTOM__');
    setCustomDesignation(known ? '' : s.designation);
    setDepartment(s.department);
    setAssignedClass(s.assignedClass);
    setAssignedClasses(s.assignedClasses || []);
    setAssignedSubjects(s.assignedSubjects || []);
    setJoiningDate(s.joiningDate || todayIsoDate());
    setPhotoDataUrl(s.photoDataUrl || '');
    setHasLoginAccount(s.hasLoginAccount);
    setUsername(s.username);
    setPassword('');
    setConfirmPassword('');
    setActive(s.active);
    setUseCustomPermissions(s.useCustomPermissions);
    const roleDefault = effectiveRoles.find((r) => r.name === s.designation)?.permissions || ['view'];
    setCustomPermissions(
      s.useCustomPermissions && s.customPermissions.length > 0 ? [...s.customPermissions] : [...roleDefault]
    );
    setSyncToTeachersDirectory(s.roleCategory === 'Teaching Staff');
    setShowForm(true);
  };

  const handleDesignationChange = (val: string) => {
    if (val === '__CUSTOM__') {
      setIsCustomDesignation(true);
      setDesignation('__CUSTOM__');
      return;
    }
    setIsCustomDesignation(false);
    setDesignation(val);
    const matched = effectiveRoles.find((r) => r.name === val);
    if (matched) {
      setDepartment(matched.department);
      setCustomPermissions([...matched.permissions]);
      setSyncToTeachersDirectory(matched.category === 'Teaching Staff');
      if (matched.isSuperRole) {
        setAssignedClass('ALL');
        setUseCustomPermissions(false);
      }
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressPhotoToDataUrl(file);
      setPhotoDataUrl(dataUrl);
      void tryAutoSaveImageToDrive(
        { dataUrl },
        `Staff_${fullName.trim() || employeeId || 'Profile'}`,
        `Staff profile photo for ${fullName.trim() || employeeId}`
      );
    } catch {
      setFormError('Could not process profile photo. Please choose a valid JPG/PNG image.');
    }
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const finalDesignation = isCustomDesignation ? customDesignation.trim() : designation.trim();
    if (!fullName.trim()) {
      setFormError('Full Name is required.');
      return;
    }
    if (!finalDesignation) {
      setFormError('Please select or enter a Designation / Role.');
      return;
    }
    if (hasLoginAccount) {
      if (!username.trim() || username.trim().length < 3) {
        setFormError('Username must be at least 3 characters.');
        return;
      }
      if (!editingStaff || password.trim().length > 0) {
        if (password.length < 6) {
          setFormError('Password must be at least 6 characters.');
          return;
        }
        if (password !== confirmPassword) {
          setFormError('Password and Confirm Password do not match.');
          return;
        }
      }
    }

    const matchedRole = effectiveRoles.find((r) => r.name === finalDesignation);
    setSaving(true);
    try {
      const payload = {
        employeeId: employeeId.trim() || undefined,
        fullName: fullName.trim(),
        fatherName: fatherName.trim(),
        mobile: mobile.trim(),
        email: email.trim(),
        designation: finalDesignation,
        roleCategory: (matchedRole?.category || (isCustomDesignation ? 'Custom' : 'Other Staff')) as RoleCategory,
        department,
        assignedClass,
        assignedClasses,
        assignedSubjects,
        joiningDate,
        photoDataUrl,
        username: hasLoginAccount ? username.trim().toLowerCase() : '',
        password: password.trim() || undefined,
        hasLoginAccount,
        active,
        useCustomPermissions: !isSuperDesignation(finalDesignation) && useCustomPermissions,
        customPermissions,
        syncToTeachersDirectory,
      };

      if (editingStaff) {
        await updateStaffAccountApi(editingStaff.id, payload);
        showToast(`Updated staff profile for ${fullName.trim()}.`);
      } else {
        const res = await createStaffAccountApi(payload);
        if (hasLoginAccount && password) {
          setShareCreds({
            fullName: res.staff.fullName,
            employeeId: res.staff.employeeId,
            designation: res.staff.designation,
            department: res.staff.department,
            username: res.staff.username,
            password,
            mode: 'created',
          });
        }
        showToast(`Created staff account for ${res.staff.fullName} (${res.staff.employeeId}).`);
      }
      setShowForm(false);
      await onRefreshData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save staff account.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (staff: StaffAccountRecord) => {
    try {
      await toggleStaffStatusApi(staff.id, !staff.active);
      showToast(
        `${staff.fullName} account ${!staff.active ? 'activated' : 'deactivated (login blocked)'}.`
      );
      await onRefreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update status.');
    }
  };

  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError(null);
    if (resetPasswordVal.length < 6) {
      setResetError('Password must be at least 6 characters.');
      return;
    }
    setResetBusy(true);
    try {
      await resetStaffPasswordApi(resetTarget.id, resetPasswordVal);
      setShareCreds({
        fullName: resetTarget.fullName,
        employeeId: resetTarget.employeeId,
        designation: resetTarget.designation,
        department: resetTarget.department,
        username: resetTarget.username,
        password: resetPasswordVal,
        mode: 'reset',
      });
      setResetTarget(null);
      setResetPasswordVal('');
      await onRefreshData();
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setResetBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteStaffAccountApi(deleteTarget.id);
      showToast(`Deleted account for ${deleteTarget.fullName}.`);
      setDeleteTarget(null);
      await onRefreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeleting(false);
    }
  };

  const copyCredentialsText = async () => {
    if (!shareCreds) return;
    const text = [
      'S.V.N GURUKULAM RESIDENTIAL SCHOOL — Staff Login Credentials',
      `Name: ${shareCreds.fullName} (${shareCreds.employeeId})`,
      `Designation: ${shareCreds.designation} (${shareCreds.department})`,
      `Username: ${shareCreds.username}`,
      `Password: ${shareCreds.password}`,
      'Note: Please change your password after signing in from My Profile.',
    ].join('\n');
    await navigator.clipboard.writeText(text);
    setCopiedCreds(true);
    window.setTimeout(() => setCopiedCreds(false), 2500);
  };

  const activeCount = staffAccounts.filter((s) => s.active).length;
  const schoolStaffCount = staffAccounts.filter((s) => s.department !== 'Hostel Management').length;
  const hostelStaffCount = staffAccounts.filter((s) => s.department !== 'School Management').length;

  return (
    <div className="space-y-5">
      {/* Header & Primary Action */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#0b245b]">
            Staff & User Account Management
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Create individual login accounts for Director, Principal, Vice Principal, School Admin,
            Hostel Admin, teachers, wardens, and support staff with hashed passwords.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
            <span>{staffAccounts.length} Total Staff</span>
            <span>·</span>
            <span>{activeCount} Active Accounts</span>
            <span>·</span>
            <span>{schoolStaffCount} School Dept</span>
            <span>·</span>
            <span>{hostelStaffCount} Hostel Dept</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void openCreateModal()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-4 h-4 text-[#e5a91f]" />
          Create Staff Account
        </button>
      </div>

      {/* Quick Leadership & Department Admin Account Setup */}
      {(authUser.isDirectorOrPrincipal || authUser.role === 'super_admin') && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-extrabold text-[#0b245b]">
                Separate Role Admin IDs &amp; Passwords (President, Vice President, Hostel, School &amp; Staff)
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Each designation gets its own unique login ID, hashed password, and dedicated role dashboard.
              </p>
            </div>
            <button
              type="button"
              onClick={openBatchSetupModal}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b] text-xs font-extrabold cursor-pointer whitespace-nowrap shrink-0"
            >
              <KeyRound className="w-4 h-4" />
              Setup All Role IDs &amp; Passwords
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
            {LEADERSHIP_PRESETS.map((preset) => {
              const matchingAccounts = staffAccounts.filter(
                (s) => s.designation.toLowerCase() === preset.designation.toLowerCase()
              );
              const primaryAccount = matchingAccounts[0] || null;
              return (
                <div
                  key={preset.designation}
                  className={`p-3 rounded-xl border transition-colors flex flex-col justify-between gap-2 ${
                    primaryAccount
                      ? 'border-emerald-200 bg-emerald-50/35'
                      : 'border-slate-200 bg-white hover:border-[#0b245b]/50'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#0b245b]">
                        {preset.label}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded tabular-nums ${
                          primaryAccount
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {primaryAccount ? `${matchingAccounts.length} active` : 'Not set'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">{preset.hint}</div>
                    {primaryAccount && (
                      <div className="mt-1.5 text-[11px] font-mono text-slate-700 truncate">
                        @{primaryAccount.username || 'no-login'} · {primaryAccount.fullName}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 pt-1 border-t border-slate-100">
                    {primaryAccount ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget(primaryAccount);
                            setResetPasswordVal(generateSecurePassword(10));
                            setResetError(null);
                          }}
                          className="flex-1 px-2 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-bold text-[#0b245b] cursor-pointer"
                        >
                          Reset Pass
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void openCreateModal({
                              designation: preset.designation,
                              department: preset.department,
                              defaultUsername: `${preset.defaultUsername}${matchingAccounts.length + 1}`,
                              defaultFullName: '',
                            })
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer"
                        >
                          + Add
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          void openCreateModal({
                            designation: preset.designation,
                            department: preset.department,
                            defaultUsername: preset.defaultUsername,
                            defaultFullName: preset.defaultFullName,
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#0b245b] hover:bg-[#081b45] text-white text-[11px] font-bold cursor-pointer"
                      >
                        Set ID &amp; Password
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {toast && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm font-medium text-emerald-800 flex items-center justify-between">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit">
        {(
          [
            { id: 'directory', label: `Staff Accounts (${staffAccounts.length})`, icon: Users },
            { id: 'login-history', label: `Login History (${loginHistory.length})`, icon: History },
            { id: 'attendance', label: 'Staff Attendance Log', icon: Shield },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const activeTab = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab
                  ? 'bg-white text-[#0b245b] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: DIRECTORY */}
      {subTab === 'directory' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="relative md:col-span-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, ID, username..."
                className="w-full h-10 pl-9 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
              />
            </div>
            <select
              value={designationFilter}
              onChange={(e) => setDesignationFilter(e.target.value)}
              className="h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
            >
              <option value="ALL">All Designations</option>
              {effectiveRoles.map((r) => (
                <option key={r.id} value={r.name}>
                  {r.name}
                </option>
              ))}
            </select>
            <select
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              className="h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
            >
              <option value="ALL">All Departments</option>
              <option value="School Management">School Management</option>
              <option value="Hostel Management">Hostel Management</option>
              <option value="Both (School & Hostel)">Both (School & Hostel)</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'Active' | 'Inactive')}
              className="h-10 px-3 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b245b]"
            >
              <option value="ALL">All Status</option>
              <option value="Active">Active Only</option>
              <option value="Inactive">Deactivated Only</option>
            </select>
          </div>

          {filteredStaff.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <div className="text-sm font-semibold text-slate-700">
                No staff accounts match your filters yet.
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Add Director, Principal, Vice Principal, School Admin, Hostel Admin, teachers,
                accountants, or wardens using the Create Staff Account button.
              </p>
              <button
                type="button"
                onClick={() => void openCreateModal()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Add First Staff Account
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Staff Member</th>
                    <th className="py-3 px-4">Designation & Dept</th>
                    <th className="py-3 px-4">Login Account</th>
                    <th className="py-3 px-4">Classes / Subjects</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredStaff.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                            {s.photoDataUrl ? (
                              <img
                                src={s.photoDataUrl}
                                alt={s.fullName}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="text-xs font-bold text-[#0b245b]">
                                {s.fullName.slice(0, 2).toUpperCase()}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">{s.fullName}</div>
                            <div className="text-xs text-slate-500 font-mono tabular-nums">
                              {s.employeeId} {s.mobile ? `· ${s.mobile}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">{s.designation}</div>
                        <div className="text-xs text-slate-500">{s.department}</div>
                      </td>
                      <td className="py-3 px-4">
                        {s.hasLoginAccount ? (
                          <div>
                            <div className="font-mono text-xs font-semibold text-[#0b245b]">
                              @{s.username}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {s.lastLoginAt ? `Last login: ${s.lastLoginAt}` : 'Never logged in'}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">No login enabled</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <div>
                          {s.assignedClass === 'ALL'
                            ? 'All Classes'
                            : s.assignedClasses.length > 0
                              ? s.assignedClasses.join(', ')
                              : s.assignedClass || '—'}
                        </div>
                        {s.assignedSubjects.length > 0 && (
                          <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                            {s.assignedSubjects.join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`text-xs font-semibold ${
                            s.active ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {s.active ? 'Active' : 'Deactivated'}
                        </span>
                        {s.useCustomPermissions && (
                          <div className="text-[11px] text-amber-700">Custom permissions</div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(s)}
                            title="Edit Staff & Assignments"
                            className="p-2 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetTarget(s);
                              setResetPasswordVal(generateSecurePassword(10));
                              setResetError(null);
                            }}
                            title="Reset Password"
                            className="p-2 rounded-lg border border-slate-200 hover:bg-amber-50 text-amber-700 cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleActive(s)}
                            title={s.active ? 'Deactivate Account' : 'Activate Account'}
                            className={`p-2 rounded-lg border cursor-pointer ${
                              s.active
                                ? 'border-slate-200 hover:bg-red-50 text-slate-600 hover:text-red-700'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(s)}
                            title="Delete Account"
                            className="p-2 rounded-lg border border-slate-200 hover:bg-red-50 text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: LOGIN HISTORY */}
      {subTab === 'login-history' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-200">
            <h3 className="text-sm font-bold text-[#0b245b]">Staff & Admin Sign-In Audit Trail</h3>
            <p className="text-xs text-slate-500">
              Tracks every successful login, failed attempt, and blocked sign-in from deactivated accounts.
            </p>
          </div>
          {loginHistory.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No login records captured yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Timestamp</th>
                    <th className="py-2.5 px-4">User</th>
                    <th className="py-2.5 px-4">Designation & Dept</th>
                    <th className="py-2.5 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {loginHistory.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums">
                        {item.timestamp}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900">{item.fullName}</div>
                        <div className="font-mono text-xs text-slate-500">@{item.username}</div>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">
                        {item.designation} · {item.department}
                      </td>
                      <td className="py-2.5 px-4 text-xs font-semibold">
                        <span
                          className={
                            item.status === 'Success'
                              ? 'text-emerald-700'
                              : item.status === 'Blocked (Inactive)'
                                ? 'text-amber-700'
                                : 'text-red-600'
                          }
                        >
                          {item.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: STAFF ATTENDANCE SUMMARY */}
      {subTab === 'attendance' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-200">
            <h3 className="text-sm font-bold text-[#0b245b]">Recent Staff & Teacher Attendance</h3>
            <p className="text-xs text-slate-500">
              Recorded daily attendance with timestamps and editor audit notes.
            </p>
          </div>
          {teacherAttendance.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No staff attendance entries recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Staff / Teacher</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Marked By & Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {teacherAttendance.slice(0, 60).map((att) => (
                    <tr key={att.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono text-xs tabular-nums">{att.date}</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{att.teacherName}</td>
                      <td className="py-2.5 px-4 text-xs font-semibold">
                        <span
                          className={
                            att.status === 'Present'
                              ? 'text-emerald-700'
                              : att.status === 'Leave'
                                ? 'text-sky-700'
                                : att.status === 'Late'
                                  ? 'text-amber-700'
                                  : 'text-red-600'
                          }
                        >
                          {att.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">
                        {att.markedBy} · {att.markedAt}
                        {att.editedAt ? ` (Edited: ${att.editedAt})` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* CREATE / EDIT STAFF ACCOUNT MODAL */}
      {showForm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto shadow-xl">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
              <div>
                <h3 className="font-display text-lg font-bold text-[#0b245b]">
                  {editingStaff ? `Edit Staff: ${editingStaff.fullName}` : 'Create Staff & Login Account'}
                </h3>
                <p className="text-xs text-slate-500">
                  Passwords are securely hashed on the server and never stored in plain text.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="p-2 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            <form onSubmit={handleSaveStaff} className="p-5 space-y-5">
              {/* Profile Photo + Employee ID */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 pb-4 border-b border-slate-100">
                <div className="w-16 h-16 rounded-full bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                  {photoDataUrl ? (
                    <img src={photoDataUrl} alt="Staff preview" className="w-full h-full object-cover" />
                  ) : (
                    <Camera className="w-6 h-6 text-slate-400" />
                  )}
                </div>
                <div className="flex-1 space-y-1.5">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
                    <Camera className="w-3.5 h-3.5" />
                    Upload Profile Photo
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                  {photoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setPhotoDataUrl('')}
                      className="ml-2 text-xs text-red-600 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                  <div className="text-[11px] text-slate-500">
                    JPG, PNG, or WebP. Auto-backs up to Google Drive when connected.
                  </div>
                </div>
                <div className="w-full sm:w-44">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Employee ID (Auto)
                  </label>
                  <input
                    type="text"
                    required
                    value={employeeId}
                    onChange={(e) => setEmployeeId(e.target.value)}
                    className="w-full h-10 px-3 text-sm font-mono bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {/* Personal & Contact Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      if (!editingStaff && !username) {
                        setUsername(suggestUsername(e.target.value, designation));
                      }
                    }}
                    placeholder="e.g. Rajesh Kumar Sharma"
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Father&apos;s Name
                  </label>
                  <input
                    type="text"
                    value={fatherName}
                    onChange={(e) => setFatherName(e.target.value)}
                    placeholder="Father's full name"
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mobile Number
                  </label>
                  <input
                    type="tel"
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="staff@svgurukulam.edu"
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {/* Role, Department & Joining Date */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Designation / Role *
                  </label>
                  <select
                    value={isCustomDesignation ? '__CUSTOM__' : designation}
                    onChange={(e) => handleDesignationChange(e.target.value)}
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {(
                      [
                        'Management & Administration',
                        'Teaching Staff',
                        'Other Staff',
                        'Custom',
                      ] as RoleCategory[]
                    ).map((cat) =>
                      rolesByCategory[cat].length > 0 ? (
                        <optgroup key={cat} label={cat}>
                          {rolesByCategory[cat].map((r) => (
                            <option key={r.id} value={r.name}>
                              {r.name}
                            </option>
                          ))}
                        </optgroup>
                      ) : null
                    )}
                    <option value="__CUSTOM__">+ Custom Role / Designation</option>
                  </select>
                  {isCustomDesignation && (
                    <input
                      type="text"
                      required
                      value={customDesignation}
                      onChange={(e) => setCustomDesignation(e.target.value)}
                      placeholder="Enter custom role name"
                      className="mt-2 w-full h-9 px-3 text-sm border border-[#0b245b] rounded-lg"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Department *
                  </label>
                  <select
                    value={department}
                    onChange={(e) => setDepartment(e.target.value as DepartmentScope)}
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="School Management">School Management</option>
                    <option value="Hostel Management">Hostel Management</option>
                    <option value="Both (School & Hostel)">Both (School & Hostel)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Joining Date
                  </label>
                  <input
                    type="date"
                    value={joiningDate}
                    onChange={(e) => setJoiningDate(e.target.value)}
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {/* Assigned Classes & Subjects (optional) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Primary Assigned Class (Optional)
                  </label>
                  <select
                    value={assignedClass}
                    onChange={(e) => setAssignedClass(e.target.value)}
                    className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">None / Not Restricted</option>
                    <option value="ALL">ALL Classes</option>
                    {availableClasses.map((cls) => (
                      <option key={cls} value={cls}>
                        {cls}
                      </option>
                    ))}
                  </select>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {availableClasses.slice(0, 10).map((cls) => {
                      const selected = assignedClasses.includes(cls);
                      return (
                        <button
                          key={cls}
                          type="button"
                          onClick={() =>
                            setAssignedClasses((prev) =>
                              prev.includes(cls) ? prev.filter((c) => c !== cls) : [...prev, cls]
                            )
                          }
                          className={`px-2 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                            selected
                              ? 'bg-[#0b245b] text-white border-[#0b245b]'
                              : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                          }`}
                        >
                          {cls}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Assigned Subjects (Optional)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {DEFAULT_SUBJECT_NAMES.map((sub) => {
                      const selected = assignedSubjects.includes(sub);
                      return (
                        <button
                          key={sub}
                          type="button"
                          onClick={() =>
                            setAssignedSubjects((prev) =>
                              prev.includes(sub) ? prev.filter((s) => s !== sub) : [...prev, sub]
                            )
                          }
                          className={`px-2.5 py-1 rounded text-xs font-medium border cursor-pointer ${
                            selected
                              ? 'bg-[#0b245b] text-white border-[#0b245b]'
                              : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                          }`}
                        >
                          {sub}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Login Credentials Section */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-sm font-bold text-[#0b245b] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasLoginAccount}
                      onChange={(e) => setHasLoginAccount(e.target.checked)}
                      className="w-4 h-4 accent-[#0b245b]"
                    />
                    Create Portal Login Credentials (ID & Password)
                  </label>
                  <div className="flex items-center gap-3 text-xs">
                    <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                      <span>Status:</span>
                      <select
                        value={active ? 'Active' : 'Inactive'}
                        onChange={(e) => setActive(e.target.value === 'Active')}
                        className="h-8 px-2 rounded border border-slate-300 bg-white text-xs"
                      >
                        <option value="Active">Active</option>
                        <option value="Inactive">Inactive</option>
                      </select>
                    </label>
                  </div>
                </div>

                {hasLoginAccount && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-semibold text-slate-700">Username *</label>
                        <button
                          type="button"
                          onClick={() =>
                            setUsername(
                              suggestUsername(fullName, isCustomDesignation ? customDesignation : designation)
                            )
                          }
                          className="text-[11px] font-semibold text-[#0b245b] hover:underline cursor-pointer"
                        >
                          Auto Generate
                        </button>
                      </div>
                      <input
                        type="text"
                        required={hasLoginAccount}
                        value={username}
                        onChange={(e) => setUsername(e.target.value.toLowerCase())}
                        placeholder="e.g. rajesh.sharma"
                        className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-semibold text-slate-700">
                          {editingStaff ? 'New Password (optional)' : 'Password *'}
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            const p = generateSecurePassword(10);
                            setPassword(p);
                            setConfirmPassword(p);
                            setShowPassword(true);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0b245b] hover:underline cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Generate
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required={!editingStaff && hasLoginAccount}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={editingStaff ? 'Leave blank to keep' : 'Min 6 characters'}
                          className="w-full h-10 pl-3 pr-9 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Confirm Password {editingStaff ? '' : '*'}
                      </label>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required={(!editingStaff && hasLoginAccount) || password.length > 0}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Optional Individual Permissions Override */}
              {!isSuperDesignation(isCustomDesignation ? customDesignation : designation) && (
                <div className="pt-2 border-t border-slate-100 space-y-2.5">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useCustomPermissions}
                      onChange={(e) => setUseCustomPermissions(e.target.checked)}
                      className="w-4 h-4 accent-[#0b245b]"
                    />
                    Customize Individual Permissions for this Employee (overrides role defaults)
                  </label>
                  {useCustomPermissions && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                      {ALL_PERMISSIONS.map((perm) => {
                        const checked = customPermissions.includes(perm.key);
                        return (
                          <label
                            key={perm.key}
                            className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 text-xs cursor-pointer hover:bg-slate-50"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setCustomPermissions((prev) =>
                                  prev.includes(perm.key)
                                    ? prev.filter((p) => p !== perm.key)
                                    : [...prev, perm.key]
                                )
                              }
                              className="accent-[#0b245b]"
                            />
                            <span className="font-medium text-slate-700">{perm.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
                  {formError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingStaff ? 'Save Staff Changes' : 'Create Staff Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ONE-TIME SECURE CREDENTIALS SHARE MODAL */}
      {shareCreds && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-bold text-[#0b245b]">
                  {shareCreds.mode === 'created'
                    ? 'Staff Account Created'
                    : 'Password Reset Complete'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Copy and share these credentials securely now. For security, this password is
                  hashed and cannot be viewed again after closing.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareCreds(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 text-xs">Staff Name</span>
                <span className="font-semibold text-slate-900">
                  {shareCreds.fullName} ({shareCreds.employeeId})
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 text-xs">Designation</span>
                <span className="font-semibold text-slate-900">{shareCreds.designation}</span>
              </div>
              <div className="flex justify-between gap-2 pt-2 border-t border-slate-200">
                <span className="text-slate-500 text-xs">Username</span>
                <span className="font-mono font-bold text-[#0b245b]">{shareCreds.username}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 text-xs">Temporary Password</span>
                <span className="font-mono font-bold text-emerald-700">{shareCreds.password}</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => void copyCredentialsText()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
              >
                {copiedCreds ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCreds ? 'Copied!' : 'Copy Credentials'}
              </button>
              <button
                type="button"
                onClick={() => setShareCreds(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RESET PASSWORD MODAL */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmResetPassword}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#0b245b]">
                Reset Password · {resetTarget.fullName}
              </h3>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700">New Secure Password</label>
                <button
                  type="button"
                  onClick={() => setResetPasswordVal(generateSecurePassword(10))}
                  className="text-xs font-semibold text-[#0b245b] hover:underline cursor-pointer"
                >
                  Generate New
                </button>
              </div>
              <input
                type="text"
                required
                minLength={6}
                value={resetPasswordVal}
                onChange={(e) => setResetPasswordVal(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            {resetError && <div className="text-xs font-semibold text-red-600">{resetError}</div>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resetBusy}
                className="px-4 py-2 rounded-lg bg-[#0b245b] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {resetBusy ? 'Resetting...' : 'Reset & Show Credentials'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <h3 className="font-display text-lg font-bold text-red-700">
              Delete Staff Account?
            </h3>
            <p className="text-sm text-slate-600">
              Are you sure you want to permanently remove{' '}
              <strong>{deleteTarget.fullName}</strong> ({deleteTarget.employeeId} ·{' '}
              {deleteTarget.designation})? Their login access will be revoked immediately.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BATCH MULTI-ROLE ADMIN ID & PASSWORD SETUP MODAL */}
      {batchModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleBatchCreateAccounts}
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-[#0b245b] text-white">
              <div>
                <h3 className="font-display text-lg font-black">
                  Setup Separate Admin &amp; Staff IDs / Passwords
                </h3>
                <p className="text-xs text-[#fff1b8] mt-0.5">
                  Select roles to provision, customize names/usernames/passwords, and generate a one-time credentials sheet.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                className="p-1.5 rounded-lg text-white/80 hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {batchError && (
              <div className="mx-5 mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
                {batchError}
              </div>
            )}

            <div className="p-5 overflow-y-auto flex-1">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2.5 font-bold">Select</th>
                      <th className="px-3 py-2.5 font-bold">Role &amp; Department</th>
                      <th className="px-3 py-2.5 font-bold">Full Name</th>
                      <th className="px-3 py-2.5 font-bold">Login Username</th>
                      <th className="px-3 py-2.5 font-bold">Password (Hashed on Save)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {batchDrafts.map((row, idx) => (
                      <tr key={row.designation} className={row.selected ? 'bg-blue-50/35' : 'opacity-65'}>
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) =>
                              setBatchDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, selected: e.target.checked } : item
                                )
                              )
                            }
                            className="w-4 h-4 accent-[#0b245b] cursor-pointer"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-extrabold text-[#0b245b]">{row.designation}</div>
                          <div className="text-[10px] text-slate-500">{row.department}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <input
                            type="text"
                            value={row.fullName}
                            disabled={!row.selected}
                            onChange={(e) =>
                              setBatchDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, fullName: e.target.value } : item
                                )
                              )
                            }
                            className="w-full min-w-[140px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <input
                            type="text"
                            value={row.username}
                            disabled={!row.selected}
                            onChange={(e) =>
                              setBatchDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, username: e.target.value } : item
                                )
                              )
                            }
                            className="w-full min-w-[130px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono text-xs"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={row.password}
                              disabled={!row.selected}
                              onChange={(e) =>
                                setBatchDrafts((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, password: e.target.value } : item
                                  )
                                )
                              }
                              className="w-full min-w-[120px] px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono text-xs"
                            />
                            <button
                              type="button"
                              disabled={!row.selected}
                              onClick={() =>
                                setBatchDrafts((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? { ...item, password: generateSecurePassword(10) }
                                      : item
                                  )
                                )
                              }
                              title="Generate New Secure Password"
                              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer disabled:opacity-40"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-600">
                Selected: <strong>{batchDrafts.filter((d) => d.selected).length}</strong> role account(s) · Passwords are hashed securely on the server.
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBatchModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={batchCreating}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                >
                  {batchCreating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {batchCreating ? 'Creating Accounts...' : 'Create Selected Login Accounts'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ONE-TIME MASTER CREDENTIALS SHEET (AFTER BATCH CREATION) */}
      {batchCreatedSheet && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 bg-emerald-700 text-white flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-black">
                  One-Time Login Credentials Sheet ({batchCreatedSheet.length} Accounts Created)
                </h3>
                <p className="text-xs text-emerald-100 mt-0.5">
                  Copy or print these credentials now. Passwords are stored hashed and cannot be viewed again after closing.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBatchCreatedSheet(null)}
                className="p-1.5 rounded-lg text-white/85 hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1">
              <table className="w-full text-left text-xs border border-slate-200 rounded-xl overflow-hidden">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5 font-bold">Role</th>
                    <th className="px-3 py-2.5 font-bold">Name &amp; Emp ID</th>
                    <th className="px-3 py-2.5 font-bold">Username</th>
                    <th className="px-3 py-2.5 font-bold">One-Time Password</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {batchCreatedSheet.map((c) => (
                    <tr key={c.employeeId}>
                      <td className="px-3 py-2.5">
                        <div className="font-extrabold text-[#0b245b]">{c.designation}</div>
                        <div className="text-[10px] text-slate-500">{c.department}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-bold text-slate-800">{c.fullName}</div>
                        <div className="text-[10px] font-mono text-slate-500">{c.employeeId}</div>
                      </td>
                      <td className="px-3 py-2.5 font-mono font-bold text-[#0f1b33]">{c.username}</td>
                      <td className="px-3 py-2.5 font-mono font-bold text-emerald-700">{c.password}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  const text = batchCreatedSheet
                    .map(
                      (c) =>
                        `${c.designation} (${c.department}) | Name: ${c.fullName} | Emp ID: ${c.employeeId} | Username: ${c.username} | Password: ${c.password}`
                    )
                    .join('\n');
                  void navigator.clipboard.writeText(text);
                  setCopiedBatchAll(true);
                  window.setTimeout(() => setCopiedBatchAll(false), 2500);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer"
              >
                {copiedBatchAll ? <Check className="w-4 h-4 text-[#e5a91f]" /> : <Copy className="w-4 h-4 text-[#e5a91f]" />}
                {copiedBatchAll ? 'Copied All Credentials!' : 'Copy All Credentials'}
              </button>
              <button
                type="button"
                onClick={() => setBatchCreatedSheet(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer"
              >
                Done &amp; Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
