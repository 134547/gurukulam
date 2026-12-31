import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  GraduationCap,
  IdCard,
  IndianRupee,
  Link2,
  Lock,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Save,
  Search,
  Settings2,
  Trash2,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import type { AuthUser } from '../../types/school';
import type { HostelModuleData } from '../../types/erp';
import {
  computeAdmissionFeeBreakdown,
  DEFAULT_ONLINE_ADMISSION_CONFIG,
  type AdmissionCustomFeeItem,
  type OnlineAdmissionConfig,
  type OnlineAdmissionRecord,
  type OnlineAdmissionType,
  type PublicAdmissionFeeCatalog,
} from '../../types/onlineAdmission';
import {
  deleteOnlineAdmissionApi,
  fetchOnlineAdmissionsAdminApi,
  reviewOnlineAdmissionApi,
  saveOnlineAdmissionConfigApi,
} from '../../services/erpApiClient';
import { fmtDateShortOrDash } from '../../utils/smsUiHelpers';
import {
  AdmissionDocumentsModal,
  type AdmissionDocumentTab,
} from './AdmissionDocumentsModal';
import { AdmissionFeeEditorModal } from './AdmissionFeeEditorModal';

interface OnlineAdmissionsAdminViewProps {
  authUser: AuthUser;
  isSuperAdmin: boolean;
  hostel?: HostelModuleData;
  onRefreshData?: () => Promise<void> | void;
}

export const OnlineAdmissionsAdminView: React.FC<OnlineAdmissionsAdminViewProps> = ({
  isSuperAdmin,
  hostel,
  onRefreshData,
}) => {
  const [config, setConfig] = useState<OnlineAdmissionConfig>(DEFAULT_ONLINE_ADMISSION_CONFIG);
  const [feeCatalog, setFeeCatalog] = useState<PublicAdmissionFeeCatalog | null>(null);
  const [applications, setApplications] = useState<OnlineAdmissionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);
  const [savingCfg, setSavingCfg] = useState(false);
  const [showCfgEditor, setShowCfgEditor] = useState(false);
  const [cfgDraft, setCfgDraft] = useState<OnlineAdmissionConfig>(DEFAULT_ONLINE_ADMISSION_CONFIG);

  // Settings live fee preview selector
  const [previewClass, setPreviewClass] = useState('');
  const [previewType, setPreviewType] = useState<OnlineAdmissionType>('School Only');
  const [previewTransport, setPreviewTransport] = useState(false);

  const [statusFilter, setStatusFilter] = useState<'All' | 'Pending' | 'Approved' | 'Rejected'>(
    'All'
  );
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const [docModal, setDocModal] = useState<{
    app: OnlineAdmissionRecord | null;
    tab: AdmissionDocumentTab;
  } | null>(null);

  const [feeTarget, setFeeTarget] = useState<OnlineAdmissionRecord | null>(null);

  const [reviewTarget, setReviewTarget] = useState<{
    app: OnlineAdmissionRecord;
    action: 'approve' | 'reject';
  } | null>(null);
  const [reviewDate, setReviewDate] = useState('');
  const [reviewRemarks, setReviewRemarks] = useState('');
  const [reviewAdmissionType, setReviewAdmissionType] = useState<OnlineAdmissionType>('School Only');
  const [reviewRoomId, setReviewRoomId] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<OnlineAdmissionRecord | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchOnlineAdmissionsAdminApi();
      setConfig(res.config);
      setCfgDraft(res.config);
      setApplications(res.applications || []);
      if (res.feeCatalog) {
        setFeeCatalog(res.feeCatalog);
        setPreviewClass((prev) => prev || res.feeCatalog?.classFees?.[0]?.className || 'Class 1');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load online admissions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleToggleOpen = async () => {
    if (!isSuperAdmin) return;
    setToggling(true);
    setError(null);
    setNotice(null);
    try {
      const nextOpen = !config.isOpen;
      const res = await saveOnlineAdmissionConfigApi({ isOpen: nextOpen });
      setConfig(res.config);
      setCfgDraft(res.config);
      setNotice(
        nextOpen
          ? 'Online Admissions are now OPEN! Parents can submit new forms.'
          : 'Online Admissions are now CLOSED! New submissions are blocked.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update admission status.');
    } finally {
      setToggling(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    setSavingCfg(true);
    setError(null);
    setNotice(null);
    try {
      const res = await saveOnlineAdmissionConfigApi(cfgDraft);
      setConfig(res.config);
      setCfgDraft(res.config);
      if (res.feeCatalog) setFeeCatalog(res.feeCatalog);
      setShowCfgEditor(false);
      setNotice('Online admission form & fee structure settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSavingCfg(false);
    }
  };

  const addDraftCustomItem = () => {
    const next: AdmissionCustomFeeItem[] = [
      ...(cfgDraft.customAdmissionItems || []),
      { label: '', amount: 0, frequency: 'One-Time', applyTo: 'All', note: '' },
    ];
    setCfgDraft({ ...cfgDraft, customAdmissionItems: next });
  };

  const updateDraftCustomItem = (idx: number, patch: Partial<AdmissionCustomFeeItem>) => {
    const next = (cfgDraft.customAdmissionItems || []).map((item, i) =>
      i === idx ? { ...item, ...patch } : item
    );
    setCfgDraft({ ...cfgDraft, customAdmissionItems: next });
  };

  const removeDraftCustomItem = (idx: number) => {
    const next = (cfgDraft.customAdmissionItems || []).filter((_, i) => i !== idx);
    setCfgDraft({ ...cfgDraft, customAdmissionItems: next });
  };

  const handleFeeSaved = (updated: OnlineAdmissionRecord) => {
    setApplications((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    setDocModal((prev) => (prev && prev.app?.id === updated.id ? { ...prev, app: updated } : prev));
    setFeeTarget(null);
    setNotice(
      `Saved admission fee for ${updated.studentName} (${updated.regNo}) — Payable: ₹${(
        updated.feeSnapshot?.totalPayableAtAdmission ?? 0
      ).toLocaleString('en-IN')}, Paid: ₹${(
        updated.feeSnapshot?.paidAtAdmission ?? 0
      ).toLocaleString('en-IN')}.`
    );
  };

  const handleCopyPublicLink = async () => {
    const url = `${window.location.origin}/?view=online-admission`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setNotice(`Copied public admission link: ${url}`);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setNotice(`Public Admission Link: ${url}`);
    }
  };

  const openReviewModal = (app: OnlineAdmissionRecord, action: 'approve' | 'reject') => {
    setReviewTarget({ app, action });
    setReviewDate(app.admissionDate || new Date().toISOString().slice(0, 10));
    setReviewRemarks(app.adminRemarks || '');
    setReviewAdmissionType(app.admissionType || 'School Only');
    setReviewRoomId('');
  };

  const handleConfirmReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setReviewBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await reviewOnlineAdmissionApi(reviewTarget.app.id, {
        action: reviewTarget.action,
        admissionDate: reviewDate,
        adminRemarks: reviewRemarks.trim(),
        admissionType: reviewTarget.action === 'approve' ? reviewAdmissionType : undefined,
        roomId:
          reviewTarget.action === 'approve' &&
          reviewAdmissionType === 'Hostel + School' &&
          reviewRoomId
            ? reviewRoomId
            : undefined,
      });
      setApplications((prev) =>
        prev.map((item) => (item.id === res.application.id ? res.application : item))
      );
      setNotice(
        reviewTarget.action === 'approve'
          ? `Approved ${res.application.studentName} (${res.application.regNo}) as ${res.application.admissionType} & enrolled in Students Directory!`
          : `Rejected application ${res.application.regNo} (${res.application.studentName}).`
      );
      setReviewTarget(null);
      if (reviewTarget.action === 'approve' && onRefreshData) {
        await onRefreshData();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update application status.');
    } finally {
      setReviewBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setError(null);
    setNotice(null);
    try {
      await deleteOnlineAdmissionApi(deleteTarget.id);
      setApplications((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setNotice(`Deleted application ${deleteTarget.regNo}.`);
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete application.');
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return applications.filter((a) => {
      if (statusFilter !== 'All' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.regNo.toLowerCase().includes(q) ||
        a.studentName.toLowerCase().includes(q) ||
        a.fatherName.toLowerCase().includes(q) ||
        a.classApplying.toLowerCase().includes(q) ||
        a.phone.toLowerCase().includes(q)
      );
    });
  }, [applications, statusFilter, search]);

  const counts = useMemo(() => {
    let totalCollected = 0;
    let totalExpected = 0;
    for (const a of applications) {
      if (a.status === 'Rejected' || !a.feeSnapshot) continue;
      totalExpected += Number(a.feeSnapshot.totalPayableAtAdmission) || 0;
      totalCollected += Number(a.feeSnapshot.paidAtAdmission) || 0;
    }
    return {
      total: applications.length,
      pending: applications.filter((a) => a.status === 'Pending').length,
      approved: applications.filter((a) => a.status === 'Approved').length,
      rejected: applications.filter((a) => a.status === 'Rejected').length,
      totalExpected,
      totalCollected,
    };
  }, [applications]);

  const settingsPreviewBreakdown = useMemo(() => {
    if (!feeCatalog) return null;
    const previewCatalog: PublicAdmissionFeeCatalog = {
      ...feeCatalog,
      schoolAdmissionFee: Math.max(0, Number(cfgDraft.schoolAdmissionFee ?? 0) || 0),
      hostelAdmissionFee: Math.max(0, Number(cfgDraft.hostelAdmissionFee ?? 0) || 0),
      transportMonthlyFee: Math.max(0, Number(cfgDraft.transportMonthlyFee ?? 0) || 0),
      customAdmissionItems: cfgDraft.customAdmissionItems || [],
      feeNote: cfgDraft.feeNote || feeCatalog.feeNote,
    };
    return computeAdmissionFeeBreakdown(
      previewCatalog,
      previewClass || feeCatalog.classFees[0]?.className || 'Class 1',
      previewType,
      previewTransport
    );
  }, [feeCatalog, cfgDraft, previewClass, previewType, previewTransport]);

  return (
    <div className="space-y-5">
      {/* Top Control Card */}
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#0b245b] text-[#e5a91f] flex items-center justify-center shrink-0">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-black text-[#0b245b]">
                  Online Admissions &amp; Parent&apos;s Identity Card
                </h2>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${
                    config.isOpen
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}
                >
                  {config.isOpen ? (
                    <>
                      <CheckCircle2 className="w-3 h-3" /> OPEN
                    </>
                  ) : (
                    <>
                      <Lock className="w-3 h-3" /> CLOSED
                    </>
                  )}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Session {config.sessionLabel} • Approve karke student ko direct Students Directory me
                enroll karein aur Filled Form / Parent&apos;s Identity Card print ya PDF download
                karein.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => void handleToggleOpen()}
                disabled={toggling}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white cursor-pointer shadow-xs disabled:opacity-50 ${
                  config.isOpen
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                {toggling
                  ? 'Updating...'
                  : config.isOpen
                    ? 'Close Admissions (OFF)'
                    : 'Open Admissions (ON)'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleCopyPublicLink()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b245b] text-white px-3.5 py-2 text-xs font-bold hover:bg-[#081b45] cursor-pointer"
            >
              {copiedLink ? <Copy className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5 text-[#e5a91f]" />}
              {copiedLink ? 'Copied Link!' : 'Copy Public Link'}
            </button>
            <button
              type="button"
              onClick={() => setDocModal({ app: null, tab: 'parent-id' })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white text-slate-700 px-3 py-2 text-xs font-bold hover:bg-slate-50 cursor-pointer"
            >
              <IdCard className="w-3.5 h-3.5 text-[#0b245b]" />
              Blank ID Card
            </button>
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => setShowCfgEditor((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white text-slate-700 px-3 py-2 text-xs font-bold hover:bg-slate-50 cursor-pointer"
              >
                <Settings2 className="w-3.5 h-3.5" />
                Settings
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="p-2 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Super Admin Form / Card Header Editor */}
        {isSuperAdmin && showCfgEditor && (
          <form
            onSubmit={handleSaveConfig}
            className="rounded-2xl bg-slate-50 border border-slate-200 p-4 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs"
          >
            <div>
              <label className="block font-bold text-slate-700 mb-1">School Title (Header)</label>
              <input
                type="text"
                value={cfgDraft.schoolTitle}
                onChange={(e) => setCfgDraft({ ...cfgDraft, schoolTitle: e.target.value })}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Session Label</label>
              <input
                type="text"
                value={cfgDraft.sessionLabel}
                onChange={(e) => setCfgDraft({ ...cfgDraft, sessionLabel: e.target.value })}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono-num"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">School Address</label>
              <input
                type="text"
                value={cfgDraft.schoolAddress}
                onChange={(e) => setCfgDraft({ ...cfgDraft, schoolAddress: e.target.value })}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Contact Numbers</label>
              <input
                type="text"
                value={cfgDraft.contactNumbers}
                onChange={(e) => setCfgDraft({ ...cfgDraft, contactNumbers: e.target.value })}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Email</label>
              <input
                type="email"
                value={cfgDraft.email}
                onChange={(e) => setCfgDraft({ ...cfgDraft, email: e.target.value })}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">
                Notice Banner (When OPEN)
              </label>
              <textarea
                rows={2}
                value={cfgDraft.noticeBanner}
                onChange={(e) => setCfgDraft({ ...cfgDraft, noticeBanner: e.target.value })}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">
                Message Shown When CLOSED
              </label>
              <textarea
                rows={2}
                value={cfgDraft.closedMessage}
                onChange={(e) => setCfgDraft({ ...cfgDraft, closedMessage: e.target.value })}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
              />
            </div>
            {/* Dedicated Default Admission Fee Structure Editor */}
            <div className="md:col-span-2 rounded-2xl border-2 border-[#0b245b]/15 bg-white overflow-hidden">
              <div className="bg-gradient-to-r from-[#0b245b] to-[#173982] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-black uppercase tracking-wide flex items-center gap-1.5">
                    <IndianRupee className="w-3.5 h-3.5 text-[#e5a91f]" />
                    Default Admission Fee Structure (Public Form)
                  </div>
                  <div className="text-[10px] text-white/80">
                    Naye admission forms par dikhne wali default fees aur extra charges yahan edit karein
                  </div>
                </div>
                <button
                  type="button"
                  onClick={addDraftCustomItem}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#e5a91f] text-[#0b245b] px-2.5 py-1 text-[11px] font-black hover:bg-[#f0b936] cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Add Default Charge
                </button>
              </div>

              <div className="p-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      School Admission Charge (₹ One-Time)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={cfgDraft.schoolAdmissionFee ?? 0}
                      onChange={(e) =>
                        setCfgDraft({
                          ...cfgDraft,
                          schoolAdmissionFee: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono-num font-bold text-[#0b245b]"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Hostel Admission Charge (₹ One-Time)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={cfgDraft.hostelAdmissionFee ?? 4850}
                      onChange={(e) =>
                        setCfgDraft({
                          ...cfgDraft,
                          hostelAdmissionFee: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono-num font-bold text-purple-900"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Transport / Bus Fee (₹ Monthly)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={cfgDraft.transportMonthlyFee ?? 0}
                      onChange={(e) =>
                        setCfgDraft({
                          ...cfgDraft,
                          transportMonthlyFee: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono-num font-bold text-emerald-800"
                    />
                  </div>
                </div>

                {/* Extra Global Charges */}
                {(cfgDraft.customAdmissionItems || []).length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-black text-slate-700 uppercase tracking-wide">
                      Extra Default Charges at Admission
                    </div>
                    {(cfgDraft.customAdmissionItems || []).map((item, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-12 gap-2 items-center rounded-xl bg-slate-50 border border-slate-200 p-2"
                      >
                        <input
                          type="text"
                          value={item.label}
                          onChange={(e) => updateDraftCustomItem(idx, { label: e.target.value })}
                          placeholder="e.g. ID Card & Diary / Form Fee"
                          className="col-span-12 sm:col-span-4 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                        />
                        <select
                          value={item.frequency}
                          onChange={(e) =>
                            updateDraftCustomItem(idx, {
                              frequency: e.target.value as 'One-Time' | 'Monthly' | 'Annual',
                            })
                          }
                          className="col-span-4 sm:col-span-2 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-bold"
                        >
                          <option value="One-Time">One-Time</option>
                          <option value="Monthly">Monthly</option>
                          <option value="Annual">Annual</option>
                        </select>
                        <select
                          value={item.applyTo || 'All'}
                          onChange={(e) =>
                            updateDraftCustomItem(idx, {
                              applyTo: e.target.value as 'All' | OnlineAdmissionType,
                            })
                          }
                          className="col-span-4 sm:col-span-3 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-bold"
                        >
                          <option value="All">All Students</option>
                          <option value="School Only">School Only</option>
                          <option value="Hostel + School">Hostel + School</option>
                        </select>
                        <input
                          type="number"
                          min={0}
                          value={item.amount}
                          onChange={(e) =>
                            updateDraftCustomItem(idx, {
                              amount: Math.max(0, Math.round(Number(e.target.value) || 0)),
                            })
                          }
                          className="col-span-3 sm:col-span-2 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-mono-num font-black text-right"
                        />
                        <button
                          type="button"
                          onClick={() => removeDraftCustomItem(idx)}
                          className="col-span-1 p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer flex justify-center"
                          title="Remove"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Fee Note (Shown on Public Form &amp; Receipt)
                  </label>
                  <input
                    type="text"
                    value={cfgDraft.feeNote ?? ''}
                    onChange={(e) => setCfgDraft({ ...cfgDraft, feeNote: e.target.value })}
                    placeholder="Fee verification note for parents"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                  />
                </div>

                {/* Live Total Preview */}
                {settingsPreviewBreakdown && (
                  <div className="rounded-xl bg-gradient-to-r from-[#0b245b] to-[#133883] text-white p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="font-black text-[#fff1b8] uppercase">Live Preview:</span>
                      <select
                        value={previewClass}
                        onChange={(e) => setPreviewClass(e.target.value)}
                        className="rounded-lg bg-white/15 border border-white/25 text-white px-2 py-1 font-bold [&>option]:text-slate-900"
                      >
                        {(feeCatalog?.classFees || []).map((cf) => (
                          <option key={cf.className} value={cf.className}>
                            {cf.className}
                          </option>
                        ))}
                      </select>
                      <select
                        value={previewType}
                        onChange={(e) => setPreviewType(e.target.value as OnlineAdmissionType)}
                        className="rounded-lg bg-white/15 border border-white/25 text-white px-2 py-1 font-bold [&>option]:text-slate-900"
                      >
                        <option value="School Only">School Only</option>
                        <option value="Hostel + School">Hostel + School</option>
                      </select>
                      <label className="inline-flex items-center gap-1 rounded-lg bg-white/10 border border-white/20 px-2 py-1 font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={previewTransport}
                          onChange={(e) => setPreviewTransport(e.target.checked)}
                        />
                        Bus
                      </label>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] font-bold uppercase text-[#fff1b8]">
                        Total Payable at Admission
                      </div>
                      <div className="font-mono-num text-xl font-black text-[#e5a91f] leading-tight">
                        ₹{settingsPreviewBreakdown.totalPayableAtAdmission.toLocaleString('en-IN')}
                      </div>
                      <div className="text-[10px] text-white/75 font-mono-num">
                        Next Monthly: ₹{settingsPreviewBreakdown.recurringMonthlyTotal.toLocaleString('en-IN')}/mo
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="md:col-span-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setCfgDraft(config);
                  setShowCfgEditor(false);
                }}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCfg}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b245b] text-white px-4 py-2 font-bold hover:bg-[#081b45] disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {savingCfg ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </form>
        )}

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 flex items-center justify-between gap-2 text-xs font-semibold text-rose-800">
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {error}
            </span>
            <button type="button" onClick={() => setError(null)} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {notice && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 flex items-center justify-between gap-2 text-xs font-semibold text-emerald-900">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              {notice}
            </span>
            <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            <div className="text-[11px] font-bold text-slate-500 uppercase">Total Applications</div>
            <div className="text-2xl font-black text-[#0b245b] mt-0.5">{counts.total}</div>
          </div>
          <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3">
            <div className="text-[11px] font-bold text-amber-800 uppercase">Pending Review</div>
            <div className="text-2xl font-black text-amber-900 mt-0.5">{counts.pending}</div>
          </div>
          <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3">
            <div className="text-[11px] font-bold text-emerald-700 uppercase">Approved &amp; Enrolled</div>
            <div className="text-2xl font-black text-emerald-800 mt-0.5">{counts.approved}</div>
          </div>
          <div className="rounded-xl bg-rose-50/70 border border-rose-200 p-3">
            <div className="text-[11px] font-bold text-rose-700 uppercase">Rejected</div>
            <div className="text-2xl font-black text-rose-800 mt-0.5">{counts.rejected}</div>
          </div>
          <div className="col-span-2 lg:col-span-1 rounded-xl bg-gradient-to-br from-[#0b245b] to-[#163a84] border border-[#0b245b] p-3 text-white">
            <div className="text-[10px] font-bold text-[#fff1b8] uppercase">Admission Fee Paid</div>
            <div className="text-xl font-black font-mono-num text-[#e5a91f] mt-0.5 leading-tight">
              ₹{counts.totalCollected.toLocaleString('en-IN')}
            </div>
            <div className="text-[10px] text-white/75 font-mono-num mt-0.5">
              of ₹{counts.totalExpected.toLocaleString('en-IN')} expected
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(['All', 'Pending', 'Approved', 'Rejected'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  statusFilter === st
                    ? 'bg-[#0b245b] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Reg No, student, phone..."
              className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 text-xs w-64"
            />
          </div>
        </div>

        {/* Applications Table */}
        {loading && applications.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">Loading applications...</div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-10 px-4 text-center text-xs text-slate-500">
            No online admission applications found for this filter. Share the public link so parents
            can apply online!
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                  <th className="py-2.5 px-3">Reg. No &amp; Student</th>
                  <th className="py-2.5 px-3">Parents</th>
                  <th className="py-2.5 px-3">Class / Type</th>
                  <th className="py-2.5 px-3">Mobile</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((app) => (
                  <tr key={app.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-10 rounded-md border border-slate-200 bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center">
                          {app.studentPhotoDataUrl ? (
                            <img
                              src={app.studentPhotoDataUrl}
                              alt={app.studentName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <GraduationCap className="w-4 h-4 text-slate-400" />
                          )}
                        </div>
                        <div>
                          <div className="font-mono-num text-[11px] font-black text-[#0b245b]">
                            {app.regNo}
                          </div>
                          <div className="font-bold text-slate-900">{app.studentName}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-800">{app.fatherName}</div>
                      <div className="text-[11px] text-slate-500">M: {app.motherName}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-slate-900">{app.classApplying}</div>
                      <span
                        className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          app.admissionType === 'Hostel + School'
                            ? 'bg-purple-100 text-purple-800'
                            : 'bg-sky-100 text-sky-800'
                        }`}
                      >
                        {app.admissionType}
                      </span>
                      {app.feeSnapshot ? (
                        <button
                          type="button"
                          onClick={() => setFeeTarget(app)}
                          className="group mt-1 inline-flex flex-wrap items-center gap-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2 py-0.5 text-[10px] font-mono-num font-bold text-emerald-800 cursor-pointer transition-colors"
                          title="Click to edit admission fee, discount & payment"
                        >
                          <span>₹{app.feeSnapshot.totalPayableAtAdmission.toLocaleString('en-IN')}</span>
                          {(app.feeSnapshot.discountAmount || 0) > 0 && (
                            <span className="text-[9px] text-amber-800 bg-amber-100 px-1 rounded">
                              -₹{app.feeSnapshot.discountAmount?.toLocaleString('en-IN')}
                            </span>
                          )}
                          {(app.feeSnapshot.paidAtAdmission || 0) > 0 &&
                          (app.feeSnapshot.balanceDue ?? 0) === 0 ? (
                            <span className="text-[9px] bg-emerald-600 text-white px-1 rounded font-black">
                              PAID
                            </span>
                          ) : (app.feeSnapshot.paidAtAdmission || 0) > 0 ? (
                            <span className="text-[9px] bg-amber-500 text-white px-1 rounded font-black">
                              PART
                            </span>
                          ) : null}
                          <Pencil className="w-2.5 h-2.5 opacity-60 group-hover:opacity-100" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setFeeTarget(app)}
                          className="mt-1 inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-[#0b245b] cursor-pointer"
                        >
                          <IndianRupee className="w-2.5 h-2.5" /> Set Fee
                        </button>
                      )}
                      {(() => {
                        const aadhaarCount = [
                          app.studentAadhaarCardDataUrl,
                          app.fatherAadhaarCardDataUrl,
                          app.motherAadhaarCardDataUrl,
                        ].filter(Boolean).length;
                        return aadhaarCount > 0 ? (
                          <div className="text-[10px] font-bold text-[#0b245b] mt-0.5">
                            Aadhaar: {aadhaarCount}/3 uploaded
                          </div>
                        ) : null;
                      })()}
                    </td>
                    <td className="py-2.5 px-3 font-mono-num font-semibold text-slate-800">
                      {app.phone}
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-600">
                      {fmtDateShortOrDash(app.admissionDate)}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          app.status === 'Approved'
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                            : app.status === 'Rejected'
                              ? 'bg-rose-100 text-rose-800 border-rose-200'
                              : 'bg-amber-100 text-amber-800 border-amber-200'
                        }`}
                      >
                        {app.status === 'Approved' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : app.status === 'Rejected' ? (
                          <XCircle className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        {app.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setFeeTarget(app)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                          title="Edit Admission Fee, Discount & Payment"
                        >
                          <IndianRupee className="w-3 h-3" />
                          Fee
                        </button>
                        <button
                          type="button"
                          onClick={() => setDocModal({ app, tab: 'form' })}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          title="Print / Download Filled Admission Form"
                        >
                          <FileText className="w-3 h-3" />
                          Form
                        </button>
                        <button
                          type="button"
                          onClick={() => setDocModal({ app, tab: 'parent-id' })}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#0b245b] text-white px-2 py-1 text-[11px] font-bold hover:bg-[#081b45] cursor-pointer"
                          title="Print / Download Parent's Identity Card"
                        >
                          <IdCard className="w-3 h-3 text-[#e5a91f]" />
                          ID Card
                        </button>
                        {app.status !== 'Approved' && (
                          <button
                            type="button"
                            onClick={() => openReviewModal(app, 'approve')}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-2 py-1 text-[11px] font-bold hover:bg-emerald-700 cursor-pointer"
                            title="Approve & Enroll Student"
                          >
                            <UserCheck className="w-3 h-3" />
                            Approve
                          </button>
                        )}
                        {app.status === 'Pending' && (
                          <button
                            type="button"
                            onClick={() => openReviewModal(app, 'reject')}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 text-white px-2 py-1 text-[11px] font-bold hover:bg-rose-700 cursor-pointer"
                            title="Reject Application"
                          >
                            <XCircle className="w-3 h-3" />
                          </button>
                        )}
                        {isSuperAdmin && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(app)}
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Delete Application"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Print / Download Modal */}
      {docModal && (
        <AdmissionDocumentsModal
          config={config}
          application={docModal.app}
          initialTab={docModal.tab}
          onClose={() => setDocModal(null)}
          onEditFee={docModal.app ? (targetApp) => setFeeTarget(targetApp) : undefined}
        />
      )}

      {/* Per-Student Admission Fee Editor Modal */}
      {feeTarget && (
        <AdmissionFeeEditorModal
          application={feeTarget}
          feeCatalog={feeCatalog}
          onClose={() => setFeeTarget(null)}
          onSaved={handleFeeSaved}
        />
      )}

      {/* Approve / Reject Confirmation Modal */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 bg-[#071940]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmReview}
            className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden"
          >
            <div
              className={`px-5 py-3.5 text-white flex items-center justify-between ${
                reviewTarget.action === 'approve' ? 'bg-emerald-700' : 'bg-rose-700'
              }`}
            >
              <h4 className="text-sm font-extrabold">
                {reviewTarget.action === 'approve'
                  ? 'Approve & Enroll Student'
                  : 'Reject Admission Application'}
              </h4>
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="p-1 rounded-full hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div className="font-mono-num text-[11px] font-bold text-[#0b245b]">
                  {reviewTarget.app.regNo}
                </div>
                <div className="text-sm font-black text-slate-900">
                  {reviewTarget.app.studentName}
                </div>
                <div className="text-slate-600">
                  Class {reviewTarget.app.classApplying} • Father: {reviewTarget.app.fatherName}
                </div>
              </div>
              {reviewTarget.action === 'approve' && (
                <div className="space-y-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Admission Category (School / Hostel) *
                    </label>
                    <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-300 bg-slate-50 p-1">
                      {(
                        [
                          { value: 'School Only', label: 'School Only' },
                          { value: 'Hostel + School', label: 'Hostel + School' },
                        ] as const
                      ).map((opt) => {
                        const active = reviewAdmissionType === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                              setReviewAdmissionType(opt.value);
                              if (opt.value === 'School Only') setReviewRoomId('');
                            }}
                            className={`rounded-lg py-1.5 text-[11px] font-extrabold cursor-pointer transition-colors ${
                              active
                                ? opt.value === 'Hostel + School'
                                  ? 'bg-amber-500 text-[#0b245b]'
                                  : 'bg-[#0b245b] text-white'
                                : 'text-slate-700 hover:bg-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {reviewAdmissionType === 'Hostel + School' && (
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Assign Hostel Room (Optional)
                      </label>
                      <select
                        value={reviewRoomId}
                        onChange={(e) => setReviewRoomId(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                      >
                        <option value="">Assign Room Later (Mark as Hostel)</option>
                        {(hostel?.rooms || []).map((room) => {
                          const occupied = (hostel?.allocations || []).filter(
                            (a) => a.roomId === room.id && a.status === 'Active'
                          ).length;
                          const isFull = occupied >= room.totalBeds;
                          return (
                            <option key={room.id} value={room.id} disabled={isFull}>
                              {room.wingBlock} · Room {room.roomNo} ({occupied}/{room.totalBeds} beds) — ₹
                              {room.monthlyFee}/mo{isFull ? ' [FULL]' : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Confirmed Date of Admission
                    </label>
                    <input
                      type="date"
                      value={reviewDate}
                      onChange={(e) => setReviewDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2"
                    />
                    <p className="text-[11px] text-emerald-700 mt-1">
                      Approving will automatically add this student to the Students Directory under{' '}
                      <strong>
                        {reviewAdmissionType === 'Hostel + School' ? 'Hostel' : 'School'}
                      </strong>{' '}
                      with Admission No. <strong>{reviewTarget.app.regNo}</strong>.
                    </p>
                  </div>
                </div>
              )}
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Office Remarks (Optional)
                </label>
                <textarea
                  rows={2}
                  value={reviewRemarks}
                  onChange={(e) => setReviewRemarks(e.target.value)}
                  placeholder="Verification note..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReviewTarget(null)}
                  className="rounded-xl border border-slate-300 px-3.5 py-2 font-bold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reviewBusy}
                  className={`rounded-xl px-4 py-2 font-bold text-white cursor-pointer disabled:opacity-50 ${
                    reviewTarget.action === 'approve'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {reviewBusy
                    ? 'Processing...'
                    : reviewTarget.action === 'approve'
                      ? 'Confirm Approve & Enroll'
                      : 'Confirm Reject'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-[#071940]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full shadow-2xl border border-slate-200 p-5 space-y-3 text-xs">
            <h4 className="text-sm font-black text-rose-800">Delete Admission Application?</h4>
            <p className="text-slate-600">
              Are you sure you want to permanently remove{' '}
              <strong>{deleteTarget.studentName}</strong> ({deleteTarget.regNo})?
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-slate-300 px-3.5 py-2 font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="rounded-xl bg-rose-600 px-4 py-2 font-bold text-white hover:bg-rose-700 cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
