import React, { useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Plus,
  Save,
  Settings2,
  X,
  XCircle,
} from 'lucide-react';
import type { AuthUser, StudentRecord, TeacherRecord } from '../types/school';
import { todayIsoDate } from '../types/school';
import type {
  ApprovalActionType,
  ApprovalMode,
  ApprovalRequestRecord,
  ApprovalRule,
  AttendanceCorrectionRequest,
  DepartmentScope,
} from '../types/erp';
import { DEFAULT_APPROVAL_RULES, hasUserPermission } from '../types/erp';
import {
  createApprovalRequestApi,
  createAttendanceCorrectionApi,
  decideApprovalRequestApi,
  reviewAttendanceCorrectionApi,
  saveApprovalRulesApi,
} from '../services/erpApiClient';

interface ApprovalsCenterViewProps {
  authUser: AuthUser;
  approvalRules: ApprovalRule[];
  approvalRequests: ApprovalRequestRecord[];
  attendanceCorrections: AttendanceCorrectionRequest[];
  students: StudentRecord[];
  teachers: TeacherRecord[];
  onRefreshData: () => Promise<void>;
}

const MODE_LABELS: Record<ApprovalMode, string> = {
  director_only: 'Director Approval',
  principal_only: 'Principal Approval',
  both_required: 'Both Director & Principal',
  auto_approved: 'Auto-Approved (Routine)',
};

export const ApprovalsCenterView: React.FC<ApprovalsCenterViewProps> = ({
  authUser,
  approvalRules,
  approvalRequests,
  attendanceCorrections,
  students,
  teachers,
  onRefreshData,
}) => {
  const effectiveRules = approvalRules.length > 0 ? approvalRules : DEFAULT_APPROVAL_RULES;
  const canApprove = hasUserPermission(authUser, 'approve');
  const isSuper = Boolean(authUser.isDirectorOrPrincipal || authUser.role === 'super_admin');

  const [tab, setTab] = useState<'requests' | 'attendance' | 'rules'>('requests');
  const [rulesDraft, setRulesDraft] = useState<ApprovalRule[]>(effectiveRules);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [commentById, setCommentById] = useState<Record<string, string>>({});

  // New approval request modal
  const [showNewReq, setShowNewReq] = useState(false);
  const [reqActionType, setReqActionType] = useState<ApprovalActionType>('fee_adjustment');
  const [reqTitle, setReqTitle] = useState('');
  const [reqDepartment, setReqDepartment] = useState<DepartmentScope>('School Management');
  const [reqDetails, setReqDetails] = useState('');
  const [reqAmount, setReqAmount] = useState('');

  // New attendance correction modal
  const [showNewAttCorr, setShowNewAttCorr] = useState(false);
  const [corrTargetType, setCorrTargetType] = useState<'student' | 'staff'>('student');
  const [corrTargetId, setCorrTargetId] = useState('');
  const [corrDate, setCorrDate] = useState(todayIsoDate());
  const [corrCurrent, setCorrCurrent] = useState<'Present' | 'Absent' | 'Late' | 'Leave'>('Absent');
  const [corrRequested, setCorrRequested] = useState<'Present' | 'Absent' | 'Late' | 'Leave'>('Present');
  const [corrReason, setCorrReason] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 4000);
  };

  const pendingApprovalsCount = approvalRequests.filter(
    (r) => r.status === 'Pending' || r.status === 'Partially Approved'
  ).length;
  const pendingCorrectionsCount = attendanceCorrections.filter((c) => c.status === 'Pending').length;

  const handleSubmitApprovalRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const rule = effectiveRules.find((r) => r.actionType === reqActionType);
      const res = await createApprovalRequestApi({
        actionType: reqActionType,
        title: reqTitle.trim() || rule?.label || 'Approval Request',
        department: reqDepartment,
        details: reqDetails.trim(),
        amount: reqAmount ? Number(reqAmount) : undefined,
      });
      setShowNewReq(false);
      setReqTitle('');
      setReqDetails('');
      setReqAmount('');
      showToast(`Request submitted (${res.request.status}).`);
      await onRefreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to submit request.');
    } finally {
      setSaving(false);
    }
  };

  const handleDecide = async (id: string, decision: 'Approved' | 'Rejected') => {
    setSaving(true);
    try {
      const res = await decideApprovalRequestApi(id, decision, commentById[id] || '');
      showToast(`Request marked as ${res.request.status}.`);
      await onRefreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not submit decision.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitAttCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!corrTargetId || !corrReason.trim()) return;
    setSaving(true);
    try {
      let targetName = '';
      let className = '';
      let section = 'A';
      if (corrTargetType === 'student') {
        const stu = students.find((s) => s.id === corrTargetId);
        if (stu) {
          targetName = stu.name;
          className = stu.className;
          section = stu.section || 'A';
        }
      } else {
        const t = teachers.find((x) => x.id === corrTargetId);
        if (t) {
          targetName = t.name;
          className = t.assignedClass || '';
        }
      }
      await createAttendanceCorrectionApi({
        targetType: corrTargetType,
        targetDate: corrDate,
        targetId: corrTargetId,
        targetName: targetName || 'Unknown',
        className,
        section,
        currentStatus: corrCurrent,
        requestedStatus: corrRequested,
        reason: corrReason.trim(),
      });
      setShowNewAttCorr(false);
      setCorrReason('');
      showToast('Attendance correction request submitted for Admin approval.');
      await onRefreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleReviewCorrection = async (id: string, decision: 'Approved' | 'Rejected') => {
    setSaving(true);
    try {
      await reviewAttendanceCorrectionApi(id, decision, commentById[id] || '');
      showToast(
        decision === 'Approved'
          ? 'Correction approved and attendance sheet automatically updated.'
          : 'Attendance correction request rejected.'
      );
      await onRefreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Review failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRules = async () => {
    setSaving(true);
    try {
      await saveApprovalRulesApi(rulesDraft);
      showToast('Approval workflow rules saved.');
      await onRefreshData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save rules.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#0b245b]">
            Approvals & Attendance Corrections
          </h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Centralized Director & Principal approval workflow for admissions, fee refunds, staff
            changes, hostel room transfers, and attendance corrections.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
            <span>{pendingApprovalsCount} Pending Workflow Requests</span>
            <span>·</span>
            <span>{pendingCorrectionsCount} Pending Attendance Corrections</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowNewAttCorr(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            <Clock className="w-3.5 h-3.5" />
            Request Attendance Correction
          </button>
          <button
            type="button"
            onClick={() => setShowNewReq(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-[#e5a91f]" />
            New Approval Request
          </button>
        </div>
      </div>

      {toast && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm font-medium text-emerald-800 flex items-center justify-between">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setTab('requests')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'requests' ? 'bg-white text-[#0b245b] shadow-2xs' : 'text-slate-600'
          }`}
        >
          <ClipboardCheck className="w-3.5 h-3.5" />
          Workflow Approvals ({approvalRequests.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('attendance')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
            tab === 'attendance' ? 'bg-white text-[#0b245b] shadow-2xs' : 'text-slate-600'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          Attendance Corrections ({attendanceCorrections.length})
        </button>
        {isSuper && (
          <button
            type="button"
            onClick={() => {
              setRulesDraft(effectiveRules);
              setTab('rules');
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === 'rules' ? 'bg-white text-[#0b245b] shadow-2xs' : 'text-slate-600'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            Approval Rules
          </button>
        )}
      </div>

      {/* TAB 1: WORKFLOW APPROVAL QUEUE & HISTORY */}
      {tab === 'requests' && (
        <div className="space-y-3">
          {approvalRequests.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
              No approval requests submitted yet. Submit fee adjustments, refunds, deletion requests,
              or administrative changes to track full Director/Principal approval history.
            </div>
          ) : (
            approvalRequests.map((req) => {
              const isOpen = req.status === 'Pending' || req.status === 'Partially Approved';
              return (
                <div
                  key={req.id}
                  className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                    <div>
                      <div className="text-base font-bold text-slate-900">{req.title}</div>
                      <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap gap-1.5">
                        <span>{req.department}</span>
                        <span>·</span>
                        <span>Rule: {MODE_LABELS[req.requiredMode]}</span>
                        <span>·</span>
                        <span>
                          Requested by {req.requestedByName} ({req.requestedByDesignation}) on{' '}
                          {req.requestedAt}
                        </span>
                      </div>
                    </div>
                    <div
                      className={`text-xs font-bold shrink-0 ${
                        req.status === 'Approved' || req.status === 'Auto-Approved'
                          ? 'text-emerald-700'
                          : req.status === 'Rejected'
                            ? 'text-red-600'
                            : 'text-amber-700'
                      }`}
                    >
                      {req.status}
                    </div>
                  </div>

                  <p className="text-sm text-slate-700">{req.details}</p>
                  {req.amount !== undefined && (
                    <div className="text-xs font-mono font-bold text-[#0b245b] tabular-nums">
                      Amount Involved: ₹{req.amount.toLocaleString('en-IN')}
                    </div>
                  )}

                  {req.decisions.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 space-y-1">
                      <div className="text-xs font-semibold text-slate-500">Approval History</div>
                      {req.decisions.map((d, idx) => (
                        <div key={idx} className="text-xs text-slate-700">
                          <strong>{d.approverName}</strong> ({d.approverDesignation}) marked{' '}
                          <span
                            className={
                              d.decision === 'Approved'
                                ? 'text-emerald-700 font-semibold'
                                : 'text-red-600 font-semibold'
                            }
                          >
                            {d.decision}
                          </span>{' '}
                          on {d.decidedAt}
                          {d.comment ? ` — "${d.comment}"` : ''}
                        </div>
                      ))}
                    </div>
                  )}

                  {isOpen && canApprove && (
                    <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <input
                        type="text"
                        value={commentById[req.id] || ''}
                        onChange={(e) =>
                          setCommentById((prev) => ({ ...prev, [req.id]: e.target.value }))
                        }
                        placeholder="Optional decision comment..."
                        className="flex-1 h-9 px-3 text-xs border border-slate-300 rounded-lg"
                      />
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleDecide(req.id, 'Approved')}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleDecide(req.id, 'Rejected')}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: ATTENDANCE CORRECTION REQUESTS */}
      {tab === 'attendance' && (
        <div className="space-y-3">
          {attendanceCorrections.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
              No attendance correction requests yet. Authorized staff can request Student or Staff
              attendance corrections, and approved requests automatically update the attendance record.
            </div>
          ) : (
            attendanceCorrections.map((c) => (
              <div
                key={c.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      {c.targetName} ({c.targetType === 'student' ? 'Student' : 'Staff'}) ·{' '}
                      {c.targetDate}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {c.className ? `${c.className} (${c.section}) · ` : ''}
                      Change: <strong>{c.currentStatus}</strong> →{' '}
                      <strong className="text-[#0b245b]">{c.requestedStatus}</strong> · Requested by{' '}
                      {c.requestedBy} ({c.requestedAt})
                    </div>
                  </div>
                  <span
                    className={`text-xs font-bold ${
                      c.status === 'Approved'
                        ? 'text-emerald-700'
                        : c.status === 'Rejected'
                          ? 'text-red-600'
                          : 'text-amber-700'
                    }`}
                  >
                    {c.status}
                  </span>
                </div>
                <p className="text-sm text-slate-700">Reason: {c.reason}</p>
                {c.reviewedBy && (
                  <div className="text-xs text-slate-500">
                    Reviewed by {c.reviewedBy} on {c.reviewedAt}
                    {c.reviewNote ? ` — "${c.reviewNote}"` : ''}
                  </div>
                )}
                {c.status === 'Pending' && canApprove && (
                  <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={commentById[c.id] || ''}
                      onChange={(e) =>
                        setCommentById((prev) => ({ ...prev, [c.id]: e.target.value }))
                      }
                      placeholder="Review note..."
                      className="flex-1 h-9 px-3 text-xs border border-slate-300 rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleReviewCorrection(c.id, 'Approved')}
                      className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Approve & Update Sheet
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleReviewCorrection(c.id, 'Rejected')}
                      className="px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: CONFIGURABLE APPROVAL RULES */}
      {tab === 'rules' && isSuper && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#0b245b]">
                Director & Principal Approval Policy Matrix
              </h3>
              <p className="text-xs text-slate-500">
                Choose whether each administrative or financial action requires Director approval,
                Principal approval, Both approvals, or Auto-Approval.
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveRules()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Save Rules
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {rulesDraft.map((rule, idx) => (
              <div
                key={rule.actionType}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900">{rule.label}</div>
                  <div className="text-xs text-slate-500">{rule.department}</div>
                </div>
                <select
                  value={rule.mode}
                  onChange={(e) => {
                    const val = e.target.value as ApprovalMode;
                    setRulesDraft((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, mode: val } : r))
                    );
                  }}
                  className="h-9 px-3 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
                >
                  <option value="director_only">Director Approval Only</option>
                  <option value="principal_only">Principal Approval Only</option>
                  <option value="both_required">Both Director & Principal Required</option>
                  <option value="auto_approved">Auto-Approved (Routine Action)</option>
                </select>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* NEW APPROVAL REQUEST MODAL */}
      {showNewReq && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitApprovalRequest}
            className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#0b245b]">
                Submit Approval Request
              </h3>
              <button
                type="button"
                onClick={() => setShowNewReq(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Workflow Action *
                </label>
                <select
                  value={reqActionType}
                  onChange={(e) => setReqActionType(e.target.value as ApprovalActionType)}
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {effectiveRules.map((r) => (
                    <option key={r.actionType} value={r.actionType}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Department
                </label>
                <select
                  value={reqDepartment}
                  onChange={(e) => setReqDepartment(e.target.value as DepartmentScope)}
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="School Management">School Management</option>
                  <option value="Hostel Management">Hostel Management</option>
                  <option value="Both (School & Hostel)">Both (School & Hostel)</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Request Title *
              </label>
              <input
                type="text"
                required
                value={reqTitle}
                onChange={(e) => setReqTitle(e.target.value)}
                placeholder="e.g. Fee refund for Class 6 student"
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Amount in ₹ (Optional)
              </label>
              <input
                type="number"
                min={0}
                value={reqAmount}
                onChange={(e) => setReqAmount(e.target.value)}
                placeholder="0"
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Justification & Details *
              </label>
              <textarea
                required
                rows={3}
                value={reqDetails}
                onChange={(e) => setReqDetails(e.target.value)}
                placeholder="Provide student name, receipt/reference number, and reason..."
                className="w-full p-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewReq(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
              >
                Submit Request
              </button>
            </div>
          </form>
        </div>
      )}

      {/* NEW ATTENDANCE CORRECTION MODAL */}
      {showNewAttCorr && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitAttCorrection}
            className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#0b245b]">
                Request Attendance Correction
              </h3>
              <button
                type="button"
                onClick={() => setShowNewAttCorr(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Type</label>
                <select
                  value={corrTargetType}
                  onChange={(e) => {
                    setCorrTargetType(e.target.value as 'student' | 'staff');
                    setCorrTargetId('');
                  }}
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="student">Student Attendance</option>
                  <option value="staff">Staff / Teacher Attendance</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={corrDate}
                  onChange={(e) => setCorrDate(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Select {corrTargetType === 'student' ? 'Student' : 'Staff / Teacher'} *
              </label>
              <select
                required
                value={corrTargetId}
                onChange={(e) => setCorrTargetId(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Choose...</option>
                {corrTargetType === 'student'
                  ? students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.className} · Roll {s.rollNo})
                      </option>
                    ))
                  : teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.designation})
                      </option>
                    ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Current Status
                </label>
                <select
                  value={corrCurrent}
                  onChange={(e) =>
                    setCorrCurrent(e.target.value as 'Present' | 'Absent' | 'Late' | 'Leave')
                  }
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Present">Present</option>
                  <option value="Absent">Absent</option>
                  <option value="Late">Late</option>
                  <option value="Leave">Leave</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Requested Status
                </label>
                <select
                  value={corrRequested}
                  onChange={(e) =>
                    setCorrRequested(e.target.value as 'Present' | 'Absent' | 'Late' | 'Leave')
                  }
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Present">Present</option>
                  <option value="Absent">Absent</option>
                  <option value="Late">Late</option>
                  <option value="Leave">Leave</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Reason *</label>
              <textarea
                required
                rows={2}
                value={corrReason}
                onChange={(e) => setCorrReason(e.target.value)}
                placeholder="Explain why attendance needs correction..."
                className="w-full p-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewAttCorr(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
              >
                Submit Correction
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
