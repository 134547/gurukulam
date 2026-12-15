import { getAuthToken } from './apiClient';
import type {
  ApprovalActionType,
  ApprovalRequestRecord,
  ApprovalRule,
  AttendanceCorrectionRequest,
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
  StaffAccountRecord,
  TimetableSlot,
  WeekDay,
} from '../types/erp';

async function erpRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  const token = getAuthToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = {};
  }
  if (!res.ok) {
    throw new Error(String(json.error || `Request failed (${res.status})`));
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
