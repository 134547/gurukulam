import { getAuthToken } from './apiClient';
import type {
  ApprovalActionType,
  ApprovalRequestRecord,
  ApprovalRule,
  AttendanceCorrectionRequest,
  AutoSmsDispatchLog,
  AutoSmsDueCandidate,
  DepartmentScope,
  HomeworkRecord,
  HostelAllocation,
  HostelAttendanceEntry,
  HostelAttendanceRecord,
  HostelComplaintRecord,
  HostelExpenseRecord,
  HostelFeePayment,
  HostelFeeRecord,
  HostelLeaveRecord,
  HostelMealRecord,
  HostelModuleData,
  HostelRoom,
  HostelVisitorRecord,
  LoginHistoryRecord,
  PermissionKey,
  RoleCategory,
  RoleDefinition,
  SmsGatewayPublicStatus,
  StaffAccountRecord,
  TimetableSlot,
  WeekDay,
} from '../types/erp';
import type { FeePaymentMode, StudentRecord } from '../types/school';
import type {
  HostelFeeAdjustment,
  HostelFeeReminder,
  HostelFeeSettings,
  HostelPaymentMethod,
  HostelPaymentTransaction,
  HostelStudentDocument,
  HostelStudentProfileExtra,
} from '../types/hostelFee';
import type {
  SchoolExternalFeeBill,
  SchoolExternalFeeItem,
  SchoolFeeBillKind,
  SchoolFeeModuleData,
  SchoolFeeModuleSettings,
  SchoolFeePaymentRecord,
  SchoolMonthlyBill,
} from '../types/schoolFee';
import type {
  OnlineAdmissionConfig,
  OnlineAdmissionRecord,
} from '../types/onlineAdmission';
import type {
  AcademicCalendarEvent,
  AcademicCalendarSession,
} from '../types/academicCalendar';
import type {
  IdCardModuleData,
  IdCardPersonProfile,
  IdCardTemplateConfig,
} from '../types/idCard';

function buildErpHttpFallbackError(status: number, url: string, rawText: string): string {
  console.error(`[ERP API Error] ${status} on ${url}:`, rawText.slice(0, 300));
  if (status === 413) {
    return 'Uploaded file or data is too large. Please choose a smaller file and try again.';
  }
  if (status === 502 || status === 503 || status === 504) {
    return 'Server is temporarily busy or unreachable. Please wait a moment and try again.';
  }
  if (status >= 500) {
    return 'Server encountered an unexpected error while processing your request. Please try again.';
  }
  return `Unable to complete the request (HTTP ${status}). Please try again.`;
}

async function erpRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  const token = getAuthToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  let res: Response;
  try {
    res = await fetch(url, { ...options, headers });
  } catch (err) {
    console.error(`[ERP Network Error] ${options.method || 'GET'} ${url}:`, err);
    throw new Error('Network connection failed. Please check your internet or server connection and try again.');
  }
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = {};
  }
  if (!res.ok) {
    const serverMsg = typeof json.error === 'string' && json.error.trim() ? json.error.trim() : '';
    throw new Error(serverMsg || buildErpHttpFallbackError(res.status, url, text));
  }
  return json as T;
}

// ---------- STAFF ACCOUNTS ----------

export function fetchStaffDirectoryApi(): Promise<{
  staffAccounts: StaffAccountRecord[];
  roles: RoleDefinition[];
  loginHistory: LoginHistoryRecord[];
}> {
  return erpRequest('/api/staff');
}

export function fetchNextEmployeeIdApi(): Promise<{ employeeId: string }> {
  return erpRequest('/api/staff/next-id');
}

export interface SaveStaffPayload {
  employeeId?: string;
  fullName: string;
  fatherName: string;
  mobile: string;
  email: string;
  designation: string;
  roleCategory?: RoleCategory;
  department: DepartmentScope;
  assignedClass: string;
  assignedClasses: string[];
  assignedSubjects: string[];
  joiningDate: string;
  photoDataUrl?: string;
  username: string;
  password?: string;
  hasLoginAccount: boolean;
  active: boolean;
  useCustomPermissions: boolean;
  customPermissions: PermissionKey[];
  syncToTeachersDirectory?: boolean;
}

export function createStaffAccountApi(
  payload: SaveStaffPayload
): Promise<{ staff: StaffAccountRecord }> {
  return erpRequest('/api/staff', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateStaffAccountApi(
  id: string,
  payload: Partial<SaveStaffPayload>
): Promise<{ staff: StaffAccountRecord }> {
  return erpRequest(`/api/staff/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function resetStaffPasswordApi(
  id: string,
  newPassword: string
): Promise<{ ok: boolean; staff: StaffAccountRecord }> {
  return erpRequest(`/api/staff/${encodeURIComponent(id)}/reset-password`, {
    method: 'POST',
    body: JSON.stringify({ newPassword }),
  });
}

export function toggleStaffStatusApi(
  id: string,
  active: boolean
): Promise<{ staff: StaffAccountRecord }> {
  return erpRequest(`/api/staff/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ active }),
  });
}

export function deleteStaffAccountApi(id: string): Promise<{ ok: boolean }> {
  return erpRequest(`/api/staff/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// ---------- ROLES & PERMISSIONS ----------

export function saveRoleDefinitionApi(
  payload: Partial<RoleDefinition> & { name: string }
): Promise<{ role: RoleDefinition }> {
  return erpRequest('/api/roles', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteCustomRoleApi(id: string): Promise<{ ok: boolean }> {
  return erpRequest(`/api/roles/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// ---------- ATTENDANCE CORRECTIONS ----------

export function createAttendanceCorrectionApi(payload: {
  targetType: 'student' | 'staff';
  targetDate: string;
  targetId: string;
  targetName: string;
  className: string;
  section?: string;
  currentStatus: 'Present' | 'Absent' | 'Late' | 'Leave';
  requestedStatus: 'Present' | 'Absent' | 'Late' | 'Leave';
  reason: string;
}): Promise<{ correction: AttendanceCorrectionRequest }> {
  return erpRequest('/api/attendance-corrections', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function reviewAttendanceCorrectionApi(
  id: string,
  decision: 'Approved' | 'Rejected',
  reviewNote: string
): Promise<{ correction: AttendanceCorrectionRequest }> {
  return erpRequest(`/api/attendance-corrections/${encodeURIComponent(id)}/review`, {
    method: 'POST',
    body: JSON.stringify({ decision, reviewNote }),
  });
}

// ---------- HOSTEL MANAGEMENT ----------

export function fetchHostelDataApi(): Promise<{ hostel: HostelModuleData }> {
  return erpRequest('/api/hostel');
}

export function saveHostelRoomApi(
  payload: Partial<HostelRoom> & { roomNo: string }
): Promise<{ room: HostelRoom }> {
  return erpRequest('/api/hostel/rooms', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteHostelRoomApi(id: string): Promise<{ ok: boolean }> {
  return erpRequest(`/api/hostel/rooms/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function saveHostelAllocationApi(payload: {
  id?: string;
  studentId: string;
  roomId: string;
  bedNo: string;
  monthlyHostelFee?: number;
  admittedOn?: string;
  guardianPhone?: string;
  status?: 'Active' | 'Vacated';
  notes?: string;
}): Promise<{ allocation: HostelAllocation }> {
  return erpRequest('/api/hostel/allocations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function saveHostelAttendanceApi(payload: {
  date: string;
  shift: 'Morning' | 'Night Roll Call';
  entries: HostelAttendanceEntry[];
}): Promise<{ attendance: HostelAttendanceRecord }> {
  return erpRequest('/api/hostel/attendance', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function recordHostelFeePaymentApi(payload: {
  studentId: string;
  monthlyFee: number;
  amount: number;
  date: string;
  monthLabel: string;
  mode: HostelFeePayment['mode'];
  receiptNo?: string;
  note?: string;
  discount?: number;
  annualDue?: number;
}): Promise<{ record: HostelFeeRecord; payment: HostelFeePayment }> {
  return erpRequest('/api/hostel/fees/payment', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function saveHostelMealApi(payload: {
  date: string;
  mealType: HostelMealRecord['mealType'];
  menu: string;
  studentsServed: number;
  qualityRemark: string;
}): Promise<{ meal: HostelMealRecord }> {
  return erpRequest('/api/hostel/meals', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function saveHostelVisitorApi(payload: {
  studentId: string;
  roomNo: string;
  visitorName: string;
  relation: string;
  phone: string;
  idProofNo: string;
  visitDate: string;
  inTime: string;
  outTime: string;
  purpose: string;
}): Promise<{ visitor: HostelVisitorRecord }> {
  return erpRequest('/api/hostel/visitors', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function saveHostelLeaveApi(payload: {
  id?: string;
  studentId: string;
  roomNo: string;
  fromDate: string;
  toDate: string;
  reason: string;
  guardianName: string;
  guardianPhone: string;
  status: HostelLeaveRecord['status'];
}): Promise<{ leave: HostelLeaveRecord }> {
  return erpRequest('/api/hostel/leaves', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function saveHostelComplaintApi(payload: {
  id?: string;
  studentId?: string;
  studentName?: string;
  roomNo?: string;
  category?: HostelComplaintRecord['category'];
  description?: string;
  priority?: HostelComplaintRecord['priority'];
  status: HostelComplaintRecord['status'];
  resolutionNote?: string;
}): Promise<{ complaint: HostelComplaintRecord }> {
  return erpRequest('/api/hostel/complaints', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function saveHostelExpenseApi(payload: {
  date: string;
  category: HostelExpenseRecord['category'];
  title: string;
  amount: number;
  paymentMode: HostelExpenseRecord['paymentMode'];
  vendor?: string;
  note?: string;
}): Promise<{ expense: HostelExpenseRecord }> {
  return erpRequest('/api/hostel/expenses', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ---------- ADVANCED HOSTEL FEE, PROFILE & DIGITAL KHATA APIS ----------

export function runHostelBillingSyncApi(asOfDate?: string): Promise<{
  hostel: HostelModuleData;
  newlyGeneratedCount: number;
  changed: boolean;
}> {
  return erpRequest('/api/hostel/billing/run', {
    method: 'POST',
    body: JSON.stringify({ asOfDate }),
  });
}

export interface HostelAdmitPayload {
  mode: 'existing' | 'new';
  studentId?: string;
  studentName?: string;
  className?: string;
  section?: string;
  rollNo?: string;
  admissionNo?: string;
  fatherName?: string;
  motherName?: string;
  phone?: string;
  gender?: 'Male' | 'Female' | 'Other';
  academicYear?: string;
  dob?: string;
  bloodGroup?: string;
  schoolAdmissionDate?: string;
  studentPhone?: string;
  address?: string;
  state?: string;
  district?: string;
  villageCity?: string;
  guardianName?: string;
  parentMobile?: string;
  altPhone?: string;
  emergencyPhone?: string;
  parentAddress?: string;
  photoDataUrl?: string;
  roomId?: string;
  hostelName?: string;
  roomNo?: string;
  bedNo?: string;
  admittedOn: string;
  monthlyHostelFee: number;
  notes?: string;
  initialPaymentAmount?: number;
  initialPaymentMethod?: HostelPaymentMethod;
  initialPaymentRef?: string;
  admissionDocument?: {
    title: string;
    fileName: string;
    dataUrl: string;
  };
}

export function admitHostelStudentApi(payload: HostelAdmitPayload): Promise<{
  student: StudentRecord;
  allocation: HostelAllocation;
  profile: HostelStudentProfileExtra;
  initialReceipt: HostelPaymentTransaction | null;
  hostel: HostelModuleData;
}> {
  return erpRequest('/api/hostel/admit', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function recordHostelLeavingApi(
  allocationId: string,
  payload: { vacatedOn: string; leavingReason: string }
): Promise<{
  allocation: HostelAllocation;
  finalOutstanding: number;
  hostel: HostelModuleData;
}> {
  return erpRequest(`/api/hostel/allocations/${encodeURIComponent(allocationId)}/leave`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateHostelFeeRateApi(
  allocationId: string,
  payload: { monthlyFee: number; effectiveDate: string; note?: string }
): Promise<{
  allocation: HostelAllocation;
  hostel: HostelModuleData;
}> {
  return erpRequest(`/api/hostel/allocations/${encodeURIComponent(allocationId)}/fee-rate`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateHostelStudentProfileApi(
  studentId: string,
  payload: Record<string, unknown>
): Promise<{
  student: StudentRecord;
  profile: HostelStudentProfileExtra;
  hostel: HostelModuleData;
}> {
  return erpRequest(`/api/hostel/profiles/${encodeURIComponent(studentId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function uploadHostelStudentDocumentApi(
  studentId: string,
  payload: {
    title: string;
    category: HostelStudentDocument['category'];
    fileName: string;
    dataUrl: string;
  }
): Promise<{
  document: HostelStudentDocument;
  profile: HostelStudentProfileExtra;
  hostel: HostelModuleData;
}> {
  return erpRequest(`/api/hostel/profiles/${encodeURIComponent(studentId)}/documents`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteHostelStudentDocumentApi(
  studentId: string,
  docId: string
): Promise<{
  profile: HostelStudentProfileExtra;
  hostel: HostelModuleData;
}> {
  return erpRequest(
    `/api/hostel/profiles/${encodeURIComponent(studentId)}/documents/${encodeURIComponent(docId)}`,
    { method: 'DELETE' }
  );
}

export function collectHostelPaymentApi(payload: {
  studentId: string;
  amount: number;
  paymentDate: string;
  method: HostelPaymentMethod;
  transactionRef?: string;
  notes?: string;
  installmentIds?: string[];
}): Promise<{
  transaction: HostelPaymentTransaction;
  hostel: HostelModuleData;
}> {
  return erpRequest('/api/hostel/payments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function createHostelAdjustmentApi(payload: {
  studentId: string;
  installmentId?: string;
  type: HostelFeeAdjustment['type'];
  amount: number;
  reason: string;
  effectiveDate?: string;
}): Promise<{
  adjustment: HostelFeeAdjustment;
  hostel: HostelModuleData;
}> {
  return erpRequest('/api/hostel/adjustments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function saveHostelFeeSettingsApi(
  payload: Partial<HostelFeeSettings>
): Promise<{
  feeSettings: HostelFeeSettings;
  hostel: HostelModuleData;
}> {
  return erpRequest('/api/hostel/settings', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function logHostelReminderApi(payload: {
  studentId: string;
  phone: string;
  channel: HostelFeeReminder['channel'];
  pendingAmount: number;
  feeMonth: string;
  dueDate: string;
  message: string;
}): Promise<{
  reminder: HostelFeeReminder;
  hostel: HostelModuleData;
}> {
  return erpRequest('/api/hostel/reminders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ---------- APPROVAL WORKFLOWS ----------

export function saveApprovalRulesApi(rules: ApprovalRule[]): Promise<{ rules: ApprovalRule[] }> {
  return erpRequest('/api/approvals/rules', {
    method: 'PUT',
    body: JSON.stringify({ rules }),
  });
}

export function createApprovalRequestApi(payload: {
  actionType: ApprovalActionType;
  title: string;
  department: DepartmentScope;
  details: string;
  targetStudentId?: string;
  targetRef?: string;
  amount?: number;
}): Promise<{ request: ApprovalRequestRecord }> {
  return erpRequest('/api/approvals', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function decideApprovalRequestApi(
  id: string,
  decision: 'Approved' | 'Rejected',
  comment: string
): Promise<{ request: ApprovalRequestRecord }> {
  return erpRequest(`/api/approvals/${encodeURIComponent(id)}/decide`, {
    method: 'POST',
    body: JSON.stringify({ decision, comment }),
  });
}

// ---------- HOMEWORK & TIMETABLE ----------

export function saveHomeworkApi(payload: {
  id?: string;
  className: string;
  section: string;
  subject: string;
  title: string;
  description: string;
  assignedDate: string;
  dueDate: string;
  status?: 'Active' | 'Completed';
}): Promise<{ homework: HomeworkRecord }> {
  return erpRequest('/api/homework', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteHomeworkApi(id: string): Promise<{ ok: boolean }> {
  return erpRequest(`/api/homework/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function saveTimetableSlotApi(payload: {
  id?: string;
  className: string;
  section: string;
  dayOfWeek: WeekDay;
  periodNo: number;
  startTime: string;
  endTime: string;
  subject: string;
  teacherName: string;
  room: string;
}): Promise<{ slot: TimetableSlot }> {
  return erpRequest('/api/timetable', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteTimetableSlotApi(id: string): Promise<{ ok: boolean }> {
  return erpRequest(`/api/timetable/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// ---------- SCHOOL FEE MANAGEMENT (MONTHLY BILLS, EXTERNAL FEES, PAYMENTS, COMBINED LEDGER) ----------

export function fetchSchoolFeeDataApi(): Promise<{ schoolFees: SchoolFeeModuleData }> {
  return erpRequest('/api/school-fees');
}

export function generateSchoolFeeBillsApi(payload: {
  mode: 'single' | 'class' | 'all';
  studentId?: string;
  className?: string;
  session: string;
  months: string[];
  billDate?: string;
  dueDate?: string;
  feeDueOverride?: number | null;
  combineSelectedMonths?: boolean;
  carryForwardPreviousBalance?: boolean;
  notes?: string;
}): Promise<{
  createdCount: number;
  skippedCount: number;
  createdBills: SchoolMonthlyBill[];
  schoolFees: SchoolFeeModuleData;
}> {
  return erpRequest('/api/school-fees/bills/generate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteSchoolMonthlyBillApi(
  id: string
): Promise<{ ok: boolean; schoolFees: SchoolFeeModuleData }> {
  return erpRequest(`/api/school-fees/bills/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function createSchoolExternalFeeApi(payload: {
  studentId: string;
  date: string;
  session: string;
  items: Array<Pick<SchoolExternalFeeItem, 'name' | 'amount' | 'quantity'>>;
  notes?: string;
}): Promise<{ bill: SchoolExternalFeeBill; schoolFees: SchoolFeeModuleData }> {
  return erpRequest('/api/school-fees/external-fees', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateSchoolExternalFeeApi(
  id: string,
  payload: {
    date?: string;
    session?: string;
    items: Array<Pick<SchoolExternalFeeItem, 'name' | 'amount' | 'quantity'>>;
    notes?: string;
  }
): Promise<{ bill: SchoolExternalFeeBill; schoolFees: SchoolFeeModuleData }> {
  return erpRequest(`/api/school-fees/external-fees/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteSchoolExternalFeeApi(
  id: string
): Promise<{ ok: boolean; schoolFees: SchoolFeeModuleData }> {
  return erpRequest(`/api/school-fees/external-fees/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function recordSchoolFeePaymentV2Api(payload: {
  billKind: SchoolFeeBillKind;
  billId: string;
  amount: number;
  date: string;
  method: FeePaymentMode;
  reference?: string;
  notes?: string;
  verified?: boolean;
}): Promise<{ payment: SchoolFeePaymentRecord; schoolFees: SchoolFeeModuleData }> {
  return erpRequest('/api/school-fees/payments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function recordSchoolFeeAdvancePaymentApi(payload: {
  studentId: string;
  amount: number;
  billTotalDue?: number;
  date: string;
  months?: string[];
  monthsLabel: string;
  isAdvanceFull?: boolean;
  method: FeePaymentMode;
  reference?: string;
  notes?: string;
  session?: string;
  verified?: boolean;
}): Promise<{ bill: SchoolMonthlyBill; payment: SchoolFeePaymentRecord; schoolFees: SchoolFeeModuleData }> {
  return erpRequest('/api/school-fees/advance-payment', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function voidSchoolFeePaymentApi(
  id: string,
  reason?: string
): Promise<{ payment: SchoolFeePaymentRecord; schoolFees: SchoolFeeModuleData }> {
  return erpRequest(`/api/school-fees/payments/${encodeURIComponent(id)}/void`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export function saveSchoolFeeSettingsApi(
  payload: Partial<SchoolFeeModuleSettings>
): Promise<{ settings: SchoolFeeModuleSettings; schoolFees: SchoolFeeModuleData }> {
  return erpRequest('/api/school-fees/settings', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function saveStudentMonthlyFeeOverrideApi(
  studentId: string,
  monthlyFee: number | null | undefined,
  reminder?: { enabled?: boolean; dayOfMonth?: number | null }
): Promise<{ settings: SchoolFeeModuleSettings; schoolFees: SchoolFeeModuleData }> {
  const body: Record<string, unknown> = {};
  if (monthlyFee !== undefined) {
    body.monthlyFee = monthlyFee;
  }
  if (reminder) {
    if (typeof reminder.enabled === 'boolean') {
      body.reminderEnabled = reminder.enabled;
    }
    if (reminder.dayOfMonth !== undefined) {
      body.reminderDay = reminder.dayOfMonth;
    }
  }
  return erpRequest(`/api/school-fees/student-monthly-fee/${encodeURIComponent(studentId)}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

// ---------- ADMISSION-DATE AUTO MONTHLY BILLING ----------

export interface AdmissionBillingStudentSchedule {
  studentId: string;
  studentName: string;
  className: string;
  admissionNo: string;
  fatherName: string;
  phone: string;
  admissionDate: string;
  admissionDateSource: 'explicit' | 'student_record' | 'created_at' | 'missing';
  billingDayOfMonth: number;
  monthlyRate: number;
  isCustomMonthlyRate: boolean;
  reminderEnabled: boolean;
  dueCyclesCount: number;
  dueCyclesAmount: number;
  dueCycleDates: string[];
  completedMonthsCount: number;
  runningMonthNumber: number;
  totalFeeSinceAdmission: number;
  totalPaidAmount: number;
  calculatedPendingSinceAdmission: number;
  calculatedAdvanceAmount: number;
  lastCompletedCycleDate: string | null;
  nextBillingDate: string | null;
  daysUntilNextBilling: number | null;
  isUpcoming7Days: boolean;
  totalPendingBalance: number;
  lastBilledDate: string | null;
  lastBilledMonthLabel: string | null;
}

export interface AdmissionBillingOverview {
  asOfIso: string;
  autoMonthlyBillingEnabled: boolean;
  lastAutoBillingRunAt: string | null;
  lastAutoBillingSummary: string | null;
  stats: {
    totalActiveStudents: number;
    scheduledStudents: number;
    missingAdmissionDateCount: number;
    dueNowStudentsCount: number;
    dueNowBillsCount: number;
    dueNowAmount: number;
    upcoming7DaysCount: number;
    customRateStudentsCount: number;
    totalMonthsElapsedSum: number;
    totalFeeSinceAdmissionSum: number;
    totalPaidSum: number;
    totalCalculatedPendingSum: number;
  };
  schedules: AdmissionBillingStudentSchedule[];
}

export function fetchAdmissionBillingOverviewApi(): Promise<AdmissionBillingOverview> {
  return erpRequest('/api/school-fees/auto-billing/overview');
}

export function runAdmissionBillingNowApi(sendSms = true): Promise<{
  createdCount: number;
  smsSummary?: {
    processedCount: number;
    sentCount: number;
    queuedCount: number;
    failedCount: number;
    skippedCount: number;
  };
  schoolFees: SchoolFeeModuleData;
  overview: AdmissionBillingOverview;
}> {
  return erpRequest('/api/school-fees/auto-billing/run', {
    method: 'POST',
    body: JSON.stringify({ sendSms }),
  });
}

export function saveStudentAdmissionDateApi(
  studentId: string,
  admissionDate: string
): Promise<{ ok: boolean; overview: AdmissionBillingOverview }> {
  return erpRequest(`/api/school-fees/student-admission-date/${encodeURIComponent(studentId)}`, {
    method: 'PUT',
    body: JSON.stringify({ admissionDate }),
  });
}

export function fetchStudentCompleteFeeSummaryApi(
  studentId: string
): Promise<{ summary: import('../utils/completeStudentFeeSummary').CompleteStudentFeeSummary }> {
  return erpRequest(`/api/school-fees/student-complete-summary/${encodeURIComponent(studentId)}`);
}

// ---------- AUTOMATIC 1-MONTH ADMISSION FEE SMS ----------

export interface AutoSmsOverviewResponse {
  asOfIso: string;
  gatewayStatus: SmsGatewayPublicStatus;
  candidatesDue: AutoSmsDueCandidate[];
  upcomingCandidates: AutoSmsDueCandidate[];
  logs: AutoSmsDispatchLog[];
}

export function fetchAutoSmsOverviewApi(): Promise<AutoSmsOverviewResponse> {
  return erpRequest('/api/sms/overview');
}

export function runAutoMonthlySmsApi(): Promise<{
  processedCount: number;
  sentCount: number;
  queuedCount: number;
  failedCount: number;
  skippedCount: number;
  logs: AutoSmsDispatchLog[];
  overview: AutoSmsOverviewResponse;
}> {
  return erpRequest('/api/sms/run-auto-monthly', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function sendManualFeeSmsApi(payload: {
  studentId: string;
  scope: 'School' | 'Hostel';
  phoneOverride?: string;
  message?: string;
  admissionDate?: string;
  cycleIndex?: number;
  cycleCompletionDate?: string;
  dueAmount?: number;
}): Promise<{ log: AutoSmsDispatchLog; overview: AutoSmsOverviewResponse }> {
  return erpRequest('/api/sms/send-manual', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function sendTestSmsApi(payload: {
  phone: string;
  message?: string;
}): Promise<{ log: AutoSmsDispatchLog; overview: AutoSmsOverviewResponse }> {
  return erpRequest('/api/sms/send-test', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function switchSmsProviderToTwilioApi(): Promise<{
  ok: boolean;
  overview: AutoSmsOverviewResponse;
}> {
  return erpRequest('/api/sms/switch-to-twilio', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

// ---------- ANNUAL SCHOOL ACADEMIC CALENDAR ----------

export function fetchAcademicCalendarsApi(): Promise<{
  sessions: AcademicCalendarSession[];
}> {
  return erpRequest('/api/academic-calendar');
}

export function createAcademicCalendarSessionApi(payload: {
  sessionLabel: string;
  startYear: number;
  startMonth: number;
  schoolTitle?: string;
  templateMode?: 'standard' | 'clone' | 'blank';
  cloneFromSessionId?: string;
}): Promise<{
  session: AcademicCalendarSession;
  sessions: AcademicCalendarSession[];
}> {
  return erpRequest('/api/academic-calendar/session', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateAcademicCalendarSessionApi(
  sessionId: string,
  payload: Partial<Omit<AcademicCalendarSession, 'id' | 'events'>>
): Promise<{
  session: AcademicCalendarSession;
  sessions: AcademicCalendarSession[];
}> {
  return erpRequest(`/api/academic-calendar/session/${encodeURIComponent(sessionId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteAcademicCalendarSessionApi(sessionId: string): Promise<{
  sessions: AcademicCalendarSession[];
}> {
  return erpRequest(`/api/academic-calendar/session/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  });
}

export function saveAcademicCalendarEventApi(
  sessionId: string,
  payload: Partial<AcademicCalendarEvent> & {
    title: string;
    startDate: string;
    endDate?: string;
  }
): Promise<{
  event: AcademicCalendarEvent;
  session: AcademicCalendarSession;
  sessions: AcademicCalendarSession[];
}> {
  return erpRequest(`/api/academic-calendar/session/${encodeURIComponent(sessionId)}/event`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteAcademicCalendarEventApi(
  sessionId: string,
  eventId: string
): Promise<{
  session: AcademicCalendarSession;
  sessions: AcademicCalendarSession[];
}> {
  return erpRequest(
    `/api/academic-calendar/session/${encodeURIComponent(sessionId)}/event/${encodeURIComponent(eventId)}`,
    {
      method: 'DELETE',
    }
  );
}

export function syncPortalExamsToCalendarApi(sessionId: string): Promise<{
  addedCount: number;
  session: AcademicCalendarSession;
  sessions: AcademicCalendarSession[];
}> {
  return erpRequest(`/api/academic-calendar/session/${encodeURIComponent(sessionId)}/sync-exams`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

// ---------- STUDENT & TEACHER ID CARDS STUDIO ----------

export function fetchIdCardsApi(): Promise<IdCardModuleData> {
  return erpRequest('/api/id-cards');
}

export function saveIdCardConfigApi(
  config: Partial<IdCardTemplateConfig>
): Promise<IdCardModuleData> {
  return erpRequest('/api/id-cards/config', {
    method: 'PUT',
    body: JSON.stringify(config),
  });
}

export function saveIdCardProfileApi(
  profileKey: string,
  profile: Partial<Omit<IdCardPersonProfile, 'key' | 'updatedAt'>>
): Promise<{ profile: IdCardPersonProfile; data: IdCardModuleData }> {
  return erpRequest(`/api/id-cards/profile/${encodeURIComponent(profileKey)}`, {
    method: 'PUT',
    body: JSON.stringify(profile),
  });
}

// ---------- ONLINE ADMISSION PORTAL & PARENT'S IDENTITY CARD ----------

async function publicAdmissionRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 45000);
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      signal: init?.signal || controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        'Server response timed out. Please check your internet connection and try submitting again (or upload smaller photo files).'
      );
    }
    throw new Error(
      'Unable to reach the school server. Please check your internet connection and try again.'
    );
  } finally {
    window.clearTimeout(timeoutId);
  }

  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = {};
  }
  if (!res.ok) {
    if (json.error) {
      throw new Error(String(json.error));
    }
    if (res.status === 413) {
      throw new Error(
        'Uploaded photos/Aadhaar images are too large. Please upload smaller JPG/PNG photos (or remove optional images) and submit again.'
      );
    }
    if (res.status === 429) {
      throw new Error('Too many attempts from this device. Please wait 2 minutes and try again.');
    }
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new Error(
        'Server is temporarily busy or timed out. Please try again in a few seconds.'
      );
    }
    throw new Error(`Request failed (HTTP ${res.status}). Please try again.`);
  }
  return json as T;
}

export function fetchPublicAdmissionConfigApi(): Promise<{
  config: OnlineAdmissionConfig;
  classes: string[];
  feeCatalog: import('../types/onlineAdmission').PublicAdmissionFeeCatalog;
  nextAdmissionNoPreview: string;
}> {
  return publicAdmissionRequest('/api/online-admission/public-config');
}

export function submitOnlineAdmissionApi(
  payload: Record<string, unknown>
): Promise<{ config: OnlineAdmissionConfig; application: OnlineAdmissionRecord; warning?: string }> {
  return publicAdmissionRequest('/api/online-admission/submit', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function trackOnlineAdmissionApi(
  regNo: string,
  phone: string
): Promise<{ config: OnlineAdmissionConfig; application: OnlineAdmissionRecord }> {
  const qs = new URLSearchParams({ regNo: regNo.trim(), phone: phone.trim() });
  return publicAdmissionRequest(`/api/online-admission/track?${qs.toString()}`);
}

export function fetchOnlineAdmissionsAdminApi(): Promise<{
  config: OnlineAdmissionConfig;
  applications: OnlineAdmissionRecord[];
  feeCatalog?: import('../types/onlineAdmission').PublicAdmissionFeeCatalog;
}> {
  return erpRequest('/api/online-admission/admin/list');
}

export function saveOnlineAdmissionConfigApi(
  config: Partial<OnlineAdmissionConfig>
): Promise<{
  config: OnlineAdmissionConfig;
  feeCatalog?: import('../types/onlineAdmission').PublicAdmissionFeeCatalog;
}> {
  return erpRequest('/api/online-admission/admin/config', {
    method: 'PUT',
    body: JSON.stringify(config),
  });
}

export function updateOnlineAdmissionFeeApi(
  id: string,
  payload: Record<string, unknown>
): Promise<{ application: OnlineAdmissionRecord }> {
  return erpRequest(`/api/online-admission/admin/${encodeURIComponent(id)}/fee`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function reviewOnlineAdmissionApi(
  id: string,
  payload: {
    action: 'approve' | 'reject' | 'pending';
    admissionDate?: string;
    adminRemarks?: string;
    admissionType?: 'School Only' | 'Hostel + School';
    roomId?: string;
  }
): Promise<{ application: OnlineAdmissionRecord }> {
  return erpRequest(`/api/online-admission/admin/${encodeURIComponent(id)}/review`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteOnlineAdmissionApi(id: string): Promise<{ ok: boolean }> {
  return erpRequest(`/api/online-admission/admin/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// ============================================================================
// IMAGEKIT + TURSO PRIMARY STORAGE & SECRETS STATUS (Super Admin only)
// ============================================================================

export interface ImageKitMigrationResponse {
  ok: boolean;
  migratedCount: number;
  skippedCount: number;
  siteAssetsSynced: number;
  errorCount: number;
  errors: string[];
}

export interface ImageKitStatusInfo {
  configured: boolean;
  connected: boolean;
  urlEndpoint: string;
  hasPublicKey: boolean;
  error?: string;
}

export interface TursoDataTablesStatusInfo {
  configured: boolean;
  tablesReady: boolean;
  studentsCount: number;
  onlineAdmissionsCount: number;
  mediaAssetsCount: number;
  admissionConfigOpen: boolean;
  sessionLabel: string;
  tables: string[];
  views?: string[];
  error?: string;
}

export interface ServerSecretsChecklist {
  geminiApiKey: boolean;
  appUrl: boolean;
  supabaseUrl: boolean;
  supabaseServiceRoleKey: boolean;
  tursoDatabaseUrl: boolean;
  tursoAuthToken: boolean;
  imagekitPublicKey: boolean;
  imagekitPrivateKey: boolean;
  imagekitUrlEndpoint: boolean;
  dataEncryptionKey: boolean;
  sessionSecret: boolean;
  superAdminPassword: boolean;
  feeAdminUsername: boolean;
  feeAdminPassword: boolean;
  twilioConfigured: boolean;
  smsWebhookConfigured: boolean;
}

export interface CombinedStorageStatus {
  imagekit: ImageKitStatusInfo;
  tursoData: TursoDataTablesStatusInfo;
  legacyMediaCount: number;
  legacyMediaBytes: number;
  secrets?: ServerSecretsChecklist;
}

export interface TursoDataSyncResponse {
  ok: boolean;
  studentsSynced: number;
  onlineAdmissionsSynced: number;
  admissionConfigOpen: boolean;
  errorCount: number;
  errors: string[];
}

export function fetchStorageStatusApi(): Promise<CombinedStorageStatus> {
  return erpRequest('/api/storage/status');
}

export function syncTursoDataTablesApi(): Promise<TursoDataSyncResponse> {
  return erpRequest('/api/storage/turso/sync', { method: 'POST' });
}

export function migrateAllToImageKitApi(): Promise<ImageKitMigrationResponse> {
  return erpRequest('/api/storage/imagekit/migrate', { method: 'POST' });
}
