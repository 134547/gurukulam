export type ModulePermissionKey =
  | 'roles'
  | 'uploadPdf'
  | 'idCards'
  | 'certificates'
  | 'rankHolders'
  | 'reports'
  | 'approvals'
  | 'grades'
  | 'results'
  | 'onlineAdmission'
  | 'chat'
  | 'examination'
  | 'studentLogin';

export interface ModulePermissionMeta {
  key: ModulePermissionKey;
  label: string;
  description: string;
  navTabId?: string;
}

export interface CustomModulePermission {
  key: string;
  label: string;
  description: string;
  navTabId?: string;
  isCustom: true;
}

export const PROTECTED_NAV_TABS = new Set<string>(['dashboard', 'settings', 'profile']);

export const EXTRA_PORTAL_MODULE_CATALOG: Array<{
  navTabId: string;
  label: string;
  description: string;
}> = [
  {
    navTabId: 'students',
    label: 'Students',
    description: 'Student directory, admissions & student profile records.',
  },
  {
    navTabId: 'teachers',
    label: 'Teachers',
    description: 'Teachers list, staff info & faculty management.',
  },
  {
    navTabId: 'teacher-documents',
    label: 'Teacher Docs',
    description: 'Teachers certificates, degrees & qualification documents vault.',
  },
  {
    navTabId: 'profiles',
    label: 'Profiles',
    description: 'Combined Students & Teachers profile cards directory.',
  },
  {
    navTabId: 'student-users',
    label: 'Student Users',
    description: 'Student login usernames & passwords directory.',
  },
  {
    navTabId: 'staff-attendance',
    label: 'Staff Attendance',
    description: 'Teachers & staff daily attendance register.',
  },
  {
    navTabId: 'attendance',
    label: 'Student Attendance',
    description: 'Class-wise daily student attendance register.',
  },
  {
    navTabId: 'classes',
    label: 'Classes',
    description: 'School classes & class teacher assignments.',
  },
  {
    navTabId: 'subjects',
    label: 'Subjects',
    description: 'Class-wise subjects & marking scheme setup.',
  },
  {
    navTabId: 'timetable',
    label: 'Timetable',
    description: 'Daily & weekly class period timetable.',
  },
  {
    navTabId: 'homework',
    label: 'Homework',
    description: 'Daily homework assignments for classes.',
  },
  {
    navTabId: 'syllabus',
    label: 'Syllabus',
    description: 'Class-wise syllabus & course tracker.',
  },
  {
    navTabId: 'videos',
    label: 'Videos',
    description: 'Class-wise & school-wide learning video uploads.',
  },
  {
    navTabId: 'monthly-tests',
    label: 'Monthly Tests',
    description: 'Monthly test records & subject marks management.',
  },
  {
    navTabId: 'academic-calendar',
    label: 'Academic Calendar',
    description: 'School events, holidays & exam calendar.',
  },
  {
    navTabId: 'hostel',
    label: 'Hostel Management',
    description: 'Hostel rooms, attendance, meals, visitors & expenses.',
  },
  {
    navTabId: 'activity-logs',
    label: 'Activity Logs',
    description: 'Portal audit history & staff action logs.',
  },
];

export const MODULE_PERMISSION_LIST: ModulePermissionMeta[] = [
  {
    key: 'roles',
    label: 'Role & Permission',
    description: 'Staff roles, access scopes aur permission management module.',
    navTabId: 'roles-permissions',
  },
  {
    key: 'uploadPdf',
    label: 'Upload PDF',
    description: 'Result PDF / scanned marksheet upload & auto-save archive.',
    navTabId: 'upload',
  },
  {
    key: 'idCards',
    label: 'ID Card',
    description: 'Student aur staff ID card generator & bulk print module.',
    navTabId: 'id-cards',
  },
  {
    key: 'certificates',
    label: 'Certificate',
    description: 'Transfer, Character, Bonafide & Merit certificate maker.',
    navTabId: 'certificates',
  },
  {
    key: 'rankHolders',
    label: 'Rank Holder',
    description: 'Class-wise Top 1st, 2nd, 3rd toppers & rank holders list.',
    navTabId: 'rank-holders',
  },
  {
    key: 'reports',
    label: 'Report',
    description: 'School analytics, summary & downloadable Excel/PDF reports.',
    navTabId: 'reports',
  },
  {
    key: 'approvals',
    label: 'Approval',
    description: 'Leave, staff, admission aur request approvals center.',
    navTabId: 'approvals',
  },
  {
    key: 'grades',
    label: 'Grade',
    description: 'Student grade scales & exam grading management.',
    navTabId: 'grade',
  },
  {
    key: 'results',
    label: 'Result',
    description: 'Result maker, result list aur Student Portal result access.',
    navTabId: 'results',
  },
  {
    key: 'onlineAdmission',
    label: 'Online Admission',
    description: 'Public online admission form aur application submission.',
  },
  {
    key: 'chat',
    label: 'Chat',
    description: 'Student class group chat & same-class personal messaging.',
  },
  {
    key: 'examination',
    label: 'Examination',
    description: 'Exam schedule, exam categories aur test management.',
    navTabId: 'examinations',
  },
  {
    key: 'studentLogin',
    label: 'Student Login Button',
    description: 'Home page aur Login page par Student Login button ON/OFF karein. OFF karne par button chhup jayega aur student login band rahega.',
  },
];

export type ModulePermissionMap = Record<ModulePermissionKey, boolean> & Record<string, boolean>;

export interface StoredModulePermissions {
  permissions: ModulePermissionMap;
  customModules?: CustomModulePermission[];
  /** Separate publish button so Student Dashboard shows results ONLY after upload + ON */
  studentResultPublished: boolean;
  updatedBy?: string;
  updatedAt?: string;
}

export const DEFAULT_MODULE_PERMISSIONS: StoredModulePermissions = {
  permissions: {
    roles: true,
    uploadPdf: true,
    idCards: true,
    certificates: true,
    rankHolders: true,
    reports: true,
    approvals: true,
    grades: true,
    results: true,
    onlineAdmission: true,
    chat: false, // Locked OFF until Super Admin grants permission
    examination: true,
    studentLogin: true, // Super Admin can toggle OFF to hide Student Login button & block logins
  },
  customModules: [],
  studentResultPublished: false, // Locked OFF until Super Admin / Teacher uploads & turns ON
};
