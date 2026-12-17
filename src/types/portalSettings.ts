import {
  DEFAULT_ATTENDANCE_WINDOWS,
  sanitizeAttendanceWindows,
  type AttendanceTimeSlot,
  type SchoolSettings,
} from './school.ts';

export type SettingsModuleKey =
  | 'general'
  | 'academic'
  | 'userRole'
  | 'attendance'
  | 'feesPayment'
  | 'examination'
  | 'timetable'
  | 'notification'
  | 'parentStudent'
  | 'transport'
  | 'hostel'
  | 'library'
  | 'homework'
  | 'certificate'
  | 'documentFile'
  | 'appearance'
  | 'calendarHoliday'
  | 'backupRecovery'
  | 'securityPrivacy'
  | 'systemActivity';

export type SettingsCategory =
  | 'Core Admin'
  | 'Academics & Exams'
  | 'Finance & Ops'
  | 'System & Security';

export interface SettingsModuleMeta {
  number: number;
  key: SettingsModuleKey;
  title: string;
  shortTitle: string;
  subtitle: string;
  category: SettingsCategory;
  sensitive: boolean;
  keywords: string[];
  accentBg: string;
  accentText: string;
}

export const SENSITIVE_SETTINGS_MODULES: readonly SettingsModuleKey[] = [
  'general',
  'userRole',
  'feesPayment',
  'notification',
  'parentStudent',
  'documentFile',
  'backupRecovery',
  'securityPrivacy',
  'systemActivity',
] as const;

export const PORTAL_SETTINGS_MODULES: SettingsModuleMeta[] = [
  {
    number: 1,
    key: 'general',
    title: 'General Settings',
    shortTitle: 'General Settings',
    subtitle: 'School details, logo & branding',
    category: 'Core Admin',
    sensitive: true,
    keywords: ['school', 'profile', 'logo', 'branding', 'affiliation', 'principal', 'signature', 'watermark', 'contact', 'address'],
    accentBg: 'bg-blue-50',
    accentText: 'text-blue-700',
  },
  {
    number: 2,
    key: 'academic',
    title: 'Academic Settings',
    shortTitle: 'Academic Settings',
    subtitle: 'Session, promotion, roll & form fields',
    category: 'Academics & Exams',
    sensitive: false,
    keywords: ['session', 'year', 'promotion', 'detention', 'admission', 'roll', 'prefix', 'custom fields', 'aadhaar', 'blood group', 'classes'],
    accentBg: 'bg-emerald-50',
    accentText: 'text-emerald-700',
  },
  {
    number: 3,
    key: 'userRole',
    title: 'Staff & User Account Management',
    shortTitle: 'Staff & User Accounts',
    subtitle: 'Role IDs, passwords, staff accounts & RBAC',
    category: 'Core Admin',
    sensitive: true,
    keywords: ['staff', 'user', 'account', 'password', 'id', 'roles', 'permissions', 'rbac', 'president', 'director', 'principal', 'teacher', 'accountant', 'warden', 'hostel admin', 'school admin', 'access'],
    accentBg: 'bg-violet-50',
    accentText: 'text-violet-700',
  },
  {
    number: 4,
    key: 'attendance',
    title: 'Attendance Settings',
    shortTitle: 'Attendance Settings',
    subtitle: 'Daily/period rules & biometric sync',
    category: 'Academics & Exams',
    sensitive: false,
    keywords: ['attendance', 'biometric', 'rfid', 'late', 'half-day', 'absent', 'face', 'timing', 'window'],
    accentBg: 'bg-teal-50',
    accentText: 'text-teal-700',
  },
  {
    number: 5,
    key: 'feesPayment',
    title: 'Fees & Payment Management',
    shortTitle: 'Fees & Payment',
    subtitle: 'Class fees, student payments & rules',
    category: 'Finance & Ops',
    sensitive: true,
    keywords: ['fees', 'class fees', 'student fees', 'collection', 'payment', 'installment', 'fine', 'late', 'discount', 'sibling', 'scholarship', 'upi', 'razorpay', 'gateway', 'receipt'],
    accentBg: 'bg-amber-50',
    accentText: 'text-amber-700',
  },
  {
    number: 6,
    key: 'examination',
    title: 'Examination Settings',
    shortTitle: 'Examination Settings',
    subtitle: 'Exam rules, grace marks & grading',
    category: 'Academics & Exams',
    sensitive: false,
    keywords: ['exam', 'grading', 'grade', 'marks', 'passing', 'grace', 'weightage', 'result', 'co-scholastic'],
    accentBg: 'bg-indigo-50',
    accentText: 'text-indigo-700',
  },
  {
    number: 7,
    key: 'timetable',
    title: 'Timetable Settings',
    shortTitle: 'Timetable Settings',
    subtitle: 'School hours, periods & proxy rules',
    category: 'Academics & Exams',
    sensitive: false,
    keywords: ['timetable', 'periods', 'schedule', 'break', 'lunch', 'substitution', 'proxy', 'working days'],
    accentBg: 'bg-cyan-50',
    accentText: 'text-cyan-700',
  },
  {
    number: 8,
    key: 'notification',
    title: 'Notification Settings',
    shortTitle: 'Notification Settings',
    subtitle: 'SMS, Email, WhatsApp & templates',
    category: 'Core Admin',
    sensitive: true,
    keywords: ['sms', 'whatsapp', 'email', 'smtp', 'dlt', 'alert', 'reminder', 'template', 'notice'],
    accentBg: 'bg-rose-50',
    accentText: 'text-rose-700',
  },
  {
    number: 9,
    key: 'parentStudent',
    title: 'Parent & Student Settings',
    shortTitle: 'Parent & Student',
    subtitle: 'Portal visibility, accounts & access',
    category: 'Core Admin',
    sensitive: true,
    keywords: ['parent', 'student', 'portal', 'visibility', 'result publish', 'bus tracking', 'ledger'],
    accentBg: 'bg-sky-50',
    accentText: 'text-sky-700',
  },
  {
    number: 10,
    key: 'transport',
    title: 'Transport Settings',
    shortTitle: 'Transport Settings',
    subtitle: 'Bus routes, stops, drivers & GPS',
    category: 'Finance & Ops',
    sensitive: false,
    keywords: ['transport', 'bus', 'route', 'stop', 'driver', 'gps', 'vehicle', 'tracking'],
    accentBg: 'bg-yellow-50',
    accentText: 'text-yellow-700',
  },
  {
    number: 11,
    key: 'hostel',
    title: 'Hostel Settings',
    shortTitle: 'Hostel Settings',
    subtitle: 'Residential dorms, warden & mess',
    category: 'Finance & Ops',
    sensitive: false,
    keywords: ['hostel', 'residential', 'rooms', 'dorm', 'mess', 'warden', 'curfew', 'outpass'],
    accentBg: 'bg-emerald-50',
    accentText: 'text-emerald-700',
  },
  {
    number: 12,
    key: 'library',
    title: 'Library Settings',
    shortTitle: 'Library Settings',
    subtitle: 'Book borrow limits & overdue fines',
    category: 'Finance & Ops',
    sensitive: false,
    keywords: ['library', 'books', 'issue', 'return', 'fine', 'overdue', 'isbn', 'barcode'],
    accentBg: 'bg-blue-50',
    accentText: 'text-blue-700',
  },
  {
    number: 13,
    key: 'homework',
    title: 'Homework & Assignment Settings',
    shortTitle: 'Homework Settings',
    subtitle: 'Assignments, submissions & grading',
    category: 'Academics & Exams',
    sensitive: false,
    keywords: ['homework', 'assignment', 'submission', 'attachment', 'late', 'rubric'],
    accentBg: 'bg-purple-50',
    accentText: 'text-purple-700',
  },
  {
    number: 14,
    key: 'certificate',
    title: 'Certificate Settings',
    shortTitle: 'Certificate Settings',
    subtitle: 'Marksheet, TC, Bonafide & ID Cards',
    category: 'Academics & Exams',
    sensitive: false,
    keywords: ['certificate', 'bonafide', 'tc', 'transfer', 'character', 'id card', 'qr', 'barcode', 'report card', 'template'],
    accentBg: 'bg-teal-50',
    accentText: 'text-teal-700',
  },
  {
    number: 15,
    key: 'documentFile',
    title: 'Document & File Settings',
    shortTitle: 'Document Settings',
    subtitle: 'Uploads, checklist & PDF storage',
    category: 'Finance & Ops',
    sensitive: true,
    keywords: ['document', 'file', 'upload', 'storage', 'pdf', 'checklist', 'retention', 'aadhaar'],
    accentBg: 'bg-orange-50',
    accentText: 'text-orange-700',
  },
  {
    number: 16,
    key: 'appearance',
    title: 'Appearance & Theme Settings',
    shortTitle: 'Appearance Settings',
    subtitle: 'Theme palette, typography & format',
    category: 'System & Security',
    sensitive: false,
    keywords: ['appearance', 'theme', 'design', 'color', 'navy', 'gold', 'font', 'date format', 'print'],
    accentBg: 'bg-fuchsia-50',
    accentText: 'text-fuchsia-700',
  },
  {
    number: 17,
    key: 'calendarHoliday',
    title: 'Academic Calendar & Holiday Settings',
    shortTitle: 'Academic Calendar',
    subtitle: 'Annual calendar report, holidays & PTM',
    category: 'Academics & Exams',
    sensitive: false,
    keywords: ['calendar', 'academic calendar', 'annual', 'holiday', 'ptm', 'event', 'weekend', 'gazetted', 'schedule', 'hostel', 'pdf'],
    accentBg: 'bg-green-50',
    accentText: 'text-green-700',
  },
  {
    number: 18,
    key: 'backupRecovery',
    title: 'Backup & Recovery Settings',
    shortTitle: 'Backup & Recovery',
    subtitle: 'Auto-backup, cloud & Excel export',
    category: 'System & Security',
    sensitive: true,
    keywords: ['backup', 'recovery', 'cloud', 'export', 'excel', 'json', 'snapshot', 'restore'],
    accentBg: 'bg-blue-50',
    accentText: 'text-blue-700',
  },
  {
    number: 19,
    key: 'securityPrivacy',
    title: 'Security & Privacy Settings',
    shortTitle: 'Security Settings',
    subtitle: '2FA, password rules & staff HR policy',
    category: 'System & Security',
    sensitive: true,
    keywords: ['security', 'privacy', '2fa', 'password', 'lockout', 'timeout', 'payroll', 'leave', 'hra', 'pf'],
    accentBg: 'bg-emerald-50',
    accentText: 'text-emerald-700',
  },
  {
    number: 20,
    key: 'systemActivity',
    title: 'System & Activity Settings',
    shortTitle: 'System Settings',
    subtitle: 'Audit logs, maintenance & defaults',
    category: 'System & Security',
    sensitive: true,
    keywords: ['system', 'activity', 'audit', 'logs', 'maintenance', 'timezone', 'language'],
    accentBg: 'bg-indigo-50',
    accentText: 'text-indigo-700',
  },
];

export interface CustomFormFieldItem {
  id: string;
  label: string;
  target: 'Student' | 'Staff' | 'Both';
  type: 'Text' | 'Dropdown' | 'Date' | 'Number';
  required: boolean;
  options?: string;
}

export interface RolePermissionMatrixRow {
  role: string;
  description: string;
  students: 'full' | 'edit' | 'view' | 'none';
  results: 'full' | 'edit' | 'view' | 'none';
  fees: 'full' | 'edit' | 'view' | 'none';
  attendance: 'full' | 'edit' | 'view' | 'none';
  settings: 'full' | 'assigned' | 'view' | 'none';
}

export interface FeeHeadItem {
  id: string;
  name: string;
  frequency: 'Monthly' | 'Quarterly' | 'Annual' | 'One-Time';
  active: boolean;
}

export interface GradingScaleBand {
  grade: string;
  minPercent: number;
  maxPercent: number;
  remark: string;
}

export interface TransportRouteItem {
  id: string;
  routeName: string;
  vehicleNo: string;
  driverName: string;
  driverPhone: string;
  stops: string;
  monthlyFee: number;
}

export interface CalendarEventItem {
  id: string;
  title: string;
  date: string;
  type: 'Gazetted Holiday' | 'PTM' | 'School Event' | 'Exam';
}

export interface PortalSettingsConfig {
  general: {
    schoolName: string;
    shortName: string;
    motto: string;
    affiliationNo: string;
    boardType: 'CBSE' | 'ICSE' | 'State Board (JAC)' | 'Residential Gurukul';
    address: string;
    phone: string;
    email: string;
    website: string;
    principalName: string;
    principalSignatureLabel: string;
    showWatermarkOnDocs: boolean;
    syncBrandingToDocuments: boolean;
    headerBannerNote: string;
    footerReceiptNote: string;
  };
  academic: {
    activeSession: string;
    sessionStartDate: string;
    sessionEndDate: string;
    lockPastSessions: boolean;
    autoPromoteEnabled: boolean;
    minAttendanceForPromotion: number;
    minPassPercentageForPromotion: number;
    maxFailedSubjectsAllowed: number;
    admissionPrefix: string;
    admissionNextNumber: number;
    admissionNumberDigits: number;
    rollNumberRule: 'merit' | 'alphabetical' | 'admission_date';
    defaultMaxClassCapacity: number;
    customFormFields: CustomFormFieldItem[];
  };
  userRole: {
    enforceRolePermissions: boolean;
    principalFullControl: boolean;
    restrictTeacherCrossClassEdit: boolean;
    teacherViewableModules: SettingsModuleKey[];
    teacherEditableModules: SettingsModuleKey[];
    roleMatrix: RolePermissionMatrixRow[];
  };
  attendance: {
    mode: 'daily' | 'period_wise';
    attendanceTimeEnabled: boolean;
    attendanceStartTime: string;
    attendanceEndTime: string;
    attendanceWindows: AttendanceTimeSlot[];
    lateThresholdMinutes: number;
    halfDayCutoffTime: string;
    autoMarkAbsentAfterCutoff: boolean;
    biometricSyncEnabled: boolean;
    biometricVendor: 'eSSL' | 'ZKTeco' | 'Matrix' | 'RFID Smart Gate';
    biometricEndpointUrl: string;
    requireTeacherFaceVerification: boolean;
    autoAlertParentsOnAbsent: boolean;
  };
  feesPayment: {
    installmentCycle: 'Monthly' | 'Quarterly' | 'Half-Yearly' | 'Annual';
    dueDayOfMonth: number;
    receiptPrefix: string;
    nextReceiptNo: number;
    siblingDiscountPercent: number;
    meritScholarshipPercent: number;
    lateFineEnabled: boolean;
    lateFineGraceDays: number;
    lateFineType: 'per_day' | 'fixed';
    lateFineAmount: number;
    lateFineMaxCap: number;
    onlinePaymentEnabled: boolean;
    gatewayProvider: 'Razorpay' | 'PayU' | 'PhonePe UPI' | 'Cashfree';
    gatewayMode: 'Test' | 'Live';
    merchantId: string;
    upiVpaId: string;
    autoEmailReceipt: boolean;
    feeHeads: FeeHeadItem[];
  };
  examination: {
    defaultExam: string;
    passPercentage: number;
    resultCreationEnabled: boolean;
    examCategories: string[];
    graceMarksEnabled: boolean;
    maxGraceMarks: number;
    maxSubjectsForGrace: number;
    unitTestWeightage: number;
    halfYearlyWeightage: number;
    finalExamWeightage: number;
    includeCoScholasticGrades: boolean;
    gradingScale: GradingScaleBand[];
  };
  timetable: {
    workingDays: string[];
    schoolStartTime: string;
    schoolEndTime: string;
    assemblyDurationMins: number;
    periodsPerDay: number;
    periodDurationMins: number;
    lunchBreakAfterPeriod: number;
    lunchDurationMins: number;
    autoProxyEnabled: boolean;
    maxProxyPeriodsPerDay: number;
    prioritizeSameSubjectProxy: boolean;
  };
  notification: {
    smsEnabled: boolean;
    smsProvider: 'MSG91' | 'Fast2SMS' | 'Textlocal' | 'Twilio' | 'Custom Webhook';
    smsSenderId: string;
    dltEntityId: string;
    dltTemplateId: string;
    autoMonthlySmsEnabled: boolean;
    autoMonthlySmsScope: 'both' | 'school' | 'hostel';
    autoMonthlySmsOnlyIfPending: boolean;
    autoMonthlySmsTemplate: string;
    whatsappEnabled: boolean;
    whatsappBusinessNumber: string;
    emailEnabled: boolean;
    smtpHost: string;
    smtpPort: number;
    fromEmail: string;
    triggerAbsenteeAlert: boolean;
    triggerFeeReminder: boolean;
    triggerFeeReceipt: boolean;
    triggerExamSchedule: boolean;
    triggerResultPublished: boolean;
    triggerEmergencyNotice: boolean;
    absenteeTemplate: string;
    feeReminderTemplate: string;
  };
  parentStudent: {
    allowPublicResultLookup: boolean;
    showMarksAndReportPdf: boolean;
    showFeeLedger: boolean;
    allowOnlineFeePayment: boolean;
    showAttendanceStatus: boolean;
    showHomeworkPanel: boolean;
    showLiveBusTracking: boolean;
    showHolidayCalendar: boolean;
    showTeacherContacts: boolean;
    lockResultsUntilPublished: boolean;
  };
  transport: {
    enabled: boolean;
    gpsTrackingEnabled: boolean;
    gpsProvider: 'TrackSolid' | 'Fleetx' | 'Loconav' | 'Custom GPS';
    stopArrivalAlertMinutes: number;
    routes: TransportRouteItem[];
  };
  hostel: {
    enabled: boolean;
    blocks: string[];
    defaultDormCapacity: number;
    wardenName: string;
    wardenPhone: string;
    monthlyHostelFee: number;
    monthlyMessFee: number;
    curfewTime: string;
    requireParentApprovalForOutpass: boolean;
    messBreakfastTime: string;
    messLunchTime: string;
    messDinnerTime: string;
  };
  library: {
    enabled: boolean;
    maxBooksStudent: number;
    maxBooksStaff: number;
    studentIssueDays: number;
    staffIssueDays: number;
    overdueFinePerDay: number;
    maxOverdueFine: number;
    lostBookPenaltyMultiplier: number;
    allowReservations: boolean;
    barcodeScannerEnabled: boolean;
  };
  homework: {
    enabled: boolean;
    maxAttachmentMb: number;
    allowedFormats: string[];
    defaultSubmissionDays: number;
    allowLateSubmission: boolean;
    notifyParentsOnAssign: boolean;
    gradingStyle: 'Marks' | 'Grades' | 'Remarks Only';
  };
  certificate: {
    reportCardStyle: 'SV Gurukulam Official' | 'Royal Navy Editorial';
    showWatermark: boolean;
    showPrincipalSignature: boolean;
    showClassTeacherSignature: boolean;
    showPhysicalParams: boolean;
    tcPrefix: string;
    bonafidePrefix: string;
    characterPrefix: string;
    certificateFooterNote: string;
    idCardOrientation: 'Vertical' | 'Horizontal';
    idCardCodeType: 'QR Code' | 'Barcode' | 'Both';
    idCardShowBloodGroup: boolean;
    idCardEmergencyPhone: string;
    idCardBatchPerA4: '8' | '10';
  };
  documentFile: {
    maxUploadMb: number;
    allowedExtensions: string[];
    autoArchiveResultPdfs: boolean;
    retentionYears: number;
    mandatoryStudentDocs: string[];
  };
  appearance: {
    themePreset: 'Royal Navy & Flame Gold' | 'Midnight Sapphire' | 'Classic Slate Navy';
    sidebarCompact: boolean;
    fontScale: 'Standard' | 'Comfortable' | 'Large';
    dateFormat: 'DD/MM/YYYY' | 'DD Mon YYYY' | 'YYYY-MM-DD';
    currencySymbol: string;
    highContrastPrintMode: boolean;
  };
  calendarHoliday: {
    weekendRule: 'Sunday Only' | 'Sunday + 2nd & 4th Saturday' | 'Saturday & Sunday';
    notifyOnNewEvent: boolean;
    events: CalendarEventItem[];
  };
  backupRecovery: {
    autoBackupEnabled: boolean;
    frequency: 'Daily' | 'Weekly' | 'Monthly';
    scheduledTime: string;
    retentionCount: number;
    includePdfArchive: boolean;
    lastBackupAt: string;
  };
  securityPrivacy: {
    enforce2FAForAdmins: boolean;
    sessionTimeoutMinutes: number;
    minPasswordLength: number;
    requireStrongPassword: boolean;
    maxFailedLoginAttempts: number;
    lockoutMinutes: number;
    maskParentPhoneForTeachers: boolean;
    casualLeaveQuota: number;
    medicalLeaveQuota: number;
    earnedLeaveQuota: number;
    hraPercent: number;
    pfPercent: number;
    lateDeductionAfterCount: number;
  };
  systemActivity: {
    maintenanceMode: boolean;
    maintenanceMessage: string;
    auditLogRetentionDays: number;
    logLevel: 'All Actions' | 'Admin & Security Only';
    timezone: string;
    portalLanguage: 'English' | 'English + Hinglish Labels';
    autoSyncRollOnResultSave: boolean;
  };
  updatedAt?: string;
  updatedBy?: string;
}

export function createDefaultPortalSettings(
  schoolSettings?: Partial<SchoolSettings>
): PortalSettingsConfig {
  return {
    general: {
      schoolName:
        schoolSettings?.schoolName || 'Swami Vivekanand Gurukulam Residential School',
      shortName: schoolSettings?.shortName || 'SV Gurukulam',
      motto: schoolSettings?.motto || 'विद्या ददाति विनयम्',
      affiliationNo: schoolSettings?.affiliationNo || '1518002',
      boardType: 'Residential Gurukul',
      address:
        schoolSettings?.address ||
        'Near Block, Behind the Pintu Hotel, Chainpur, Palamu, Jharkhand',
      phone: '+91 98350 00000',
      email: 'office@svgurukulam.edu.in',
      website: 'https://svgurukulam.edu.in',
      principalName: 'Shamshad Ansari',
      principalSignatureLabel: 'Principal, SV Gurukulam Residential School',
      showWatermarkOnDocs: true,
      syncBrandingToDocuments: true,
      headerBannerNote: 'Residential Discipline · Holistic Modern & Gurukul Education',
      footerReceiptNote: 'Computer generated official school document. Valid without wet seal.',
    },
    academic: {
      activeSession: schoolSettings?.defaultSession || '2026-27',
      sessionStartDate: '2026-04-01',
      sessionEndDate: '2027-03-31',
      lockPastSessions: true,
      autoPromoteEnabled: true,
      minAttendanceForPromotion: 75,
      minPassPercentageForPromotion: schoolSettings?.passPercentage ?? 33,
      maxFailedSubjectsAllowed: 1,
      admissionPrefix: 'SVN/2026/',
      admissionNextNumber: 101,
      admissionNumberDigits: 3,
      rollNumberRule: 'merit',
      defaultMaxClassCapacity: 45,
      customFormFields: [
        {
          id: 'cf_blood',
          label: 'Blood Group',
          target: 'Both',
          type: 'Dropdown',
          required: false,
          options: 'A+, A-, B+, B-, O+, O-, AB+, AB-',
        },
        {
          id: 'cf_aadhaar',
          label: 'Aadhaar / ID Number',
          target: 'Both',
          type: 'Text',
          required: false,
        },
        {
          id: 'cf_category',
          label: 'Category',
          target: 'Student',
          type: 'Dropdown',
          required: false,
          options: 'General, OBC, SC, ST, EWS',
        },
        {
          id: 'cf_prev_school',
          label: 'Previous School Name',
          target: 'Student',
          type: 'Text',
          required: false,
        },
      ],
    },
    userRole: {
      enforceRolePermissions: true,
      principalFullControl: true,
      restrictTeacherCrossClassEdit: true,
      teacherViewableModules: [
        'academic',
        'attendance',
        'examination',
        'timetable',
        'homework',
        'certificate',
        'appearance',
        'calendarHoliday',
      ],
      teacherEditableModules: ['homework', 'appearance'],
      roleMatrix: [
        {
          role: 'Principal / Super Admin',
          description: 'Full institutional control over all modules, fees, backups & security',
          students: 'full',
          results: 'full',
          fees: 'full',
          attendance: 'full',
          settings: 'full',
        },
        {
          role: 'Class Admin / Teacher',
          description: 'Manage assigned class students, marks, attendance & assigned settings',
          students: 'edit',
          results: 'edit',
          fees: 'none',
          attendance: 'edit',
          settings: 'assigned',
        },
        {
          role: 'Accountant',
          description: 'Fee collection, receipt generation & financial exports',
          students: 'view',
          results: 'none',
          fees: 'full',
          attendance: 'none',
          settings: 'view',
        },
        {
          role: 'Librarian',
          description: 'Book catalog, student/staff issue logs & overdue fine rules',
          students: 'view',
          results: 'none',
          fees: 'none',
          attendance: 'none',
          settings: 'assigned',
        },
        {
          role: 'Parent & Student',
          description: 'Read-only access to published results, attendance & notices',
          students: 'view',
          results: 'view',
          fees: 'view',
          attendance: 'view',
          settings: 'none',
        },
      ],
    },
    attendance: {
      mode: 'daily',
      attendanceTimeEnabled: schoolSettings?.attendanceTimeEnabled ?? true,
      attendanceStartTime: schoolSettings?.attendanceStartTime || '08:30',
      attendanceEndTime: schoolSettings?.attendanceEndTime || '17:30',
      attendanceWindows: sanitizeAttendanceWindows(
        schoolSettings?.attendanceWindows || DEFAULT_ATTENDANCE_WINDOWS
      ),
      lateThresholdMinutes: 15,
      halfDayCutoffTime: '11:30',
      autoMarkAbsentAfterCutoff: false,
      biometricSyncEnabled: false,
      biometricVendor: 'eSSL',
      biometricEndpointUrl: '',
      requireTeacherFaceVerification: true,
      autoAlertParentsOnAbsent: true,
    },
    feesPayment: {
      installmentCycle: 'Monthly',
      dueDayOfMonth: 10,
      receiptPrefix: 'SVN-FEE-2026-',
      nextReceiptNo: 1001,
      siblingDiscountPercent: 10,
      meritScholarshipPercent: 15,
      lateFineEnabled: true,
      lateFineGraceDays: 5,
      lateFineType: 'per_day',
      lateFineAmount: 10,
      lateFineMaxCap: 300,
      onlinePaymentEnabled: false,
      gatewayProvider: 'Razorpay',
      gatewayMode: 'Test',
      merchantId: '',
      upiVpaId: 'svgurukulam@sbi',
      autoEmailReceipt: true,
      feeHeads: [
        { id: 'fh_tuition', name: 'Tuition Fee', frequency: 'Monthly', active: true },
        { id: 'fh_admission', name: 'Admission / Session Fee', frequency: 'Annual', active: true },
        { id: 'fh_exam', name: 'Examination Fee', frequency: 'Annual', active: true },
        { id: 'fh_computer', name: 'Computer & Lab Fee', frequency: 'Monthly', active: true },
        { id: 'fh_transport', name: 'Transport Fee', frequency: 'Monthly', active: true },
        { id: 'fh_hostel', name: 'Hostel & Mess Fee', frequency: 'Monthly', active: true },
      ],
    },
    examination: {
      defaultExam: schoolSettings?.defaultExam || 'HALF YEARLY EXAMINATION',
      passPercentage: schoolSettings?.passPercentage ?? 33,
      resultCreationEnabled: schoolSettings?.resultCreationEnabled ?? true,
      examCategories: ['MIDDLE EXAMINATION', 'HALF YEARLY EXAMINATION', 'FINAL YEAR EXAMINATION'],
      graceMarksEnabled: false,
      maxGraceMarks: 5,
      maxSubjectsForGrace: 2,
      unitTestWeightage: 20,
      halfYearlyWeightage: 30,
      finalExamWeightage: 50,
      includeCoScholasticGrades: true,
      gradingScale: [
        { grade: 'A+', minPercent: 80, maxPercent: 100, remark: 'Outstanding' },
        { grade: 'A', minPercent: 70, maxPercent: 79, remark: 'Excellent' },
        { grade: 'B+', minPercent: 60, maxPercent: 69, remark: 'Very Good' },
        { grade: 'B', minPercent: 50, maxPercent: 59, remark: 'Good' },
        { grade: 'C', minPercent: 40, maxPercent: 49, remark: 'Satisfactory' },
        { grade: 'D', minPercent: 0, maxPercent: 39, remark: 'Needs Improvement' },
      ],
    },
    timetable: {
      workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
      schoolStartTime: '08:00',
      schoolEndTime: '14:00',
      assemblyDurationMins: 20,
      periodsPerDay: 8,
      periodDurationMins: 40,
      lunchBreakAfterPeriod: 4,
      lunchDurationMins: 30,
      autoProxyEnabled: true,
      maxProxyPeriodsPerDay: 2,
      prioritizeSameSubjectProxy: true,
    },
    notification: {
      smsEnabled: false,
      smsProvider: 'Fast2SMS',
      smsSenderId: 'SVGRKL',
      dltEntityId: '',
      dltTemplateId: '',
      autoMonthlySmsEnabled: true,
      autoMonthlySmsScope: 'both',
      autoMonthlySmsOnlyIfPending: true,
      autoMonthlySmsTemplate:
        'Namaste {parent_name}, {student_name} ({class}) ke admission ka {month_count} month ({cycle_date}) pura ho gaya hai. Kripya {fee_type} ₹{due_amount} jama kar dein. - {school_name}',
      whatsappEnabled: false,
      whatsappBusinessNumber: '',
      emailEnabled: false,
      smtpHost: 'smtp.gmail.com',
      smtpPort: 587,
      fromEmail: 'notices@svgurukulam.edu.in',
      triggerAbsenteeAlert: true,
      triggerFeeReminder: true,
      triggerFeeReceipt: true,
      triggerExamSchedule: true,
      triggerResultPublished: true,
      triggerEmergencyNotice: true,
      absenteeTemplate:
        'Dear Parent, your ward {student_name} ({class}) was marked Absent on {date}. - SV Gurukulam',
      feeReminderTemplate:
        'Reminder: Fee balance of ₹{due_amount} for {student_name} ({class}) is due by {date}. - SV Gurukulam',
    },
    parentStudent: {
      allowPublicResultLookup: true,
      showMarksAndReportPdf: true,
      showFeeLedger: true,
      allowOnlineFeePayment: false,
      showAttendanceStatus: true,
      showHomeworkPanel: true,
      showLiveBusTracking: false,
      showHolidayCalendar: true,
      showTeacherContacts: true,
      lockResultsUntilPublished: false,
    },
    transport: {
      enabled: true,
      gpsTrackingEnabled: false,
      gpsProvider: 'TrackSolid',
      stopArrivalAlertMinutes: 10,
      routes: [
        {
          id: 'rt_chainpur',
          routeName: 'Route 1 — Chainpur Bazar Loop',
          vehicleNo: 'JH-03-AB-4521',
          driverName: 'Ramesh Yadav',
          driverPhone: '9835112233',
          stops: 'Chainpur Chowk, Block Gate, Pintu Hotel, Gurukul Campus',
          monthlyFee: 600,
        },
        {
          id: 'rt_daltonganj',
          routeName: 'Route 2 — Medininagar Road',
          vehicleNo: 'JH-03-CD-7812',
          driverName: 'Suresh Verma',
          driverPhone: '9835445566',
          stops: 'Shahpur, Koyal Bridge, Chainpur Bypass, Gurukul Campus',
          monthlyFee: 850,
        },
      ],
    },
    hostel: {
      enabled: true,
      blocks: ['Senior Boys Wing', 'Junior Boys Dorm', 'Girls Residential Wing'],
      defaultDormCapacity: 8,
      wardenName: 'Acharya Devendra Sharma',
      wardenPhone: '9835778899',
      monthlyHostelFee: 2500,
      monthlyMessFee: 1800,
      curfewTime: '20:30',
      requireParentApprovalForOutpass: true,
      messBreakfastTime: '07:15',
      messLunchTime: '13:15',
      messDinnerTime: '20:00',
    },
    library: {
      enabled: true,
      maxBooksStudent: 3,
      maxBooksStaff: 6,
      studentIssueDays: 14,
      staffIssueDays: 30,
      overdueFinePerDay: 5,
      maxOverdueFine: 200,
      lostBookPenaltyMultiplier: 1.5,
      allowReservations: true,
      barcodeScannerEnabled: true,
    },
    homework: {
      enabled: true,
      maxAttachmentMb: 10,
      allowedFormats: ['PDF', 'JPG/PNG', 'DOCX'],
      defaultSubmissionDays: 3,
      allowLateSubmission: true,
      notifyParentsOnAssign: true,
      gradingStyle: 'Grades',
    },
    certificate: {
      reportCardStyle: 'SV Gurukulam Official',
      showWatermark: true,
      showPrincipalSignature: true,
      showClassTeacherSignature: true,
      showPhysicalParams: true,
      tcPrefix: 'SVN/TC/2026/',
      bonafidePrefix: 'SVN/BON/2026/',
      characterPrefix: 'SVN/CHR/2026/',
      certificateFooterNote: 'Verified from official school admission register.',
      idCardOrientation: 'Vertical',
      idCardCodeType: 'QR Code',
      idCardShowBloodGroup: true,
      idCardEmergencyPhone: '+91 98350 00000',
      idCardBatchPerA4: '8',
    },
    documentFile: {
      maxUploadMb: 10,
      allowedExtensions: ['PDF', 'JPG', 'PNG', 'XLSX', 'DOCX'],
      autoArchiveResultPdfs: true,
      retentionYears: 7,
      mandatoryStudentDocs: [
        'Birth Certificate',
        'Aadhaar Card Copy',
        'Passport Size Photograph',
        'Transfer Certificate (Class 2+)',
      ],
    },
    appearance: {
      themePreset: 'Royal Navy & Flame Gold',
      sidebarCompact: false,
      fontScale: 'Standard',
      dateFormat: 'DD Mon YYYY',
      currencySymbol: '₹',
      highContrastPrintMode: true,
    },
    calendarHoliday: {
      weekendRule: 'Sunday Only',
      notifyOnNewEvent: true,
      events: [
        {
          id: 'ev_indep',
          title: 'Independence Day Celebration',
          date: '2026-08-15',
          type: 'Gazetted Holiday',
        },
        {
          id: 'ev_ptm1',
          title: 'Half Yearly Parent-Teacher Meeting (PTM)',
          date: '2026-10-28',
          type: 'PTM',
        },
        {
          id: 'ev_diwali',
          title: 'Diwali & Chhath Vacation',
          date: '2026-11-08',
          type: 'Gazetted Holiday',
        },
        {
          id: 'ev_rep',
          title: 'Republic Day Parade',
          date: '2027-01-26',
          type: 'Gazetted Holiday',
        },
      ],
    },
    backupRecovery: {
      autoBackupEnabled: true,
      frequency: 'Daily',
      scheduledTime: '23:00',
      retentionCount: 15,
      includePdfArchive: true,
      lastBackupAt: '',
    },
    securityPrivacy: {
      enforce2FAForAdmins: false,
      sessionTimeoutMinutes: 60,
      minPasswordLength: 8,
      requireStrongPassword: true,
      maxFailedLoginAttempts: 5,
      lockoutMinutes: 15,
      maskParentPhoneForTeachers: false,
      casualLeaveQuota: 12,
      medicalLeaveQuota: 10,
      earnedLeaveQuota: 15,
      hraPercent: 15,
      pfPercent: 12,
      lateDeductionAfterCount: 3,
    },
    systemActivity: {
      maintenanceMode: false,
      maintenanceMessage: 'Portal is undergoing scheduled maintenance. Please check back shortly.',
      auditLogRetentionDays: 180,
      logLevel: 'All Actions',
      timezone: 'Asia/Kolkata (IST)',
      portalLanguage: 'English + Hinglish Labels',
      autoSyncRollOnResultSave: true,
    },
  };
}

export function mergePortalSettingsWithDefaults(
  raw: Partial<PortalSettingsConfig> | null | undefined,
  schoolSettings?: Partial<SchoolSettings>
): PortalSettingsConfig {
  const defaults = createDefaultPortalSettings(schoolSettings);
  if (!raw || typeof raw !== 'object') return defaults;

  return {
    general: {
      ...defaults.general,
      ...(raw.general || {}),
      // Always keep synced school_settings canonical values in sync when present
      schoolName: schoolSettings?.schoolName || raw.general?.schoolName || defaults.general.schoolName,
      shortName: schoolSettings?.shortName || raw.general?.shortName || defaults.general.shortName,
      motto: schoolSettings?.motto ?? raw.general?.motto ?? defaults.general.motto,
      affiliationNo:
        schoolSettings?.affiliationNo ?? raw.general?.affiliationNo ?? defaults.general.affiliationNo,
      address: schoolSettings?.address ?? raw.general?.address ?? defaults.general.address,
    },
    academic: {
      ...defaults.academic,
      ...(raw.academic || {}),
      activeSession:
        schoolSettings?.defaultSession ||
        raw.academic?.activeSession ||
        defaults.academic.activeSession,
      customFormFields: Array.isArray(raw.academic?.customFormFields)
        ? raw.academic.customFormFields
        : defaults.academic.customFormFields,
    },
    userRole: {
      ...defaults.userRole,
      ...(raw.userRole || {}),
      teacherViewableModules: Array.isArray(raw.userRole?.teacherViewableModules)
        ? raw.userRole.teacherViewableModules
        : defaults.userRole.teacherViewableModules,
      teacherEditableModules: Array.isArray(raw.userRole?.teacherEditableModules)
        ? raw.userRole.teacherEditableModules
        : defaults.userRole.teacherEditableModules,
      roleMatrix: Array.isArray(raw.userRole?.roleMatrix)
        ? raw.userRole.roleMatrix
        : defaults.userRole.roleMatrix,
    },
    attendance: {
      ...defaults.attendance,
      ...(raw.attendance || {}),
      attendanceTimeEnabled:
        schoolSettings?.attendanceTimeEnabled ??
        raw.attendance?.attendanceTimeEnabled ??
        defaults.attendance.attendanceTimeEnabled,
      attendanceStartTime:
        schoolSettings?.attendanceStartTime ||
        raw.attendance?.attendanceStartTime ||
        defaults.attendance.attendanceStartTime,
      attendanceEndTime:
        schoolSettings?.attendanceEndTime ||
        raw.attendance?.attendanceEndTime ||
        defaults.attendance.attendanceEndTime,
      attendanceWindows: sanitizeAttendanceWindows(
        raw.attendance?.attendanceWindows ||
          schoolSettings?.attendanceWindows ||
          defaults.attendance.attendanceWindows
      ),
    },
    feesPayment: {
      ...defaults.feesPayment,
      ...(raw.feesPayment || {}),
      feeHeads: Array.isArray(raw.feesPayment?.feeHeads)
        ? raw.feesPayment.feeHeads
        : defaults.feesPayment.feeHeads,
    },
    examination: {
      ...defaults.examination,
      ...(raw.examination || {}),
      defaultExam:
        schoolSettings?.defaultExam ||
        raw.examination?.defaultExam ||
        defaults.examination.defaultExam,
      passPercentage:
        schoolSettings?.passPercentage ??
        raw.examination?.passPercentage ??
        defaults.examination.passPercentage,
      resultCreationEnabled:
        raw.examination?.resultCreationEnabled ??
        schoolSettings?.resultCreationEnabled ??
        defaults.examination.resultCreationEnabled,
      examCategories: Array.isArray(raw.examination?.examCategories)
        ? raw.examination.examCategories
        : defaults.examination.examCategories,
      gradingScale: Array.isArray(raw.examination?.gradingScale)
        ? raw.examination.gradingScale
        : defaults.examination.gradingScale,
    },
    timetable: {
      ...defaults.timetable,
      ...(raw.timetable || {}),
      workingDays: Array.isArray(raw.timetable?.workingDays)
        ? raw.timetable.workingDays
        : defaults.timetable.workingDays,
    },
    notification: { ...defaults.notification, ...(raw.notification || {}) },
    parentStudent: { ...defaults.parentStudent, ...(raw.parentStudent || {}) },
    transport: {
      ...defaults.transport,
      ...(raw.transport || {}),
      routes: Array.isArray(raw.transport?.routes)
        ? raw.transport.routes
        : defaults.transport.routes,
    },
    hostel: {
      ...defaults.hostel,
      ...(raw.hostel || {}),
      blocks: Array.isArray(raw.hostel?.blocks) ? raw.hostel.blocks : defaults.hostel.blocks,
    },
    library: { ...defaults.library, ...(raw.library || {}) },
    homework: {
      ...defaults.homework,
      ...(raw.homework || {}),
      allowedFormats: Array.isArray(raw.homework?.allowedFormats)
        ? raw.homework.allowedFormats
        : defaults.homework.allowedFormats,
    },
    certificate: { ...defaults.certificate, ...(raw.certificate || {}) },
    documentFile: {
      ...defaults.documentFile,
      ...(raw.documentFile || {}),
      allowedExtensions: Array.isArray(raw.documentFile?.allowedExtensions)
        ? raw.documentFile.allowedExtensions
        : defaults.documentFile.allowedExtensions,
      mandatoryStudentDocs: Array.isArray(raw.documentFile?.mandatoryStudentDocs)
        ? raw.documentFile.mandatoryStudentDocs
        : defaults.documentFile.mandatoryStudentDocs,
    },
    appearance: { ...defaults.appearance, ...(raw.appearance || {}) },
    calendarHoliday: {
      ...defaults.calendarHoliday,
      ...(raw.calendarHoliday || {}),
      events: Array.isArray(raw.calendarHoliday?.events)
        ? raw.calendarHoliday.events
        : defaults.calendarHoliday.events,
    },
    backupRecovery: { ...defaults.backupRecovery, ...(raw.backupRecovery || {}) },
    securityPrivacy: { ...defaults.securityPrivacy, ...(raw.securityPrivacy || {}) },
    systemActivity: { ...defaults.systemActivity, ...(raw.systemActivity || {}) },
    updatedAt: raw.updatedAt,
    updatedBy: raw.updatedBy,
  };
}
