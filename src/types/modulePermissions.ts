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
  | 'examination';

export interface ModulePermissionMeta {
  key: ModulePermissionKey;
  label: string;
  description: string;
  navTabId?: string;
}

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
];

export type ModulePermissionMap = Record<ModulePermissionKey, boolean>;

export interface StoredModulePermissions {
  permissions: ModulePermissionMap;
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
  },
  studentResultPublished: false, // Locked OFF until Super Admin / Teacher uploads & turns ON
};
