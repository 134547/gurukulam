import type {
  HostelFeeAdjustment,
  HostelFeeAuditLog,
  HostelFeeRateChange,
  HostelFeeReminder,
  HostelFeeSettings,
  HostelMonthlyInstallment,
  HostelPaymentTransaction,
  HostelStudentProfileExtra,
} from './hostelFee.ts';
import type { SchoolFeeModuleData } from './schoolFee.ts';
import type { AcademicCalendarSession } from './academicCalendar.ts';
import type { IdCardModuleData } from './idCard.ts';

export type PermissionKey =
  | 'view'
  | 'add'
  | 'edit'
  | 'delete'
  | 'approve'
  | 'download_reports'
  | 'export_data'
  | 'mark_attendance'
  | 'manage_students'
  | 'manage_teachers'
  | 'manage_fees'
  | 'manage_exams'
  | 'manage_school'
  | 'manage_hostel'
  | 'manage_staff'
  | 'manage_reports'
  | 'manage_settings';

export interface PermissionMeta {
  key: PermissionKey;
  label: string;
  group: 'Core' | 'School' | 'Hostel & Staff' | 'Governance';
  description: string;
}

export const ALL_PERMISSIONS: PermissionMeta[] = [
  { key: 'view', label: 'View', group: 'Core', description: 'View authorized portal dashboards & records' },
  { key: 'add', label: 'Add', group: 'Core', description: 'Create new records in allowed modules' },
  { key: 'edit', label: 'Edit', group: 'Core', description: 'Update existing records in allowed modules' },
  { key: 'delete', label: 'Delete', group: 'Core', description: 'Delete records (or request deletion approval)' },
  { key: 'approve', label: 'Approve', group: 'Governance', description: 'Approve or reject workflows & attendance corrections' },
  { key: 'download_reports', label: 'Download Reports', group: 'Core', description: 'Download PDF & analytics reports' },
  { key: 'export_data', label: 'Export Data', group: 'Core', description: 'Export Excel / CSV ledgers and sheets' },
  { key: 'mark_attendance', label: 'Mark Attendance', group: 'School', description: 'Mark student, staff, or hostel attendance' },
  { key: 'manage_students', label: 'Manage Students', group: 'School', description: 'Add, edit, and maintain student master profiles' },
  { key: 'manage_teachers', label: 'Manage Teachers', group: 'School', description: 'Manage teaching staff records & assignments' },
  { key: 'manage_fees', label: 'Manage Fees', group: 'School', description: 'Collect fees, configure structures, and track dues' },
  { key: 'manage_exams', label: 'Manage Exams', group: 'School', description: 'Manage examinations, marks, results & certificates' },
  { key: 'manage_school', label: 'Manage School', group: 'School', description: 'Manage school classes, subjects, syllabus, timetable & operations' },
  { key: 'manage_hostel', label: 'Manage Hostel', group: 'Hostel & Staff', description: 'Manage hostel rooms, admissions, meals, visitors, leaves & hostel fees' },
  { key: 'manage_staff', label: 'Manage Staff', group: 'Hostel & Staff', description: 'Create staff login accounts, reset passwords, manage roles' },
  { key: 'manage_reports', label: 'Manage Reports', group: 'Governance', description: 'Access full administrative, financial & academic reports' },
  { key: 'manage_settings', label: 'Manage Settings', group: 'Governance', description: 'Configure school settings, approval rules & system controls' },
];

export const ALL_PERMISSION_KEYS: PermissionKey[] = ALL_PERMISSIONS.map((p) => p.key);

export type RoleCategory = 'Management & Administration' | 'Teaching Staff' | 'Other Staff' | 'Custom';
export type DepartmentScope = 'School Management' | 'Hostel Management' | 'Both (School & Hostel)';

export interface RoleDefinition {
  id: string;
  name: string;
  category: RoleCategory;
  department: DepartmentScope;
  isSystem: boolean;
  isSuperRole?: boolean;
  permissions: PermissionKey[];
  description?: string;
  updatedAt?: string;
}

export const PRESET_ROLE_DEFINITIONS: RoleDefinition[] = [
  // Management & Administration
  {
    id: 'role_president',
    name: 'President',
    category: 'Management & Administration',
    department: 'Both (School & Hostel)',
    isSystem: true,
    isSuperRole: true,
    permissions: [...ALL_PERMISSION_KEYS],
    description: 'Top Institutional Governance Super Admin with complete School, Hostel, Finance, Staff & Approval control.',
  },
  {
    id: 'role_vice_president',
    name: 'Vice President',
    category: 'Management & Administration',
    department: 'Both (School & Hostel)',
    isSystem: true,
    permissions: [
      'view',
      'add',
      'edit',
      'approve',
      'download_reports',
      'export_data',
      'mark_attendance',
      'manage_students',
      'manage_teachers',
      'manage_fees',
      'manage_exams',
      'manage_school',
      'manage_hostel',
      'manage_staff',
      'manage_reports',
    ],
    description: 'Executive Governance & Operations leadership across School and Hostel departments with approval authority.',
  },
  {
    id: 'role_director',
    name: 'Director',
    category: 'Management & Administration',
    department: 'Both (School & Hostel)',
    isSystem: true,
    isSuperRole: true,
    permissions: [...ALL_PERMISSION_KEYS],
    description: 'Full Super Admin control over School & Hostel Management, staff, finance, and approvals.',
  },
  {
    id: 'role_principal',
    name: 'Principal',
    category: 'Management & Administration',
    department: 'Both (School & Hostel)',
    isSystem: true,
    isSuperRole: true,
    permissions: [...ALL_PERMISSION_KEYS],
    description: 'Full Super Admin control over Academics, School & Hostel Management, staff, and approvals.',
  },
  {
    id: 'role_vice_principal',
    name: 'Vice Principal',
    category: 'Management & Administration',
    department: 'Both (School & Hostel)',
    isSystem: true,
    permissions: [
      'view',
      'add',
      'edit',
      'approve',
      'download_reports',
      'export_data',
      'mark_attendance',
      'manage_students',
      'manage_teachers',
      'manage_exams',
      'manage_school',
      'manage_reports',
    ],
    description: 'Academic & attendance monitoring with Director/Principal configurable permissions.',
  },
  {
    id: 'role_school_admin',
    name: 'School Admin',
    category: 'Management & Administration',
    department: 'Both (School & Hostel)',
    isSystem: true,
    isSuperRole: true,
    permissions: [...ALL_PERMISSION_KEYS],
    description: 'Full School Admin with all Super Admin options, modules, settings, staff IDs, and School & Hostel controls.',
  },
  {
    id: 'role_hostel_admin',
    name: 'Hostel Admin',
    category: 'Management & Administration',
    department: 'Both (School & Hostel)',
    isSystem: true,
    isSuperRole: true,
    permissions: [...ALL_PERMISSION_KEYS],
    description: 'Full Hostel Admin with all Super Admin options, modules, settings, staff IDs, and Hostel & School controls.',
  },
  {
    id: 'role_head_administrator',
    name: 'Head Administrator',
    category: 'Management & Administration',
    department: 'Both (School & Hostel)',
    isSystem: true,
    permissions: [
      'view',
      'add',
      'edit',
      'download_reports',
      'export_data',
      'mark_attendance',
      'manage_students',
      'manage_teachers',
      'manage_school',
      'manage_hostel',
      'manage_reports',
    ],
  },
  {
    id: 'role_office_manager',
    name: 'Office Manager',
    category: 'Management & Administration',
    department: 'School Management',
    isSystem: true,
    permissions: [
      'view',
      'add',
      'edit',
      'download_reports',
      'export_data',
      'manage_students',
      'manage_fees',
      'manage_reports',
    ],
  },
  {
    id: 'role_office_assistant',
    name: 'Office Assistant',
    category: 'Management & Administration',
    department: 'School Management',
    isSystem: true,
    permissions: [
      'view',
      'add',
      'edit',
      'download_reports',
      'manage_students',
      'manage_fees',
      'manage_exams',
      'manage_reports',
    ],
  },
  {
    id: 'role_accountant',
    name: 'Accountant',
    category: 'Management & Administration',
    department: 'Both (School & Hostel)',
    isSystem: true,
    permissions: [
      'view',
      'add',
      'edit',
      'download_reports',
      'export_data',
      'manage_fees',
      'manage_reports',
    ],
  },
  {
    id: 'role_fee_controller',
    name: 'Fee Controller',
    category: 'Management & Administration',
    department: 'Both (School & Hostel)',
    isSystem: true,
    permissions: [
      'view',
      'add',
      'edit',
      'delete',
      'download_reports',
      'export_data',
      'manage_students',
      'manage_fees',
      'manage_reports',
    ],
    description: 'Dedicated Fee Dashboard controller managing student admissions, class bills, external fees, payments, receipts, and full hisab.',
  },
  {
    id: 'role_receptionist',
    name: 'Receptionist',
    category: 'Management & Administration',
    department: 'School Management',
    isSystem: true,
    permissions: ['view', 'add', 'manage_students'],
  },
  {
    id: 'role_hostel_warden',
    name: 'Hostel Warden',
    category: 'Management & Administration',
    department: 'Hostel Management',
    isSystem: true,
    permissions: [
      'view',
      'add',
      'edit',
      'download_reports',
      'mark_attendance',
      'manage_hostel',
    ],
  },
  {
    id: 'role_assistant_warden',
    name: 'Assistant Warden',
    category: 'Management & Administration',
    department: 'Hostel Management',
    isSystem: true,
    permissions: ['view', 'add', 'mark_attendance', 'manage_hostel'],
  },
  {
    id: 'role_librarian',
    name: 'Librarian',
    category: 'Management & Administration',
    department: 'School Management',
    isSystem: true,
    permissions: ['view', 'add', 'edit', 'download_reports'],
  },
  {
    id: 'role_transport_incharge',
    name: 'Transport In-charge',
    category: 'Management & Administration',
    department: 'School Management',
    isSystem: true,
    permissions: ['view', 'add', 'edit', 'download_reports'],
  },

  // Teaching Staff
  {
    id: 'role_senior_teacher',
    name: 'Senior Teacher',
    category: 'Teaching Staff',
    department: 'School Management',
    isSystem: true,
    permissions: [
      'view',
      'add',
      'edit',
      'download_reports',
      'mark_attendance',
      'manage_students',
      'manage_exams',
    ],
  },
  {
    id: 'role_class_teacher',
    name: 'Class Teacher',
    category: 'Teaching Staff',
    department: 'School Management',
    isSystem: true,
    permissions: [
      'view',
      'add',
      'edit',
      'download_reports',
      'mark_attendance',
      'manage_students',
      'manage_exams',
    ],
  },
  {
    id: 'role_assistant_teacher',
    name: 'Assistant Teacher',
    category: 'Teaching Staff',
    department: 'School Management',
    isSystem: true,
    permissions: ['view', 'add', 'mark_attendance', 'download_reports'],
  },
  {
    id: 'role_subject_teacher',
    name: 'Subject Teacher',
    category: 'Teaching Staff',
    department: 'School Management',
    isSystem: true,
    permissions: ['view', 'add', 'edit', 'mark_attendance', 'manage_exams'],
  },
  {
    id: 'role_substitute_teacher',
    name: 'Substitute Teacher',
    category: 'Teaching Staff',
    department: 'School Management',
    isSystem: true,
    permissions: ['view', 'mark_attendance'],
  },
  {
    id: 'role_pe_teacher',
    name: 'Physical Education Teacher',
    category: 'Teaching Staff',
    department: 'School Management',
    isSystem: true,
    permissions: ['view', 'add', 'mark_attendance'],
  },
  {
    id: 'role_computer_teacher',
    name: 'Computer Teacher',
    category: 'Teaching Staff',
    department: 'School Management',
    isSystem: true,
    permissions: ['view', 'add', 'edit', 'mark_attendance', 'manage_exams'],
  },
  {
    id: 'role_other_teacher',
    name: 'Other Teacher',
    category: 'Teaching Staff',
    department: 'School Management',
    isSystem: true,
    permissions: ['view', 'add', 'mark_attendance'],
  },

  // Other Staff
  {
    id: 'role_lab_assistant',
    name: 'Lab Assistant',
    category: 'Other Staff',
    department: 'School Management',
    isSystem: true,
    permissions: ['view', 'add'],
  },
  {
    id: 'role_hostel_staff',
    name: 'Hostel Staff',
    category: 'Other Staff',
    department: 'Hostel Management',
    isSystem: true,
    permissions: ['view', 'mark_attendance', 'manage_hostel'],
  },
  {
    id: 'role_security_guard',
    name: 'Security Guard',
    category: 'Other Staff',
    department: 'Both (School & Hostel)',
    isSystem: true,
    permissions: ['view'],
  },
  {
    id: 'role_maintenance_staff',
    name: 'Maintenance Staff',
    category: 'Other Staff',
    department: 'Both (School & Hostel)',
    isSystem: true,
    permissions: ['view'],
  },
  {
    id: 'role_other_staff',
    name: 'Other Staff',
    category: 'Other Staff',
    department: 'School Management',
    isSystem: true,
    permissions: ['view'],
  },
];

export interface StaffAccountRecord {
  id: string;
  employeeId: string;
  fullName: string;
  fatherName: string;
  mobile: string;
  email: string;
  designation: string;
  roleCategory: RoleCategory;
  department: DepartmentScope;
  assignedClass: string; // '' or 'ALL' or primary class
  assignedClasses: string[];
  assignedSubjects: string[];
  joiningDate: string;
  photoDataUrl?: string;
  username: string;
  hasLoginAccount: boolean;
  active: boolean;
  useCustomPermissions: boolean;
  customPermissions: PermissionKey[];
  linkedTeacherId?: string;
  lastLoginAt?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface LoginHistoryRecord {
  id: string;
  userId: string;
  username: string;
  fullName: string;
  designation: string;
  department: string;
  status: 'Success' | 'Blocked (Inactive)' | 'Failed';
  timestamp: string;
  isoTimestamp: string;
  userAgent?: string;
}

export interface AttendanceCorrectionRequest {
  id: string;
  targetType: 'student' | 'staff';
  targetDate: string;
  targetId: string; // studentId or teacherId/staffId
  targetName: string;
  className: string;
  section: string;
  currentStatus: 'Present' | 'Absent' | 'Late' | 'Leave';
  requestedStatus: 'Present' | 'Absent' | 'Late' | 'Leave';
  reason: string;
  requestedBy: string;
  requestedById: string;
  requestedAt: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
}

// ---------- HOSTEL MANAGEMENT (LINKED TO COMMON STUDENT DATABASE) ----------

export interface HostelRoom {
  id: string;
  wingBlock: string;
  roomNo: string;
  floor: string;
  roomType: 'Boys' | 'Girls' | 'Junior' | 'Senior' | 'Staff';
  totalBeds: number;
  monthlyFee: number;
  wardenName: string;
  status: 'Active' | 'Maintenance' | 'Closed';
  notes?: string;
  updatedAt: string;
}

export interface HostelAllocation {
  id: string;
  studentId: string; // Foreign key to StudentRecord.id (NO duplicate student profiles)
  studentName: string;
  className: string;
  section: string;
  rollNo: string;
  roomId: string;
  hostelName?: string;
  wingBlock: string;
  roomNo: string;
  bedNo: string;
  monthlyHostelFee: number;
  feeHistory?: HostelFeeRateChange[];
  admittedOn: string;
  guardianPhone: string;
  status: 'Active' | 'Vacated';
  vacatedOn?: string;
  leavingReason?: string;
  finalOutstandingOnLeave?: number;
  notes?: string;
  updatedBy: string;
  updatedAt: string;
}

export interface HostelAttendanceEntry {
  studentId: string;
  studentName: string;
  roomNo: string;
  status: 'Present' | 'Absent' | 'Leave';
}

export interface HostelAttendanceRecord {
  id: string;
  date: string;
  shift: 'Morning' | 'Night Roll Call';
  presentCount: number;
  absentCount: number;
  leaveCount: number;
  totalCount: number;
  entries: HostelAttendanceEntry[];
  markedBy: string;
  markedAt: string;
  editedAt?: string;
}

export interface HostelFeePayment {
  id: string;
  amount: number;
  date: string;
  monthLabel: string;
  mode: 'Cash' | 'UPI' | 'Bank Transfer' | 'Cheque' | 'Other';
  receiptNo: string;
  note?: string;
  recordedBy: string;
  recordedAt: string;
}

export interface HostelFeeRecord {
  studentId: string;
  monthlyFee: number;
  annualDue: number;
  discount: number;
  paidAmount: number;
  payments: HostelFeePayment[];
  updatedAt: string;
}

export interface HostelMealRecord {
  id: string;
  date: string;
  mealType: 'Breakfast' | 'Lunch' | 'Evening Snacks' | 'Dinner';
  menu: string;
  studentsServed: number;
  qualityRemark: string;
  recordedBy: string;
  recordedAt: string;
}

export interface HostelVisitorRecord {
  id: string;
  studentId: string;
  studentName: string;
  roomNo: string;
  visitorName: string;
  relation: string;
  phone: string;
  idProofNo: string;
  visitDate: string;
  inTime: string;
  outTime: string;
  purpose: string;
  approvedBy: string;
  recordedAt: string;
}

export interface HostelLeaveRecord {
  id: string;
  studentId: string;
  studentName: string;
  roomNo: string;
  fromDate: string;
  toDate: string;
  reason: string;
  guardianName: string;
  guardianPhone: string;
  status: 'Pending' | 'Approved' | 'Returned' | 'Rejected';
  approvedBy?: string;
  recordedAt: string;
}

export interface HostelComplaintRecord {
  id: string;
  studentId?: string;
  studentName: string;
  roomNo: string;
  category: 'Food / Mess' | 'Room / Maintenance' | 'Discipline' | 'Health / Medical' | 'Other';
  description: string;
  priority: 'Low' | 'Medium' | 'High';
  status: 'Open' | 'In Progress' | 'Resolved';
  resolutionNote?: string;
  reportedBy: string;
  reportedAt: string;
  resolvedBy?: string;
  resolvedAt?: string;
}

export interface HostelExpenseRecord {
  id: string;
  date: string;
  category: 'Groceries & Mess' | 'Electricity & Water' | 'Maintenance' | 'Staff & Misc' | 'Medical' | 'Furniture';
  title: string;
  amount: number;
  paymentMode: 'Cash' | 'UPI' | 'Bank Transfer' | 'Cheque';
  vendor?: string;
  note?: string;
  recordedBy: string;
  recordedAt: string;
}

export interface HostelModuleData {
  rooms: HostelRoom[];
  allocations: HostelAllocation[];
  attendance: HostelAttendanceRecord[];
  fees: HostelFeeRecord[];
  meals: HostelMealRecord[];
  visitors: HostelVisitorRecord[];
  leaves: HostelLeaveRecord[];
  complaints: HostelComplaintRecord[];
  expenses: HostelExpenseRecord[];
  profiles?: HostelStudentProfileExtra[];
  installments?: HostelMonthlyInstallment[];
  payments?: HostelPaymentTransaction[];
  adjustments?: HostelFeeAdjustment[];
  reminders?: HostelFeeReminder[];
  auditLogs?: HostelFeeAuditLog[];
  feeSettings?: HostelFeeSettings;
}

// ---------- APPROVAL WORKFLOW ENGINE ----------

export type ApprovalActionType =
  | 'student_admission_cancel'
  | 'student_delete'
  | 'fee_adjustment'
  | 'fee_refund'
  | 'financial_correction'
  | 'staff_account_change'
  | 'role_permission_change'
  | 'hostel_room_change'
  | 'admin_action';

export type ApprovalMode = 'director_only' | 'principal_only' | 'both_required' | 'auto_approved';

export interface ApprovalRule {
  actionType: ApprovalActionType;
  label: string;
  department: DepartmentScope;
  mode: ApprovalMode;
  updatedAt?: string;
}

export const DEFAULT_APPROVAL_RULES: ApprovalRule[] = [
  { actionType: 'student_admission_cancel', label: 'Student Admission Cancellation', department: 'School Management', mode: 'both_required' },
  { actionType: 'student_delete', label: 'Student Record Deletion', department: 'School Management', mode: 'both_required' },
  { actionType: 'fee_adjustment', label: 'Fee Adjustments & Discounts', department: 'Both (School & Hostel)', mode: 'principal_only' },
  { actionType: 'fee_refund', label: 'Fee Refunds', department: 'Both (School & Hostel)', mode: 'director_only' },
  { actionType: 'financial_correction', label: 'Financial Corrections', department: 'Both (School & Hostel)', mode: 'both_required' },
  { actionType: 'staff_account_change', label: 'Staff Account Changes', department: 'Both (School & Hostel)', mode: 'principal_only' },
  { actionType: 'role_permission_change', label: 'Role & Permission Changes', department: 'Both (School & Hostel)', mode: 'director_only' },
  { actionType: 'hostel_room_change', label: 'Hostel Room Changes', department: 'Hostel Management', mode: 'auto_approved' },
  { actionType: 'admin_action', label: 'Important Administrative Actions', department: 'Both (School & Hostel)', mode: 'principal_only' },
];

export interface ApprovalDecisionEntry {
  approverId: string;
  approverName: string;
  approverDesignation: string;
  decision: 'Approved' | 'Rejected';
  comment: string;
  decidedAt: string;
}

export interface ApprovalRequestRecord {
  id: string;
  actionType: ApprovalActionType;
  title: string;
  department: DepartmentScope;
  details: string;
  targetStudentId?: string;
  targetRef?: string;
  amount?: number;
  requiredMode: ApprovalMode;
  status: 'Pending' | 'Partially Approved' | 'Approved' | 'Rejected' | 'Auto-Approved';
  requestedById: string;
  requestedByName: string;
  requestedByDesignation: string;
  requestedAt: string;
  decisions: ApprovalDecisionEntry[];
  finalizedAt?: string;
}

// ---------- TIMETABLE & HOMEWORK ----------

export type WeekDay = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';

export const SCHOOL_WEEK_DAYS: WeekDay[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export interface TimetableSlot {
  id: string;
  className: string;
  section: string;
  dayOfWeek: WeekDay;
  periodNo: number;
  startTime: string;
  endTime: string;
  subject: string;
  teacherName: string;
  room: string;
  updatedBy: string;
  updatedAt: string;
}

export interface HomeworkRecord {
  id: string;
  className: string;
  section: string;
  subject: string;
  title: string;
  description: string;
  assignedDate: string;
  dueDate: string;
  assignedBy: string;
  assignedByDesignation: string;
  status: 'Active' | 'Completed';
  createdAt: string;
}

export type SmsDeliveryStatus =
  | 'Sent'
  | 'Queued (Gateway Not Configured)'
  | 'Failed'
  | 'Skipped (No Phone)';

export interface AutoSmsDispatchLog {
  id: string;
  uniqueKey: string; // `${studentId}::${scope}::${cycleIndex}` for automatic, or `manual_...`
  studentId: string;
  studentName: string;
  className: string;
  fatherName?: string;
  phone: string;
  scope: 'School' | 'Hostel';
  admissionDate: string; // YYYY-MM-DD
  cycleIndex: number; // 1, 2, 3...
  cycleCompletionDate: string; // YYYY-MM-DD
  dueAmount: number;
  message: string;
  provider: string;
  deliveryStatus: SmsDeliveryStatus;
  providerMessageId?: string;
  providerStatus?: string;
  providerErrorCode?: string;
  providerStatusUpdatedAt?: string;
  errorDetail?: string;
  triggerType: 'Auto Scheduler' | 'Manual Sync' | 'Manual Send' | 'Test SMS';
  triggeredBy: string;
  sentAt: string;
  sentAtIso: string;
}

export interface TwilioWebhookEventRecord {
  id: string;
  eventKind: 'status_callback' | 'incoming_sms';
  messageSid: string;
  status: string;
  fromMasked: string;
  toMasked: string;
  errorCode?: string;
  errorMessage?: string;
  numSegments?: string;
  body?: string;
  matchedOutboundLogId?: string;
  receivedAtIso: string;
}

export interface AutoSmsDueCandidate {
  uniqueKey: string;
  studentId: string;
  studentName: string;
  className: string;
  fatherName: string;
  phone: string;
  scope: 'School' | 'Hostel';
  admissionDate: string;
  cycleIndex: number;
  cycleCompletionDate: string;
  daysUntilOrSince: number; // 0 = today, >0 = days since completed, <0 = upcoming in days
  dueAmount: number;
  isPaidOrSettled: boolean;
  eligibleForAutoSms: boolean;
  alreadyDispatchedStatus?: SmsDeliveryStatus;
  alreadyDispatchedAt?: string;
  messagePreview: string;
}

export interface SmsGatewayPublicStatus {
  smsEnabled: boolean;
  autoMonthlySmsEnabled: boolean;
  autoMonthlySmsScope: 'both' | 'school' | 'hostel';
  autoMonthlySmsOnlyIfPending: boolean;
  provider: string;
  senderId: string;
  gatewayConfigured: boolean;
  statusCallbackConfigured?: boolean;
  twilioConfigured?: boolean;
  msg91DltMissing?: boolean;
  missingEnvHint: string;
}

export interface ErpBootstrapPayload {
  staffAccounts: StaffAccountRecord[];
  roles: RoleDefinition[];
  loginHistory: LoginHistoryRecord[];
  attendanceCorrections: AttendanceCorrectionRequest[];
  hostel: HostelModuleData;
  schoolFees?: SchoolFeeModuleData;
  approvalRules: ApprovalRule[];
  approvalRequests: ApprovalRequestRecord[];
  homework: HomeworkRecord[];
  timetable: TimetableSlot[];
  academicCalendars?: AcademicCalendarSession[];
  idCards?: IdCardModuleData;
}

export function isSuperDesignation(designation?: string): boolean {
  const norm = (designation || '').trim().toLowerCase();
  return (
    norm === 'president' ||
    norm === 'director' ||
    norm === 'principal' ||
    norm === 'school admin' ||
    norm === 'hostel admin' ||
    norm === 'super admin'
  );
}

export function hasUserPermission(
  user: { role?: string; designation?: string; permissions?: PermissionKey[]; isDirectorOrPrincipal?: boolean } | null | undefined,
  perm: PermissionKey
): boolean {
  if (!user) return false;
  if (user.isDirectorOrPrincipal || user.role === 'super_admin' || isSuperDesignation(user.designation)) {
    return true;
  }
  return Array.isArray(user.permissions) && user.permissions.includes(perm);
}

export function hasAnyPermission(
  user: { role?: string; designation?: string; permissions?: PermissionKey[]; isDirectorOrPrincipal?: boolean } | null | undefined,
  perms: PermissionKey[]
): boolean {
  if (!user) return false;
  if (user.isDirectorOrPrincipal || user.role === 'super_admin' || isSuperDesignation(user.designation)) {
    return true;
  }
  return perms.some((p) => Array.isArray(user.permissions) && user.permissions.includes(p));
}
