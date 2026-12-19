import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  History,
  MessageCircle,
  MessageSquareText,
  Phone,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import type { AutoSmsDispatchLog, AutoSmsDueCandidate } from '../types/erp';
import {
  buildPhoneSmsHref,
  buildWhatsAppUrl,
  fmtDateShortOrDash,
  isMobileSmsCapableDevice,
  normalizePhoneForSms,
} from '../utils/smsUiHelpers';
import {
  fetchAutoSmsOverviewApi,
  runAutoMonthlySmsApi,
  sendManualFeeSmsApi,
  switchSmsProviderToTwilioApi,
  type AutoSmsOverviewResponse,
} from '../services/erpApiClient';

interface AutoMonthlySmsPanelProps {
  defaultScope?: 'all' | 'School' | 'Hostel';
  schoolName?: string;
  onAfterAction?: () => Promise<void> | void;
}

type PanelSubTab = 'due' | 'upcoming' | 'history';

function fmtRupees(val: number): string {
  return `₹${Math.round(Number(val) || 0).toLocaleString('en-IN')}`;
}

function statusPillClasses(status?: string, providerStatus?: string): string {
  const p = (providerStatus || '').toLowerCase();
  if (status === 'Failed' || p === 'failed' || p === 'undelivered' || p === 'canceled') {
    return 'bg-rose-100 text-rose-800 border-rose-200';
  }
  if (status === 'Sent' && p === 'delivered') {
    return 'bg-emerald-100 text-emerald-900 border-emerald-300';
  }
  switch (status) {
    case 'Sent':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    case 'Queued (Gateway Not Configured)':
      return 'bg-amber-100 text-amber-800 border-amber-200';
    case 'Failed':
      return 'bg-rose-100 text-rose-800 border-rose-200';
    case 'Skipped (No Phone)':
      return 'bg-slate-200 text-slate-700 border-slate-300';
    default:
      return 'bg-blue-50 text-[#0b245b] border-blue-200';
  }
}

export const AutoMonthlySmsPanel: React.FC<AutoMonthlySmsPanelProps> = ({
  defaultScope = 'all',
  onAfterAction,
}) => {
  const [overview, setOverview] = useState<AutoSmsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [runningAuto, setRunningAuto] = useState(false);
  const [sendingManual, setSendingManual] = useState(false);
  const [switchingProvider, setSwitchingProvider] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [desktopSmsFallback, setDesktopSmsFallback] = useState<{
    phone: string;
    message: string;
    copied: boolean;
  } | null>(null);

  const [scopeFilter, setScopeFilter] = useState<'all' | 'School' | 'Hostel'>(defaultScope);
  const [subTab, setSubTab] = useState<PanelSubTab>('due');
  const [search, setSearch] = useState('');

  // Modal state for reviewing/editing manual SMS before sending
  const [composeTarget, setComposeTarget] = useState<AutoSmsDueCandidate | null>(null);
  const [composePhone, setComposePhone] = useState('');
  const [composePhoneError, setComposePhoneError] = useState<string | null>(null);
  const [composeMessage, setComposeMessage] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAutoSmsOverviewApi();
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load 1-Month Fee SMS status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleOpenPhoneSmsApp = (rawPhone: string, message: string) => {
    setError(null);
    setWarning(null);
    setNotice(null);
    const parsed = normalizePhoneForSms(rawPhone);
    if (!parsed.valid) {
      const msg =
        parsed.error || 'Enter a valid international phone number (e.g. +919876543210) first.';
      if (composeTarget) {
        setComposePhoneError(msg);
      } else {
        setError(msg);
      }
      return;
    }
    if (composeTarget) {
      setComposePhoneError(null);
    }

    if (!isMobileSmsCapableDevice()) {
      setDesktopSmsFallback({
        phone: parsed.e164,
        message: message.trim(),
        copied: false,
      });
      setWarning(
        `Desktop browser cannot open the phone SMS app directly for ${parsed.e164}. Open this page on a mobile phone, copy the message below, or use "Send via Gateway / Queue".`
      );
      return;
    }

    const href = buildPhoneSmsHref(parsed.e164, message);
    if (!href) {
      setError('Unable to build SMS link for this phone number.');
      return;
    }
    setDesktopSmsFallback(null);
    setNotice(`Opening default phone SMS app for ${parsed.e164}...`);
    const link = document.createElement('a');
    link.href = href;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopyFallbackText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setDesktopSmsFallback((prev) => (prev ? { ...prev, copied: true } : prev));
    } catch {
      setWarning('Copy blocked by browser permissions. Please select and copy the message text manually.');
    }
  };

  const handleSwitchToTwilio = async () => {
    setSwitchingProvider(true);
    setError(null);
    setWarning(null);
    setNotice(null);
    try {
      const res = await switchSmsProviderToTwilioApi();
      setOverview(res.overview);
      setNotice('SMS Provider switched to Twilio and enabled! You can now send live SMS.');
      if (onAfterAction) await onAfterAction();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to switch SMS provider to Twilio.');
    } finally {
      setSwitchingProvider(false);
    }
  };

  const handleRunAutoNow = async () => {
    setRunningAuto(true);
    setError(null);
    setWarning(null);
    setNotice(null);
    try {
      const res = await runAutoMonthlySmsApi();
      setOverview(res.overview);
      if (res.processedCount === 0) {
        setNotice(
          'Checked all active students and the SMS queue — no pending messages were left to process.'
        );
      } else {
        const parts: string[] = [];
        if (res.sentCount > 0) parts.push(`${res.sentCount} Accepted by Gateway`);
        if (res.queuedCount > 0) parts.push(`${res.queuedCount} Queued (Gateway Off / Key Pending)`);
        if (res.failedCount > 0) parts.push(`${res.failedCount} Failed`);
        if (res.skippedCount > 0) parts.push(`${res.skippedCount} Skipped (No Phone)`);
        const summaryText = `Processed ${res.processedCount} SMS message(s): ${parts.join(', ')}.`;
        if (res.failedCount > 0 && res.sentCount === 0) {
          setError(`${summaryText} Open SMS History to inspect exact error messages.`);
        } else if (res.failedCount > 0 || res.queuedCount > 0 || res.skippedCount > 0) {
          setWarning(`${summaryText} Open SMS History to review details.`);
        } else if (res.overview.gatewayStatus.msg91DltMissing) {
          setWarning(
            `${summaryText} Warning: MSG91 DLT setup is incomplete, so Indian carriers may drop the SMS. Switch SMS Provider to Twilio in Settings.`
          );
        } else {
          setNotice(summaryText);
        }
      }
      if (onAfterAction) await onAfterAction();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run automatic 1-month SMS check.');
    } finally {
      setRunningAuto(false);
    }
  };

  const openCompose = (candidate: AutoSmsDueCandidate) => {
    setComposeTarget(candidate);
    setComposePhone(candidate.phone || '');
    setComposePhoneError(null);
    setComposeMessage(candidate.messagePreview || '');
  };

  const handleConfirmManualSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!composeTarget) return;

    const parsed = normalizePhoneForSms(composePhone);
    if (!parsed.valid) {
      setComposePhoneError(
        parsed.error || 'Enter a valid international phone number (e.g. +919876543210).'
      );
      return;
    }
    if (!composeMessage.trim()) {
      setError('SMS message cannot be empty.');
      return;
    }

    setComposePhoneError(null);
    setSendingManual(true);
    setError(null);
    setWarning(null);
    setNotice(null);
    try {
      const res = await sendManualFeeSmsApi({
        studentId: composeTarget.studentId,
        scope: composeTarget.scope,
        phoneOverride: parsed.e164,
        message: composeMessage.trim(),
        admissionDate: composeTarget.admissionDate,
        cycleIndex: composeTarget.cycleIndex,
        cycleCompletionDate: composeTarget.cycleCompletionDate,
        dueAmount: composeTarget.dueAmount,
      });
      setOverview(res.overview);
      setComposeTarget(null);
      setDesktopSmsFallback(null);

      const statusText = res.log.providerStatus
        ? `${res.log.deliveryStatus} (${res.log.providerStatus})`
        : res.log.deliveryStatus;
      const msg = `SMS for ${res.log.studentName} (${res.log.phone || parsed.e164}): ${statusText}${
        res.log.errorDetail ? ` — ${res.log.errorDetail}` : ''
      }`;

      if (res.log.deliveryStatus === 'Failed') {
        setError(msg);
      } else if (
        res.log.deliveryStatus === 'Queued (Gateway Not Configured)' ||
        res.log.deliveryStatus === 'Skipped (No Phone)' ||
        Boolean(res.log.errorDetail)
      ) {
        setWarning(msg);
      } else {
        setNotice(
          res.log.provider === 'Twilio'
            ? `${msg}. Live delivery status will update automatically via webhook.`
            : msg
        );
      }

      if (onAfterAction) await onAfterAction();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send SMS.');
    } finally {
      setSendingManual(false);
    }
  };

  const filteredDue = useMemo(() => {
    const list = overview?.candidatesDue || [];
    const q = search.trim().toLowerCase();
    return list.filter((c) => {
      if (scopeFilter !== 'all' && c.scope !== scopeFilter) return false;
      if (!q) return true;
      return (
        c.studentName.toLowerCase().includes(q) ||
        c.className.toLowerCase().includes(q) ||
        c.fatherName.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
      );
    });
  }, [overview, scopeFilter, search]);

  const filteredUpcoming = useMemo(() => {
    const list = overview?.upcomingCandidates || [];
    const q = search.trim().toLowerCase();
    return list.filter((c) => {
      if (scopeFilter !== 'all' && c.scope !== scopeFilter) return false;
      if (!q) return true;
      return (
        c.studentName.toLowerCase().includes(q) ||
        c.className.toLowerCase().includes(q) ||
        c.fatherName.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
      );
    });
  }, [overview, scopeFilter, search]);

  const filteredLogs = useMemo(() => {
    const list = overview?.logs || [];
    const q = search.trim().toLowerCase();
    return list.filter((l: AutoSmsDispatchLog) => {
      if (scopeFilter !== 'all' && l.scope !== scopeFilter) return false;
      if (!q) return true;
      return (
        l.studentName.toLowerCase().includes(q) ||
        l.className.toLowerCase().includes(q) ||
        l.phone.toLowerCase().includes(q) ||
        l.message.toLowerCase().includes(q)
      );
    });
  }, [overview, scopeFilter, search]);

  const counts = useMemo(() => {
    const dueList = (overview?.candidatesDue || []).filter(
      (c) => scopeFilter === 'all' || c.scope === scopeFilter
    );
    const upList = (overview?.upcomingCandidates || []).filter(
      (c) => scopeFilter === 'all' || c.scope === scopeFilter
    );
    const logList = (overview?.logs || []).filter(
      (l) => scopeFilter === 'all' || l.scope === scopeFilter
    );
    return {
      dueCount: dueList.length,
      upcomingCount: upList.length,
      sentCount: logList.filter((l) => l.deliveryStatus === 'Sent').length,
      deliveredCount: logList.filter(
        (l) => l.deliveryStatus === 'Sent' && (l.providerStatus || '').toLowerCase() === 'delivered'
      ).length,
      failedCount: logList.filter((l) => l.deliveryStatus === 'Failed').length,
      queuedCount: logList.filter((l) => l.deliveryStatus === 'Queued (Gateway Not Configured)').length,
    };
  }, [overview, scopeFilter]);

  const gw = overview?.gatewayStatus;
  const isLiveGateway = Boolean(gw?.smsEnabled && gw?.gatewayConfigured);

  return (
    <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-5 space-y-4">
      {/* Header & Primary Action */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0b245b] text-[#e5a91f] flex items-center justify-center shrink-0">
            <MessageSquareText className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-extrabold text-[#0b245b]">
                Automatic 1-Month Admission Fee SMS System
              </h3>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                  isLiveGateway
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {isLiveGateway ? (
                  <>
                    <CheckCircle2 className="w-3 h-3" />
                    Live SMS ({gw?.provider})
                  </>
                ) : (
                  <>
                    <Clock className="w-3 h-3" />
                    Outbox Mode ({gw?.provider || 'Fast2SMS'})
                  </>
                )}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Admission date se exact 1 month pura hone par student/parent ke phone number par automatic fee reminder SMS bheja ya queue kiya jata hai (IST: {overview?.asOfIso || 'Today'}).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading || runningAuto}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void handleRunAutoNow()}
            disabled={runningAuto || loading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b245b] px-4 py-2 text-xs font-bold text-white hover:bg-[#081b45] disabled:opacity-50 cursor-pointer shadow-xs"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#e5a91f]" />
            {runningAuto ? 'Checking & Sending...' : 'Check 1-Month Due & Send Auto SMS'}
          </button>
        </div>
      </div>

      {/* Gateway Setup Advisory */}
      {gw && (!gw.smsEnabled || !gw.gatewayConfigured || gw.msg91DltMissing) && (
        <div className="rounded-xl bg-amber-50/90 border border-amber-200 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-amber-950">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-bold">
                {!gw.smsEnabled
                  ? 'SMS Gateway is currently OFF in Settings -> Notification Settings.'
                  : gw.msg91DltMissing
                    ? `MSG91 DLT Setup Incomplete${gw.twilioConfigured ? ' — Twilio is ready on server!' : ''}`
                    : `Server SMS Gateway key missing for ${gw.provider}.`}
              </div>
              <p className="text-amber-900/90">
                {!gw.smsEnabled
                  ? 'Auto scheduler abhi eligible students ka reminder Outbox me queue karega. Live carrier SMS bhejne ke liye Settings -> Notification Settings me "SMS Gateway" ON karein'
                  : gw.missingEnvHint}{' '}
                {!gw.msg91DltMissing &&
                  'Tab tak har student ke liye direct Phone SMS & WhatsApp Send button niche available hai.'}
              </p>
            </div>
          </div>
          {gw.msg91DltMissing && gw.twilioConfigured && (
            <button
              type="button"
              onClick={() => void handleSwitchToTwilio()}
              disabled={switchingProvider}
              className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0b245b] px-4 py-2 text-xs font-bold text-white hover:bg-[#081b45] disabled:opacity-50 cursor-pointer shadow-xs"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-[#e5a91f]" />
              {switchingProvider ? 'Switching...' : 'Switch to Twilio Now'}
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 flex items-start justify-between gap-2 text-xs font-semibold text-rose-800">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="p-1 rounded hover:bg-rose-100 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {warning && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-2 text-xs font-semibold text-amber-950">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>{warning}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setWarning(null);
                setDesktopSmsFallback(null);
              }}
              className="p-1 rounded hover:bg-amber-100 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {desktopSmsFallback && (
            <div className="rounded-lg bg-white/90 border border-amber-200 p-2.5 space-y-1.5 font-normal">
              <div className="text-[11px] font-bold text-slate-700">
                Number: <span className="font-mono-num">{desktopSmsFallback.phone}</span>
              </div>
              <div className="text-[11px] text-slate-700 break-words">
                {desktopSmsFallback.message}
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyFallbackText(
                      `${desktopSmsFallback.phone}\n${desktopSmsFallback.message}`
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0b245b] text-white px-2.5 py-1 text-[11px] font-bold hover:bg-[#081b45] cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  {desktopSmsFallback.copied ? 'Copied!' : 'Copy Number & Message'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyFallbackText(desktopSmsFallback.message)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white text-slate-700 px-2.5 py-1 text-[11px] font-bold hover:bg-slate-50 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  Copy Message Only
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {notice && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 flex items-center justify-between gap-2 text-xs font-semibold text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="p-1 rounded hover:bg-emerald-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
          <div className="text-[11px] font-bold text-slate-500 uppercase">1-Month Completed</div>
          <div className="text-xl font-black text-[#0b245b] mt-0.5">{counts.dueCount}</div>
          <div className="text-[11px] text-slate-500">Current & 7-day cycle window</div>
        </div>
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
          <div className="text-[11px] font-bold text-slate-500 uppercase">Upcoming (Next 7d)</div>
          <div className="text-xl font-black text-indigo-700 mt-0.5">{counts.upcomingCount}</div>
          <div className="text-[11px] text-slate-500">Month completing soon</div>
        </div>
        <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3">
          <div className="text-[11px] font-bold text-emerald-700 uppercase">Accepted by Gateway</div>
          <div className="text-xl font-black text-emerald-800 mt-0.5">{counts.sentCount}</div>
          <div className="text-[11px] text-emerald-700">
            {counts.deliveredCount > 0
              ? `${counts.deliveredCount} confirmed delivered`
              : counts.failedCount > 0
                ? `${counts.failedCount} failed (check history)`
                : 'Check status in SMS History'}
          </div>
        </div>
        <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3 flex flex-col justify-between">
          <div>
            <div className="text-[11px] font-bold text-amber-800 uppercase">Queued (Outbox)</div>
            <div className="text-xl font-black text-amber-900 mt-0.5">{counts.queuedCount}</div>
          </div>
          {counts.queuedCount > 0 && isLiveGateway ? (
            <button
              type="button"
              onClick={() => void handleRunAutoNow()}
              disabled={runningAuto || loading}
              className="mt-1 inline-flex items-center justify-center gap-1 rounded-lg bg-amber-700 text-white px-2 py-1 text-[10px] font-bold hover:bg-amber-800 disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3 h-3" />
              {runningAuto ? 'Processing...' : 'Process Queue Now'}
            </button>
          ) : (
            <div className="text-[11px] text-amber-800">Ready for gateway or manual SMS</div>
          )}
        </div>
      </div>

      {/* Filters + Sub-Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('due')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
              subTab === 'due'
                ? 'bg-[#0b245b] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            1-Month Completed ({filteredDue.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('upcoming')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
              subTab === 'upcoming'
                ? 'bg-[#0b245b] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Upcoming 7 Days ({filteredUpcoming.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
              subTab === 'history'
                ? 'bg-[#0b245b] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            SMS History ({filteredLogs.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value as 'all' | 'School' | 'Hostel')}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700"
          >
            <option value="all">Both (School & Hostel)</option>
            <option value="School">School Fee Only</option>
            <option value="Hostel">Hostel Fee Only</option>
          </select>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student, class, phone..."
              className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 text-xs w-52 focus:outline-none focus:border-[#0b245b]"
            />
          </div>
        </div>
      </div>

      {/* Content Area */}
      {loading && !overview ? (
        <div className="py-10 text-center text-xs text-slate-500">Loading 1-month fee SMS tracker...</div>
      ) : subTab === 'due' ? (
        filteredDue.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-10 px-4 text-center text-xs text-slate-500">
            No students found in the current 7-day 1-month completion window for this filter. Make sure each student has an accurate <strong>Admission Date</strong> in Students Directory or Hostel Allocation.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                  <th className="py-2.5 px-3">Student & Parent</th>
                  <th className="py-2.5 px-3">Scope / Class</th>
                  <th className="py-2.5 px-3">Admission Date</th>
                  <th className="py-2.5 px-3">Month Completed</th>
                  <th className="py-2.5 px-3">Phone</th>
                  <th className="py-2.5 px-3">Due Amount</th>
                  <th className="py-2.5 px-3">SMS Status</th>
                  <th className="py-2.5 px-3 text-right">Send / Fallback</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDue.map((c) => {
                  const waUrl = buildWhatsAppUrl(c.phone, c.messagePreview);
                  return (
                    <tr key={c.uniqueKey} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900">{c.studentName}</div>
                        <div className="text-[11px] text-slate-500">C/O {c.fatherName || 'Parent'}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            c.scope === 'Hostel'
                              ? 'bg-purple-100 text-purple-800'
                              : 'bg-sky-100 text-sky-800'
                          }`}
                        >
                          {c.scope}
                        </span>
                        <div className="text-[11px] font-semibold text-slate-700 mt-0.5">
                          {c.className}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono-num text-slate-700">
                        {fmtDateShortOrDash(c.admissionDate)}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-[#0b245b]">Month #{c.cycleIndex}</div>
                        <div className="text-[11px] text-slate-500">
                          {fmtDateShortOrDash(c.cycleCompletionDate)} (
                          {c.daysUntilOrSince === 0 ? 'Today' : `${c.daysUntilOrSince}d ago`})
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono-num">
                        {c.phone ? (
                          <span className="font-semibold text-slate-800">{c.phone}</span>
                        ) : (
                          <span className="text-rose-600 font-bold">Missing</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-extrabold text-slate-900">{fmtRupees(c.dueAmount)}</div>
                        {c.isPaidOrSettled && (
                          <span className="text-[10px] font-bold text-emerald-700">Paid / Settled</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        {c.alreadyDispatchedStatus ? (
                          <div>
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusPillClasses(
                                c.alreadyDispatchedStatus
                              )}`}
                            >
                              {c.alreadyDispatchedStatus}
                            </span>
                            {c.alreadyDispatchedAt && (
                              <div className="text-[10px] text-slate-400 mt-0.5">
                                {c.alreadyDispatchedAt}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              c.eligibleForAutoSms
                                ? 'bg-blue-50 text-[#0b245b] border-blue-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {c.eligibleForAutoSms ? 'Eligible / Pending Auto' : 'Not Queued'}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openCompose(c)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#0b245b] text-white px-2.5 py-1 text-[11px] font-bold hover:bg-[#081b45] cursor-pointer"
                            title="Review & Send SMS"
                          >
                            <Send className="w-3 h-3" />
                            Send SMS
                          </button>
                          {c.phone && (
                            <button
                              type="button"
                              onClick={() => handleOpenPhoneSmsApp(c.phone, c.messagePreview)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white text-slate-700 px-2 py-1 text-[11px] font-semibold hover:bg-slate-50 cursor-pointer"
                              title="Open Phone SMS App"
                            >
                              <Phone className="w-3 h-3" />
                            </button>
                          )}
                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-2 py-1 text-[11px] font-semibold hover:bg-emerald-700"
                              title="Open in WhatsApp"
                            >
                              <MessageCircle className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : subTab === 'upcoming' ? (
        filteredUpcoming.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-10 px-4 text-center text-xs text-slate-500">
            No students have a 1-month admission anniversary coming up in the next 7 days.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                  <th className="py-2.5 px-3">Student & Parent</th>
                  <th className="py-2.5 px-3">Scope / Class</th>
                  <th className="py-2.5 px-3">Admission Date</th>
                  <th className="py-2.5 px-3">Next Month Due</th>
                  <th className="py-2.5 px-3">Phone</th>
                  <th className="py-2.5 px-3">Expected Fee</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUpcoming.map((c) => (
                  <tr key={c.uniqueKey} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-slate-900">{c.studentName}</div>
                      <div className="text-[11px] text-slate-500">C/O {c.fatherName || 'Parent'}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          c.scope === 'Hostel'
                            ? 'bg-purple-100 text-purple-800'
                            : 'bg-sky-100 text-sky-800'
                        }`}
                      >
                        {c.scope}
                      </span>
                      <div className="text-[11px] font-semibold text-slate-700 mt-0.5">{c.className}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-700">
                      {fmtDateShortOrDash(c.admissionDate)}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-indigo-700">Month #{c.cycleIndex}</div>
                      <div className="text-[11px] text-slate-500">
                        {fmtDateShortOrDash(c.cycleCompletionDate)} (in {Math.abs(c.daysUntilOrSince)}d)
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono-num">
                      {c.phone || <span className="text-rose-600 font-bold">Missing</span>}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-slate-900">{fmtRupees(c.dueAmount)}</td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => openCompose(c)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Send className="w-3 h-3" />
                        Send Early
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : filteredLogs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 py-10 px-4 text-center text-xs text-slate-500">
          No SMS dispatch history recorded yet.
        </div>
      ) : (
        <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
          {filteredLogs.slice(0, 80).map((log) => (
            <div key={log.id} className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-900">{log.studentName}</span>
                  <span className="text-[11px] text-slate-500">
                    {log.className} • {log.scope} Fee • Month #{log.cycleIndex} ({fmtRupees(log.dueAmount)})
                  </span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusPillClasses(
                    log.deliveryStatus,
                    log.providerStatus
                  )}`}
                >
                  {log.providerStatus
                    ? `${log.deliveryStatus} (${log.providerStatus})`
                    : log.deliveryStatus}
                </span>
              </div>
              <p className="text-slate-700">{log.message}</p>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>
                  Phone: {log.phone || 'None'} • Provider: {log.provider} • Trigger: {log.triggerType} ({log.triggeredBy})
                  {log.providerErrorCode ? ` • Error Code: ${log.providerErrorCode}` : ''}
                </span>
                <span className="inline-flex items-center gap-1">
                  <CalendarClock className="w-3 h-3" />
                  {log.sentAt}
                </span>
              </div>
              {log.errorDetail && (
                <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 mt-1">
                  Note: {log.errorDetail}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Compose / Confirm Manual Fee SMS Modal */}
      {composeTarget && (
        <div className="fixed inset-0 z-50 bg-[#071940]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmManualSend}
            className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-[#0b245b] text-white flex items-center justify-between">
              <div>
                <h4 className="text-sm font-extrabold">Send 1-Month Fee Reminder SMS</h4>
                <p className="text-[11px] text-blue-100">
                  {composeTarget.studentName} ({composeTarget.className}) • {composeTarget.scope} Month #{composeTarget.cycleIndex}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComposeTarget(null)}
                className="p-1 rounded-full hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Parent / Student Mobile Number
                </label>
                <input
                  type="text"
                  value={composePhone}
                  onChange={(e) => {
                    setComposePhone(e.target.value);
                    if (composePhoneError) setComposePhoneError(null);
                  }}
                  placeholder="+919876543210 or 10-digit mobile number"
                  className={`w-full rounded-xl border px-3 py-2 font-mono-num ${
                    composePhoneError ? 'border-rose-400 bg-rose-50/40' : 'border-slate-300'
                  }`}
                />
                {composePhoneError ? (
                  <p className="mt-1 text-[11px] font-semibold text-rose-700">
                    {composePhoneError}
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Use international E.164 format (e.g. +919876543210) or a 10-digit Indian mobile number.
                  </p>
                )}
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">SMS Message</label>
                <textarea
                  rows={4}
                  value={composeMessage}
                  onChange={(e) => setComposeMessage(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              {desktopSmsFallback && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-2 text-[11px] text-amber-950">
                  <div className="font-bold">
                    Desktop browser cannot open the phone SMS app directly for{' '}
                    <span className="font-mono-num">{desktopSmsFallback.phone}</span>.
                  </div>
                  <p className="text-amber-900/90">
                    Open this page on a mobile phone, copy the message below, or use{' '}
                    <strong>Send via Gateway / Queue</strong>.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyFallbackText(
                          `${desktopSmsFallback.phone}\n${desktopSmsFallback.message}`
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0b245b] text-white px-2.5 py-1 font-bold hover:bg-[#081b45] cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      {desktopSmsFallback.copied ? 'Copied!' : 'Copy Number & Message'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyFallbackText(desktopSmsFallback.message)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white text-slate-700 px-2.5 py-1 font-bold hover:bg-slate-50 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      Copy Message Only
                    </button>
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <div className="flex items-center gap-1.5">
                  {composePhone.trim() && (
                    <button
                      type="button"
                      onClick={() => handleOpenPhoneSmsApp(composePhone, composeMessage)}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      Phone SMS App
                    </button>
                  )}
                  {buildWhatsAppUrl(composePhone, composeMessage) && (
                    <a
                      href={buildWhatsAppUrl(composePhone, composeMessage)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 font-bold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp
                    </a>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setComposeTarget(null)}
                    className="rounded-xl border border-slate-300 px-3.5 py-2 font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={sendingManual || !composeMessage.trim() || !composePhone.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b245b] px-4 py-2 font-bold text-white hover:bg-[#081b45] disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {sendingManual
                      ? `Sending via ${gw?.provider || 'Gateway'}...`
                      : 'Send via Gateway / Queue'}
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
