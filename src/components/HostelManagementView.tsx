import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BedDouble,
  Bell,
  BookOpen,
  Building2,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileText,
  History,
  IdCard,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  MessageSquareWarning,
  Plus,
  Receipt,
  Search,
  Settings as SettingsIcon,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import {
  AuthUser,
  SchoolClass,
  SchoolSettings,
  StudentRecord,
  todayIsoDate,
} from '../types/school';
import {
  hasUserPermission,
  HostelAllocation,
  HostelAttendanceEntry,
  HostelComplaintRecord,
  HostelExpenseRecord,
  HostelFeePayment,
  HostelLeaveRecord,
  HostelMealRecord,
  HostelModuleData,
  HostelRoom,
  StaffAccountRecord,
} from '../types/erp';
import {
  buildStudentHostelSummary,
  roundMoney,
  type HostelPaymentTransaction,
} from '../types/hostelFee';
import {
  deleteHostelRoomApi,
  recordHostelFeePaymentApi,
  runHostelBillingSyncApi,
  saveHostelAllocationApi,
  saveHostelAttendanceApi,
  saveHostelComplaintApi,
  saveHostelExpenseApi,
  saveHostelLeaveApi,
  saveHostelMealApi,
  saveHostelRoomApi,
  saveHostelVisitorApi,
} from '../services/erpApiClient';
import { HostelDashboardTab } from './hostel/HostelDashboardTab';
import { HostelStudentProfileView } from './hostel/HostelStudentProfileView';
import { HostelFeeLedgerView } from './hostel/HostelFeeLedgerView';
import {
  HostelAddStudentView,
  HostelAdmissionLeavingView,
  HostelStudentListView,
} from './hostel/HostelStudentsAndAdmission';
import {
  HostelCollectFeeView,
  HostelDueOverdueView,
  HostelMonthlyInstallmentsView,
  HostelPaymentHistoryView,
  HostelRemindersView,
} from './hostel/HostelFeeOperations';
import {
  HostelReportsView,
  HostelSettingsView,
} from './hostel/HostelReportsAndSettings';
import { HostelReceiptModal } from './hostel/HostelReceiptModal';

interface HostelManagementViewProps {
  authUser: AuthUser;
  hostel: HostelModuleData;
  students: StudentRecord[];
  staffAccounts: StaffAccountRecord[];
  classes?: SchoolClass[];
  settings?: SchoolSettings;
  onRefreshData: () => Promise<void>;
}

type HostelTab =
  | 'dashboard'
  | 'students'
  | 'add-student'
  | 'profiles'
  | 'collect-fee'
  | 'ledger'
  | 'installments'
  | 'due-overdue'
  | 'reminders'
  | 'payment-history'
  | 'reports'
  | 'settings'
  | 'rooms'
  | 'admission-leaving'
  | 'allocations'
  | 'attendance'
  | 'fees-expenses'
  | 'operations';
type OpsSubTab = 'meals' | 'visitors' | 'leaves' | 'complaints';

const ROOM_TYPES: HostelRoom['roomType'][] = ['Boys', 'Girls', 'Junior', 'Senior', 'Staff'];
const ROOM_STATUSES: HostelRoom['status'][] = ['Active', 'Maintenance', 'Closed'];
const MEAL_TYPES: HostelMealRecord['mealType'][] = ['Breakfast', 'Lunch', 'Evening Snacks', 'Dinner'];
const EXPENSE_CATEGORIES: HostelExpenseRecord['category'][] = [
  'Groceries & Mess',
  'Electricity & Water',
  'Maintenance',
  'Staff & Misc',
  'Medical',
  'Furniture',
];
const COMPLAINT_CATEGORIES: HostelComplaintRecord['category'][] = [
  'Food / Mess',
  'Room / Maintenance',
  'Discipline',
  'Health / Medical',
  'Other',
];

function formatInr(amount: number): string {
  return `₹${Math.round(amount || 0).toLocaleString('en-IN')}`;
}

export const HostelManagementView: React.FC<HostelManagementViewProps> = ({
  authUser,
  hostel,
  students,
  staffAccounts,
  classes = [],
  settings,
  onRefreshData,
}) => {
  const canManageHostel = hasUserPermission(authUser, 'manage_hostel');
  const canMarkAttendance = hasUserPermission(authUser, 'mark_attendance') || canManageHostel;
  const canDelete = hasUserPermission(authUser, 'delete') || authUser.role === 'super_admin' || authUser.isDirectorOrPrincipal;

  const effectiveSettings: SchoolSettings = settings || {
    id: 'default',
    ownerId: 'system',
    schoolName: 'Swami Vivekanand Gurukulam Residential School',
    shortName: 'S.V.N Gurukulam',
    motto: 'Knowledge, Discipline & Character',
    affiliationNo: '',
    address: 'Chainpur, Palamu, Jharkhand',
    defaultSession: '2026-27',
    defaultExam: 'Annual Examination',
    passPercentage: 33,
    attendanceStartTime: '08:00',
    attendanceEndTime: '14:00',
    attendanceTimeEnabled: false,
    seeded: true,
  };

  const [tab, setTab] = useState<HostelTab>('dashboard');
  const [opsSubTab, setOpsSubTab] = useState<OpsSubTab>('meals');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [syncingBilling, setSyncingBilling] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<{
    tx: HostelPaymentTransaction;
    photo?: string;
    phone?: string;
  } | null>(null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Room modal state
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<HostelRoom | null>(null);
  const [roomForm, setRoomForm] = useState({
    wingBlock: 'Block A',
    roomNo: '',
    floor: 'Ground Floor',
    roomType: 'Boys' as HostelRoom['roomType'],
    totalBeds: 6,
    monthlyFee: 3500,
    wardenName: '',
    status: 'Active' as HostelRoom['status'],
    notes: '',
  });

  // Allocation modal state (Strictly linked to common student database!)
  const [allocModalOpen, setAllocModalOpen] = useState(false);
  const [editingAlloc, setEditingAlloc] = useState<HostelAllocation | null>(null);
  const [allocStudentSearch, setAllocStudentSearch] = useState('');
  const [allocForm, setAllocForm] = useState({
    studentId: '',
    roomId: '',
    bedNo: 'Bed-1',
    monthlyHostelFee: 3500,
    admittedOn: todayIsoDate(),
    guardianPhone: '',
    notes: '',
  });

  // Hostel Attendance state
  const [attDate, setAttDate] = useState(todayIsoDate());
  const [attShift, setAttShift] = useState<'Morning' | 'Night Roll Call'>('Morning');
  const [attDraft, setAttDraft] = useState<Record<string, 'Present' | 'Absent' | 'Leave'>>({});

  // Fee Payment modal state
  const [feeModalStudentId, setFeeModalStudentId] = useState<string | null>(null);
  const [feeForm, setFeeForm] = useState({
    amount: 3500,
    date: todayIsoDate(),
    monthLabel: new Date().toLocaleString('en-IN', { month: 'long', year: 'numeric' }),
    mode: 'Cash' as HostelFeePayment['mode'],
    receiptNo: '',
    note: '',
    discount: 0,
  });

  // Expense form state
  const [expenseForm, setExpenseForm] = useState({
    date: todayIsoDate(),
    category: 'Groceries & Mess' as HostelExpenseRecord['category'],
    title: '',
    amount: '',
    paymentMode: 'Cash' as HostelExpenseRecord['paymentMode'],
    vendor: '',
    note: '',
  });

  // Meal form state
  const [mealForm, setMealForm] = useState({
    date: todayIsoDate(),
    mealType: 'Breakfast' as HostelMealRecord['mealType'],
    menu: '',
    studentsServed: '',
    qualityRemark: 'Good & hygienic',
  });

  // Visitor form state
  const [visitorForm, setVisitorForm] = useState({
    studentId: '',
    visitorName: '',
    relation: 'Father',
    phone: '',
    idProofNo: '',
    visitDate: todayIsoDate(),
    inTime: '10:00',
    outTime: '11:30',
    purpose: 'Parent meeting',
  });

  // Leave form state
  const [leaveForm, setLeaveForm] = useState({
    studentId: '',
    fromDate: todayIsoDate(),
    toDate: todayIsoDate(),
    reason: '',
    guardianName: '',
    guardianPhone: '',
    status: 'Approved' as HostelLeaveRecord['status'],
  });

  // Complaint form state
  const [complaintForm, setComplaintForm] = useState({
    studentId: '',
    roomNo: '',
    category: 'Room / Maintenance' as HostelComplaintRecord['category'],
    description: '',
    priority: 'Medium' as HostelComplaintRecord['priority'],
  });

  // Wardens list from staff directory
  const wardenOptions = useMemo(
    () =>
      staffAccounts
        .filter((s) => s.active && (s.department !== 'School Management' || /warden|hostel/i.test(s.designation)))
        .map((s) => `${s.fullName} (${s.designation})`),
    [staffAccounts]
  );

  const activeAllocations = useMemo(
    () => hostel.allocations.filter((a) => a.status === 'Active'),
    [hostel.allocations]
  );

  const occupiedByRoomId = useMemo(() => {
    const map = new Map<string, HostelAllocation[]>();
    for (const a of activeAllocations) {
      const list = map.get(a.roomId) || [];
      list.push(a);
      map.set(a.roomId, list);
    }
    return map;
  }, [activeAllocations]);

  const activeAllocatedStudentIds = useMemo(
    () => new Set(activeAllocations.map((a) => a.studentId)),
    [activeAllocations]
  );

  const studentById = useMemo(() => {
    const map = new Map<string, StudentRecord>();
    students.forEach((s) => map.set(s.id, s));
    return map;
  }, [students]);

  const feeByStudentId = useMemo(() => {
    const map = new Map<string, (typeof hostel.fees)[number]>();
    hostel.fees.forEach((f) => map.set(f.studentId, f));
    return map;
  }, [hostel.fees]);

  // Build live StudentHostelSummary list across all unique hostel students (Active + Historical)
  const studentSummaries = useMemo(() => {
    const today = todayIsoDate();
    const uniqueIds = Array.from(new Set((hostel.allocations || []).map((a) => a.studentId)));
    return uniqueIds
      .map((sid) => buildStudentHostelSummary(sid, hostel, studentById.get(sid), today))
      .sort((a, b) => {
        // Active first, then highest pending
        if (Boolean(a.activeAllocation) !== Boolean(b.activeAllocation)) {
          return a.activeAllocation ? -1 : 1;
        }
        return b.totalPending - a.totalPending;
      });
  }, [hostel, studentById]);

  const handleRunBillingSync = async () => {
    setSyncingBilling(true);
    try {
      const res = await runHostelBillingSyncApi(todayIsoDate());
      await onRefreshData();
      setNotice({
        type: 'success',
        text:
          res.newlyGeneratedCount > 0
            ? `Auto-billing synced! Generated ${res.newlyGeneratedCount} new monthly installment(s).`
            : 'All student admission-date monthly billing cycles are already up to date.',
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to sync monthly billing.',
      });
    } finally {
      setSyncingBilling(false);
    }
  };

  // Summary Metrics (live from automated billing engine with legacy fallback)
  const stats = useMemo(() => {
    const totalBeds = hostel.rooms
      .filter((r) => r.status === 'Active')
      .reduce((sum, r) => sum + (Number(r.totalBeds) || 0), 0);
    const occupiedBeds = activeAllocations.length;
    const availableBeds = Math.max(0, totalBeds - occupiedBeds);
    const hasEngineData = Array.isArray(hostel.installments) && hostel.installments.length > 0;
    const totalFeeCollected = hasEngineData
      ? roundMoney((hostel.installments || []).reduce((sum, i) => sum + i.paidAmount, 0))
      : hostel.fees.reduce((sum, f) => sum + (f.paidAmount || 0), 0);
    const totalPendingFee = hasEngineData
      ? roundMoney((hostel.installments || []).reduce((sum, i) => sum + i.pendingAmount, 0))
      : activeAllocations.reduce((sum, alloc) => {
          const feeRec = feeByStudentId.get(alloc.studentId);
          const annualDue = feeRec?.annualDue ?? (alloc.monthlyHostelFee || 0) * 12;
          const discount = feeRec?.discount ?? 0;
          const paid = feeRec?.paidAmount ?? 0;
          return sum + Math.max(0, annualDue - discount - paid);
        }, 0);
    const totalExpenses = hostel.expenses.reduce((sum, e) => sum + (e.amount || 0), 0);
    const openComplaints = hostel.complaints.filter((c) => c.status !== 'Resolved').length;
    const todayAtt = hostel.attendance.find((a) => a.date === todayIsoDate());
    return {
      totalRooms: hostel.rooms.length,
      totalBeds,
      occupiedBeds,
      availableBeds,
      totalFeeCollected,
      totalPendingFee,
      totalExpenses,
      openComplaints,
      todayAtt,
    };
  }, [hostel, activeAllocations, feeByStudentId]);

  const showSuccess = (text: string) => setNotice({ type: 'success', text });
  const showError = (err: unknown) =>
    setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Operation failed.' });

  // ----- Room Handlers -----
  const openCreateRoom = () => {
    setEditingRoom(null);
    setRoomForm({
      wingBlock: 'Block A',
      roomNo: '',
      floor: 'Ground Floor',
      roomType: 'Boys',
      totalBeds: 6,
      monthlyFee: 3500,
      wardenName: wardenOptions[0] || '',
      status: 'Active',
      notes: '',
    });
    setRoomModalOpen(true);
  };

  const openEditRoom = (room: HostelRoom) => {
    setEditingRoom(room);
    setRoomForm({
      wingBlock: room.wingBlock,
      roomNo: room.roomNo,
      floor: room.floor,
      roomType: room.roomType,
      totalBeds: room.totalBeds,
      monthlyFee: room.monthlyFee,
      wardenName: room.wardenName,
      status: room.status,
      notes: room.notes || '',
    });
    setRoomModalOpen(true);
  };

  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomForm.roomNo.trim()) {
      showError(new Error('Room number is required.'));
      return;
    }
    setBusy(true);
    try {
      await saveHostelRoomApi({
        id: editingRoom?.id,
        ...roomForm,
        totalBeds: Math.max(1, Number(roomForm.totalBeds) || 1),
        monthlyFee: Math.max(0, Number(roomForm.monthlyFee) || 0),
      });
      await onRefreshData();
      setRoomModalOpen(false);
      showSuccess(editingRoom ? `Room ${roomForm.roomNo} updated.` : `Room ${roomForm.roomNo} created.`);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRoom = async (room: HostelRoom) => {
    const occ = occupiedByRoomId.get(room.id)?.length || 0;
    if (occ > 0) {
      showError(new Error(`Vacate ${occ} active student(s) before deleting Room ${room.roomNo}.`));
      return;
    }
    setBusy(true);
    try {
      await deleteHostelRoomApi(room.id);
      await onRefreshData();
      showSuccess(`Room ${room.roomNo} deleted.`);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  // ----- Allocation Handlers -----
  const openNewAllocation = () => {
    setEditingAlloc(null);
    setAllocStudentSearch('');
    const firstRoom = hostel.rooms.find((r) => r.status === 'Active');
    setAllocForm({
      studentId: '',
      roomId: firstRoom?.id || '',
      bedNo: 'Bed-1',
      monthlyHostelFee: firstRoom?.monthlyFee || 3500,
      admittedOn: todayIsoDate(),
      guardianPhone: '',
      notes: '',
    });
    setAllocModalOpen(true);
  };

  const openTransferAllocation = (alloc: HostelAllocation) => {
    setEditingAlloc(alloc);
    setAllocStudentSearch('');
    setAllocForm({
      studentId: alloc.studentId,
      roomId: alloc.roomId,
      bedNo: alloc.bedNo,
      monthlyHostelFee: alloc.monthlyHostelFee,
      admittedOn: alloc.admittedOn,
      guardianPhone: alloc.guardianPhone,
      notes: alloc.notes || '',
    });
    setAllocModalOpen(true);
  };

  const selectableStudentsForAlloc = useMemo(() => {
    const q = allocStudentSearch.trim().toLowerCase();
    return students.filter((s) => {
      if (!editingAlloc && activeAllocatedStudentIds.has(s.id)) return false;
      if (!q) return true;
      return `${s.name} ${s.className} ${s.rollNo} ${s.admissionNo || ''} ${s.fatherName}`
        .toLowerCase()
        .includes(q);
    });
  }, [students, allocStudentSearch, editingAlloc, activeAllocatedStudentIds]);

  const handleSaveAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocForm.studentId || !allocForm.roomId) {
      showError(new Error('Select an existing school student and a hostel room.'));
      return;
    }
    setBusy(true);
    try {
      await saveHostelAllocationApi({
        id: editingAlloc?.id,
        studentId: allocForm.studentId,
        roomId: allocForm.roomId,
        bedNo: allocForm.bedNo.trim() || 'Bed-1',
        monthlyHostelFee: Math.max(0, Number(allocForm.monthlyHostelFee) || 0),
        admittedOn: allocForm.admittedOn,
        guardianPhone: allocForm.guardianPhone.trim(),
        status: 'Active',
        notes: allocForm.notes.trim(),
      });
      await onRefreshData();
      setAllocModalOpen(false);
      showSuccess(editingAlloc ? 'Hostel room allocation updated.' : 'Student admitted to hostel using master school record.');
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleVacateAllocation = async (alloc: HostelAllocation) => {
    setBusy(true);
    try {
      await saveHostelAllocationApi({
        id: alloc.id,
        studentId: alloc.studentId,
        roomId: alloc.roomId,
        bedNo: alloc.bedNo,
        monthlyHostelFee: alloc.monthlyHostelFee,
        admittedOn: alloc.admittedOn,
        guardianPhone: alloc.guardianPhone,
        status: 'Vacated',
        notes: alloc.notes,
      });
      await onRefreshData();
      showSuccess(`${alloc.studentName} marked as vacated from Room ${alloc.roomNo}.`);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  // ----- Hostel Attendance -----
  const existingAttSheet = useMemo(
    () => hostel.attendance.find((a) => a.date === attDate && a.shift === attShift) || null,
    [hostel.attendance, attDate, attShift]
  );

  const getAttStatus = (studentId: string): 'Present' | 'Absent' | 'Leave' => {
    if (attDraft[studentId]) return attDraft[studentId];
    const fromExisting = existingAttSheet?.entries.find((e) => e.studentId === studentId)?.status;
    return fromExisting || 'Present';
  };

  const handleSaveHostelAttendance = async () => {
    if (activeAllocations.length === 0) {
      showError(new Error('No active hostel students to mark attendance for.'));
      return;
    }
    setBusy(true);
    try {
      const entries: HostelAttendanceEntry[] = activeAllocations.map((a) => ({
        studentId: a.studentId,
        studentName: a.studentName,
        roomNo: a.roomNo,
        status: getAttStatus(a.studentId),
      }));
      await saveHostelAttendanceApi({
        date: attDate,
        shift: attShift,
        entries,
      });
      setAttDraft({});
      await onRefreshData();
      showSuccess(`Hostel ${attShift} attendance saved for ${attDate}.`);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  // ----- Fee Payment & Expenses -----
  const feeModalAlloc = useMemo(
    () => activeAllocations.find((a) => a.studentId === feeModalStudentId) || null,
    [activeAllocations, feeModalStudentId]
  );

  const handleRecordHostelFee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feeModalAlloc) return;
    setBusy(true);
    try {
      await recordHostelFeePaymentApi({
        studentId: feeModalAlloc.studentId,
        monthlyFee: feeModalAlloc.monthlyHostelFee,
        amount: Math.max(0, Number(feeForm.amount) || 0),
        date: feeForm.date,
        monthLabel: feeForm.monthLabel,
        mode: feeForm.mode,
        receiptNo: feeForm.receiptNo.trim() || undefined,
        note: feeForm.note.trim() || undefined,
        discount: Math.max(0, Number(feeForm.discount) || 0),
      });
      await onRefreshData();
      setFeeModalStudentId(null);
      showSuccess(`Hostel fee payment recorded for ${feeModalAlloc.studentName}.`);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expenseForm.title.trim() || !Number(expenseForm.amount)) {
      showError(new Error('Expense title and valid amount are required.'));
      return;
    }
    setBusy(true);
    try {
      await saveHostelExpenseApi({
        date: expenseForm.date,
        category: expenseForm.category,
        title: expenseForm.title.trim(),
        amount: Number(expenseForm.amount),
        paymentMode: expenseForm.paymentMode,
        vendor: expenseForm.vendor.trim() || undefined,
        note: expenseForm.note.trim() || undefined,
      });
      setExpenseForm({
        date: todayIsoDate(),
        category: 'Groceries & Mess',
        title: '',
        amount: '',
        paymentMode: 'Cash',
        vendor: '',
        note: '',
      });
      await onRefreshData();
      showSuccess('Hostel expense recorded.');
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  // ----- Operations Handlers (Meals, Visitors, Leaves, Complaints) -----
  const handleAddMeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mealForm.menu.trim()) return;
    setBusy(true);
    try {
      await saveHostelMealApi({
        date: mealForm.date,
        mealType: mealForm.mealType,
        menu: mealForm.menu.trim(),
        studentsServed: Number(mealForm.studentsServed) || activeAllocations.length,
        qualityRemark: mealForm.qualityRemark.trim() || 'Good',
      });
      setMealForm((prev) => ({ ...prev, menu: '', studentsServed: '' }));
      await onRefreshData();
      showSuccess('Mess / meal log added.');
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleAddVisitor = async (e: React.FormEvent) => {
    e.preventDefault();
    const alloc = activeAllocations.find((a) => a.studentId === visitorForm.studentId);
    if (!alloc || !visitorForm.visitorName.trim()) {
      showError(new Error('Select a hostel student and enter visitor name.'));
      return;
    }
    setBusy(true);
    try {
      await saveHostelVisitorApi({
        studentId: alloc.studentId,
        roomNo: alloc.roomNo,
        visitorName: visitorForm.visitorName.trim(),
        relation: visitorForm.relation.trim() || 'Guardian',
        phone: visitorForm.phone.trim(),
        idProofNo: visitorForm.idProofNo.trim(),
        visitDate: visitorForm.visitDate,
        inTime: visitorForm.inTime,
        outTime: visitorForm.outTime,
        purpose: visitorForm.purpose.trim(),
      });
      setVisitorForm((prev) => ({ ...prev, visitorName: '', phone: '', idProofNo: '' }));
      await onRefreshData();
      showSuccess('Visitor entry logged.');
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleAddLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    const alloc = activeAllocations.find((a) => a.studentId === leaveForm.studentId);
    if (!alloc || !leaveForm.reason.trim()) {
      showError(new Error('Select a hostel student and provide leave reason.'));
      return;
    }
    setBusy(true);
    try {
      await saveHostelLeaveApi({
        studentId: alloc.studentId,
        roomNo: alloc.roomNo,
        fromDate: leaveForm.fromDate,
        toDate: leaveForm.toDate,
        reason: leaveForm.reason.trim(),
        guardianName: leaveForm.guardianName.trim(),
        guardianPhone: leaveForm.guardianPhone.trim() || alloc.guardianPhone,
        status: leaveForm.status,
      });
      setLeaveForm((prev) => ({ ...prev, reason: '', guardianName: '', guardianPhone: '' }));
      await onRefreshData();
      showSuccess('Hostel student leave entry saved.');
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateLeaveStatus = async (leave: HostelLeaveRecord, status: HostelLeaveRecord['status']) => {
    setBusy(true);
    try {
      await saveHostelLeaveApi({
        id: leave.id,
        studentId: leave.studentId,
        roomNo: leave.roomNo,
        fromDate: leave.fromDate,
        toDate: leave.toDate,
        reason: leave.reason,
        guardianName: leave.guardianName,
        guardianPhone: leave.guardianPhone,
        status,
      });
      await onRefreshData();
      showSuccess(`Leave status updated to ${status}.`);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleAddComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!complaintForm.description.trim()) {
      showError(new Error('Complaint description is required.'));
      return;
    }
    const alloc = activeAllocations.find((a) => a.studentId === complaintForm.studentId);
    setBusy(true);
    try {
      await saveHostelComplaintApi({
        studentId: alloc?.studentId,
        studentName: alloc?.studentName || 'General Hostel',
        roomNo: alloc?.roomNo || complaintForm.roomNo.trim() || 'Common Area',
        category: complaintForm.category,
        description: complaintForm.description.trim(),
        priority: complaintForm.priority,
        status: 'Open',
      });
      setComplaintForm((prev) => ({ ...prev, description: '', roomNo: '' }));
      await onRefreshData();
      showSuccess('Complaint logged.');
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleResolveComplaint = async (complaint: HostelComplaintRecord) => {
    setBusy(true);
    try {
      await saveHostelComplaintApi({
        id: complaint.id,
        status: 'Resolved',
        resolutionNote: 'Resolved by hostel administration',
      });
      await onRefreshData();
      showSuccess('Complaint marked resolved.');
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const filteredAllocations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return hostel.allocations.filter((a) => {
      if (!q) return true;
      return `${a.studentName} ${a.className} ${a.roomNo} ${a.wingBlock} ${a.bedNo} ${a.status}`
        .toLowerCase()
        .includes(q);
    });
  }, [hostel.allocations, search]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-[#0b245b] uppercase tracking-wider">
            <Building2 className="w-4 h-4 text-[#e5a91f]" />
            Residential Hostel Department · Common Student Database Linked
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-black text-[#0f1b33] mt-1">
            Hostel Management
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Manage rooms, beds, student hostel admissions (linked directly to school profiles), roll call attendance, hostel fees, mess logs, visitors, leave, and complaints.
          </p>
        </div>
        {canManageHostel && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openCreateRoom}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-[#0f1b33] cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#0b245b]" />
              Add Room
            </button>
            <button
              type="button"
              onClick={() => setTab('add-student')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer"
            >
              <BedDouble className="w-4 h-4 text-[#e5a91f]" />
              Admit Student to Hostel
            </button>
          </div>
        )}
      </div>

      {/* Notice Banner */}
      {notice && (
        <div
          className={`rounded-xl px-4 py-3 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 border ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Hostel Students</div>
          <div className="mt-1 font-display text-2xl font-black text-[#0b245b] tabular-nums">
            {stats.occupiedBeds}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            Across {stats.totalRooms} rooms
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Available Beds</div>
          <div className="mt-1 font-display text-2xl font-black text-emerald-700 tabular-nums">
            {stats.availableBeds}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            of {stats.totalBeds} total beds
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Today Roll Call</div>
          <div className="mt-1 font-display text-2xl font-black text-[#0f1b33] tabular-nums">
            {stats.todayAtt ? `${stats.todayAtt.presentCount}/${stats.todayAtt.totalCount}` : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {stats.todayAtt ? `${stats.todayAtt.absentCount} absent · ${stats.todayAtt.leaveCount} leave` : 'Not marked yet'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Hostel Fee Collected</div>
          <div className="mt-1 font-display text-xl font-black text-emerald-700 tabular-nums">
            {formatInr(stats.totalFeeCollected)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Total received</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Pending Hostel Fees</div>
          <div className="mt-1 font-display text-xl font-black text-amber-700 tabular-nums">
            {formatInr(stats.totalPendingFee)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Estimated annual due</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Expenses &amp; Issues</div>
          <div className="mt-1 font-display text-xl font-black text-[#0f1b33] tabular-nums">
            {formatInr(stats.totalExpenses)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {stats.openComplaints} open complaint{stats.openComplaints === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {/* 14-Section Hostel Management + Operations Navigation */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 space-y-2.5 print:hidden">
        <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0b245b] px-1">
          Hostel Management &amp; Automated Fee Portal
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'dashboard', label: 'Hostel Dashboard', icon: LayoutDashboard },
              { id: 'students', label: `Hostel Students (${activeAllocations.length})`, icon: Users },
              { id: 'add-student', label: 'Add Hostel Student', icon: UserPlus },
              { id: 'profiles', label: 'Student Profiles', icon: IdCard },
              { id: 'collect-fee', label: 'Fee Collection', icon: IndianRupee },
              { id: 'ledger', label: 'Fee Ledger (Khata)', icon: BookOpen },
              { id: 'installments', label: 'Monthly Installments', icon: CalendarClock },
              { id: 'due-overdue', label: 'Due & Overdue Fees', icon: AlertTriangle },
              { id: 'reminders', label: 'Fee Reminders', icon: Bell },
              { id: 'payment-history', label: 'Payment History', icon: History },
              { id: 'reports', label: 'Hostel Reports', icon: BarChart3 },
              { id: 'settings', label: 'Hostel Fee Settings', icon: SettingsIcon },
              { id: 'rooms', label: `Hostel Rooms (${hostel.rooms.length})`, icon: BedDouble },
              { id: 'admission-leaving', label: 'Admission & Leaving', icon: LogOut },
              { id: 'attendance', label: 'Roll Call Attendance', icon: CalendarCheck },
              { id: 'fees-expenses', label: 'Hostel Expenses', icon: FileText },
              { id: 'operations', label: 'Mess, Visitors & Complaints', icon: Utensils },
            ] as Array<{ id: HostelTab; label: string; icon: React.ComponentType<{ className?: string }> }>
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0b245b] text-white shadow-sm'
                    : 'bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#e5a91f]' : 'text-slate-500'}`} />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* NEW 14-SECTION HOSTEL FEE & DIGITAL PROFILE VIEWS */}
      {tab === 'dashboard' && (
        <HostelDashboardTab
          hostel={hostel}
          summaries={studentSummaries}
          syncingBilling={syncingBilling}
          onRunBillingSync={handleRunBillingSync}
          onNavigateSection={(sec) => setTab(sec as HostelTab)}
        />
      )}

      {tab === 'students' && (
        <HostelStudentListView
          summaries={studentSummaries}
          hostel={hostel}
          classes={classes}
          settings={effectiveSettings}
          onViewProfile={(sid) => {
            setSelectedStudentId(sid);
            setTab('profiles');
          }}
          onOpenLedger={(sid) => {
            setSelectedStudentId(sid);
            setTab('ledger');
          }}
          onCollectFee={(sid) => {
            setSelectedStudentId(sid);
            setTab('collect-fee');
          }}
          onGoAddStudent={() => setTab('add-student')}
        />
      )}

      {tab === 'add-student' && (
        <HostelAddStudentView
          hostel={hostel}
          students={students}
          classes={classes}
          settings={effectiveSettings}
          onRefreshData={onRefreshData}
          onReceiptGenerated={(tx, photo, phone) => setActiveReceipt({ tx, photo, phone })}
          onAdmitSuccess={(sid) => {
            setSelectedStudentId(sid);
            setTab('profiles');
          }}
        />
      )}

      {tab === 'profiles' && (
        <HostelStudentProfileView
          authUser={authUser}
          summaries={studentSummaries}
          selectedStudentId={selectedStudentId}
          onSelectStudent={setSelectedStudentId}
          classes={classes}
          settings={effectiveSettings}
          onOpenLedger={(sid) => {
            setSelectedStudentId(sid);
            setTab('ledger');
          }}
          onOpenCollectFee={(sid) => {
            setSelectedStudentId(sid);
            setTab('collect-fee');
          }}
          onRefreshData={onRefreshData}
        />
      )}

      {tab === 'collect-fee' && (
        <HostelCollectFeeView
          hostel={hostel}
          summaries={studentSummaries}
          selectedStudentId={selectedStudentId}
          onSelectStudent={setSelectedStudentId}
          onReceiptGenerated={(tx, photo, phone) => setActiveReceipt({ tx, photo, phone })}
          onRefreshData={onRefreshData}
        />
      )}

      {tab === 'ledger' && (
        <HostelFeeLedgerView
          authUser={authUser}
          summaries={studentSummaries}
          selectedStudentId={selectedStudentId}
          onSelectStudent={setSelectedStudentId}
          settings={effectiveSettings}
          onOpenCollectFee={(sid) => {
            setSelectedStudentId(sid);
            setTab('collect-fee');
          }}
          onOpenReceipt={(tx, photo, phone) => setActiveReceipt({ tx, photo, phone })}
          onRefreshData={onRefreshData}
        />
      )}

      {tab === 'installments' && (
        <HostelMonthlyInstallmentsView
          hostel={hostel}
          summaries={studentSummaries}
          syncingBilling={syncingBilling}
          onRunBillingSync={handleRunBillingSync}
          onCollectFee={(sid) => {
            setSelectedStudentId(sid);
            setTab('collect-fee');
          }}
        />
      )}

      {tab === 'due-overdue' && (
        <HostelDueOverdueView
          hostel={hostel}
          summaries={studentSummaries}
          onCollectFee={(sid) => {
            setSelectedStudentId(sid);
            setTab('collect-fee');
          }}
          onGoReminder={(sid) => {
            setSelectedStudentId(sid);
            setTab('reminders');
          }}
        />
      )}

      {tab === 'reminders' && (
        <HostelRemindersView
          hostel={hostel}
          summaries={studentSummaries}
          selectedStudentId={selectedStudentId}
          onSelectStudent={setSelectedStudentId}
          settings={effectiveSettings}
          onRefreshData={onRefreshData}
        />
      )}

      {tab === 'payment-history' && (
        <HostelPaymentHistoryView
          hostel={hostel}
          summaries={studentSummaries}
          onOpenReceipt={(tx, photo, phone) => setActiveReceipt({ tx, photo, phone })}
        />
      )}

      {tab === 'reports' && (
        <HostelReportsView
          hostel={hostel}
          summaries={studentSummaries}
          classes={classes}
          settings={effectiveSettings}
        />
      )}

      {tab === 'settings' && (
        <HostelSettingsView
          authUser={authUser}
          hostel={hostel}
          onRefreshData={onRefreshData}
        />
      )}

      {tab === 'admission-leaving' && (
        <HostelAdmissionLeavingView
          authUser={authUser}
          hostel={hostel}
          summaries={studentSummaries}
          onRefreshData={onRefreshData}
          onOpenLedger={(sid) => {
            setSelectedStudentId(sid);
            setTab('ledger');
          }}
        />
      )}

      {/* TAB 1: ROOMS & BEDS */}
      {tab === 'rooms' && (
        <div className="space-y-4">
          {hostel.rooms.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
              <BedDouble className="w-10 h-10 text-slate-300 mx-auto" />
              <div className="text-sm font-bold text-slate-800">No Hostel Rooms Configured Yet</div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Add hostel rooms with bed capacity, wing/block, monthly fee, and assigned warden to start allocating school students.
              </p>
              {canManageHostel && (
                <button
                  type="button"
                  onClick={openCreateRoom}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Create First Room
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {hostel.rooms.map((room) => {
                const occupants = occupiedByRoomId.get(room.id) || [];
                const avail = Math.max(0, room.totalBeds - occupants.length);
                const pct = room.totalBeds > 0 ? Math.min(100, Math.round((occupants.length / room.totalBeds) * 100)) : 0;
                return (
                  <div key={room.id} className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col justify-between gap-3">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-base font-black text-[#0f1b33]">
                            Room {room.roomNo}
                          </div>
                          <div className="text-xs text-slate-500">
                            {room.wingBlock} · {room.floor} · {room.roomType}
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                            room.status === 'Active'
                              ? 'bg-emerald-50 text-emerald-700'
                              : room.status === 'Maintenance'
                                ? 'bg-amber-50 text-amber-800'
                                : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {room.status}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                        <div className="rounded-lg bg-slate-50 border border-slate-100 p-2">
                          <div className="text-sm font-black text-[#0f1b33] tabular-nums">{room.totalBeds}</div>
                          <div className="text-[10px] font-semibold text-slate-500">Total Beds</div>
                        </div>
                        <div className="rounded-lg bg-blue-50 border border-blue-100 p-2">
                          <div className="text-sm font-black text-[#0b245b] tabular-nums">{occupants.length}</div>
                          <div className="text-[10px] font-semibold text-slate-600">Occupied</div>
                        </div>
                        <div className="rounded-lg bg-emerald-50 border border-emerald-100 p-2">
                          <div className="text-sm font-black text-emerald-700 tabular-nums">{avail}</div>
                          <div className="text-[10px] font-semibold text-emerald-800">Available</div>
                        </div>
                      </div>

                      <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-[#0b245b] rounded-full transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      <div className="text-xs text-slate-600 flex items-center justify-between pt-1">
                        <span>Monthly Fee: <strong className="tabular-nums text-[#0f1b33]">{formatInr(room.monthlyFee)}</strong></span>
                        <span className="truncate max-w-[140px]">{room.wardenName || 'No Warden'}</span>
                      </div>
                    </div>

                    {canManageHostel && (
                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => openEditRoom(room)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
                        >
                          Edit
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDeleteRoom(room)}
                            className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                            title="Delete Room"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: STUDENT ALLOCATIONS */}
      {tab === 'allocations' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search hostel student, class, room, bed..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#0b245b]"
              />
            </div>
            <div className="text-xs text-slate-500">
              All hostel records link directly to the master School Student Database — zero duplicates.
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-bold">Student (Master Record)</th>
                  <th className="px-4 py-3 font-bold">Room &amp; Bed</th>
                  <th className="px-4 py-3 font-bold">Monthly Fee</th>
                  <th className="px-4 py-3 font-bold">Admitted On</th>
                  <th className="px-4 py-3 font-bold">Status</th>
                  {canManageHostel && <th className="px-4 py-3 font-bold text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAllocations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      No hostel allocations found. Click &ldquo;Admit Student to Hostel&rdquo; to allocate a student from the common database.
                    </td>
                  </tr>
                ) : (
                  filteredAllocations.map((alloc) => {
                    const stu = studentById.get(alloc.studentId);
                    return (
                      <tr key={alloc.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-bold text-[#0f1b33]">{alloc.studentName}</div>
                          <div className="text-[11px] text-slate-500">
                            {alloc.className}{alloc.section ? ` (${alloc.section})` : ''} · Roll {alloc.rollNo || '—'}
                            {stu?.admissionNo ? ` · Adm ${stu.admissionNo}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-[#0b245b]">Room {alloc.roomNo} · {alloc.bedNo}</div>
                          <div className="text-[11px] text-slate-500">{alloc.wingBlock}</div>
                        </td>
                        <td className="px-4 py-3 font-bold tabular-nums text-[#0f1b33]">
                          {formatInr(alloc.monthlyHostelFee)}/mo
                        </td>
                        <td className="px-4 py-3 tabular-nums text-slate-600">{alloc.admittedOn}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                              alloc.status === 'Active'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {alloc.status}
                          </span>
                        </td>
                        {canManageHostel && (
                          <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                            {alloc.status === 'Active' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openTransferAllocation(alloc)}
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 font-bold text-[#0b245b] cursor-pointer"
                                >
                                  Transfer Room
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleVacateAllocation(alloc)}
                                  className="px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 font-bold text-amber-800 cursor-pointer"
                                >
                                  Vacate
                                </button>
                              </>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: HOSTEL ATTENDANCE */}
      {tab === 'attendance' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={attDate}
                  onChange={(e) => {
                    setAttDate(e.target.value);
                    setAttDraft({});
                  }}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold"
                />
                <select
                  value={attShift}
                  onChange={(e) => {
                    setAttShift(e.target.value as 'Morning' | 'Night Roll Call');
                    setAttDraft({});
                  }}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold"
                >
                  <option value="Morning">Morning Roll Call</option>
                  <option value="Night Roll Call">Night Roll Call</option>
                </select>
              </div>
              {canMarkAttendance && (
                <button
                  type="button"
                  disabled={busy || activeAllocations.length === 0}
                  onClick={handleSaveHostelAttendance}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#e5a91f]" />
                  {busy ? 'Saving...' : 'Save Roll Call'}
                </button>
              )}
            </div>

            <div className="divide-y divide-slate-100">
              {activeAllocations.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No active hostel students to mark attendance.
                </div>
              ) : (
                activeAllocations.map((alloc) => {
                  const status = getAttStatus(alloc.studentId);
                  return (
                    <div key={alloc.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-bold text-[#0f1b33]">{alloc.studentName}</div>
                        <div className="text-[11px] text-slate-500">
                          Room {alloc.roomNo} ({alloc.bedNo}) · {alloc.className}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {(['Present', 'Absent', 'Leave'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={!canMarkAttendance}
                            onClick={() =>
                              setAttDraft((prev) => ({ ...prev, [alloc.studentId]: st }))
                            }
                            className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                              status === st
                                ? st === 'Present'
                                  ? 'bg-emerald-600 text-white'
                                  : st === 'Absent'
                                    ? 'bg-red-600 text-white'
                                    : 'bg-amber-500 text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <h3 className="text-sm font-extrabold text-[#0f1b33]">Recent Roll Call History</h3>
            {hostel.attendance.length === 0 ? (
              <p className="text-xs text-slate-500">No hostel roll calls saved yet.</p>
            ) : (
              <div className="space-y-2 max-h-[420px] overflow-y-auto">
                {hostel.attendance.slice(0, 15).map((rec) => (
                  <div key={rec.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                    <div className="flex items-center justify-between font-bold text-[#0f1b33]">
                      <span>{rec.date}</span>
                      <span className="text-[#0b245b]">{rec.shift}</span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-600 tabular-nums">
                      Present: <strong className="text-emerald-700">{rec.presentCount}</strong> · Absent:{' '}
                      <strong className="text-red-700">{rec.absentCount}</strong> · Leave:{' '}
                      <strong className="text-amber-700">{rec.leaveCount}</strong>
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-400">By {rec.markedBy}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: HOSTEL FEES & EXPENSES */}
      {tab === 'fees-expenses' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Student Hostel Fee Ledger */}
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-[#0f1b33]">Student Hostel Fee Ledger</h3>
                <p className="text-[11px] text-slate-500">Track monthly/annual hostel fee collection and dues per hosteler</p>
              </div>
              <Receipt className="w-4 h-4 text-[#0b245b]" />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-bold">Student</th>
                    <th className="px-4 py-2.5 font-bold">Room</th>
                    <th className="px-4 py-2.5 font-bold">Annual Due</th>
                    <th className="px-4 py-2.5 font-bold">Paid</th>
                    <th className="px-4 py-2.5 font-bold">Pending</th>
                    {canManageHostel && <th className="px-4 py-2.5 font-bold text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeAllocations.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        Admit students to hostel to manage their hostel fee ledger.
                      </td>
                    </tr>
                  ) : (
                    activeAllocations.map((alloc) => {
                      const fee = feeByStudentId.get(alloc.studentId);
                      const annual = fee?.annualDue ?? alloc.monthlyHostelFee * 12;
                      const discount = fee?.discount ?? 0;
                      const paid = fee?.paidAmount ?? 0;
                      const pending = Math.max(0, annual - discount - paid);
                      return (
                        <tr key={alloc.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <div className="font-bold text-[#0f1b33]">{alloc.studentName}</div>
                            <div className="text-[11px] text-slate-500">{alloc.className}</div>
                          </td>
                          <td className="px-4 py-3 text-slate-700">Room {alloc.roomNo}</td>
                          <td className="px-4 py-3 tabular-nums">{formatInr(annual - discount)}</td>
                          <td className="px-4 py-3 font-bold text-emerald-700 tabular-nums">{formatInr(paid)}</td>
                          <td className="px-4 py-3 font-bold text-amber-700 tabular-nums">{formatInr(pending)}</td>
                          {canManageHostel && (
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setFeeModalStudentId(alloc.studentId);
                                  setFeeForm({
                                    amount: alloc.monthlyHostelFee || 3500,
                                    date: todayIsoDate(),
                                    monthLabel: new Date().toLocaleString('en-IN', { month: 'long', year: 'numeric' }),
                                    mode: 'Cash',
                                    receiptNo: '',
                                    note: '',
                                    discount: fee?.discount ?? 0,
                                  });
                                }}
                                className="px-3 py-1 rounded-lg bg-[#0b245b] hover:bg-[#081b45] text-white text-[11px] font-bold cursor-pointer"
                              >
                                Collect Fee
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Hostel Expenses */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
            <h3 className="text-sm font-extrabold text-[#0f1b33]">Hostel Expenses</h3>
            {canManageHostel && (
              <form onSubmit={handleAddExpense} className="space-y-2.5 border-b border-slate-100 pb-4">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={expenseForm.date}
                    onChange={(e) => setExpenseForm((p) => ({ ...p, date: e.target.value }))}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                  />
                  <select
                    value={expenseForm.category}
                    onChange={(e) =>
                      setExpenseForm((p) => ({ ...p, category: e.target.value as HostelExpenseRecord['category'] }))
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  required
                  value={expenseForm.title}
                  onChange={(e) => setExpenseForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Expense description (e.g., Monthly Rice & Dal)"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    required
                    min={1}
                    value={expenseForm.amount}
                    onChange={(e) => setExpenseForm((p) => ({ ...p, amount: e.target.value }))}
                    placeholder="Amount (₹)"
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                  />
                  <select
                    value={expenseForm.paymentMode}
                    onChange={(e) =>
                      setExpenseForm((p) => ({
                        ...p,
                        paymentMode: e.target.value as HostelExpenseRecord['paymentMode'],
                      }))
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer"
                >
                  Record Expense
                </button>
              </form>
            )}

            <div className="space-y-2 max-h-[340px] overflow-y-auto">
              {hostel.expenses.length === 0 ? (
                <p className="text-xs text-slate-500">No hostel expenses logged yet.</p>
              ) : (
                hostel.expenses.slice(0, 20).map((exp) => (
                  <div key={exp.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-[#0f1b33] truncate">{exp.title}</div>
                      <div className="text-[10px] text-slate-500">
                        {exp.date} · {exp.category} · {exp.paymentMode}
                      </div>
                    </div>
                    <div className="font-black text-red-700 tabular-nums shrink-0">{formatInr(exp.amount)}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: MESS, VISITORS, LEAVE & COMPLAINTS */}
      {tab === 'operations' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'meals', label: `Mess & Meals (${hostel.meals.length})`, icon: Utensils },
                { id: 'visitors', label: `Visitor Log (${hostel.visitors.length})`, icon: UserCheck },
                { id: 'leaves', label: `Student Leave (${hostel.leaves.length})`, icon: Clock },
                { id: 'complaints', label: `Complaints (${hostel.complaints.length})`, icon: MessageSquareWarning },
              ] as Array<{ id: OpsSubTab; label: string; icon: React.ComponentType<{ className?: string }> }>
            ).map((sub) => {
              const Icon = sub.icon;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setOpsSubTab(sub.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    opsSubTab === sub.id
                      ? 'bg-[#e5a91f] text-[#0b245b]'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {sub.label}
                </button>
              );
            })}
          </div>

          {/* Meals */}
          {opsSubTab === 'meals' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {canManageHostel && (
                <form onSubmit={handleAddMeal} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 h-fit">
                  <h3 className="text-sm font-extrabold text-[#0f1b33]">Log Daily Mess Meal</h3>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      value={mealForm.date}
                      onChange={(e) => setMealForm((p) => ({ ...p, date: e.target.value }))}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                    <select
                      value={mealForm.mealType}
                      onChange={(e) => setMealForm((p) => ({ ...p, mealType: e.target.value as HostelMealRecord['mealType'] }))}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                    >
                      {MEAL_TYPES.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                  <textarea
                    rows={2}
                    required
                    value={mealForm.menu}
                    onChange={(e) => setMealForm((p) => ({ ...p, menu: e.target.value }))}
                    placeholder="Menu items (e.g., Dal, Chawal, Roti, Paneer Sabzi, Salad)"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={0}
                      value={mealForm.studentsServed}
                      onChange={(e) => setMealForm((p) => ({ ...p, studentsServed: e.target.value }))}
                      placeholder={`Served (${activeAllocations.length})`}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                    <input
                      type="text"
                      value={mealForm.qualityRemark}
                      onChange={(e) => setMealForm((p) => ({ ...p, qualityRemark: e.target.value }))}
                      placeholder="Quality remark"
                      className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2 rounded-xl bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
                  >
                    Save Meal Log
                  </button>
                </form>
              )}
              <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                <h3 className="text-sm font-extrabold text-[#0f1b33]">Mess &amp; Meal Records</h3>
                {hostel.meals.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">No meal records logged yet.</p>
                ) : (
                  hostel.meals.map((meal) => (
                    <div key={meal.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                      <div className="flex items-center justify-between font-bold text-[#0f1b33]">
                        <span>{meal.date} · {meal.mealType}</span>
                        <span className="tabular-nums text-[#0b245b]">{meal.studentsServed} students served</span>
                      </div>
                      <div className="mt-1 text-slate-700">{meal.menu}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        Remark: {meal.qualityRemark} · By {meal.recordedBy}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Visitors */}
          {opsSubTab === 'visitors' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {canManageHostel && (
                <form onSubmit={handleAddVisitor} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 h-fit">
                  <h3 className="text-sm font-extrabold text-[#0f1b33]">Log Hostel Visitor</h3>
                  <select
                    required
                    value={visitorForm.studentId}
                    onChange={(e) => setVisitorForm((p) => ({ ...p, studentId: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                  >
                    <option value="">Select Hostel Student</option>
                    {activeAllocations.map((a) => (
                      <option key={a.id} value={a.studentId}>
                        {a.studentName} (Room {a.roomNo} · {a.className})
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    value={visitorForm.visitorName}
                    onChange={(e) => setVisitorForm((p) => ({ ...p, visitorName: e.target.value }))}
                    placeholder="Visitor Full Name"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={visitorForm.relation}
                      onChange={(e) => setVisitorForm((p) => ({ ...p, relation: e.target.value }))}
                      placeholder="Relation (Father/Mother)"
                      className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                    <input
                      type="tel"
                      value={visitorForm.phone}
                      onChange={(e) => setVisitorForm((p) => ({ ...p, phone: e.target.value }))}
                      placeholder="Phone"
                      className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="date"
                      value={visitorForm.visitDate}
                      onChange={(e) => setVisitorForm((p) => ({ ...p, visitDate: e.target.value }))}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                    <input
                      type="time"
                      value={visitorForm.inTime}
                      onChange={(e) => setVisitorForm((p) => ({ ...p, inTime: e.target.value }))}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                    <input
                      type="time"
                      value={visitorForm.outTime}
                      onChange={(e) => setVisitorForm((p) => ({ ...p, outTime: e.target.value }))}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                  <input
                    type="text"
                    value={visitorForm.idProofNo}
                    onChange={(e) => setVisitorForm((p) => ({ ...p, idProofNo: e.target.value }))}
                    placeholder="ID Proof / Aadhaar (last 4 digits)"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                  />
                  <input
                    type="text"
                    value={visitorForm.purpose}
                    onChange={(e) => setVisitorForm((p) => ({ ...p, purpose: e.target.value }))}
                    placeholder="Purpose of visit"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                  />
                  <button type="submit" disabled={busy} className="w-full py-2 rounded-xl bg-[#0b245b] text-white text-xs font-bold cursor-pointer">
                    Record Visitor
                  </button>
                </form>
              )}
              <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                <h3 className="text-sm font-extrabold text-[#0f1b33]">Visitor Register</h3>
                {hostel.visitors.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">No visitor records logged yet.</p>
                ) : (
                  hostel.visitors.map((v) => (
                    <div key={v.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs flex flex-wrap justify-between gap-2">
                      <div>
                        <div className="font-bold text-[#0f1b33]">
                          {v.visitorName} ({v.relation}) → {v.studentName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Room {v.roomNo} · {v.purpose} · Phone: {v.phone || '—'} · ID: {v.idProofNo || '—'}
                        </div>
                      </div>
                      <div className="text-right text-[11px] tabular-nums text-slate-600">
                        <div className="font-bold">{v.visitDate}</div>
                        <div>{v.inTime} – {v.outTime}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Student Leave */}
          {opsSubTab === 'leaves' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {canManageHostel && (
                <form onSubmit={handleAddLeave} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 h-fit">
                  <h3 className="text-sm font-extrabold text-[#0f1b33]">Log Hostel Student Leave</h3>
                  <select
                    required
                    value={leaveForm.studentId}
                    onChange={(e) => setLeaveForm((p) => ({ ...p, studentId: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                  >
                    <option value="">Select Hostel Student</option>
                    {activeAllocations.map((a) => (
                      <option key={a.id} value={a.studentId}>
                        {a.studentName} (Room {a.roomNo})
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      value={leaveForm.fromDate}
                      onChange={(e) => setLeaveForm((p) => ({ ...p, fromDate: e.target.value }))}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                    <input
                      type="date"
                      value={leaveForm.toDate}
                      onChange={(e) => setLeaveForm((p) => ({ ...p, toDate: e.target.value }))}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    value={leaveForm.reason}
                    onChange={(e) => setLeaveForm((p) => ({ ...p, reason: e.target.value }))}
                    placeholder="Reason for leave"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={leaveForm.guardianName}
                      onChange={(e) => setLeaveForm((p) => ({ ...p, guardianName: e.target.value }))}
                      placeholder="Escort / Guardian"
                      className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                    <input
                      type="tel"
                      value={leaveForm.guardianPhone}
                      onChange={(e) => setLeaveForm((p) => ({ ...p, guardianPhone: e.target.value }))}
                      placeholder="Guardian Phone"
                      className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                  <button type="submit" disabled={busy} className="w-full py-2 rounded-xl bg-[#0b245b] text-white text-xs font-bold cursor-pointer">
                    Save Leave Record
                  </button>
                </form>
              )}
              <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                <h3 className="text-sm font-extrabold text-[#0f1b33]">Student Leave Register</h3>
                {hostel.leaves.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">No hostel leave entries yet.</p>
                ) : (
                  hostel.leaves.map((lv) => (
                    <div key={lv.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-[#0f1b33]">
                          {lv.studentName} (Room {lv.roomNo}) · {lv.fromDate} to {lv.toDate}
                        </div>
                        <div className="text-[11px] text-slate-600">
                          {lv.reason} · Guardian: {lv.guardianName || '—'} ({lv.guardianPhone || '—'})
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-blue-50 text-[#0b245b]">
                          {lv.status}
                        </span>
                        {canManageHostel && lv.status !== 'Returned' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleUpdateLeaveStatus(lv, 'Returned')}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Mark Returned
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Complaints */}
          {opsSubTab === 'complaints' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <form onSubmit={handleAddComplaint} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5 h-fit">
                <h3 className="text-sm font-extrabold text-[#0f1b33]">Log Hostel Complaint / Issue</h3>
                <select
                  value={complaintForm.studentId}
                  onChange={(e) => setComplaintForm((p) => ({ ...p, studentId: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                >
                  <option value="">General Hostel Issue (or select student)</option>
                  {activeAllocations.map((a) => (
                    <option key={a.id} value={a.studentId}>
                      {a.studentName} (Room {a.roomNo})
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={complaintForm.category}
                    onChange={(e) =>
                      setComplaintForm((p) => ({ ...p, category: e.target.value as HostelComplaintRecord['category'] }))
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                  >
                    {COMPLAINT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  <select
                    value={complaintForm.priority}
                    onChange={(e) =>
                      setComplaintForm((p) => ({ ...p, priority: e.target.value as HostelComplaintRecord['priority'] }))
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                  >
                    <option value="Low">Low Priority</option>
                    <option value="Medium">Medium Priority</option>
                    <option value="High">High Priority</option>
                  </select>
                </div>
                <textarea
                  rows={3}
                  required
                  value={complaintForm.description}
                  onChange={(e) => setComplaintForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Describe the maintenance, food, medical, or discipline issue..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
                <button type="submit" disabled={busy} className="w-full py-2 rounded-xl bg-[#0b245b] text-white text-xs font-bold cursor-pointer">
                  Submit Complaint
                </button>
              </form>

              <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
                <h3 className="text-sm font-extrabold text-[#0f1b33]">Hostel Complaints Tracker</h3>
                {hostel.complaints.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">No hostel complaints logged.</p>
                ) : (
                  hostel.complaints.map((c) => (
                    <div key={c.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="font-bold text-[#0f1b33] flex items-center gap-2">
                          <AlertTriangle className={`w-3.5 h-3.5 ${c.priority === 'High' ? 'text-red-600' : 'text-amber-600'}`} />
                          {c.category} · Room {c.roomNo} ({c.studentName})
                        </div>
                        <div className="text-slate-700">{c.description}</div>
                        <div className="text-[10px] text-slate-500">
                          Reported by {c.reportedBy} · Priority: {c.priority} · Status: <strong>{c.status}</strong>
                        </div>
                      </div>
                      {canManageHostel && c.status !== 'Resolved' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleResolveComplaint(c)}
                          className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer shrink-0"
                        >
                          Mark Resolved
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL: CREATE / EDIT HOSTEL ROOM */}
      {roomModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={() => setRoomModalOpen(false)}>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-display text-base font-black text-[#0f1b33]">
                {editingRoom ? `Edit Room ${editingRoom.roomNo}` : 'Add Hostel Room'}
              </h3>
              <button type="button" onClick={() => setRoomModalOpen(false)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveRoom} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Wing / Block</label>
                  <input
                    type="text"
                    value={roomForm.wingBlock}
                    onChange={(e) => setRoomForm((p) => ({ ...p, wingBlock: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Room No. *</label>
                  <input
                    type="text"
                    required
                    value={roomForm.roomNo}
                    onChange={(e) => setRoomForm((p) => ({ ...p, roomNo: e.target.value }))}
                    placeholder="e.g., 101"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Floor</label>
                  <input
                    type="text"
                    value={roomForm.floor}
                    onChange={(e) => setRoomForm((p) => ({ ...p, floor: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Room Type</label>
                  <select
                    value={roomForm.roomType}
                    onChange={(e) => setRoomForm((p) => ({ ...p, roomType: e.target.value as HostelRoom['roomType'] }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  >
                    {ROOM_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Status</label>
                  <select
                    value={roomForm.status}
                    onChange={(e) => setRoomForm((p) => ({ ...p, status: e.target.value as HostelRoom['status'] }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  >
                    {ROOM_STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Total Beds</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={roomForm.totalBeds}
                    onChange={(e) => setRoomForm((p) => ({ ...p, totalBeds: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Monthly Hostel Fee (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={roomForm.monthlyFee}
                    onChange={(e) => setRoomForm((p) => ({ ...p, monthlyFee: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Assigned Warden</label>
                <input
                  type="text"
                  list="warden-options-list"
                  value={roomForm.wardenName}
                  onChange={(e) => setRoomForm((p) => ({ ...p, wardenName: e.target.value }))}
                  placeholder="Enter or select warden name"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
                <datalist id="warden-options-list">
                  {wardenOptions.map((w) => (
                    <option key={w} value={w} />
                  ))}
                </datalist>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRoomModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-700 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl bg-[#0b245b] text-white font-bold cursor-pointer">
                  {busy ? 'Saving...' : 'Save Room'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ALLOCATE / TRANSFER STUDENT (COMMON STUDENT DB) */}
      {allocModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={() => setAllocModalOpen(false)}>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-black text-[#0f1b33]">
                  {editingAlloc ? `Transfer ${editingAlloc.studentName}` : 'Admit Existing Student to Hostel'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Links directly to the Common Student Database (no duplicate profiles).
                </p>
              </div>
              <button type="button" onClick={() => setAllocModalOpen(false)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveAllocation} className="p-5 space-y-3 text-xs">
              {!editingAlloc && (
                <div className="space-y-1.5">
                  <label className="block font-bold text-slate-700">Search &amp; Select School Student *</label>
                  <input
                    type="text"
                    value={allocStudentSearch}
                    onChange={(e) => setAllocStudentSearch(e.target.value)}
                    placeholder="Filter by student name, class, roll, or admission no..."
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-200"
                  />
                  <select
                    required
                    value={allocForm.studentId}
                    onChange={(e) => {
                      const stu = studentById.get(e.target.value);
                      setAllocForm((p) => ({
                        ...p,
                        studentId: e.target.value,
                        guardianPhone: stu?.phone || p.guardianPhone,
                      }));
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  >
                    <option value="">-- Choose Student ({selectableStudentsForAlloc.length} available) --</option>
                    {selectableStudentsForAlloc.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} · {s.className}{s.section ? ` (${s.section})` : ''} · Roll {s.rollNo || '—'} · S/o {s.fatherName || '—'}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Hostel Room *</label>
                  <select
                    required
                    value={allocForm.roomId}
                    onChange={(e) => {
                      const r = hostel.rooms.find((x) => x.id === e.target.value);
                      setAllocForm((p) => ({
                        ...p,
                        roomId: e.target.value,
                        monthlyHostelFee: r ? r.monthlyFee : p.monthlyHostelFee,
                      }));
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  >
                    <option value="">-- Select Room --</option>
                    {hostel.rooms
                      .filter((r) => r.status === 'Active')
                      .map((r) => {
                        const occ = occupiedByRoomId.get(r.id)?.length || 0;
                        const avail = Math.max(0, r.totalBeds - occ);
                        return (
                          <option key={r.id} value={r.id}>
                            Room {r.roomNo} ({r.wingBlock}) · {avail}/{r.totalBeds} beds free
                          </option>
                        );
                      })}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Bed No.</label>
                  <input
                    type="text"
                    value={allocForm.bedNo}
                    onChange={(e) => setAllocForm((p) => ({ ...p, bedNo: e.target.value }))}
                    placeholder="e.g., Bed-1"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Monthly Hostel Fee (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={allocForm.monthlyHostelFee}
                    onChange={(e) => setAllocForm((p) => ({ ...p, monthlyHostelFee: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Admitted Date</label>
                  <input
                    type="date"
                    value={allocForm.admittedOn}
                    onChange={(e) => setAllocForm((p) => ({ ...p, admittedOn: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Emergency Guardian Phone</label>
                <input
                  type="tel"
                  value={allocForm.guardianPhone}
                  onChange={(e) => setAllocForm((p) => ({ ...p, guardianPhone: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAllocModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-700 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl bg-[#0b245b] text-white font-bold cursor-pointer">
                  {busy ? 'Saving...' : editingAlloc ? 'Update Room' : 'Confirm Hostel Admission'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: COLLECT HOSTEL FEE */}
      {feeModalAlloc && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={() => setFeeModalStudentId(null)}>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-black text-[#0f1b33]">Collect Hostel Fee</h3>
                <p className="text-[11px] text-slate-500">
                  {feeModalAlloc.studentName} · Room {feeModalAlloc.roomNo} ({feeModalAlloc.className})
                </p>
              </div>
              <button type="button" onClick={() => setFeeModalStudentId(null)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleRecordHostelFee} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Amount Received (₹) *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={feeForm.amount}
                    onChange={(e) => setFeeForm((p) => ({ ...p, amount: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Payment Date</label>
                  <input
                    type="date"
                    value={feeForm.date}
                    onChange={(e) => setFeeForm((p) => ({ ...p, date: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Month / Term</label>
                  <input
                    type="text"
                    value={feeForm.monthLabel}
                    onChange={(e) => setFeeForm((p) => ({ ...p, monthLabel: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Payment Mode</label>
                  <select
                    value={feeForm.mode}
                    onChange={(e) => setFeeForm((p) => ({ ...p, mode: e.target.value as HostelFeePayment['mode'] }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cheque">Cheque</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Receipt No. (optional)</label>
                  <input
                    type="text"
                    value={feeForm.receiptNo}
                    onChange={(e) => setFeeForm((p) => ({ ...p, receiptNo: e.target.value }))}
                    placeholder="Auto-generated"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Annual Discount (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={feeForm.discount}
                    onChange={(e) => setFeeForm((p) => ({ ...p, discount: Number(e.target.value) }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setFeeModalStudentId(null)} className="px-4 py-2 rounded-xl border border-slate-200 font-bold text-slate-700 cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer">
                  {busy ? 'Saving...' : 'Save Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable & PDF-Downloadable Official Hostel Payment Receipt Modal */}
      <HostelReceiptModal
        transaction={activeReceipt?.tx || null}
        settings={effectiveSettings}
        studentPhotoDataUrl={activeReceipt?.photo}
        guardianPhone={activeReceipt?.phone}
        onClose={() => setActiveReceipt(null)}
      />
    </div>
  );
};
