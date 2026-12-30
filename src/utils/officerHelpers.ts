import type { AuthUser, ClassAdminAccount, TeacherRecord } from '../types/school';
import type { StaffAccountRecord } from '../types/erp';

export const OFFICER_ID_PREFIX = 'officer:';

const SUPER_DESIGNATION_PATTERN =
  /\b(super\s*admin|director|principal)\b/i;

export function isOfficerId(id: string | undefined | null): boolean {
  return String(id || '').startsWith(OFFICER_ID_PREFIX);
}

export function isOfficerDesignationOrSuper(designation: string | undefined | null): boolean {
  const d = String(designation || '').trim();
  if (!d) return false;
  if (SUPER_DESIGNATION_PATTERN.test(d)) return true;
  return /principal|vice\s*principal|director|president|vice\s*president|secretary|treasurer|admin|super\s*admin|headmaster|manager|controller|officer|dean|accountant|warden|coordinator/i.test(
    d
  );
}

export function isOfficerStaffAccount(s: {
  roleCategory?: string;
  designation?: string;
}): boolean {
  if (s.roleCategory === 'Management & Administration') return true;
  return isOfficerDesignationOrSuper(s.designation);
}

export function getOfficerRankOrder(designation: string, isSuper: boolean): number {
  const d = String(designation || '').toLowerCase();
  if (d.includes('president') && !d.includes('vice')) return 1;
  if (d.includes('super admin')) return 2;
  if (d.includes('director')) return 3;
  if (d.includes('principal') && !d.includes('vice')) return 4;
  if (d.includes('vice president')) return 5;
  if (d.includes('vice principal')) return 6;
  if (
    d.includes('head administrator') ||
    d.includes('school admin') ||
    d.includes('hostel admin')
  ) {
    return 7;
  }
  if (isSuper) return 8;
  if (
    d.includes('secretary') ||
    d.includes('treasurer') ||
    d.includes('manager') ||
    d.includes('accountant')
  ) {
    return 9;
  }
  if (d.includes('class admin')) return 11;
  return 10;
}

export interface OfficerDirectoryEntry {
  /** Prefixed stable ID used in attendance & documents storage: e.g. officer:staff_xxx */
  id: string;
  rawId: string;
  source: 'staff' | 'primary_super_admin' | 'class_admin';
  name: string;
  designation: string;
  roleCategory: string;
  department: string;
  employeeId: string;
  username: string;
  phone: string;
  email: string;
  assignedClass: string;
  joiningDate: string;
  status: 'Active' | 'Inactive';
  photoDataUrl: string;
  isSuperOfficer: boolean;
  rank: number;
}

export interface PrimarySuperAdminInput {
  id: string;
  username: string;
  name: string;
  designation?: string;
  department?: string;
  employeeId?: string;
  photoDataUrl?: string;
}

/**
 * Builds the canonical ranked list of Officers (Principal, Vice Principal, Director,
 * Super Admin, School/Hostel Admin, Accountant, Warden, Class Admin, etc.) used identically
 * across Officer Attendance, Officer Documents, and backend verification.
 */
export function buildOfficerDirectoryEntries(params: {
  staffAccounts: Array<Partial<StaffAccountRecord> & { id: string }>;
  classAdmins?: Array<Partial<ClassAdminAccount> & { id: string; username: string }>;
  primarySuperAdmin?: PrimarySuperAdminInput | null;
  currentUser?: Partial<AuthUser> | null;
}): OfficerDirectoryEntry[] {
  const { staffAccounts = [], classAdmins = [], primarySuperAdmin, currentUser } = params;
  const list: OfficerDirectoryEntry[] = [];
  const seenUsernames = new Set<string>();
  const seenRawIds = new Set<string>();

  for (const s of staffAccounts) {
    if (!s || !s.id) continue;
    if (!isOfficerStaffAccount(s)) continue;
    const desig = String(s.designation || 'Officer').trim();
    const superFlag =
      SUPER_DESIGNATION_PATTERN.test(desig) && !/vice\s*principal/i.test(desig);
    list.push({
      id: `${OFFICER_ID_PREFIX}${s.id}`,
      rawId: s.id,
      source: 'staff',
      name: String(s.fullName || s.username || 'Officer').trim(),
      designation: desig,
      roleCategory: String(s.roleCategory || 'Management & Administration'),
      department: String(s.department || 'Both (School & Hostel)'),
      employeeId: String(s.employeeId || ''),
      username: String(s.username || ''),
      phone: String(s.mobile || ''),
      email: String(s.email || ''),
      assignedClass: String(s.assignedClass || ''),
      joiningDate: String(s.joiningDate || ''),
      status: s.active === false ? 'Inactive' : 'Active',
      photoDataUrl: String(s.photoDataUrl || ''),
      isSuperOfficer: superFlag,
      rank: getOfficerRankOrder(desig, superFlag),
    });
    if (s.username) seenUsernames.add(String(s.username).trim().toLowerCase());
    seenRawIds.add(s.id);
  }

  // Include primary super admin record if supplied and not already in staffAccounts
  if (primarySuperAdmin && primarySuperAdmin.id) {
    const pUserKey = String(primarySuperAdmin.username || '').trim().toLowerCase();
    if (!seenRawIds.has(primarySuperAdmin.id) && (!pUserKey || !seenUsernames.has(pUserKey))) {
      const desig = String(primarySuperAdmin.designation || 'Super Admin').trim();
      list.push({
        id: `${OFFICER_ID_PREFIX}primary_${primarySuperAdmin.id}`,
        rawId: `primary_${primarySuperAdmin.id}`,
        source: 'primary_super_admin',
        name: String(primarySuperAdmin.name || 'Super Admin').trim(),
        designation: desig,
        roleCategory: 'Management & Administration',
        department: String(primarySuperAdmin.department || 'Both (School & Hostel)'),
        employeeId: String(primarySuperAdmin.employeeId || 'ADMIN-01'),
        username: String(primarySuperAdmin.username || ''),
        phone: '',
        email: '',
        assignedClass: 'ALL',
        joiningDate: '',
        status: 'Active',
        photoDataUrl: String(primarySuperAdmin.photoDataUrl || ''),
        isSuperOfficer: true,
        rank: getOfficerRankOrder(desig, true),
      });
      if (pUserKey) seenUsernames.add(pUserKey);
      seenRawIds.add(primarySuperAdmin.id);
    }
  } else if (
    currentUser &&
    currentUser.id &&
    (currentUser.role === 'super_admin' ||
      currentUser.isDirectorOrPrincipal ||
      SUPER_DESIGNATION_PATTERN.test(String(currentUser.designation || '')))
  ) {
    const uKey = String(currentUser.username || '').trim().toLowerCase();
    if (!seenRawIds.has(currentUser.id) && (!uKey || !seenUsernames.has(uKey))) {
      const desig = String(currentUser.designation || 'Super Admin').trim();
      list.push({
        id: `${OFFICER_ID_PREFIX}primary_${currentUser.id}`,
        rawId: `primary_${currentUser.id}`,
        source: 'primary_super_admin',
        name: String(currentUser.name || 'Super Admin').trim(),
        designation: desig,
        roleCategory: 'Management & Administration',
        department: String(currentUser.department || 'Both (School & Hostel)'),
        employeeId: String(currentUser.employeeId || 'ADMIN-01'),
        username: String(currentUser.username || ''),
        phone: '',
        email: '',
        assignedClass: 'ALL',
        joiningDate: '',
        status: 'Active',
        photoDataUrl: String(currentUser.photoDataUrl || ''),
        isSuperOfficer: true,
        rank: getOfficerRankOrder(desig, true),
      });
      if (uKey) seenUsernames.add(uKey);
      seenRawIds.add(currentUser.id);
    }
  }

  // Include legacy classAdmins entries not already in staffAccounts
  for (const ca of classAdmins) {
    if (!ca || !ca.id) continue;
    const uKey = String(ca.username || '').trim().toLowerCase();
    if (uKey && seenUsernames.has(uKey)) continue;
    if (seenRawIds.has(ca.id)) continue;
    list.push({
      id: `${OFFICER_ID_PREFIX}ca_${ca.id}`,
      rawId: `ca_${ca.id}`,
      source: 'class_admin',
      name: String(ca.name || ca.classTeacherName || ca.username || 'Class Admin').trim(),
      designation: 'Class Admin',
      roleCategory: 'Management & Administration',
      department: 'School Management',
      employeeId: '',
      username: String(ca.username || ''),
      phone: '',
      email: '',
      assignedClass: String(ca.assignedClass || ''),
      joiningDate: '',
      status: ca.active === false ? 'Inactive' : 'Active',
      photoDataUrl: '',
      isSuperOfficer: false,
      rank: 11,
    });
    if (uKey) seenUsernames.add(uKey);
    seenRawIds.add(ca.id);
  }

  return list.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
}

/**
 * Adapts an OfficerDirectoryEntry into a TeacherRecord-compatible shape so
 * Officer Attendance can reuse the exact same Face Verification + Manual Register UI.
 */
export function officerEntryToAttendancePerson(officer: OfficerDirectoryEntry): TeacherRecord {
  return {
    id: officer.id,
    ownerId: officer.rawId,
    name: officer.name,
    designation: officer.designation,
    assignedClass: officer.designation,
    specialization: officer.department,
    phone: officer.phone,
    email: officer.email,
    qualification: officer.employeeId ? `ID: ${officer.employeeId}` : officer.department,
    photoDataUrl: officer.photoDataUrl,
    status: officer.status === 'Active' ? 'Active' : 'Inactive',
    createdAt: '',
    updatedAt: '',
  };
}
