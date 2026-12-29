import React, { useCallback, useEffect, useState } from 'react';
import {
  Loader2,
  Lock,
  MessageCircle,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import type { AuthUser } from '../../types/school';
import type { StudentChatMessage, StudentChatSettings } from '../../types/studentAuth';
import {
  deleteAdminChatMessageApi,
  fetchAdminChatSettingsApi,
  fetchAdminClassMessagesApi,
  postAdminClassGroupMessageApi,
  updateAdminChatSettingsApi,
  type AdminChatClassRow,
} from '../../services/studentPortalApiClient';

interface AdminChatControlPanelProps {
  currentUser: AuthUser;
  availableClasses: string[];
}

export const AdminChatControlPanel: React.FC<AdminChatControlPanelProps> = ({
  currentUser,
  availableClasses,
}) => {
  const isSuper =
    currentUser.role === 'super_admin' || Boolean(currentUser.isDirectorOrPrincipal);

  const [loading, setLoading] = useState(isSuper);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState<StudentChatSettings | null>(null);
  const [classes, setClasses] = useState<AdminChatClassRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Monitor modal
  const [monitorClass, setMonitorClass] = useState<string | null>(null);
  const [monitorMessages, setMonitorMessages] = useState<StudentChatMessage[]>([]);
  const [loadingMonitor, setLoadingMonitor] = useState(false);
  const [announceText, setAnnounceText] = useState('');
  const [sendingAnnounce, setSendingAnnounce] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    if (!isSuper) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminChatSettingsApi();
      setSettings(res.settings);
      setClasses(res.classes || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load chat permissions.');
    } finally {
      setLoading(false);
    }
  }, [isSuper]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleToggleGlobal = async () => {
    if (!settings || saving) return;
    const nextVal = !settings.globalEnabled;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await updateAdminChatSettingsApi({ globalEnabled: nextVal });
      await loadSettings();
      setNotice(
        nextVal
          ? 'Class Chat sabhi classes ke liye ON kar diya gaya hai (jaha manual block nahi hai).'
          : 'Class Chat sabhi classes ke liye LOCK (OFF) kar diya gaya hai.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Permission update failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleClass = async (row: AdminChatClassRow) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const nextVal = !row.enabled;
      await updateAdminChatSettingsApi({
        classOverrides: { [row.className]: nextVal },
      });
      await loadSettings();
      setNotice(
        `Class ${row.className} ke liye Chat ${nextVal ? 'ALLOWED (ON)' : 'BLOCKED (OFF)'} kar diya gaya hai.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update class chat permission.');
    } finally {
      setSaving(false);
    }
  };

  const openMonitor = async (className: string) => {
    setMonitorClass(className);
    setLoadingMonitor(true);
    setError(null);
    try {
      const res = await fetchAdminClassMessagesApi(className);
      setMonitorMessages(res.messages || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load class messages.');
    } finally {
      setLoadingMonitor(false);
    }
  };

  const handlePostAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!monitorClass || !announceText.trim() || sendingAnnounce) return;
    setSendingAnnounce(true);
    setError(null);
    try {
      const res = await postAdminClassGroupMessageApi({
        className: monitorClass,
        text: announceText.trim(),
      });
      setMonitorMessages((prev) => [...prev, res.message]);
      setAnnounceText('');
      void loadSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Announcement send nahi hua.');
    } finally {
      setSendingAnnounce(false);
    }
  };

  const handleDeleteMessage = async (id: string) => {
    try {
      await deleteAdminChatMessageApi(id);
      setMonitorMessages((prev) => prev.filter((m) => m.id !== id));
      setConfirmDeleteId(null);
      void loadSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Message delete nahi hua.');
    }
  };

  // Class teacher view: quick button to monitor/post in their assigned class group
  if (!isSuper) {
    return (
      <div className="rounded-2xl bg-white border border-stone-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#0b245b] flex items-center justify-center shrink-0">
            <MessageCircle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-sm font-black text-[#0b245b]">
              My Class Group Chat
            </h3>
            <p className="text-xs text-stone-500">
              Super Admin chat permission control karta hai. Aap apni class group me notices bhej sakte hain.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {availableClasses.map((cls) => (
            <button
              key={cls}
              type="button"
              onClick={() => void openMonitor(cls)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              Open Class {cls}
            </button>
          ))}
        </div>

        {monitorClass && renderMonitorModal()}
      </div>
    );
  }

  function renderMonitorModal() {
    if (!monitorClass) return null;
    return (
      <div
        className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
        onClick={() => setMonitorClass(null)}
      >
        <div
          className="w-full max-w-2xl h-[75vh] rounded-2xl bg-white border border-stone-200 shadow-2xl flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-4 py-3 bg-[#0b245b] text-white flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black">Class {monitorClass} Group Chat</h3>
              <p className="text-[10px] text-amber-200">
                {isSuper ? 'Super Admin moderation & announcements' : 'Class Teacher announcements'}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void openMonitor(monitorClass)}
                className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
                title="Refresh"
              >
                <RefreshCw className={`w-4 h-4 ${loadingMonitor ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => setMonitorClass(null)}
                className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-stone-50">
            {loadingMonitor && monitorMessages.length === 0 ? (
              <div className="py-12 text-center text-xs text-stone-500">Loading messages...</div>
            ) : monitorMessages.length === 0 ? (
              <div className="py-12 text-center text-xs text-stone-400">
                No group messages yet in Class {monitorClass}.
              </div>
            ) : (
              monitorMessages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-xl p-3 border text-xs flex items-start justify-between gap-3 ${
                    m.senderRole === 'staff'
                      ? 'bg-amber-50 border-amber-200'
                      : 'bg-white border-stone-200'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                      <span className="font-extrabold text-[#0b245b]">{m.senderName}</span>
                      {m.senderRole === 'staff' && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-200 text-amber-900 text-[9px] font-black">
                          {m.senderLabel || 'Staff'}
                        </span>
                      )}
                      {m.senderRollNo && (
                        <span className="text-[10px] text-stone-400 font-mono">R-{m.senderRollNo}</span>
                      )}
                      <span className="text-[10px] text-stone-400">
                        {new Date(m.createdAt).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-slate-700 whitespace-pre-wrap break-words">{m.text}</p>
                  </div>
                  {isSuper &&
                    (confirmDeleteId === m.id ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleDeleteMessage(m.id)}
                          className="px-2 py-1 rounded bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 rounded border border-stone-200 text-[10px] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(m.id)}
                        className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 shrink-0 cursor-pointer"
                        title="Delete message"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    ))}
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={handlePostAnnouncement}
            className="p-3 bg-white border-t border-stone-200 flex items-center gap-2"
          >
            <input
              type="text"
              maxLength={1000}
              value={announceText}
              onChange={(e) => setAnnounceText(e.target.value)}
              placeholder={`Post notice / message to Class ${monitorClass}...`}
              className="flex-1 h-10 px-3.5 rounded-full bg-stone-50 border border-stone-300 text-xs focus:outline-none focus:border-[#0b245b]"
            />
            <button
              type="submit"
              disabled={sendingAnnounce || !announceText.trim()}
              className="h-10 px-4 rounded-full bg-[#0b245b] text-white text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {sendingAnnounce ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              Send
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-white border border-stone-200 p-4 sm:p-5 space-y-4 shadow-2xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              settings?.globalEnabled
                ? 'bg-emerald-100 text-emerald-700'
                : 'bg-amber-100 text-amber-700'
            }`}
          >
            {settings?.globalEnabled ? (
              <Unlock className="w-5 h-5" />
            ) : (
              <Lock className="w-5 h-5" />
            )}
          </div>
          <div>
            <h3 className="font-display text-sm sm:text-base font-black text-[#0b245b] flex items-center gap-2">
              Student Class Chat Permission (Super Admin Control)
            </h3>
            <p className="text-xs text-stone-500 mt-0.5">
              Jab tak aap permission nahi denge, students ko Class Group Chat ya Personal Message band
              rahega. Students sirf apni hi class ke logon se baat kar sakte hain.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={loading || saving}
          onClick={() => void handleToggleGlobal()}
          className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-xs font-extrabold transition cursor-pointer shrink-0 disabled:opacity-60 ${
            settings?.globalEnabled
              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
              : 'bg-[#0b245b] hover:bg-[#103075] text-white'
          }`}
        >
          {saving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : settings?.globalEnabled ? (
            <ShieldCheck className="w-4 h-4" />
          ) : (
            <Lock className="w-4 h-4" />
          )}
          {settings?.globalEnabled
            ? 'All Classes Chat: ALLOWED'
            : 'All Classes Chat: LOCKED (Click to Allow)'}
        </button>
      </div>

      {notice && (
        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-700">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
          {error}
        </div>
      )}

      {classes.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
          {classes.map((row) => (
            <div
              key={row.classKey}
              className={`rounded-xl border p-3 flex flex-col gap-2 ${
                row.enabled
                  ? 'bg-emerald-50/50 border-emerald-200'
                  : 'bg-stone-50 border-stone-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#0b245b]">
                  Class {row.className}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    row.enabled
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-stone-200 text-stone-600'
                  }`}
                >
                  {row.enabled ? 'Allowed' : 'Locked'}
                </span>
              </div>
              <div className="text-[10px] text-stone-500">
                {row.messageCount} messages recorded
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleToggleClass(row)}
                  className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                    row.enabled
                      ? 'bg-white border border-rose-200 text-rose-700 hover:bg-rose-50'
                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                  }`}
                >
                  {row.enabled ? 'Block' : 'Allow'}
                </button>
                <button
                  type="button"
                  onClick={() => void openMonitor(row.className)}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-stone-200 text-[11px] font-bold text-[#0b245b] hover:bg-stone-100 cursor-pointer"
                >
                  View
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {monitorClass && renderMonitorModal()}
    </div>
  );
};
