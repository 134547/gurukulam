import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Loader2,
  Lock,
  MessageCircle,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type {
  StudentChatClassmate,
  StudentChatMessage,
  StudentChatType,
} from '../../types/studentAuth';
import {
  fetchStudentChatClassmatesApi,
  fetchStudentChatMessagesApi,
  fetchStudentChatStatusApi,
  sendStudentChatMessageApi,
} from '../../services/studentPortalApiClient';

interface StudentClassChatTabProps {
  studentId: string;
  studentName: string;
  studentClass: string;
}

type ClassmateWithPreview = StudentChatClassmate & { lastText?: string; lastAt?: string };

function formatChatTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export const StudentClassChatTab: React.FC<StudentClassChatTabProps> = ({
  studentId,
  studentClass,
}) => {
  const [statusLoading, setStatusLoading] = useState(true);
  const [chatEnabled, setChatEnabled] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const [classmates, setClassmates] = useState<ClassmateWithPreview[]>([]);
  const [totalClassCount, setTotalClassCount] = useState(1);
  const [peerSearch, setPeerSearch] = useState('');

  const [activeType, setActiveType] = useState<StudentChatType>('group');
  const [selectedPeer, setSelectedPeer] = useState<ClassmateWithPreview | null>(null);
  const [mobileView, setMobileView] = useState<'list' | 'thread'>('list');

  const [messages, setMessages] = useState<StudentChatMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);

  const loadStatusAndClassmates = useCallback(async () => {
    setStatusLoading(true);
    setError(null);
    try {
      const status = await fetchStudentChatStatusApi();
      setChatEnabled(Boolean(status.enabled));
      setStatusMsg(status.message || '');
      if (status.enabled) {
        const list = await fetchStudentChatClassmatesApi();
        setClassmates(list.classmates || []);
        setTotalClassCount(list.totalClassCount || 1);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check chat status.');
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const loadMessages = useCallback(
    async (silent = false) => {
      if (!chatEnabled) return;
      if (activeType === 'direct' && !selectedPeer) return;
      if (!silent) setLoadingMsgs(true);
      try {
        const res = await fetchStudentChatMessagesApi({
          type: activeType,
          peerId: activeType === 'direct' ? selectedPeer?.studentId : undefined,
        });
        setMessages(res.messages || []);
      } catch (err) {
        if (!silent) {
          const msg = err instanceof Error ? err.message : 'Messages load nahi hue.';
          if (msg.toLowerCase().includes('disabled')) {
            setChatEnabled(false);
            setStatusMsg('Super Admin ne Class Chat abhi band kar diya hai.');
          } else {
            setError(msg);
          }
        }
      } finally {
        if (!silent) setLoadingMsgs(false);
      }
    },
    [chatEnabled, activeType, selectedPeer]
  );

  useEffect(() => {
    void loadStatusAndClassmates();
  }, [loadStatusAndClassmates]);

  useEffect(() => {
    void loadMessages(false);
  }, [loadMessages]);

  // Poll messages quietly every 8s while chat tab is open
  useEffect(() => {
    if (!chatEnabled) return;
    const timer = window.setInterval(() => {
      void loadMessages(true);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [chatEnabled, loadMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeType, selectedPeer?.studentId]);

  const filteredClassmates = useMemo(() => {
    const q = peerSearch.trim().toLowerCase();
    if (!q) return classmates;
    return classmates.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.rollNo || '').toLowerCase().includes(q)
    );
  }, [classmates, peerSearch]);

  const handleOpenGroup = () => {
    setActiveType('group');
    setSelectedPeer(null);
    setMobileView('thread');
    setError(null);
  };

  const handleOpenDirect = (peer: ClassmateWithPreview) => {
    setActiveType('direct');
    setSelectedPeer(peer);
    setMobileView('thread');
    setError(null);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftText.trim();
    if (!cleaned || sending) return;
    if (activeType === 'direct' && !selectedPeer) return;
    setSending(true);
    setError(null);
    try {
      const res = await sendStudentChatMessageApi({
        type: activeType,
        peerId: activeType === 'direct' ? selectedPeer?.studentId : undefined,
        text: cleaned,
      });
      setMessages((prev) => [...prev, res.message]);
      setDraftText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Message send nahi hua.');
    } finally {
      setSending(false);
    }
  };

  if (statusLoading) {
    return (
      <div className="rounded-2xl bg-white border border-stone-200 p-12 text-center text-xs font-semibold text-stone-500 flex flex-col items-center gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-[#0b245b]" />
        Checking Super Admin chat permission...
      </div>
    );
  }

  if (!chatEnabled) {
    return (
      <div className="rounded-3xl bg-white border border-stone-200 p-8 sm:p-12 text-center space-y-4 shadow-2xs max-w-xl mx-auto">
        <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
          <Lock className="w-8 h-8" />
        </div>
        <h2 className="font-display text-xl font-black text-[#0b245b]">
          Class Chat Locked Hai
        </h2>
        <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
          {statusMsg ||
            `Super Admin ne abhi Class ${studentClass} ke liye Chat ki permission nahi di hai. Permission milte hi aap apni class ke group aur classmates ko personal message kar sakenge.`}
        </p>
        <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 border border-blue-200 px-3.5 py-1.5 text-[11px] font-bold text-[#0b245b]">
          <ShieldCheck className="w-3.5 h-3.5" />
          Sirf apni class ({studentClass}) · Super Admin Controlled
        </div>
        <div>
          <button
            type="button"
            onClick={() => void loadStatusAndClassmates()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0b245b] hover:bg-[#103075] text-white text-xs font-bold cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Permission Refresh Karein
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-3xl bg-white border border-stone-200 shadow-sm overflow-hidden grid grid-cols-1 md:grid-cols-12 h-[calc(100vh-210px)] min-h-[480px] max-h-[720px]">
      {/* Left Sidebar: Class Group + Same-Class Classmates */}
      <div
        className={`md:col-span-4 border-r border-stone-200 flex flex-col min-h-0 ${
          mobileView === 'thread' ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="p-3.5 bg-[#0b245b] text-white flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <p className="text-sm font-black truncate">Class {studentClass} Chat</p>
            <p className="text-[10px] text-amber-200 truncate">
              {totalClassCount} members · Apni class only
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadStatusAndClassmates()}
            className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>

        {/* Class Group Card */}
        <button
          type="button"
          onClick={handleOpenGroup}
          className={`w-full text-left px-3.5 py-3 border-b border-stone-200 flex items-center gap-3 transition cursor-pointer shrink-0 ${
            activeType === 'group' ? 'bg-blue-50 border-l-4 border-l-[#0b245b]' : 'hover:bg-stone-50'
          }`}
        >
          <div className="w-10 h-10 rounded-full bg-[#e5a91f] text-[#0b245b] flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-extrabold text-[#0b245b] truncate">
              Class {studentClass} Group
            </p>
            <p className="text-[11px] text-stone-500 truncate">
              Sabhi classmates + Teacher notices
            </p>
          </div>
        </button>

        {/* Search Classmates for Personal Message */}
        <div className="p-2.5 border-b border-stone-100 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search classmate for personal chat..."
              value={peerSearch}
              onChange={(e) => setPeerSearch(e.target.value)}
              className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-stone-50 border border-stone-200 text-xs focus:outline-none focus:border-[#0b245b]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-stone-100">
          <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-stone-400 bg-stone-50">
            Personal Message ({filteredClassmates.length})
          </div>
          {filteredClassmates.length === 0 ? (
            <p className="p-4 text-center text-xs text-stone-400">
              No other classmates found in Class {studentClass}.
            </p>
          ) : (
            filteredClassmates.map((peer) => {
              const active =
                activeType === 'direct' && selectedPeer?.studentId === peer.studentId;
              return (
                <button
                  key={peer.studentId}
                  type="button"
                  onClick={() => handleOpenDirect(peer)}
                  className={`w-full text-left px-3.5 py-2.5 flex items-center gap-2.5 transition cursor-pointer ${
                    active
                      ? 'bg-blue-50 border-l-4 border-l-[#0b245b]'
                      : 'hover:bg-stone-50'
                  }`}
                >
                  {peer.photoDataUrl ? (
                    <img
                      src={peer.photoDataUrl}
                      alt={peer.name}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-full object-cover border border-stone-200 shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-[#0b245b]/10 text-[#0b245b] font-black text-xs flex items-center justify-center shrink-0">
                      {(peer.name || 'S').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-[#0b245b] truncate">{peer.name}</p>
                      {peer.rollNo && (
                        <span className="text-[10px] text-stone-400 font-mono shrink-0">
                          R-{peer.rollNo}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-stone-500 truncate">
                      {peer.lastText || `Class ${peer.className} classmate`}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Chat Thread */}
      <div
        className={`md:col-span-8 flex flex-col min-h-0 bg-stone-50 ${
          mobileView === 'list' ? 'hidden md:flex' : 'flex'
        }`}
      >
        {/* Thread Header */}
        <div className="px-4 py-3 bg-white border-b border-stone-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileView('list')}
              className="md:hidden p-1.5 rounded-lg bg-stone-100 text-[#0b245b] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="w-9 h-9 rounded-full bg-[#0b245b] text-[#e5a91f] flex items-center justify-center shrink-0">
              {activeType === 'group' ? (
                <Users className="w-4 h-4" />
              ) : (
                <MessageCircle className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-black text-[#0b245b] truncate">
                {activeType === 'group'
                  ? `Class ${studentClass} — Group Chat`
                  : selectedPeer?.name || 'Personal Chat'}
              </p>
              <p className="text-[10px] text-stone-500 truncate">
                {activeType === 'group'
                  ? `${totalClassCount} members · Everyone in Class ${studentClass}`
                  : selectedPeer
                  ? `Personal message · Class ${selectedPeer.className} · Roll ${selectedPeer.rollNo || '—'}`
                  : 'Select a classmate'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadMessages(false)}
            className="p-2 rounded-lg hover:bg-stone-100 text-stone-500 cursor-pointer"
            title="Refresh messages"
          >
            <RefreshCw className={`w-4 h-4 ${loadingMsgs ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Messages Stream */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {error && (
            <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 text-center">
              {error}
            </div>
          )}

          {loadingMsgs && messages.length === 0 ? (
            <div className="py-12 text-center text-xs text-stone-500 flex flex-col items-center gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-[#0b245b]" />
              Loading messages...
            </div>
          ) : messages.length === 0 ? (
            <div className="py-14 text-center space-y-1">
              <MessageCircle className="w-8 h-8 text-stone-300 mx-auto" />
              <p className="text-xs font-bold text-stone-600">No messages yet</p>
              <p className="text-[11px] text-stone-400">
                Pehla message bhej kar conversation start karein!
              </p>
            </div>
          ) : (
            messages.map((m) => {
              const isMine = m.senderId === studentId && m.senderRole === 'student';
              const isStaff = m.senderRole === 'staff';
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2 shadow-2xs text-xs leading-relaxed ${
                      isMine
                        ? 'bg-[#0b245b] text-white rounded-br-sm'
                        : isStaff
                        ? 'bg-amber-50 border border-amber-300 text-slate-900 rounded-bl-sm'
                        : 'bg-white border border-stone-200 text-slate-800 rounded-bl-sm'
                    }`}
                  >
                    {!isMine && (
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span
                          className={`text-[10px] font-extrabold ${
                            isStaff ? 'text-amber-800' : 'text-[#0b245b]'
                          }`}
                        >
                          {m.senderName}
                        </span>
                        {isStaff && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-200 text-amber-900 text-[9px] font-black">
                            {m.senderLabel || 'Teacher'}
                          </span>
                        )}
                        {!isStaff && m.senderRollNo && (
                          <span className="text-[9px] text-stone-400 font-mono">
                            R-{m.senderRollNo}
                          </span>
                        )}
                      </div>
                    )}
                    <p className="whitespace-pre-wrap break-words">{m.text}</p>
                    <p
                      className={`text-[9px] mt-1 text-right ${
                        isMine ? 'text-blue-200' : 'text-stone-400'
                      }`}
                    >
                      {formatChatTime(m.createdAt)}
                    </p>
                  </div>
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={handleSend}
          className="p-3 bg-white border-t border-stone-200 flex items-center gap-2 shrink-0"
        >
          <input
            type="text"
            maxLength={1000}
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            placeholder={
              activeType === 'group'
                ? `Message Class ${studentClass} group...`
                : selectedPeer
                ? `Personal message to ${selectedPeer.name}...`
                : 'Select a classmate first'
            }
            disabled={activeType === 'direct' && !selectedPeer}
            className="flex-1 h-10 px-3.5 rounded-full bg-stone-50 border border-stone-300 text-xs focus:outline-none focus:border-[#0b245b]"
          />
          <button
            type="submit"
            disabled={
              sending || !draftText.trim() || (activeType === 'direct' && !selectedPeer)
            }
            className="h-10 px-4 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
          >
            {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            Send
          </button>
        </form>
      </div>
    </div>
  );
};
