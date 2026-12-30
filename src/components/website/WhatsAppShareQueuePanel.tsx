import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  MessageCircle,
  Radio,
  RefreshCw,
  Send,
  Shield,
  X,
  XCircle,
} from 'lucide-react';
import type {
  WebsitePostRecord,
  WhatsAppGatewayStatus,
  WhatsAppGroupRecord,
  WhatsAppShareHistoryRecord,
  WhatsAppShareStatus,
} from '../../types/websiteHub';
import {
  dispatchPostToWhatsAppGroupsApi,
  syncPostShareQueueApi,
  updateShareHistoryStatusApi,
} from '../../services/websiteHubApiClient';

interface WhatsAppShareQueuePanelProps {
  post: WebsitePostRecord;
  postUrl: string;
  queue: WhatsAppShareHistoryRecord[];
  allGroups: WhatsAppGroupRecord[];
  canManageGroups: boolean;
  gatewayStatus?: WhatsAppGatewayStatus | null;
  onQueueChange: (next: WhatsAppShareHistoryRecord[]) => void;
  onClose: () => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

const STATUS_STYLE: Record<WhatsAppShareStatus, string> = {
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  Shared: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Failed: 'bg-rose-50 text-rose-800 border-rose-200',
};

export const WhatsAppShareQueuePanel: React.FC<WhatsAppShareQueuePanelProps> = ({
  post,
  postUrl,
  queue,
  allGroups,
  canManageGroups,
  gatewayStatus,
  onQueueChange,
  onClose,
  onToast,
}) => {
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [editingGroups, setEditingGroups] = useState(false);
  const [draftIds, setDraftIds] = useState<string[]>(() => queue.map((q) => q.groupId));
  const [syncing, setSyncing] = useState(false);
  const [dispatchingAll, setDispatchingAll] = useState(false);
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);

  const handleDispatch = async (shareId?: string) => {
    if (shareId) setDispatchingId(shareId);
    else setDispatchingAll(true);
    try {
      const res = await dispatchPostToWhatsAppGroupsApi(post.id, shareId ? { shareId } : undefined);
      onQueueChange(res.queue);
      const { sentCount, failedCount, pendingCount } = res.summary;
      if (sentCount > 0 && failedCount === 0 && pendingCount === 0) {
        onToast('success', `${sentCount} WhatsApp group(s) me message automatically bhej diya gaya!`);
      } else if (sentCount > 0) {
        onToast(
          'success',
          `Sent: ${sentCount}, Failed: ${failedCount}, Pending: ${pendingCount}. Details neeche dekhein.`
        );
      } else {
        const firstDetail = res.results[0]?.detail || 'Gateway setup pending.';
        onToast('error', firstDetail);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Auto-send failed.');
    } finally {
      setDispatchingAll(false);
      setDispatchingId(null);
    }
  };

  const activeGroups = useMemo(() => allGroups.filter((g) => g.isActive), [allGroups]);

  const copyText = async (text: string, key: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onToast('success', `${label} copied!`);
      window.setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 2000);
    } catch {
      onToast('error', 'Clipboard copy failed. Please copy manually.');
    }
  };

  const handleStatusUpdate = async (item: WhatsAppShareHistoryRecord, status: WhatsAppShareStatus) => {
    setUpdatingId(item.id);
    try {
      await updateShareHistoryStatusApi(item.id, status);
      onQueueChange(
        queue.map((q) =>
          q.id === item.id ? { ...q, status, updatedAt: new Date().toISOString() } : q
        )
      );
      onToast('success', `Marked "${item.groupName}" as ${status}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleSyncGroups = async () => {
    setSyncing(true);
    try {
      const res = await syncPostShareQueueApi(post.id, draftIds);
      onQueueChange(res.queue);
      setEditingGroups(false);
      onToast('success', 'Selected WhatsApp groups updated.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not update group selection.');
    } finally {
      setSyncing(false);
    }
  };

  const safeHref = (url?: string) => {
    if (!url) return '#';
    return url.startsWith('https://chat.whatsapp.com/') ? url : '#';
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[92dvh] flex flex-col bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0b245b] text-white px-5 py-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#e5a91f] uppercase tracking-wider">
              <MessageCircle className="w-3.5 h-3.5" />
              Manual WhatsApp Sharing Queue
            </div>
            <h3 className="text-base sm:text-lg font-extrabold truncate mt-0.5">{post.title}</h3>
            <p className="text-[11px] text-blue-100 mt-0.5 truncate">{post.category}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
            aria-label="Close sharing panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Post URL Bar */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold uppercase text-slate-500">Public Website Post URL</p>
              <p className="text-xs font-mono text-[#0b245b] truncate mt-0.5">{postUrl}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => copyText(postUrl, 'posturl', 'Post URL')}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-[#0b245b] hover:bg-blue-50 cursor-pointer"
              >
                {copiedKey === 'posturl' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                Copy Link
              </button>
              <a
                href={postUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-xl bg-[#0b245b] text-white px-2.5 py-1.5 text-xs font-bold hover:bg-[#081b45]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open
              </a>
            </div>
          </div>

          {/* Live Auto-Send Gateway Status */}
          <div
            className={`rounded-2xl border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
              gatewayStatus?.configured
                ? 'border-emerald-200 bg-emerald-50/80 text-emerald-950'
                : 'border-amber-200 bg-amber-50/80 text-amber-950'
            }`}
          >
            <div className="flex items-start gap-2 min-w-0 flex-1">
              {gatewayStatus?.configured ? (
                <Radio className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <Shield className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              )}
              <span>
                {gatewayStatus?.configured ? (
                  <>
                    <strong>Auto-Send Gateway Connected ({gatewayStatus.provider}):</strong>{' '}
                    Website se seedhe selected WhatsApp groups me bhejne ke liye <strong>Send All (Auto)</strong> dabaiye. ({gatewayStatus.mappedGroupsCount}/{gatewayStatus.totalActiveGroups} groups me Group ID mapped hai.)
                  </>
                ) : (
                  <>
                    <strong>Direct Auto-Send Gateway Abhi Connect Nahi Hai:</strong> Invite links (`chat.whatsapp.com/...`) par direct auto-message WhatsApp allow nahi karta. Auto-send ke liye Settings → Secrets me <code>WHATSAPP_GROUP_WEBHOOK_URL</code> lagayein — tab tak neeche 1-click <em>Share on WhatsApp</em> &amp; <em>Open Group</em> buttons se seedha yahin se bhej sakte hain.
                  </>
                )}
              </span>
            </div>
            {queue.length > 0 && (
              <button
                type="button"
                disabled={dispatchingAll}
                onClick={() => handleDispatch()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-xs font-extrabold cursor-pointer disabled:opacity-50 shrink-0 shadow-2xs"
              >
                {dispatchingAll ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                {dispatchingAll ? 'Sending...' : 'Send All (Auto)'}
              </button>
            )}
          </div>

          {/* Edit Selected Groups Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
              Selected Groups ({queue.length})
            </h4>
            <button
              type="button"
              onClick={() => {
                setDraftIds(queue.map((q) => q.groupId));
                setEditingGroups((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-[#0b245b] hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {editingGroups ? 'Cancel Group Edit' : 'Change Selected Groups'}
            </button>
          </div>

          {editingGroups && (
            <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0b245b]">
                  Manually choose groups for this post:
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDraftIds(activeGroups.map((g) => g.id))}
                    className="rounded-lg bg-white border border-slate-200 px-2 py-1 text-[11px] font-bold text-[#0b245b] cursor-pointer"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftIds([])}
                    className="rounded-lg bg-white border border-slate-200 px-2 py-1 text-[11px] font-bold text-slate-600 cursor-pointer"
                  >
                    Deselect All
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-52 overflow-y-auto">
                {activeGroups.map((g) => {
                  const checked = draftIds.includes(g.id);
                  return (
                    <label
                      key={g.id}
                      className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-xs cursor-pointer transition ${
                        checked
                          ? 'bg-[#0b245b] text-white border-[#0b245b]'
                          : 'bg-white text-slate-800 border-slate-200 hover:border-blue-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setDraftIds((prev) =>
                            prev.includes(g.id) ? prev.filter((id) => id !== g.id) : [...prev, g.id]
                          )
                        }
                        className="accent-[#e5a91f] shrink-0"
                      />
                      <span className="min-w-0">
                        <span className="font-bold block truncate">{g.name}</span>
                        <span className={`text-[10px] ${checked ? 'text-blue-200' : 'text-slate-500'}`}>
                          {g.subLabel || g.category}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
              <button
                type="button"
                disabled={syncing}
                onClick={handleSyncGroups}
                className="rounded-xl bg-[#0b245b] text-white px-4 py-2 text-xs font-bold hover:bg-[#081b45] disabled:opacity-50 cursor-pointer"
              >
                {syncing ? 'Updating Queue...' : `Save Queue (${draftIds.length} selected)`}
              </button>
            </div>
          )}

          {queue.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
              No WhatsApp groups selected for this post yet. Click <strong>Change Selected Groups</strong> above to manually add groups.
            </div>
          ) : (
            <div className="space-y-2.5">
              {queue.map((item) => {
                const waUrl = `https://wa.me/?text=${encodeURIComponent(item.sharedMessage)}`;
                const busy = updatingId === item.id;
                return (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2.5 shadow-2xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-[#0b245b] truncate">{item.groupName}</p>
                        <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5">
                          <span>
                            {item.groupCategory}
                            {item.groupSubLabel && item.groupSubLabel !== item.groupCategory
                              ? ` · ${item.groupSubLabel}`
                              : ''}
                          </span>
                          {item.groupJid && (
                            <span className="rounded bg-indigo-50 text-indigo-700 px-1.5 py-0.5 text-[10px] font-mono">
                              ID mapped
                            </span>
                          )}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${STATUS_STYLE[item.status]}`}
                      >
                        {item.status === 'Shared' && <CheckCircle2 className="w-3 h-3" />}
                        {item.status === 'Pending' && <Clock className="w-3 h-3" />}
                        {item.status === 'Failed' && <XCircle className="w-3 h-3" />}
                        {item.status}
                      </span>
                    </div>

                    {item.note && (
                      <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
                        {item.note}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      {gatewayStatus?.configured && (
                        <button
                          type="button"
                          disabled={dispatchingId === item.id}
                          onClick={() => handleDispatch(item.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white px-3 py-1.5 text-xs font-bold transition disabled:opacity-50 cursor-pointer"
                        >
                          {dispatchingId === item.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                          Auto-Send
                        </button>
                      )}
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-bold transition"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Share on WhatsApp
                      </a>
                      <button
                        type="button"
                        onClick={() => copyText(item.sharedMessage, `msg_${item.id}`, 'Message')}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
                      >
                        {copiedKey === `msg_${item.id}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        Copy Message
                      </button>
                      {canManageGroups && item.groupInviteLink && (
                        <a
                          href={safeHref(item.groupInviteLink)}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Private Admin Reference / Join Link"
                          className="inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 px-2.5 py-1.5 text-xs font-bold text-[#0b245b]"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          Open Group
                        </a>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-500">
                        Update manual status:
                      </span>
                      <div className="flex items-center gap-1.5">
                        {(['Pending', 'Shared', 'Failed'] as WhatsAppShareStatus[]).map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={busy}
                            onClick={() => handleStatusUpdate(item, st)}
                            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold border transition cursor-pointer disabled:opacity-50 ${
                              item.status === st
                                ? st === 'Shared'
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : st === 'Failed'
                                  ? 'bg-rose-600 text-white border-rose-600'
                                  : 'bg-amber-500 text-white border-amber-500'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            Mark {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
