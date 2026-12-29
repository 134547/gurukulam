import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  FileCheck2,
  FilePlus2,
  FileSpreadsheet,
  History,
  IndianRupee,
  LayoutDashboard,
  MessageSquareText,
  Receipt,
  Settings,
  Wallet,
  X,
} from 'lucide-react';
import {
  ClassFeeConfig,
  DEFAULT_CLASS_NAMES,
  normalizeClassName,
  SchoolClass,
  SchoolSettings,
  StudentFeeRecord,
  StudentRecord,
} from '../types/school';
import {
  DEFAULT_SCHOOL_FEE_SETTINGS,
  type SchoolFeeBillKind,
  type SchoolFeeModuleData,
  type SchoolFeePaymentRecord,
} from '../types/schoolFee';
import { saveClassFeesApi } from '../services/apiClient';
import {
  createSchoolExternalFeeApi,
  deleteSchoolExternalFeeApi,
  deleteSchoolMonthlyBillApi,
  fetchSchoolFeeDataApi,
  generateSchoolFeeBillsApi,
  recordSchoolFeePaymentV2Api,
  saveSchoolFeeSettingsApi,
  saveStudentMonthlyFeeOverrideApi,
  updateSchoolExternalFeeApi,
  voidSchoolFeePaymentApi,
} from '../services/erpApiClient';
import {
  CombinedFeeBillView,
  SchoolBillDetailModal,
  SchoolPaymentReceiptModal,
  StudentFeeLedgerView,
} from './fees/StudentLedgerAndCombinedBill';
import {
  ExternalFeesView,
  PaymentHistoryView,
  RecordPaymentsView,
} from './fees/ExternalFeesAndPayments';
import {
  AllFeeBillsView,
  FeeDashboardView,
  FeeSettingsView,
  GenerateFeeBillsView,
  MonthlyCollectionReportView,
  PendingFeeReportView,
} from './fees/FeeDashboardBillsReportsSettings';
import { AutoMonthlySmsPanel } from './AutoMonthlySmsPanel';
import { KhatabookView } from './fees/KhatabookView';

export type SchoolFeeNavTab =
  | 'dashboard'
  | 'khatabook'
  | 'generate-bills'
  | 'student-ledger'
  | 'all-bills'
  | 'record-payments'
  | 'payment-history'
  | 'monthly-report'
  | 'pending-report'
  | 'fee-settings'
  | 'external-fees'
  | 'combined-bill'
  | 'auto-sms';

interface FeesManagementSectionProps {
  students: StudentRecord[];
  classes: SchoolClass[];
  classFees: ClassFeeConfig[];
  studentFees?: StudentFeeRecord[];
  schoolFeeData?: SchoolFeeModuleData;
  settings: SchoolSettings;
  onRefreshData: () => Promise<void>;
  controlledTab?: SchoolFeeNavTab;
  onTabChange?: (tab: SchoolFeeNavTab) => void;
  controlledStudentId?: string;
  onSelectStudentId?: (studentId: string) => void;
  hideSidebar?: boolean;
}

const EMPTY_SCHOOL_FEE_DATA: SchoolFeeModuleData = {
  monthlyBills: [],
  externalBills: [],
  payments: [],
  settings: DEFAULT_SCHOOL_FEE_SETTINGS,
};

export const FEE_NAV_ITEMS: Array<{
  id: SchoolFeeNavTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Fee Dashboard', shortLabel: 'Dashboard', icon: LayoutDashboard },
  { id: 'khatabook', label: 'Khatabook (All Students)', shortLabel: 'Khatabook', icon: BookOpen },
  { id: 'fee-settings', label: 'Fee Settings (Class Bills)', shortLabel: 'Fee Settings', icon: Settings },
  { id: 'generate-bills', label: 'Generate Fee Bills', shortLabel: 'Generate Bills', icon: FilePlus2 },
  { id: 'student-ledger', label: 'Student Fee Ledger', shortLabel: 'Student Ledger', icon: BookOpen },
  { id: 'all-bills', label: 'All Fee Bills', shortLabel: 'All Bills', icon: FileSpreadsheet },
  { id: 'record-payments', label: 'Record Payments', shortLabel: 'Record Payment', icon: Wallet },
  { id: 'payment-history', label: 'Payment History', shortLabel: 'History', icon: History },
  { id: 'monthly-report', label: 'Monthly Collection Report', shortLabel: 'Collection Report', icon: BarChart3 },
  { id: 'pending-report', label: 'Pending Fee Report', shortLabel: 'Pending Report', icon: AlertCircle },
  { id: 'external-fees', label: 'External Fees', shortLabel: 'External Fees', icon: FileCheck2 },
  { id: 'combined-bill', label: 'Combined Fee Bill', shortLabel: 'Combined Bill', icon: Receipt },
  { id: 'auto-sms', label: 'Auto 1-Month SMS', shortLabel: 'Auto SMS', icon: MessageSquareText },
];

export const FeesManagementSection: React.FC<FeesManagementSectionProps> = ({
  students,
  classes,
  classFees,
  studentFees,
  schoolFeeData,
  settings,
  onRefreshData,
  controlledTab,
  onTabChange,
  controlledStudentId,
  onSelectStudentId,
  hideSidebar = false,
}) => {
  const [internalTab, setInternalTab] = useState<SchoolFeeNavTab>('dashboard');
  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = useCallback(
    (tab: SchoolFeeNavTab) => {
      if (onTabChange) {
        onTabChange(tab);
      } else {
        setInternalTab(tab);
      }
    },
    [onTabChange]
  );

  const [localFeeData, setLocalFeeData] = useState<SchoolFeeModuleData>(
    schoolFeeData || EMPTY_SCHOOL_FEE_DATA
  );
  const [loading, setLoading] = useState(!schoolFeeData);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Shared selection states across tabs
  const [internalStudentId, setInternalStudentId] = useState<string>(students[0]?.id || '');
  const selectedStudentId = controlledStudentId ?? internalStudentId;
  const setSelectedStudentId = useCallback(
    (id: string) => {
      if (onSelectStudentId) {
        onSelectStudentId(id);
      } else {
        setInternalStudentId(id);
      }
    },
    [onSelectStudentId]
  );
  const [settingsClassFilter, setSettingsClassFilter] = useState<string | undefined>(undefined);
  const [genStudentId, setGenStudentId] = useState<string | undefined>(undefined);
  const [newExternalStudentId, setNewExternalStudentId] = useState<string | undefined>(undefined);
  const [preselectedPayBill, setPreselectedPayBill] = useState<{
    kind: SchoolFeeBillKind;
    billId: string;
  } | null>(null);

  // Modals
  const [openBillModal, setOpenBillModal] = useState<{
    kind: SchoolFeeBillKind;
    billId: string;
  } | null>(null);
  const [openReceipt, setOpenReceipt] = useState<SchoolFeePaymentRecord | null>(null);

  useEffect(() => {
    if (schoolFeeData) {
      setLocalFeeData(schoolFeeData);
      setLoading(false);
    }
  }, [schoolFeeData]);

  useEffect(() => {
    if (!selectedStudentId && students.length > 0) {
      setSelectedStudentId(students[0].id);
    }
  }, [students, selectedStudentId]);

  const reloadSchoolFees = useCallback(async () => {
    try {
      const res = await fetchSchoolFeeDataApi();
      setLocalFeeData(res.schoolFees);
    } catch {
      // Keep existing state if fetch fails
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!schoolFeeData) {
      void reloadSchoolFees();
    }
  }, [schoolFeeData, reloadSchoolFees]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4800);
  };

  const orderedClasses = useMemo(() => {
    const base =
      classes.length > 0
        ? [...classes].sort((a, b) => a.order - b.order).map((c) => normalizeClassName(c.name))
        : DEFAULT_CLASS_NAMES.map((n) => normalizeClassName(n));
    const set = new Set<string>(base);
    DEFAULT_CLASS_NAMES.forEach((n) => set.add(normalizeClassName(n)));
    students.forEach((s) => {
      const cn = normalizeClassName(s.className);
      if (cn) set.add(cn);
    });
    classFees.forEach((f) => {
      const cn = normalizeClassName(f.className);
      if (cn) set.add(cn);
    });
    return Array.from(set);
  }, [classes, students, classFees]);

  const classMonthlyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const cf of classFees) {
      map.set(normalizeClassName(cf.className), Number(cf.monthlyFee) || 0);
    }
    return map;
  }, [classFees]);

  const activeMonthlyBill = useMemo(
    () =>
      openBillModal?.kind === 'monthly'
        ? localFeeData.monthlyBills.find((b) => b.id === openBillModal.billId) || null
        : null,
    [openBillModal, localFeeData.monthlyBills]
  );

  const activeExternalBill = useMemo(
    () =>
      openBillModal?.kind === 'external'
        ? localFeeData.externalBills.find((b) => b.id === openBillModal.billId) || null
        : null,
    [openBillModal, localFeeData.externalBills]
  );

  const activeBillPayments = useMemo(() => {
    if (!openBillModal) return [];
    return localFeeData.payments.filter(
      (p) => p.billKind === openBillModal.kind && p.billId === openBillModal.billId
    );
  }, [openBillModal, localFeeData.payments]);

  // Handlers
  const handleGenerateBills = async (payload: Parameters<typeof generateSchoolFeeBillsApi>[0]) => {
    try {
      const res = await generateSchoolFeeBillsApi(payload);
      setLocalFeeData(res.schoolFees);
      await onRefreshData();
      showToast(
        'success',
        `Generated ${res.createdCount} bill(s)${res.skippedCount > 0 ? ` (${res.skippedCount} skipped as already billed or ₹0)` : ''}.`
      );
      return { createdCount: res.createdCount, skippedCount: res.skippedCount };
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to generate fee bills.');
      throw err;
    }
  };

  const handleDeleteMonthlyBill = async (id: string) => {
    try {
      const res = await deleteSchoolMonthlyBillApi(id);
      setLocalFeeData(res.schoolFees);
      await onRefreshData();
      showToast('success', 'Unpaid monthly bill removed.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to delete bill.');
    }
  };

  const handleCreateExternalFee = async (payload: Parameters<typeof createSchoolExternalFeeApi>[0]) => {
    try {
      const res = await createSchoolExternalFeeApi(payload);
      setLocalFeeData(res.schoolFees);
      await onRefreshData();
      showToast('success', `External fee bill ${res.bill.billNo} created.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to create external fee.');
      throw err;
    }
  };

  const handleUpdateExternalFee = async (
    id: string,
    payload: Parameters<typeof updateSchoolExternalFeeApi>[1]
  ) => {
    try {
      const res = await updateSchoolExternalFeeApi(id, payload);
      setLocalFeeData(res.schoolFees);
      await onRefreshData();
      showToast('success', `External fee bill ${res.bill.billNo} updated.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update external fee.');
      throw err;
    }
  };

  const handleDeleteExternalFee = async (id: string) => {
    try {
      const res = await deleteSchoolExternalFeeApi(id);
      setLocalFeeData(res.schoolFees);
      await onRefreshData();
      showToast('success', 'Unpaid external fee bill removed.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to delete external fee.');
    }
  };

  const handleRecordPayment = async (payload: Parameters<typeof recordSchoolFeePaymentV2Api>[0]) => {
    try {
      const res = await recordSchoolFeePaymentV2Api(payload);
      setLocalFeeData(res.schoolFees);
      await onRefreshData();
      showToast('success', `Payment confirmed! Receipt ${res.payment.receiptNo} generated.`);
      return res.payment;
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to record payment.');
      throw err;
    }
  };

  const handleVoidPayment = async (paymentId: string, reason: string) => {
    try {
      const res = await voidSchoolFeePaymentApi(paymentId, reason);
      setLocalFeeData(res.schoolFees);
      await onRefreshData();
      showToast('success', `Receipt ${res.payment.receiptNo} voided and bill balance updated.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to void payment.');
      throw err;
    }
  };

  const handleSaveClassFees = async (
    items: Array<{ className: string; monthlyFee: number; annualFee: number; totalFee: number; notes?: string }>
  ) => {
    try {
      await saveClassFeesApi(items);
      await onRefreshData();
      showToast('success', 'Class-wise monthly fee structure saved.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to save class fees.');
      throw err;
    }
  };

  const handleSaveSchoolFeeSettings = async (
    payload: Parameters<typeof saveSchoolFeeSettingsApi>[0]
  ) => {
    try {
      const res = await saveSchoolFeeSettingsApi(payload);
      setLocalFeeData(res.schoolFees);
      await onRefreshData();
      showToast('success', 'Billing & receipt settings saved.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to save fee settings.');
      throw err;
    }
  };

  const handleSaveStudentMonthlyFee = async (
    studentId: string,
    monthlyFee: number | null | undefined,
    reminder?: { enabled?: boolean; dayOfMonth?: number | null }
  ) => {
    try {
      const res = await saveStudentMonthlyFeeOverrideApi(studentId, monthlyFee, reminder);
      setLocalFeeData(res.schoolFees);
      await onRefreshData();
      if (reminder && monthlyFee === undefined) {
        showToast(
          'success',
          `Monthly parent reminder ${reminder.enabled === false ? 'turned OFF' : 'saved'}.`
        );
      } else {
        showToast(
          'success',
          monthlyFee === null
            ? 'Student monthly fee reset to class default.'
            : `Student individual monthly fee set to ₹${monthlyFee}.`
        );
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to update student monthly fee.');
      throw err;
    }
  };

  return (
    <section id="school-fees-portal" className="space-y-4">
      {/* Inline Toast */}
      {toast && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs sm:text-sm font-bold flex items-center justify-between gap-3 print:hidden ${
            toast.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
              : 'bg-rose-50 text-rose-900 border border-rose-200'
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Mobile / Tablet Horizontal Sub-Nav */}
      {!hideSidebar && (
        <div className="xl:hidden flex items-center gap-1.5 overflow-x-auto pb-1.5 print:hidden">
          {FEE_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-colors shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#0b245b] text-white shadow-2xs'
                    : 'bg-white border border-slate-200 text-slate-600 hover:text-[#0b245b]'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#e5a91f]' : 'text-slate-400'}`} />
                {item.shortLabel}
              </button>
            );
          })}
        </div>
      )}

      {/* Main Split Layout: Clean Dark-Navy Fee Sidebar (Desktop) + Workspace */}
      <div className={hideSidebar ? 'block' : 'grid grid-cols-1 xl:grid-cols-[235px_1fr] gap-5 items-start'}>
        {!hideSidebar && (
          <aside className="hidden xl:block rounded-2xl bg-[#102042] text-slate-200 p-3 sticky top-4 shadow-sm print:hidden">
            <div className="px-3 py-2.5 border-b border-white/10 mb-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-[#e5a91f] text-[#0b245b] flex items-center justify-center shrink-0">
                  <IndianRupee className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-black text-white truncate">Fee Management</div>
                  <div className="text-[10px] text-slate-400 truncate">
                    Session {localFeeData.settings.defaultSession}
                  </div>
                </div>
              </div>
            </div>

            <div className="px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              Fee Management
            </div>
            <nav className="space-y-1 mt-1">
              {FEE_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-xs transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-600 text-white font-extrabold shadow-xs'
                        : 'text-slate-200/90 hover:bg-white/10 hover:text-white font-semibold'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        )}

        {/* Active Fee View Content */}
        <div className="min-w-0">
          {loading ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm font-semibold text-slate-500">
              Loading Fee Management workspace...
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <FeeDashboardView
                  students={students}
                  schoolFees={localFeeData}
                  orderedClasses={orderedClasses}
                  schoolName={settings.schoolName}
                  onDataUpdated={async () => {
                    await reloadSchoolFees();
                    await onRefreshData();
                  }}
                  onGoToTab={(tab) => setActiveTab(tab as SchoolFeeNavTab)}
                  onOpenClassFeeSettings={(cls) => {
                    setSettingsClassFilter(cls);
                    setActiveTab('fee-settings');
                  }}
                  onOpenStudentLedger={(sid) => {
                    setSelectedStudentId(sid);
                    setActiveTab('student-ledger');
                  }}
                  onOpenReceipt={(p) => setOpenReceipt(p)}
                />
              )}

              {activeTab === 'khatabook' && (
                <KhatabookView
                  mode="school-portal"
                  students={students}
                  orderedClasses={orderedClasses}
                  classFees={classFees}
                  studentFees={studentFees}
                  schoolFees={localFeeData}
                  schoolName={settings.schoolName}
                  session={localFeeData.settings.defaultSession || settings.defaultSession || '2026-27'}
                  onDataUpdated={async () => {
                    await reloadSchoolFees();
                    await onRefreshData();
                  }}
                  onToast={(t, m) => showToast(t, m)}
                  onOpenSchoolReceipt={(p) => setOpenReceipt(p)}
                />
              )}

              {activeTab === 'generate-bills' && (
                <GenerateFeeBillsView
                  students={students}
                  schoolFees={localFeeData}
                  orderedClasses={orderedClasses}
                  classMonthlyMap={classMonthlyMap}
                  initialStudentId={genStudentId}
                  onGenerateBills={handleGenerateBills}
                />
              )}

              {activeTab === 'student-ledger' && (
                <StudentFeeLedgerView
                  students={students}
                  schoolFees={localFeeData}
                  classMonthlyMap={classMonthlyMap}
                  selectedStudentId={selectedStudentId}
                  onSelectStudentId={setSelectedStudentId}
                  onOpenGenerateBillForStudent={(sid) => {
                    setGenStudentId(sid);
                    setActiveTab('generate-bills');
                  }}
                  onOpenPayBill={(kind, billId) => {
                    setPreselectedPayBill({ kind, billId });
                    setActiveTab('record-payments');
                  }}
                  onOpenCombinedBill={(sid) => {
                    setSelectedStudentId(sid);
                    setActiveTab('combined-bill');
                  }}
                  onOpenNewExternalFee={(sid) => {
                    setNewExternalStudentId(sid);
                    setActiveTab('external-fees');
                  }}
                  onOpenBillDetail={(kind, billId) => setOpenBillModal({ kind, billId })}
                  onOpenReceipt={(p) => setOpenReceipt(p)}
                  onSaveStudentMonthlyFee={handleSaveStudentMonthlyFee}
                  onVoidPayment={(p) => {
                    setActiveTab('payment-history');
                    showToast('success', `Locate ${p.receiptNo} in Payment History to void it safely.`);
                  }}
                />
              )}

              {activeTab === 'all-bills' && (
                <AllFeeBillsView
                  schoolFees={localFeeData}
                  orderedClasses={orderedClasses}
                  onOpenBillDetail={(kind, billId) => setOpenBillModal({ kind, billId })}
                  onOpenPayBill={(kind, billId) => {
                    setPreselectedPayBill({ kind, billId });
                    setActiveTab('record-payments');
                  }}
                  onOpenStudentLedger={(sid) => {
                    setSelectedStudentId(sid);
                    setActiveTab('student-ledger');
                  }}
                  onDeleteBill={handleDeleteMonthlyBill}
                />
              )}

              {activeTab === 'record-payments' && (
                <RecordPaymentsView
                  students={students}
                  schoolFees={localFeeData}
                  preselectedBill={preselectedPayBill}
                  onClearPreselected={() => setPreselectedPayBill(null)}
                  onRecordPayment={handleRecordPayment}
                  onOpenReceipt={(p) => setOpenReceipt(p)}
                />
              )}

              {activeTab === 'payment-history' && (
                <PaymentHistoryView
                  schoolFees={localFeeData}
                  orderedClasses={orderedClasses}
                  onOpenReceipt={(p) => setOpenReceipt(p)}
                  onVoidPayment={handleVoidPayment}
                />
              )}

              {activeTab === 'monthly-report' && (
                <MonthlyCollectionReportView
                  schoolFees={localFeeData}
                  orderedClasses={orderedClasses}
                />
              )}

              {activeTab === 'pending-report' && (
                <PendingFeeReportView
                  students={students}
                  schoolFees={localFeeData}
                  orderedClasses={orderedClasses}
                  settings={settings}
                  onOpenStudentLedger={(sid) => {
                    setSelectedStudentId(sid);
                    setActiveTab('student-ledger');
                  }}
                  onOpenCombinedBill={(sid) => {
                    setSelectedStudentId(sid);
                    setActiveTab('combined-bill');
                  }}
                />
              )}

              {activeTab === 'external-fees' && (
                <ExternalFeesView
                  students={students}
                  schoolFees={localFeeData}
                  initialStudentIdForNew={newExternalStudentId}
                  onClearInitialNew={() => setNewExternalStudentId(undefined)}
                  onCreateExternalFee={handleCreateExternalFee}
                  onUpdateExternalFee={handleUpdateExternalFee}
                  onDeleteExternalFee={handleDeleteExternalFee}
                  onOpenPayBill={(kind, billId) => {
                    setPreselectedPayBill({ kind, billId });
                    setActiveTab('record-payments');
                  }}
                  onOpenBillDetail={(kind, billId) => setOpenBillModal({ kind, billId })}
                />
              )}

              {activeTab === 'combined-bill' && (
                <CombinedFeeBillView
                  students={students}
                  schoolFees={localFeeData}
                  settings={settings}
                  orderedClasses={orderedClasses}
                  selectedStudentId={selectedStudentId}
                  onSelectStudentId={setSelectedStudentId}
                  onOpenNewExternalFee={(sid) => {
                    setNewExternalStudentId(sid);
                    setActiveTab('external-fees');
                  }}
                  onOpenGenerateBillForStudent={(sid) => {
                    setGenStudentId(sid);
                    setActiveTab('generate-bills');
                  }}
                />
              )}

              {activeTab === 'fee-settings' && (
                <FeeSettingsView
                  students={students}
                  orderedClasses={orderedClasses}
                  classFees={classFees}
                  schoolFees={localFeeData}
                  settings={settings}
                  selectedClassFilter={settingsClassFilter}
                  onSelectClassFilter={setSettingsClassFilter}
                  onOpenCombinedBill={(sid) => {
                    setSelectedStudentId(sid);
                    setActiveTab('combined-bill');
                  }}
                  onOpenStudentLedger={(sid) => {
                    setSelectedStudentId(sid);
                    setActiveTab('student-ledger');
                  }}
                  onOpenGenerateBillForStudent={(sid) => {
                    setGenStudentId(sid);
                    setActiveTab('generate-bills');
                  }}
                  onCreateExternalFee={handleCreateExternalFee}
                  onSaveClassFees={handleSaveClassFees}
                  onSaveSchoolFeeSettings={handleSaveSchoolFeeSettings}
                  onSaveStudentMonthlyFee={handleSaveStudentMonthlyFee}
                />
              )}

              {activeTab === 'auto-sms' && (
                <AutoMonthlySmsPanel
                  defaultScope="School"
                  schoolName={settings.schoolName}
                  onAfterAction={async () => {
                    await reloadSchoolFees();
                    await onRefreshData();
                  }}
                />
              )}
            </>
          )}
        </div>
      </div>

      {/* Bill Detail Modal */}
      {openBillModal && (
        <SchoolBillDetailModal
          settings={settings}
          kind={openBillModal.kind}
          monthlyBill={activeMonthlyBill}
          externalBill={activeExternalBill}
          payments={activeBillPayments}
          onClose={() => setOpenBillModal(null)}
          onPayNow={() => {
            const target = openBillModal;
            setOpenBillModal(null);
            setPreselectedPayBill(target);
            setActiveTab('record-payments');
          }}
          onOpenReceipt={(p) => {
            setOpenBillModal(null);
            setOpenReceipt(p);
          }}
        />
      )}

      {/* Official Receipt Modal */}
      <SchoolPaymentReceiptModal
        settings={settings}
        payment={openReceipt}
        onClose={() => setOpenReceipt(null)}
      />
    </section>
  );
};
