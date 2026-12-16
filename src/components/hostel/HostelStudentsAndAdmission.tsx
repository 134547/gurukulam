import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Camera,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Eye,
  IndianRupee,
  LogOut,
  Printer,
  RefreshCw,
  Search,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import type { HostelAllocation, HostelModuleData } from '../../types/erp';
import type { AuthUser, SchoolClass, SchoolSettings, StudentRecord } from '../../types/school';
import { todayIsoDate } from '../../types/school';
import {
  DEFAULT_HOSTEL_FEE_SETTINGS,
  formatReadableShortDate,
  type HostelPaymentMethod,
  type HostelPaymentTransaction,
  type StudentHostelSummary,
} from '../../types/hostelFee';
import {
  admitHostelStudentApi,
  recordHostelLeavingApi,
} from '../../services/erpApiClient';
import {
  compressImageFileToDataUrl,
  downloadHostelProfilePdf,
  fmtInr,
  readDocumentFileToDataUrl,
  statusBadgeClass,
} from './hostelUiUtils';

// ============================================================================
// 1. HOSTEL STUDENT LIST VIEW (SEARCH, FILTERS, SORT, PAGINATION, MOBILE)
// ============================================================================

interface HostelStudentListViewProps {
  summaries: StudentHostelSummary[];
  hostel: HostelModuleData;
  classes: SchoolClass[];
  settings: SchoolSettings;
  onViewProfile: (studentId: string) => void;
  onOpenLedger: (studentId: string) => void;
  onCollectFee: (studentId: string) => void;
  onGoAddStudent: () => void;
}

export const HostelStudentListView: React.FC<HostelStudentListViewProps> = ({
  summaries,
  hostel,
  classes,
  settings,
  onViewProfile,
  onOpenLedger,
  onCollectFee,
  onGoAddStudent,
}) => {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [roomFilter, setRoomFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [residenceFilter, setResidenceFilter] = useState<'Active' | 'Vacated' | 'ALL'>('Active');
  const [admittedAfter, setAdmittedAfter] = useState('');
  const [sortBy, setSortBy] = useState<'outstanding_desc' | 'due_asc' | 'name_asc' | 'admitted_desc'>('outstanding_desc');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const uniqueRooms = useMemo(() => {
    const set = new Set<string>();
    hostel.rooms.forEach((r) => set.add(r.roomNo));
    hostel.allocations.forEach((a) => {
      if (a.roomNo) set.add(a.roomNo);
    });
    return Array.from(set).sort();
  }, [hostel]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = summaries.filter((s) => {
      const name = (s.student?.name || s.latestAllocation?.studentName || '').toLowerCase();
      const adm = (s.student?.admissionNo || '').toLowerCase();
      const cls = s.student?.className || s.latestAllocation?.className || '';
      const room = s.latestAllocation?.roomNo || '';
      const admittedOn = s.latestAllocation?.admittedOn || '';
      const isActive = Boolean(s.activeAllocation);

      if (residenceFilter === 'Active' && !isActive) return false;
      if (residenceFilter === 'Vacated' && isActive) return false;
      if (q && !name.includes(q) && !adm.includes(q) && !room.toLowerCase().includes(q)) return false;
      if (classFilter !== 'ALL' && cls !== classFilter) return false;
      if (roomFilter !== 'ALL' && room !== roomFilter) return false;
      if (statusFilter !== 'ALL' && s.overallStatus !== statusFilter) return false;
      if (admittedAfter && admittedOn < admittedAfter) return false;
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'outstanding_desc') return b.totalPending - a.totalPending;
      if (sortBy === 'due_asc') return (a.nextFeeDate || '9999').localeCompare(b.nextFeeDate || '9999');
      if (sortBy === 'admitted_desc') {
        return (b.latestAllocation?.admittedOn || '').localeCompare(a.latestAllocation?.admittedOn || '');
      }
      return (a.student?.name || a.latestAllocation?.studentName || '').localeCompare(
        b.student?.name || b.latestAllocation?.studentName || ''
      );
    });
    return list;
  }, [summaries, search, classFilter, roomFilter, statusFilter, residenceFilter, admittedAfter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-4">
      {/* Search, Filters & Sort Bar */}
      <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search student name, admission no, or room..."
              className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-xs focus:border-[#0B245B] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={onGoAddStudent}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0B245B] px-4 py-2 text-xs font-bold text-white hover:bg-[#133378]"
          >
            <UserPlus className="h-4 w-4" />
            Admit Hostel Student
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
          <select
            value={residenceFilter}
            onChange={(e) => {
              setResidenceFilter(e.target.value as 'Active' | 'Vacated' | 'ALL');
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5"
          >
            <option value="Active">Active Residents</option>
            <option value="Vacated">Left / Vacated</option>
            <option value="ALL">All Hostel Records</option>
          </select>

          <select
            value={classFilter}
            onChange={(e) => {
              setClassFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5"
          >
            <option value="ALL">All Classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={roomFilter}
            onChange={(e) => {
              setRoomFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5"
          >
            <option value="ALL">All Rooms</option>
            {uniqueRooms.map((rm) => (
              <option key={rm} value={rm}>
                Room {rm}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5"
          >
            <option value="ALL">All Fee Statuses</option>
            <option value="Paid">Paid (Green)</option>
            <option value="Partially Paid">Partially Paid (Yellow)</option>
            <option value="Overdue">Overdue (Red)</option>
            <option value="Upcoming">Upcoming (Orange)</option>
            <option value="Unpaid">Unpaid</option>
          </select>

          <input
            type="date"
            value={admittedAfter}
            onChange={(e) => {
              setAdmittedAfter(e.target.value);
              setPage(1);
            }}
            title="Admitted on or after date"
            className="rounded-lg border border-slate-300 px-2.5 py-1.5"
          />

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 font-semibold text-slate-700"
          >
            <option value="outstanding_desc">Sort: Highest Pending</option>
            <option value="due_asc">Sort: Earliest Next Due</option>
            <option value="admitted_desc">Sort: Latest Admission</option>
            <option value="name_asc">Sort: Name A–Z</option>
          </select>
        </div>
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#0B245B] text-white">
              <tr>
                <th className="px-3 py-3 text-left font-bold">Student</th>
                <th className="px-3 py-3 text-left font-bold">Class / Room</th>
                <th className="px-3 py-3 text-left font-bold">Admitted On</th>
                <th className="px-3 py-3 text-right font-bold">Monthly Fee</th>
                <th className="px-3 py-3 text-right font-bold">Total Paid</th>
                <th className="px-3 py-3 text-right font-bold">Pending Due</th>
                <th className="px-3 py-3 text-left font-bold">Next Due</th>
                <th className="px-3 py-3 text-center font-bold">Status</th>
                <th className="px-3 py-3 text-right font-bold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pageItems.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                    No hostel students match the current filters.
                  </td>
                </tr>
              ) : (
                pageItems.map((s) => {
                  const name = s.student?.name || s.latestAllocation?.studentName || 'Student';
                  const admNo = s.student?.admissionNo || '—';
                  const photo = s.profile?.photoDataUrl;
                  return (
                    <tr key={s.studentId} className="hover:bg-slate-50/80">
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2.5">
                          {photo ? (
                            <img src={photo} alt={name} className="h-9 w-9 rounded-full object-cover border border-slate-200 shrink-0" />
                          ) : (
                            <div className="h-9 w-9 rounded-full bg-blue-50 text-[#0B245B] flex items-center justify-center font-bold shrink-0">
                              {name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 truncate max-w-[160px]">{name}</div>
                            <div className="text-[11px] text-slate-500">{admNo}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-800">{s.student?.className || s.latestAllocation?.className}</div>
                        <div className="text-[11px] text-slate-500">
                          Room {s.latestAllocation?.roomNo || '—'} • {s.latestAllocation?.bedNo || '—'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">
                        {formatReadableShortDate(s.latestAllocation?.admittedOn)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-slate-900 whitespace-nowrap">
                        {fmtInr(s.monthlyFee)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-emerald-700 whitespace-nowrap">
                        {fmtInr(s.totalPaid)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-extrabold text-rose-700 whitespace-nowrap">
                        {fmtInr(s.totalPending)}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">
                        {formatReadableShortDate(s.nextFeeDate)}
                      </td>
                      <td className="px-3 py-2.5 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${statusBadgeClass(
                            s.overallStatus
                          )}`}
                        >
                          {s.overallStatus}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onViewProfile(s.studentId)}
                            className="rounded-lg p-1.5 text-[#0B245B] hover:bg-blue-50"
                            title="View / Edit Profile"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenLedger(s.studentId)}
                            className="rounded-lg p-1.5 text-indigo-700 hover:bg-indigo-50"
                            title="Fee Ledger / Digital Khata"
                          >
                            <BookOpen className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onCollectFee(s.studentId)}
                            className="rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                            title="Collect Fee"
                          >
                            Collect
                          </button>
                          <button
                            type="button"
                            onClick={() => void downloadHostelProfilePdf(s, settings)}
                            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
                            title="Download / Print Profile PDF"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Responsive Mobile Cards */}
      <div className="md:hidden space-y-3">
        {pageItems.length === 0 ? (
          <div className="rounded-2xl bg-white border border-slate-200 p-6 text-center text-xs text-slate-500">
            No hostel students match the filters.
          </div>
        ) : (
          pageItems.map((s) => {
            const name = s.student?.name || s.latestAllocation?.studentName || 'Student';
            const photo = s.profile?.photoDataUrl;
            return (
              <div key={s.studentId} className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {photo ? (
                      <img src={photo} alt={name} className="h-11 w-11 rounded-full object-cover border border-slate-200 shrink-0" />
                    ) : (
                      <div className="h-11 w-11 rounded-full bg-blue-50 text-[#0B245B] flex items-center justify-center font-bold shrink-0">
                        {name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 text-sm truncate">{name}</div>
                      <div className="text-[11px] text-slate-500">
                        {s.student?.admissionNo || '—'} • {s.student?.className || s.latestAllocation?.className} • Room {s.latestAllocation?.roomNo || '—'}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold shrink-0 ${statusBadgeClass(
                      s.overallStatus
                    )}`}
                  >
                    {s.overallStatus}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center text-xs">
                  <div>
                    <div className="text-[10px] text-slate-500">Monthly</div>
                    <div className="font-bold text-slate-900">{fmtInr(s.monthlyFee)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-emerald-700">Paid</div>
                    <div className="font-bold text-emerald-700">{fmtInr(s.totalPaid)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-rose-700">Pending</div>
                    <div className="font-extrabold text-rose-700">{fmtInr(s.totalPending)}</div>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => onViewProfile(s.studentId)}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-300 py-2 text-xs font-semibold text-slate-700"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenLedger(s.studentId)}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 py-2 text-xs font-semibold text-indigo-800"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    Khata
                  </button>
                  <button
                    type="button"
                    onClick={() => onCollectFee(s.studentId)}
                    className="inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white"
                  >
                    <IndianRupee className="h-3.5 w-3.5" />
                    Collect
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-600 px-1">
          <span>
            Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filtered.length)} of{' '}
            {filtered.length} students
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-300 bg-white p-1.5 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="font-bold px-2">
              Page {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-slate-300 bg-white p-1.5 disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 2. ADD / ADMIT HOSTEL STUDENT (EXISTING OR NEW COMMON DB STUDENT)
// ============================================================================

interface HostelAddStudentViewProps {
  hostel: HostelModuleData;
  students: StudentRecord[];
  classes: SchoolClass[];
  settings: SchoolSettings;
  onRefreshData: () => Promise<void>;
  onReceiptGenerated: (tx: HostelPaymentTransaction, photo?: string, phone?: string) => void;
  onAdmitSuccess: (studentId: string) => void;
}

export const HostelAddStudentView: React.FC<HostelAddStudentViewProps> = ({
  hostel,
  students,
  classes,
  settings,
  onRefreshData,
  onReceiptGenerated,
  onAdmitSuccess,
}) => {
  const feeSettings = hostel.feeSettings || DEFAULT_HOSTEL_FEE_SETTINGS;
  const activeStudentIds = useMemo(
    () => new Set(hostel.allocations.filter((a) => a.status === 'Active').map((a) => a.studentId)),
    [hostel.allocations]
  );
  const eligibleExisting = useMemo(
    () => students.filter((s) => !activeStudentIds.has(s.id)),
    [students, activeStudentIds]
  );

  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [existingSearch, setExistingSearch] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');

  // New student fields
  const [studentName, setStudentName] = useState('');
  const [admissionNo, setAdmissionNo] = useState('');
  const [className, setClassName] = useState(classes[0]?.name || 'CLASS 1');
  const [section, setSection] = useState('A');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other'>('Male');
  const [dob, setDob] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [motherName, setMotherName] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [phone, setPhone] = useState('');
  const [altPhone, setAltPhone] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [villageCity, setVillageCity] = useState('');
  const [district, setDistrict] = useState('');
  const [stateName, setStateName] = useState('Jharkhand');
  const [address, setAddress] = useState('');

  // Hostel & Billing fields
  const [roomId, setRoomId] = useState(hostel.rooms[0]?.id || '');
  const [hostelName, setHostelName] = useState(hostel.rooms[0]?.wingBlock || 'S.V.N Gurukulam Hostel');
  const [roomNo, setRoomNo] = useState(hostel.rooms[0]?.roomNo || '101');
  const [bedNo, setBedNo] = useState('Bed 1');
  const [admittedOn, setAdmittedOn] = useState(todayIsoDate());
  const [monthlyHostelFee, setMonthlyHostelFee] = useState(
    String(hostel.rooms[0]?.monthlyFee || feeSettings.defaultMonthlyFee)
  );
  const [initialPaymentAmount, setInitialPaymentAmount] = useState('');
  const [initialPaymentMethod, setInitialPaymentMethod] = useState<HostelPaymentMethod>('Cash');
  const [initialPaymentRef, setInitialPaymentRef] = useState('');
  const [notes, setNotes] = useState('');

  // Photo & optional Admission Document
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [admissionDoc, setAdmissionDoc] = useState<{ title: string; fileName: string; dataUrl: string } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const filteredExisting = useMemo(() => {
    const q = existingSearch.trim().toLowerCase();
    if (!q) return eligibleExisting.slice(0, 60);
    return eligibleExisting
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          (s.admissionNo || '').toLowerCase().includes(q) ||
          s.className.toLowerCase().includes(q)
      )
      .slice(0, 60);
  }, [eligibleExisting, existingSearch]);

  const handleRoomSelect = (nextRoomId: string) => {
    setRoomId(nextRoomId);
    const rm = hostel.rooms.find((r) => r.id === nextRoomId);
    if (rm) {
      setHostelName(rm.wingBlock || 'S.V.N Gurukulam Hostel');
      setRoomNo(rm.roomNo);
      if (rm.monthlyFee > 0) setMonthlyHostelFee(String(rm.monthlyFee));
    }
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file, 420, 0.84);
      setPhotoDataUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process image.');
    }
  };

  const handleDocChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readDocumentFileToDataUrl(file);
      setAdmissionDoc({ title: 'Hostel Admission Document', fileName: file.name, dataUrl });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process document.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (mode === 'existing' && !selectedStudentId) {
      setError('Please select an existing student from the Common Student Database.');
      return;
    }
    if (mode === 'new' && !studentName.trim()) {
      setError('Please enter Student Full Name.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await admitHostelStudentApi({
        mode,
        studentId: mode === 'existing' ? selectedStudentId : undefined,
        studentName: mode === 'new' ? studentName.trim() : undefined,
        admissionNo: mode === 'new' ? admissionNo.trim() : undefined,
        className: mode === 'new' ? className : undefined,
        section: mode === 'new' ? section : undefined,
        gender: mode === 'new' ? gender : undefined,
        fatherName: mode === 'new' ? fatherName.trim() : undefined,
        motherName: mode === 'new' ? motherName.trim() : undefined,
        phone: mode === 'new' ? phone.trim() : undefined,
        academicYear: settings.defaultSession || '2026-27',
        dob,
        bloodGroup,
        guardianName,
        parentMobile: phone,
        altPhone,
        emergencyPhone,
        villageCity,
        district,
        state: stateName,
        address,
        parentAddress: address,
        photoDataUrl: photoDataUrl || undefined,
        roomId: roomId || undefined,
        hostelName,
        roomNo,
        bedNo,
        admittedOn,
        monthlyHostelFee: Number(monthlyHostelFee) || feeSettings.defaultMonthlyFee,
        notes,
        initialPaymentAmount: Number(initialPaymentAmount) > 0 ? Number(initialPaymentAmount) : undefined,
        initialPaymentMethod,
        initialPaymentRef,
        admissionDocument: admissionDoc || undefined,
      });

      await onRefreshData();
      setSuccess(
        `${res.student.name} admitted to ${res.allocation.hostelName || res.allocation.wingBlock} Room ${res.allocation.roomNo}! Monthly billing cycle anchored to ${formatReadableShortDate(admittedOn)}.`
      );
      if (res.initialReceipt) {
        onReceiptGenerated(res.initialReceipt, res.profile.photoDataUrl, res.student.phone || phone);
      }
      onAdmitSuccess(res.student.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hostel admission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-extrabold text-[#0B245B]">Hostel Student Admission</h3>
            <p className="text-xs text-slate-500">
              Links directly to the unified Common Student Database (never creates duplicate student records).
            </p>
          </div>
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => setMode('existing')}
              className={`rounded-lg px-3.5 py-1.5 transition ${
                mode === 'existing' ? 'bg-[#0B245B] text-white shadow' : 'text-slate-600'
              }`}
            >
              Existing School Student
            </button>
            <button
              type="button"
              onClick={() => setMode('new')}
              className={`rounded-lg px-3.5 py-1.5 transition ${
                mode === 'new' ? 'bg-[#0B245B] text-white shadow' : 'text-slate-600'
              }`}
            >
              Add New Student
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs font-semibold text-red-700">
            {error}
          </div>
        )}
        {success && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-semibold text-emerald-700">
            {success}
          </div>
        )}

        {/* Photo Upload Row */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 rounded-xl bg-slate-50 border border-slate-200 p-4">
          {photoDataUrl ? (
            <img src={photoDataUrl} alt="Preview" className="h-20 w-20 rounded-2xl object-cover border-2 border-[#0B245B]/30" />
          ) : (
            <div className="h-20 w-20 rounded-2xl bg-white border border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400">
              <User className="h-8 w-8" />
              <span className="text-[10px]">Photo</span>
            </div>
          )}
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-slate-800">Student Photograph (Displayed on Profile, Khata & Receipts)</div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0B245B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#133378]">
              <Camera className="h-3.5 w-3.5" />
              Upload Photograph (JPG/PNG)
              <input type="file" accept="image/jpeg,image/png" onChange={handlePhotoChange} className="hidden" />
            </label>
          </div>
        </div>

        {/* Mode A: Existing Student Selector */}
        {mode === 'existing' ? (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700">Search Common Student Database</label>
                <input
                  value={existingSearch}
                  onChange={(e) => setExistingSearch(e.target.value)}
                  placeholder="Type student name, admission no, or class..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700">Select Student *</label>
                <select
                  required
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold"
                >
                  <option value="">-- Choose School Student ({filteredExisting.length} available) --</option>
                  {filteredExisting.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.admissionNo || 'No Adm#'}) — {s.className} ({s.section}) • Father: {s.fatherName || '—'}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        ) : (
          /* Mode B: New Student Details */
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="font-bold text-slate-700">Student Full Name *</label>
              <input required value={studentName} onChange={(e) => setStudentName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Admission Number (Auto if blank)</label>
              <input value={admissionNo} onChange={(e) => setAdmissionNo(e.target.value)} placeholder="e.g. SVN-2026-105" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Class *</label>
              <select value={className} onChange={(e) => setClassName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2">
                {classes.map((c) => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-bold text-slate-700">Section</label>
              <input value={section} onChange={(e) => setSection(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Gender</label>
              <select value={gender} onChange={(e) => setGender(e.target.value as 'Male' | 'Female' | 'Other')} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2">
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="font-bold text-slate-700">Date of Birth</label>
              <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Father&apos;s Name</label>
              <input value={fatherName} onChange={(e) => setFatherName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Mother&apos;s Name</label>
              <input value={motherName} onChange={(e) => setMotherName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Parent Mobile Number *</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10-digit WhatsApp/Mobile" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Guardian Name / Blood Group</label>
              <div className="mt-1 grid grid-cols-2 gap-1.5">
                <input value={guardianName} onChange={(e) => setGuardianName(e.target.value)} placeholder="Guardian" className="rounded-lg border border-slate-300 px-2.5 py-2" />
                <input value={bloodGroup} onChange={(e) => setBloodGroup(e.target.value)} placeholder="Blood Grp" className="rounded-lg border border-slate-300 px-2.5 py-2" />
              </div>
            </div>
            <div>
              <label className="font-bold text-slate-700">Emergency & Alt Mobile</label>
              <div className="mt-1 grid grid-cols-2 gap-1.5">
                <input value={emergencyPhone} onChange={(e) => setEmergencyPhone(e.target.value)} placeholder="Emergency" className="rounded-lg border border-slate-300 px-2.5 py-2" />
                <input value={altPhone} onChange={(e) => setAltPhone(e.target.value)} placeholder="Alt Phone" className="rounded-lg border border-slate-300 px-2.5 py-2" />
              </div>
            </div>
            <div>
              <label className="font-bold text-slate-700">Village/City & District</label>
              <div className="mt-1 grid grid-cols-2 gap-1.5">
                <input value={villageCity} onChange={(e) => setVillageCity(e.target.value)} placeholder="Village/City" className="rounded-lg border border-slate-300 px-2.5 py-2" />
                <input value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="District" className="rounded-lg border border-slate-300 px-2.5 py-2" />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700">Full Address</label>
              <input value={address} onChange={(e) => setAddress(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="font-bold text-slate-700">State</label>
              <input value={stateName} onChange={(e) => setStateName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
          </div>
        )}

        {/* Hostel Room, Admission-Date Billing Anchor & Optional Initial Payment */}
        <div className="border-t border-slate-200 pt-4 space-y-3 text-xs">
          <h4 className="text-sm font-bold text-[#0B245B]">
            Hostel Room, Admission-Date Fee Cycle & Initial Payment
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="font-bold text-slate-700">Hostel Room (Configured)</label>
              <select
                value={roomId}
                onChange={(e) => handleRoomSelect(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              >
                <option value="">-- Custom / Unlisted Room --</option>
                {hostel.rooms.map((rm) => {
                  const occ = hostel.allocations.filter((a) => a.roomId === rm.id && a.status === 'Active').length;
                  return (
                    <option key={rm.id} value={rm.id} disabled={occ >= rm.totalBeds}>
                      {rm.wingBlock} • Room {rm.roomNo} ({occ}/{rm.totalBeds} beds) — ₹{rm.monthlyFee}/mo
                    </option>
                  );
                })}
              </select>
            </div>
            <div>
              <label className="font-bold text-slate-700">Hostel Name / Block</label>
              <input value={hostelName} onChange={(e) => setHostelName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Room No & Bed No</label>
              <div className="mt-1 grid grid-cols-2 gap-1.5">
                <input value={roomNo} onChange={(e) => setRoomNo(e.target.value)} placeholder="Room" className="rounded-lg border border-slate-300 px-2.5 py-2" />
                <input value={bedNo} onChange={(e) => setBedNo(e.target.value)} placeholder="Bed 1" className="rounded-lg border border-slate-300 px-2.5 py-2" />
              </div>
            </div>
            <div>
              <label className="font-bold text-slate-700 text-rose-700">Hostel Admission Date (Billing Cycle Anchor) *</label>
              <input
                type="date"
                required
                value={admittedOn}
                onChange={(e) => setAdmittedOn(e.target.value)}
                className="mt-1 w-full rounded-lg border-2 border-[#0B245B]/40 px-3 py-2 font-bold"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700">Monthly Hostel Fee (₹) *</label>
              <input
                type="number"
                min={0}
                required
                value={monthlyHostelFee}
                onChange={(e) => setMonthlyHostelFee(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-bold"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700">Initial Payment Now (Optional ₹)</label>
              <input
                type="number"
                min={0}
                value={initialPaymentAmount}
                onChange={(e) => setInitialPaymentAmount(e.target.value)}
                placeholder="0 (leave blank if unpaid)"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700">Initial Payment Method & Ref</label>
              <div className="mt-1 grid grid-cols-2 gap-1.5">
                <select
                  value={initialPaymentMethod}
                  onChange={(e) => setInitialPaymentMethod(e.target.value as HostelPaymentMethod)}
                  className="rounded-lg border border-slate-300 px-2 py-2"
                >
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Other">Other</option>
                </select>
                <input
                  value={initialPaymentRef}
                  onChange={(e) => setInitialPaymentRef(e.target.value)}
                  placeholder="Ref / UTR"
                  className="rounded-lg border border-slate-300 px-2 py-2"
                />
              </div>
            </div>
            <div>
              <label className="font-bold text-slate-700">Admission Document (JPG/PNG/PDF)</label>
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.pdf"
                onChange={handleDocChange}
                className="mt-1 block w-full text-[11px] text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-blue-50 file:px-2.5 py-1 file:font-semibold file:text-[#0B245B]"
              />
            </div>
          </div>

          <div>
            <label className="font-bold text-slate-700">Admission Notes</label>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional medical/guardian/hostel notes" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0B245B] px-6 py-2.5 text-xs font-bold text-white shadow hover:bg-[#133378] disabled:opacity-60"
          >
            <UserPlus className="h-4 w-4" />
            {submitting ? 'Admitting & Generating Billing Cycle...' : 'Complete Hostel Admission'}
          </button>
        </div>
      </div>
    </form>
  );
};

// ============================================================================
// 3. HOSTEL LEAVING & READMISSION WORKFLOW
// ============================================================================

interface HostelAdmissionLeavingViewProps {
  authUser: AuthUser;
  hostel: HostelModuleData;
  summaries: StudentHostelSummary[];
  onRefreshData: () => Promise<void>;
  onOpenLedger: (studentId: string) => void;
}

export const HostelAdmissionLeavingView: React.FC<HostelAdmissionLeavingViewProps> = ({
  hostel,
  summaries,
  onRefreshData,
  onOpenLedger,
}) => {
  const [leaveTarget, setLeaveTarget] = useState<StudentHostelSummary | null>(null);
  const [vacatedOn, setVacatedOn] = useState(todayIsoDate());
  const [leavingReason, setLeavingReason] = useState('Completed Term / Shifting to Day Scholar');
  const [readmitTarget, setReadmitTarget] = useState<StudentHostelSummary | null>(null);
  const [readmitDate, setReadmitDate] = useState(todayIsoDate());
  const [readmitRoomId, setReadmitRoomId] = useState(hostel.rooms[0]?.id || '');
  const [readmitFee, setReadmitFee] = useState(
    String(hostel.feeSettings?.defaultMonthlyFee || DEFAULT_HOSTEL_FEE_SETTINGS.defaultMonthlyFee)
  );
  const [readmitBed, setReadmitBed] = useState('Bed 1');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const activeList = summaries.filter((s) => Boolean(s.activeAllocation));
  const vacatedList = summaries.filter((s) => !s.activeAllocation && s.allAllocations.length > 0);

  const handleConfirmLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveTarget?.activeAllocation) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const res = await recordHostelLeavingApi(leaveTarget.activeAllocation.id, {
        vacatedOn,
        leavingReason,
      });
      await onRefreshData();
      setLeaveTarget(null);
      setMsg(
        `Recorded leaving for ${res.allocation.studentName} on ${formatReadableShortDate(vacatedOn)}. Future monthly billing stopped; final pending balance: ${fmtInr(res.finalOutstanding)}.`
      );
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Failed to record hostel leaving.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReadmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!readmitTarget) return;
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      const rm = hostel.rooms.find((r) => r.id === readmitRoomId);
      await admitHostelStudentApi({
        mode: 'existing',
        studentId: readmitTarget.studentId,
        roomId: rm?.id,
        hostelName: rm?.wingBlock || 'S.V.N Gurukulam Hostel',
        roomNo: rm?.roomNo || '101',
        bedNo: readmitBed,
        admittedOn: readmitDate,
        monthlyHostelFee: Number(readmitFee) || DEFAULT_HOSTEL_FEE_SETTINGS.defaultMonthlyFee,
        notes: 'Hostel Readmission (New Billing Cycle)',
      });
      await onRefreshData();
      setReadmitTarget(null);
      setMsg(
        `Readmitted ${readmitTarget.student?.name || readmitTarget.latestAllocation?.studentName} with a fresh admission cycle starting ${formatReadableShortDate(readmitDate)} (previous stay history preserved separately).`
      );
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Failed to readmit student.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {msg && <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-semibold text-emerald-700">{msg}</div>}
      {err && <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs font-semibold text-red-700">{err}</div>}

      {/* Active Residents — Record Leaving */}
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 bg-[#0B245B] text-white flex items-center justify-between">
          <h3 className="text-sm font-bold">Active Hostel Students ({activeList.length}) — Record Leaving</h3>
          <span className="text-[11px] text-amber-200">Stops future billing & preserves all history</span>
        </div>
        <div className="divide-y divide-slate-100">
          {activeList.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">No active hostel residents.</div>
          ) : (
            activeList.map((s) => (
              <div key={s.studentId} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 text-xs">
                <div>
                  <div className="font-bold text-slate-900 text-sm">
                    {s.student?.name || s.activeAllocation?.studentName}
                  </div>
                  <div className="text-slate-500">
                    Room {s.activeAllocation?.roomNo} ({s.activeAllocation?.bedNo}) • Joined{' '}
                    {formatReadableShortDate(s.activeAllocation?.admittedOn)} • Monthly: {fmtInr(s.monthlyFee)} • Pending:{' '}
                    <strong className="text-rose-700">{fmtInr(s.totalPending)}</strong>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenLedger(s.studentId)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    View Khata
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLeaveTarget(s);
                      setVacatedOn(todayIsoDate());
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 font-bold text-white hover:bg-rose-700"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Record Leaving
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Former / Vacated Students — Readmit */}
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 bg-slate-800 text-white flex items-center justify-between">
          <h3 className="text-sm font-bold">Former / Left Hostel Students ({vacatedList.length}) — Readmission</h3>
          <span className="text-[11px] text-slate-300">Reuses same student profile with fresh billing cycle</span>
        </div>
        <div className="divide-y divide-slate-100">
          {vacatedList.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">No former/vacated hostel records yet.</div>
          ) : (
            vacatedList.map((s) => (
              <div key={s.studentId} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 text-xs">
                <div>
                  <div className="font-bold text-slate-900 text-sm">
                    {s.student?.name || s.latestAllocation?.studentName}
                  </div>
                  <div className="text-slate-500">
                    Left on {formatReadableShortDate(s.latestAllocation?.vacatedOn)} • Cycles:{' '}
                    {s.allAllocations.length} • Final Pending:{' '}
                    <strong className={s.totalPending > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                      {fmtInr(s.totalPending)}
                    </strong>
                    {s.latestAllocation?.leavingReason ? ` • ${s.latestAllocation.leavingReason}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenLedger(s.studentId)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Past Khata
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReadmitTarget(s);
                      setReadmitDate(todayIsoDate());
                      setReadmitFee(String(s.monthlyFee || DEFAULT_HOSTEL_FEE_SETTINGS.defaultMonthlyFee));
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0B245B] px-3 py-1.5 font-bold text-white hover:bg-[#133378]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Readmit Student
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Leave Hostel Modal */}
      {leaveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <form onSubmit={handleConfirmLeave} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h4 className="text-sm font-bold text-rose-700">Record Hostel Leaving</h4>
              <button type="button" onClick={() => setLeaveTarget(null)} className="rounded-lg p-1 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
              <strong>{leaveTarget.student?.name || leaveTarget.activeAllocation?.studentName}</strong> currently has{' '}
              <strong>{fmtInr(leaveTarget.totalPending)}</strong> pending balance. Recording leaving will stop future monthly cycles while preserving all past installments & payment receipts.
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700">Hostel Leaving Date *</label>
                <input
                  type="date"
                  required
                  value={vacatedOn}
                  onChange={(e) => setVacatedOn(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700">Reason for Leaving</label>
                <input
                  required
                  value={leavingReason}
                  onChange={(e) => setLeavingReason(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setLeaveTarget(null)} className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60">
                {busy ? 'Processing...' : 'Confirm Hostel Leaving'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Readmit Modal */}
      {readmitTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <form onSubmit={handleConfirmReadmit} className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h4 className="text-sm font-bold text-[#0B245B]">Readmit Former Hostel Student</h4>
              <button type="button" onClick={() => setReadmitTarget(null)} className="rounded-lg p-1 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 text-blue-900">
                Reuses existing student profile <strong>{readmitTarget.student?.name}</strong> and creates a separate new hostel billing cycle starting from the new admission date.
              </div>
              <div>
                <label className="font-bold text-slate-700">New Admission Date *</label>
                <input type="date" required value={readmitDate} onChange={(e) => setReadmitDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </div>
              <div>
                <label className="font-bold text-slate-700">Room</label>
                <select value={readmitRoomId} onChange={(e) => setReadmitRoomId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2">
                  <option value="">-- General / Room 101 --</option>
                  {hostel.rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.wingBlock} • Room {r.roomNo} (₹{r.monthlyFee}/mo)
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700">Bed Number</label>
                  <input value={readmitBed} onChange={(e) => setReadmitBed(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
                </div>
                <div>
                  <label className="font-bold text-slate-700">Monthly Fee (₹)</label>
                  <input type="number" required value={readmitFee} onChange={(e) => setReadmitFee(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setReadmitTarget(null)} className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="rounded-xl bg-[#0B245B] px-4 py-2 text-xs font-bold text-white hover:bg-[#133378] disabled:opacity-60">
                {busy ? 'Readmitting...' : 'Confirm Readmission'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
