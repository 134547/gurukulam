import React, { useMemo } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  IndianRupee,
  RefreshCw,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  CircleDollarSign,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { HostelModuleData } from '../../types/erp';
import { todayIsoDate } from '../../types/school';
import {
  addDaysIso,
  DEFAULT_HOSTEL_FEE_SETTINGS,
  roundMoney,
  type StudentHostelSummary,
} from '../../types/hostelFee';
import { fmtInr } from './hostelUiUtils';

interface HostelDashboardTabProps {
  hostel: HostelModuleData;
  summaries: StudentHostelSummary[];
  syncingBilling: boolean;
  onRunBillingSync: () => Promise<void>;
  onNavigateSection: (section: string) => void;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function monthKeyToLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return `${MONTH_NAMES[m - 1] || m} ${String(y).slice(-2)}`;
}

export const HostelDashboardTab: React.FC<HostelDashboardTabProps> = ({
  hostel,
  summaries,
  syncingBilling,
  onRunBillingSync,
  onNavigateSection,
}) => {
  const today = todayIsoDate();
  const feeSettings = hostel.feeSettings || DEFAULT_HOSTEL_FEE_SETTINGS;
  const currency = feeSettings.currencySymbol || '₹';

  const metrics = useMemo(() => {
    const activeAllocs = hostel.allocations.filter((a) => a.status === 'Active');
    const uniqueAllStudents = new Set(hostel.allocations.map((a) => a.studentId));
    const uniqueActiveStudents = new Set(activeAllocs.map((a) => a.studentId));

    const thirtyDaysAgo = addDaysIso(today, -30);
    const newlyAdmitted = activeAllocs.filter((a) => a.admittedOn >= thirtyDaysAgo).length;

    const totalMonthlyFee = roundMoney(
      activeAllocs.reduce((sum, a) => sum + (Number(a.monthlyHostelFee) || 0), 0)
    );

    const installments = hostel.installments || [];
    const totalGenerated = roundMoney(installments.reduce((s, i) => s + i.netAmount, 0));
    const totalCollected = roundMoney(installments.reduce((s, i) => s + i.paidAmount, 0));
    const totalOutstanding = roundMoney(installments.reduce((s, i) => s + i.pendingAmount, 0));

    const todayDue = roundMoney(
      installments
        .filter((i) => i.pendingAmount > 0 && i.dueDate === today)
        .reduce((s, i) => s + i.pendingAmount, 0)
    );

    const next7 = addDaysIso(today, Math.max(7, feeSettings.reminderDaysBefore || 7));
    const upcomingFromInst = roundMoney(
      installments
        .filter((i) => i.pendingAmount > 0 && i.dueDate > today && i.dueDate <= next7)
        .reduce((s, i) => s + i.pendingAmount, 0)
    );
    const upcomingFromNextCycle = roundMoney(
      summaries
        .filter(
          (s) =>
            s.activeAllocation &&
            s.nextFeeDate !== '—' &&
            s.nextFeeDate > today &&
            s.nextFeeDate <= next7
        )
        .reduce((sum, s) => sum + s.monthlyFee, 0)
    );
    const upcomingFeeDue = roundMoney(upcomingFromInst + upcomingFromNextCycle);

    const overdueFees = roundMoney(
      installments
        .filter((i) => i.status === 'Overdue' && i.pendingAmount > 0)
        .reduce((s, i) => s + i.pendingAmount, 0)
    );

    const activeSummaries = summaries.filter((s) => Boolean(s.activeAllocation));
    const fullyPaidStudents = activeSummaries.filter(
      (s) => s.installments.length > 0 && s.totalPending <= 0.009
    ).length;
    const partiallyPaidStudents = activeSummaries.filter(
      (s) => s.totalPending > 0 && s.totalPaid > 0
    ).length;
    const unpaidStudents = activeSummaries.filter(
      (s) => s.totalPending > 0 && s.totalPaid <= 0
    ).length;

    return {
      totalHostelStudents: uniqueAllStudents.size,
      activeHostelStudents: uniqueActiveStudents.size,
      newlyAdmitted,
      totalMonthlyFee,
      totalGenerated,
      totalCollected,
      totalOutstanding,
      todayDue,
      upcomingFeeDue,
      overdueFees,
      fullyPaidStudents,
      partiallyPaidStudents,
      unpaidStudents,
    };
  }, [hostel, summaries, today, feeSettings.reminderDaysBefore]);

  // Build 6-month series for charts
  const monthlySeries = useMemo(() => {
    const months: string[] = [];
    const [cy, cm] = today.split('-').map(Number);
    for (let offset = 5; offset >= 0; offset -= 1) {
      const totalM = cy * 12 + (cm - 1) - offset;
      const y = Math.floor(totalM / 12);
      const m = ((totalM % 12) + 12) % 12;
      months.push(`${y}-${String(m + 1).padStart(2, '0')}`);
    }

    const insts = hostel.installments || [];
    const payments = hostel.payments || [];
    const expenses = hostel.expenses || [];
    const allocs = hostel.allocations || [];

    return months.map((ym) => {
      const generated = roundMoney(
        insts.filter((i) => i.billingMonthKey === ym).reduce((s, i) => s + i.netAmount, 0)
      );
      const collected = roundMoney(
        payments.filter((p) => p.paymentDate.startsWith(ym)).reduce((s, p) => s + p.amount, 0)
      );
      const outstanding = roundMoney(
        insts.filter((i) => i.billingMonthKey === ym).reduce((s, i) => s + i.pendingAmount, 0)
      );
      const admissions = allocs.filter((a) => a.admittedOn.startsWith(ym)).length;
      const hostelExpenses = roundMoney(
        expenses.filter((e) => e.date.startsWith(ym)).reduce((s, e) => s + e.amount, 0)
      );
      return {
        month: monthKeyToLabel(ym),
        generated,
        collected,
        outstanding,
        admissions,
        hostelExpenses,
      };
    });
  }, [hostel, today]);

  const paidVsUnpaidData = useMemo(
    () => [
      { name: 'Fully Paid', value: metrics.fullyPaidStudents, color: '#10b981' },
      { name: 'Partially Paid', value: metrics.partiallyPaidStudents, color: '#f59e0b' },
      { name: 'Unpaid / Overdue', value: metrics.unpaidStudents, color: '#ef4444' },
    ],
    [metrics]
  );

  const kpiCards = [
    {
      label: 'Total Hostel Students',
      value: String(metrics.totalHostelStudents),
      sub: 'All hostel records',
      icon: Users,
      tone: 'text-[#0B245B] bg-blue-50',
      onClick: () => onNavigateSection('students'),
    },
    {
      label: 'Active Hostel Students',
      value: String(metrics.activeHostelStudents),
      sub: 'Currently residing',
      icon: UserCheck,
      tone: 'text-emerald-700 bg-emerald-50',
      onClick: () => onNavigateSection('students'),
    },
    {
      label: 'Newly Admitted (30d)',
      value: String(metrics.newlyAdmitted),
      sub: 'Recent admissions',
      icon: UserPlus,
      tone: 'text-indigo-700 bg-indigo-50',
      onClick: () => onNavigateSection('add-student'),
    },
    {
      label: 'Total Monthly Hostel Fee',
      value: fmtInr(metrics.totalMonthlyFee, currency),
      sub: 'Recurring monthly roll',
      icon: IndianRupee,
      tone: 'text-sky-700 bg-sky-50',
      onClick: () => onNavigateSection('installments'),
    },
    {
      label: 'Total Fees Generated',
      value: fmtInr(metrics.totalGenerated, currency),
      sub: 'Auto admission cycles',
      icon: CircleDollarSign,
      tone: 'text-slate-700 bg-slate-100',
      onClick: () => onNavigateSection('installments'),
    },
    {
      label: 'Total Fees Collected',
      value: fmtInr(metrics.totalCollected, currency),
      sub: 'Verified receipts',
      icon: Wallet,
      tone: 'text-emerald-700 bg-emerald-50',
      onClick: () => onNavigateSection('payment-history'),
    },
    {
      label: 'Total Outstanding Fees',
      value: fmtInr(metrics.totalOutstanding, currency),
      sub: 'Running pending dues',
      icon: TrendingUp,
      tone: 'text-rose-700 bg-rose-50',
      onClick: () => onNavigateSection('due-overdue'),
    },
    {
      label: "Today's Fee Due",
      value: fmtInr(metrics.todayDue, currency),
      sub: `Anniversary on ${today}`,
      icon: CalendarClock,
      tone: 'text-amber-700 bg-amber-50',
      onClick: () => onNavigateSection('due-overdue'),
    },
    {
      label: 'Upcoming Fee Due (7d)',
      value: fmtInr(metrics.upcomingFeeDue, currency),
      sub: 'Next 7 days cycles',
      icon: Clock,
      tone: 'text-orange-700 bg-orange-50',
      onClick: () => onNavigateSection('reminders'),
    },
    {
      label: 'Overdue Fees',
      value: fmtInr(metrics.overdueFees, currency),
      sub: `Past ${feeSettings.gracePeriodDays}d grace period`,
      icon: AlertTriangle,
      tone: 'text-red-700 bg-red-50',
      onClick: () => onNavigateSection('due-overdue'),
    },
    {
      label: 'Fully Paid Students',
      value: String(metrics.fullyPaidStudents),
      sub: 'Zero pending balance',
      icon: CheckCircle2,
      tone: 'text-emerald-700 bg-emerald-50',
      onClick: () => onNavigateSection('students'),
    },
    {
      label: 'Partially Paid Students',
      value: String(metrics.partiallyPaidStudents),
      sub: 'Carry-forward balance',
      icon: IndianRupee,
      tone: 'text-amber-700 bg-amber-50',
      onClick: () => onNavigateSection('collect-fee'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Live Auto-Billing Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl bg-gradient-to-r from-[#0B245B] to-[#163A8A] p-4 text-white shadow-sm">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
            Admission-Date Monthly Billing Engine • Active
          </div>
          <h3 className="text-base sm:text-lg font-bold mt-0.5">
            Individual Student Fee Cycles & Automatic Carry-Forward Ledger
          </h3>
          <p className="text-xs text-blue-100 mt-0.5">
            Every student is billed automatically on their own hostel admission anniversary. Unpaid or partial balances carry forward automatically into the next month&apos;s running balance.
          </p>
        </div>
        <button
          type="button"
          onClick={onRunBillingSync}
          disabled={syncingBilling}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-60 shrink-0 shadow"
        >
          <RefreshCw className={`h-4 w-4 ${syncingBilling ? 'animate-spin' : ''}`} />
          {syncingBilling ? 'Syncing Cycles...' : 'Sync Monthly Billing'}
        </button>
      </div>

      {/* 12 Live Database KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className="text-left rounded-2xl bg-white border border-slate-200 p-4 shadow-sm hover:border-[#0B245B]/40 hover:shadow transition"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="text-xs font-semibold text-slate-500 leading-snug">{card.label}</div>
                <div className={`rounded-xl p-2 ${card.tone}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <div className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-2">{card.value}</div>
              <div className="text-[11px] text-slate-500 mt-1">{card.sub}</div>
            </button>
          );
        })}
      </div>

      {/* 5 Interactive Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Monthly Fee Collection Chart */}
        <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm">
          <h4 className="text-sm font-bold text-[#0B245B] mb-3">1. Monthly Fee Collection (₹)</h4>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => fmtInr(Number(v ?? 0), currency)} />
                <Bar dataKey="collected" name="Collected" fill="#10b981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 2. Monthly Outstanding Fee Chart */}
        <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm">
          <h4 className="text-sm font-bold text-[#0B245B] mb-3">2. Monthly Outstanding Fees (₹)</h4>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => fmtInr(Number(v ?? 0), currency)} />
                <Area
                  type="monotone"
                  dataKey="outstanding"
                  name="Outstanding"
                  stroke="#ef4444"
                  fill="#fee2e2"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 3. Paid vs Unpaid Students */}
        <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm">
          <h4 className="text-sm font-bold text-[#0B245B] mb-3">3. Paid vs Partially Paid vs Unpaid Students</h4>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={paidVsUnpaidData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={48}
                  outerRadius={82}
                  paddingAngle={3}
                  label={({ name, value }) => `${name}: ${value}`}
                >
                  {paidVsUnpaidData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 4. Monthly Admission Statistics */}
        <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm">
          <h4 className="text-sm font-bold text-[#0B245B] mb-3">4. Monthly Hostel Admission Statistics</h4>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="admissions" name="New Admissions" fill="#0B245B" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 5. Hostel Financial Overview Chart */}
      <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm">
        <h4 className="text-sm font-bold text-[#0B245B] mb-3">
          5. Hostel Financial Overview (Generated vs Collected vs Expenses)
        </h4>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={monthlySeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip formatter={(v) => fmtInr(Number(v ?? 0), currency)} />
              <Legend />
              <Bar dataKey="generated" name="Fees Generated" fill="#0B245B" radius={[4, 4, 0, 0]} />
              <Bar dataKey="collected" name="Fees Collected" fill="#10b981" radius={[4, 4, 0, 0]} />
              <Bar dataKey="hostelExpenses" name="Hostel Expenses" fill="#f59e0b" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
