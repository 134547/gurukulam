import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  History,
  Image as ImageIcon,
  LayoutDashboard,
  Loader2,
  Megaphone,
  MessageCircle,
  Plus,
  PlusCircle,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AuthUser, SchoolClass } from '../../types/school';
import { DEFAULT_CLASS_NAMES } from '../../types/school';
import {
  POST_CATEGORIES,
  WHATSAPP_GROUP_CATEGORIES,
  type GalleryAlbumRecord,
  type PostAttachmentRecord,
  type PostCategory,
  type PostStatus,
  type WebsiteHubOverview,
  type WebsitePostRecord,
  type WhatsAppGatewayStatus,
  type WhatsAppGroupCategory,
  type WhatsAppGroupRecord,
  type WhatsAppShareHistoryRecord,
  type WhatsAppShareStatus,
} from '../../types/websiteHub';
import {
  createGalleryAlbumApi,
  createWebsitePostApi,
  createWhatsAppGroupApi,
  deleteGalleryAlbumApi,
  deleteWebsitePostApi,
  deleteWhatsAppGroupApi,
  fetchAllShareHistoryApi,
  fetchGalleryAlbumsApi,
  fetchPostShareQueueApi,
  fetchWebsiteHubOverviewApi,
  fetchWebsitePostsApi,
  fetchWhatsAppGatewayStatusApi,
  fetchWhatsAppGroupsApi,
  fileToDataUrl,
  updateGalleryAlbumApi,
  updateShareHistoryStatusApi,
  updateWebsitePostApi,
  updateWhatsAppGroupApi,
  uploadWebsiteAttachmentApi,
} from '../../services/websiteHubApiClient';
import { WhatsAppShareQueuePanel } from './WhatsAppShareQueuePanel';

type HubTab =
  | 'overview'
  | 'create-post'
  | 'notices'
  | 'homework'
  | 'exams'
  | 'holidays'
  | 'gallery'
  | 'whatsapp-groups'
  | 'history'
  | 'settings';

interface WebsiteHubAdminViewProps {
  authUser: AuthUser;
  classes: SchoolClass[];
  schoolName?: string;
  onOpenPortalSettings?: () => void;
}

const HUB_NAV: Array<{
  id: HubTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Dashboard Overview', icon: LayoutDashboard },
  { id: 'create-post', label: 'Create New Post', icon: PlusCircle },
  { id: 'notices', label: 'Notice Management', icon: Megaphone },
  { id: 'homework', label: 'Homework Management', icon: BookOpen },
  { id: 'exams', label: 'Exam Updates', icon: ClipboardList },
  { id: 'holidays', label: 'Holiday Announcements', icon: CalendarDays },
  { id: 'gallery', label: 'Photo Gallery', icon: ImageIcon },
  { id: 'whatsapp-groups', label: 'WhatsApp Groups', icon: MessageCircle },
  { id: 'history', label: 'Post History', icon: History },
  { id: 'settings', label: 'Admin Settings', icon: Settings },
];

const NOTICE_CATS = new Set<PostCategory>([
  'General Notice',
  'Parents Notice',
  'Teachers Notice',
  'School Van Notice',
  'School Event',
  'Other',
]);

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export const WebsiteHubAdminView: React.FC<WebsiteHubAdminViewProps> = ({
  authUser,
  classes,
  schoolName = 'SVN Gurukulam',
  onOpenPortalSettings,
}) => {
  const [tab, setTab] = useState<HubTab>('overview');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [overview, setOverview] = useState<WebsiteHubOverview | null>(null);
  const [posts, setPosts] = useState<WebsitePostRecord[]>([]);
  const [groups, setGroups] = useState<WhatsAppGroupRecord[]>([]);
  const [canManageGroups, setCanManageGroups] = useState(false);
  const [albums, setAlbums] = useState<GalleryAlbumRecord[]>([]);
  const [shareHistory, setShareHistory] = useState<WhatsAppShareHistoryRecord[]>([]);

  // Search / filters
  const [listSearch, setListSearch] = useState('');
  const [listClassFilter, setListClassFilter] = useState('ALL');
  const [historySubTab, setHistorySubTab] = useState<'posts' | 'shares'>('posts');

  // Create / Edit Post Form (NEVER auto-selects WhatsApp groups!)
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [postCategory, setPostCategory] = useState<PostCategory>('General Notice');
  const [postTitle, setPostTitle] = useState('');
  const [postDesc, setPostDesc] = useState('');
  const [postClass, setPostClass] = useState('');
  const [postSubject, setPostSubject] = useState('');
  const [postEventDate, setPostEventDate] = useState('');
  const [postPublishDate, setPostPublishDate] = useState(todayIso());
  const [postStatus, setPostStatus] = useState<PostStatus>('Published');
  const [postAttachments, setPostAttachments] = useState<
    Array<Omit<PostAttachmentRecord, 'id' | 'createdAt' | 'postId'>>
  >([]);
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [waGroupFilterCat, setWaGroupFilterCat] = useState<string>('ALL');
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [savingPost, setSavingPost] = useState(false);

  // Active WhatsApp Share Queue modal
  const [activeShareModal, setActiveShareModal] = useState<{
    post: WebsitePostRecord;
    postUrl: string;
    queue: WhatsAppShareHistoryRecord[];
  } | null>(null);

  // Gallery Form
  const [galTitle, setGalTitle] = useState('');
  const [galDesc, setGalDesc] = useState('');
  const [galDate, setGalDate] = useState(todayIso());
  const [galStatus, setGalStatus] = useState<'Published' | 'Draft'>('Published');
  const [galPhotos, setGalPhotos] = useState<
    Array<{ fileName: string; mimeType: string; sizeBytes: number; url: string; storageProvider?: 'imagekit' | 'turso' }>
  >([]);
  const [uploadingGal, setUploadingGal] = useState(false);
  const [savingGal, setSavingGal] = useState(false);

  // WhatsApp Group Add/Edit Form
  const [groupEditId, setGroupEditId] = useState<string | null>(null);
  const [groupName, setGroupName] = useState('');
  const [groupCat, setGroupCat] = useState<WhatsAppGroupCategory>('Parents Groups');
  const [groupSubLabel, setGroupSubLabel] = useState('');
  const [groupLink, setGroupLink] = useState('');
  const [groupJid, setGroupJid] = useState('');
  const [groupActive, setGroupActive] = useState(true);
  const [groupFilterCat, setGroupFilterCat] = useState('ALL');
  const [savingGroup, setSavingGroup] = useState(false);
  const [gatewayStatus, setGatewayStatus] = useState<WhatsAppGatewayStatus | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const classOptions = useMemo(() => {
    const names = classes.length > 0 ? classes.map((c) => c.name) : [...DEFAULT_CLASS_NAMES];
    return Array.from(new Set(names));
  }, [classes]);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast((curr) => (curr?.text === text ? null : curr)), 4500);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, pList, gRes, aList, hList, gw] = await Promise.all([
        fetchWebsiteHubOverviewApi(),
        fetchWebsitePostsApi(),
        fetchWhatsAppGroupsApi(),
        fetchGalleryAlbumsApi(),
        fetchAllShareHistoryApi(),
        fetchWhatsAppGatewayStatusApi().catch(() => null),
      ]);
      setOverview(ov);
      setPosts(pList);
      setGroups(gRes.groups);
      setCanManageGroups(gRes.canManageGroups);
      setAlbums(aList);
      setShareHistory(hList);
      if (gw) setGatewayStatus(gw);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to load Website Hub data.');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const resetPostForm = (presetCat: PostCategory = 'General Notice') => {
    setEditingPostId(null);
    setPostCategory(presetCat);
    setPostTitle('');
    setPostDesc('');
    setPostClass('');
    setPostSubject('');
    setPostEventDate('');
    setPostPublishDate(todayIso());
    setPostStatus('Published');
    setPostAttachments([]);
    // CRITICAL: Always start with ZERO WhatsApp groups selected!
    setSelectedGroupIds([]);
    setWaGroupFilterCat('ALL');
  };

  const openEditPost = (post: WebsitePostRecord) => {
    setEditingPostId(post.id);
    setPostCategory(post.category);
    setPostTitle(post.title);
    setPostDesc(post.description);
    setPostClass(post.className || '');
    setPostSubject(post.subject || '');
    setPostEventDate(post.eventDate || '');
    setPostPublishDate(post.publishDate || todayIso());
    setPostStatus(post.status);
    setPostAttachments(
      post.attachments.map((a) => ({
        kind: a.kind,
        fileName: a.fileName,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        url: a.url,
        caption: a.caption,
        storageProvider: a.storageProvider,
      }))
    );
    setSelectedGroupIds(post.selectedGroupIds || []);
    setTab('create-post');
  };

  const handleUploadPostFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    setUploadingFiles(true);
    try {
      const added: Array<Omit<PostAttachmentRecord, 'id' | 'createdAt' | 'postId'>> = [];
      for (const file of files.slice(0, 10)) {
        const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
        const isImg = file.type.startsWith('image/');
        if (!isPdf && !isImg) {
          showToast('error', `Unsupported file: ${file.name}. Use JPG, PNG, WebP, GIF, or PDF.`);
          continue;
        }
        const dataUrl = await fileToDataUrl(file);
        const uploaded = await uploadWebsiteAttachmentApi({ dataUrl, fileName: file.name });
        added.push(uploaded);
      }
      if (added.length > 0) {
        setPostAttachments((prev) => [...prev, ...added]);
        showToast('success', `${added.length} file(s) uploaded securely.`);
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setUploadingFiles(false);
    }
  };

  const handleSavePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postTitle.trim()) {
      showToast('error', 'Please enter a title.');
      return;
    }
    setSavingPost(true);
    try {
      if (editingPostId) {
        const res = await updateWebsitePostApi(editingPostId, {
          category: postCategory,
          title: postTitle.trim(),
          description: postDesc.trim(),
          className: postClass,
          subject: postSubject.trim(),
          eventDate: postEventDate,
          publishDate: postPublishDate,
          status: postStatus,
          attachments: postAttachments,
          selectedGroupIds,
        });
        showToast('success', `Post "${res.post.title}" updated.`);
        await loadAll();
        if (selectedGroupIds.length > 0 && res.post.status === 'Published') {
          const q = await fetchPostShareQueueApi(res.post.id);
          setActiveShareModal(q);
        }
        resetPostForm('General Notice');
        setTab('history');
      } else {
        const res = await createWebsitePostApi({
          category: postCategory,
          title: postTitle.trim(),
          description: postDesc.trim(),
          className: postClass,
          subject: postSubject.trim(),
          eventDate: postEventDate,
          publishDate: postPublishDate,
          status: postStatus,
          attachments: postAttachments,
          selectedGroupIds,
          autoSendWhatsApp: postStatus === 'Published' && selectedGroupIds.length > 0,
        });
        const sentCount = (res.dispatchResults || []).filter((d) => d.status === 'Shared').length;
        showToast(
          'success',
          `${res.post.category} "${res.post.title}" ${
            res.post.status === 'Published' ? 'website par publish ho gaya' : 'save ho gaya'
          }${sentCount > 0 ? ` aur ${sentCount} WhatsApp group(s) me auto-send bhi ho gaya!` : '.'}`
        );
        await loadAll();
        resetPostForm(postCategory);
        // After publishing, show WhatsApp sharing panel right away when groups were manually selected!
        if (res.post.status === 'Published' && res.shareQueue.length > 0) {
          setActiveShareModal({
            post: res.post,
            postUrl: res.postUrl,
            queue: res.shareQueue,
          });
        }
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not save post.');
    } finally {
      setSavingPost(false);
    }
  };

  const openShareModalForPost = async (post: WebsitePostRecord) => {
    try {
      const q = await fetchPostShareQueueApi(post.id);
      setActiveShareModal(q);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not load share queue.');
    }
  };

  const togglePostPublish = async (post: WebsitePostRecord) => {
    const next: PostStatus = post.status === 'Published' ? 'Unpublished' : 'Published';
    try {
      await updateWebsitePostApi(post.id, { status: next });
      showToast('success', `Post marked ${next}.`);
      await loadAll();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Status change failed.');
    }
  };

  const handleDeletePost = async (id: string) => {
    try {
      await deleteWebsitePostApi(id);
      setDeleteConfirmId(null);
      showToast('success', 'Post deleted permanently.');
      await loadAll();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleUploadGalleryPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    setUploadingGal(true);
    try {
      const added: Array<{
        fileName: string;
        mimeType: string;
        sizeBytes: number;
        url: string;
        storageProvider?: 'imagekit' | 'turso';
      }> = [];
      for (const file of files.slice(0, 12)) {
        if (!file.type.startsWith('image/')) continue;
        const dataUrl = await fileToDataUrl(file);
        const up = await uploadWebsiteAttachmentApi({ dataUrl, fileName: file.name });
        if (up.kind === 'image') added.push(up);
      }
      if (added.length > 0) {
        setGalPhotos((prev) => [...prev, ...added]);
        showToast('success', `${added.length} photo(s) uploaded.`);
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploadingGal(false);
    }
  };

  const handleCreateAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!galTitle.trim() || galPhotos.length === 0) {
      showToast('error', 'Please enter an album title and upload at least one photo.');
      return;
    }
    setSavingGal(true);
    try {
      await createGalleryAlbumApi({
        title: galTitle.trim(),
        description: galDesc.trim(),
        eventDate: galDate,
        status: galStatus,
        photos: galPhotos,
      });
      setGalTitle('');
      setGalDesc('');
      setGalDate(todayIso());
      setGalPhotos([]);
      showToast('success', 'Photo gallery album saved!');
      await loadAll();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not save album.');
    } finally {
      setSavingGal(false);
    }
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim() || !groupLink.trim()) {
      showToast('error', 'Group name and WhatsApp invite link are required.');
      return;
    }
    setSavingGroup(true);
    try {
      if (groupEditId) {
        await updateWhatsAppGroupApi(groupEditId, {
          name: groupName.trim(),
          category: groupCat,
          subLabel: groupSubLabel.trim(),
          inviteLink: groupLink.trim(),
          groupJid: groupJid.trim(),
          isActive: groupActive,
        });
        showToast('success', 'WhatsApp group updated.');
      } else {
        await createWhatsAppGroupApi({
          name: groupName.trim(),
          category: groupCat,
          subLabel: groupSubLabel.trim(),
          inviteLink: groupLink.trim(),
          groupJid: groupJid.trim(),
          isActive: groupActive,
        });
        showToast('success', 'WhatsApp group added.');
      }
      setGroupEditId(null);
      setGroupName('');
      setGroupSubLabel('');
      setGroupLink('');
      setGroupJid('');
      setGroupActive(true);
      await loadAll();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not save group.');
    } finally {
      setSavingGroup(false);
    }
  };

  const activeSelectableGroups = useMemo(() => {
    return groups.filter((g) => {
      if (!g.isActive) return false;
      if (waGroupFilterCat !== 'ALL' && g.category !== waGroupFilterCat) return false;
      return true;
    });
  }, [groups, waGroupFilterCat]);

  const filteredPosts = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    return posts.filter((p) => {
      if (tab === 'notices' && !NOTICE_CATS.has(p.category)) return false;
      if (tab === 'homework' && p.category !== 'Homework') return false;
      if (tab === 'exams' && p.category !== 'Exam Notice') return false;
      if (tab === 'holidays' && p.category !== 'Holiday Notice') return false;
      if (listClassFilter !== 'ALL' && (p.className || '').toUpperCase() !== listClassFilter.toUpperCase()) {
        return false;
      }
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.subject.toLowerCase().includes(q) ||
        p.className.toLowerCase().includes(q)
      );
    });
  }, [posts, tab, listSearch, listClassFilter]);

  const filteredGroups = useMemo(() => {
    return groups.filter((g) => groupFilterCat === 'ALL' || g.category === groupFilterCat);
  }, [groups, groupFilterCat]);

  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast('success', `${label} copied.`);
    } catch {
      showToast('error', 'Copy failed.');
    }
  };

  const renderPostCards = (items: WebsitePostRecord[]) => {
    if (items.length === 0) {
      return (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          No posts found in this section yet. Click <strong>Create New Post</strong> to publish one.
        </div>
      );
    }
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {items.map((post) => {
          const url = `${window.location.origin}/post/${encodeURIComponent(post.slug)}`;
          const firstImg = post.attachments.find((a) => a.kind === 'image');
          const pdfCount = post.attachments.filter((a) => a.kind === 'pdf').length;
          return (
            <div
              key={post.id}
              className="rounded-2xl bg-white border border-slate-200 p-4 flex flex-col gap-3 shadow-2xs"
            >
              <div className="flex items-start gap-3">
                {firstImg && (
                  <img
                    src={firstImg.url}
                    alt={post.title}
                    className="w-16 h-16 rounded-xl object-cover border border-slate-200 shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-blue-50 text-[#0b245b] px-2 py-0.5 text-[10px] font-bold">
                      {post.category}
                    </span>
                    {post.className && (
                      <span className="rounded-md bg-amber-50 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
                        {post.className}
                      </span>
                    )}
                    <span
                      className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                        post.status === 'Published'
                          ? 'bg-emerald-50 text-emerald-700'
                          : post.status === 'Draft'
                          ? 'bg-slate-100 text-slate-700'
                          : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {post.status}
                    </span>
                  </div>
                  <h4 className="text-sm font-extrabold text-[#0b245b] mt-1 line-clamp-1">
                    {post.title}
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{post.description}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span>{post.publishDate}</span>
                  {post.subject && <span>· {post.subject}</span>}
                  {pdfCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                      <FileText className="w-3 h-3" /> {pdfCount} PDF
                    </span>
                  )}
                  <span>· {post.selectedGroupIds.length} WA group(s)</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openShareModalForPost(post)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-2 py-1 text-[11px] font-bold hover:bg-emerald-700 cursor-pointer"
                  >
                    <MessageCircle className="w-3 h-3" /> Share
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditPost(post)}
                    className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-[#0b245b] hover:bg-slate-50 cursor-pointer"
                    title="Edit"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => togglePostPublish(post)}
                    className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-amber-700 hover:bg-amber-50 cursor-pointer"
                    title={post.status === 'Published' ? 'Unpublish' : 'Publish'}
                  >
                    {post.status === 'Published' ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                  {post.status === 'Published' && (
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-[#0b245b] hover:bg-blue-50"
                      title="Open public post URL"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  {deleteConfirmId === post.id ? (
                    <button
                      type="button"
                      onClick={() => handleDeletePost(post.id)}
                      className="rounded-lg bg-rose-600 text-white px-2 py-1 text-[11px] font-bold cursor-pointer"
                    >
                      Confirm Delete
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmId(post.id)}
                      className="p-1.5 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Delete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="rounded-3xl bg-[#0b245b] text-white p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#e5a91f]">
            <Megaphone className="w-3.5 h-3.5" />
            {schoolName} · Website Publishing &amp; WhatsApp Hub
          </div>
          <h2 className="text-xl sm:text-2xl font-black tracking-tight mt-1">
            Notices, Homework, Gallery &amp; WhatsApp Share Control
          </h2>
          <p className="text-xs text-blue-100 mt-1">
            Publish updates to the public website with manual WhatsApp group selection — zero auto-send, private admin group links.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            resetPostForm('General Notice');
            setTab('create-post');
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-[#e5a91f] text-[#0b245b] px-4 py-2.5 text-xs sm:text-sm font-extrabold hover:bg-[#f2ba34] cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Create New Post
        </button>
      </div>

      {toast && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs font-bold flex items-center justify-between gap-3 ${
            toast.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
              : 'bg-rose-50 text-rose-900 border border-rose-200'
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Horizontal Nav */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {HUB_NAV.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setListSearch('');
                setListClassFilter('ALL');
                setTab(item.id);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition ${
                active
                  ? 'bg-[#0b245b] text-white shadow-2xs'
                  : 'bg-white border border-slate-200 text-slate-600 hover:text-[#0b245b]'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#e5a91f]' : 'text-slate-400'}`} />
              {item.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-12 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading Website Hub...
        </div>
      ) : (
        <>
          {/* 1. OVERVIEW */}
          {tab === 'overview' && overview && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {[
                  { label: 'Published Posts', value: overview.publishedPosts, tone: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
                  { label: 'Notices', value: overview.noticeCount, tone: 'text-[#0b245b] bg-blue-50 border-blue-200' },
                  { label: 'Homework Posts', value: overview.homeworkCount, tone: 'text-indigo-700 bg-indigo-50 border-indigo-200' },
                  { label: 'Active WA Groups', value: overview.activeGroups, tone: 'text-amber-800 bg-amber-50 border-amber-200' },
                  { label: 'Exam Updates', value: overview.examCount, tone: 'text-slate-800 bg-white border-slate-200' },
                  { label: 'Holidays', value: overview.holidayCount, tone: 'text-slate-800 bg-white border-slate-200' },
                  { label: 'Gallery Albums', value: overview.publishedAlbums, tone: 'text-slate-800 bg-white border-slate-200' },
                  { label: 'Pending WA Shares', value: overview.pendingShares, tone: 'text-rose-700 bg-rose-50 border-rose-200' },
                ].map((card) => (
                  <div key={card.label} className={`rounded-2xl border p-4 ${card.tone}`}>
                    <p className="text-[11px] font-bold uppercase opacity-80">{card.label}</p>
                    <p className="text-2xl font-black mt-1">{card.value}</p>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    resetPostForm('General Notice');
                    setTab('create-post');
                  }}
                  className="rounded-xl bg-[#0b245b] text-white px-4 py-2 text-xs font-bold cursor-pointer"
                >
                  + New Notice
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetPostForm('Homework');
                    setTab('create-post');
                  }}
                  className="rounded-xl bg-indigo-600 text-white px-4 py-2 text-xs font-bold cursor-pointer"
                >
                  + Post Homework
                </button>
                <button
                  type="button"
                  onClick={() => setTab('gallery')}
                  className="rounded-xl bg-emerald-600 text-white px-4 py-2 text-xs font-bold cursor-pointer"
                >
                  + Upload Photos
                </button>
                <button
                  type="button"
                  onClick={() => setTab('whatsapp-groups')}
                  className="rounded-xl border border-slate-200 bg-white text-[#0b245b] px-4 py-2 text-xs font-bold cursor-pointer"
                >
                  Manage {overview.totalGroups} WA Groups
                </button>
              </div>
              <div className="space-y-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                  Recent Posts
                </h3>
                {renderPostCards(posts.slice(0, 6))}
              </div>
            </div>
          )}

          {/* 2. CREATE / EDIT POST */}
          {tab === 'create-post' && (
            <form
              onSubmit={handleSavePost}
              className="rounded-3xl bg-white border border-slate-200 p-5 sm:p-6 space-y-5 shadow-2xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <h3 className="text-base font-extrabold text-[#0b245b]">
                  {editingPostId ? 'Edit Post' : 'Create New Post / Notice / Homework'}
                </h3>
                {editingPostId && (
                  <button
                    type="button"
                    onClick={() => resetPostForm('General Notice')}
                    className="text-xs font-bold text-slate-600 hover:text-rose-600 cursor-pointer"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Post Category *</label>
                  <select
                    value={postCategory}
                    onChange={(e) => setPostCategory(e.target.value as PostCategory)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium bg-white"
                  >
                    {POST_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Class Selection (Optional)
                  </label>
                  <select
                    value={postClass}
                    onChange={(e) => setPostClass(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
                  >
                    <option value="">All Classes / General</option>
                    {classOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Subject (Optional — Homework)
                  </label>
                  <input
                    type="text"
                    value={postSubject}
                    onChange={(e) => setPostSubject(e.target.value)}
                    placeholder="e.g. Mathematics, Science"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">Post Title *</label>
                  <input
                    type="text"
                    required
                    maxLength={180}
                    value={postTitle}
                    onChange={(e) => setPostTitle(e.target.value)}
                    placeholder="Enter clear notice or homework title..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Publish Date *</label>
                  <input
                    type="date"
                    required
                    value={postPublishDate}
                    onChange={(e) => setPostPublishDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Event / Exam / Holiday Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={postEventDate}
                    onChange={(e) => setPostEventDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Post Status</label>
                  <select
                    value={postStatus}
                    onChange={(e) => setPostStatus(e.target.value as PostStatus)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white font-semibold"
                  >
                    <option value="Published">Published (Live on Website)</option>
                    <option value="Draft">Draft (Admin Only)</option>
                    <option value="Unpublished">Unpublished</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Description *</label>
                <textarea
                  rows={5}
                  value={postDesc}
                  onChange={(e) => setPostDesc(e.target.value)}
                  placeholder="Write full notice, homework instructions, exam schedule, or holiday announcement..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
                />
              </div>

              {/* Attachments */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-extrabold text-[#0b245b]">
                      Upload Multiple Images &amp; PDF Documents
                    </p>
                    <p className="text-[11px] text-slate-500">
                      JPG, PNG, WebP, GIF (max 5 MB each) · PDF (max 8 MB each)
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b245b] text-white px-3.5 py-2 text-xs font-bold cursor-pointer hover:bg-[#081b45]">
                    {uploadingFiles ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    {uploadingFiles ? 'Uploading...' : 'Add Files'}
                    <input
                      type="file"
                      multiple
                      accept="image/*,application/pdf"
                      onChange={handleUploadPostFiles}
                      className="hidden"
                      disabled={uploadingFiles}
                    />
                  </label>
                </div>
                {postAttachments.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {postAttachments.map((att, idx) => (
                      <div
                        key={`${att.url}_${idx}`}
                        className="flex items-center gap-2 rounded-xl bg-white border border-slate-200 px-2.5 py-1.5 text-xs"
                      >
                        {att.kind === 'image' ? (
                          <img src={att.url} alt="" className="w-8 h-8 rounded object-cover" />
                        ) : (
                          <FileText className="w-5 h-5 text-rose-600" />
                        )}
                        <span className="max-w-[160px] truncate font-medium">{att.fileName}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setPostAttachments((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Manual WhatsApp Group Selection (NEVER auto-selected!) */}
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-extrabold text-emerald-950 flex items-center gap-1.5">
                      <MessageCircle className="w-4 h-4 text-emerald-600" />
                      Manual WhatsApp Group Selection ({selectedGroupIds.length} selected)
                    </h4>
                    <p className="text-[11px] text-emerald-800">
                      No group is auto-selected. Manually tick the exact groups where you want to share this post.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      value={waGroupFilterCat}
                      onChange={(e) => setWaGroupFilterCat(e.target.value)}
                      className="rounded-lg border border-emerald-200 bg-white px-2 py-1 text-[11px] font-bold text-slate-700"
                    >
                      <option value="ALL">All Categories</option>
                      {WHATSAPP_GROUP_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const visibleIds = activeSelectableGroups.map((g) => g.id);
                        setSelectedGroupIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
                      }}
                      className="rounded-lg bg-white border border-emerald-200 px-2.5 py-1 text-[11px] font-bold text-emerald-800 cursor-pointer"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedGroupIds([])}
                      className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-600 cursor-pointer"
                    >
                      Deselect All
                    </button>
                  </div>
                </div>

                {activeSelectableGroups.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No active WhatsApp groups in this category yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {activeSelectableGroups.map((g) => {
                      const checked = selectedGroupIds.includes(g.id);
                      return (
                        <label
                          key={g.id}
                          className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs cursor-pointer transition ${
                            checked
                              ? 'bg-[#0b245b] text-white border-[#0b245b] shadow-2xs'
                              : 'bg-white text-slate-800 border-slate-200 hover:border-emerald-400'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedGroupIds((prev) =>
                                prev.includes(g.id)
                                  ? prev.filter((id) => id !== g.id)
                                  : [...prev, g.id]
                              )
                            }
                            className="mt-0.5 accent-[#e5a91f] shrink-0"
                          />
                          <span className="min-w-0">
                            <span className="font-bold block leading-tight">{g.name}</span>
                            <span
                              className={`text-[10px] ${
                                checked ? 'text-amber-300' : 'text-slate-500'
                              }`}
                            >
                              {g.subLabel || g.category}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={savingPost || uploadingFiles}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-3 text-sm font-extrabold disabled:opacity-50 cursor-pointer shadow-sm"
              >
                {savingPost ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                {editingPostId
                  ? 'Save Changes'
                  : postStatus === 'Published' && selectedGroupIds.length > 0
                  ? `Publish on Website + Send to ${selectedGroupIds.length} WhatsApp Group(s)`
                  : postStatus === 'Published'
                  ? 'Publish on Website'
                  : 'Save Draft'}
              </button>
            </form>
          )}

          {/* 3–6. NOTICES / HOMEWORK / EXAMS / HOLIDAYS */}
          {(tab === 'notices' || tab === 'homework' || tab === 'exams' || tab === 'holidays') && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-2xl p-3">
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
                  <div className="relative flex-1 max-w-xs">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={listSearch}
                      onChange={(e) => setListSearch(e.target.value)}
                      placeholder="Search title, subject, class..."
                      className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-1.5 text-xs"
                    />
                  </div>
                  <select
                    value={listClassFilter}
                    onChange={(e) => setListClassFilter(e.target.value)}
                    className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs bg-white font-semibold"
                  >
                    <option value="ALL">All Classes</option>
                    {classOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const preset: PostCategory =
                      tab === 'homework'
                        ? 'Homework'
                        : tab === 'exams'
                        ? 'Exam Notice'
                        : tab === 'holidays'
                        ? 'Holiday Notice'
                        : 'General Notice';
                    resetPostForm(preset);
                    setTab('create-post');
                  }}
                  className="rounded-xl bg-[#0b245b] text-white px-3.5 py-2 text-xs font-bold cursor-pointer"
                >
                  + Add{' '}
                  {tab === 'homework'
                    ? 'Homework'
                    : tab === 'exams'
                    ? 'Exam Update'
                    : tab === 'holidays'
                    ? 'Holiday'
                    : 'Notice'}
                </button>
              </div>
              {renderPostCards(filteredPosts)}
            </div>
          )}

          {/* 7. PHOTO GALLERY */}
          {tab === 'gallery' && (
            <div className="space-y-5">
              <form
                onSubmit={handleCreateAlbum}
                className="rounded-3xl bg-white border border-slate-200 p-5 space-y-4"
              >
                <h3 className="text-base font-extrabold text-[#0b245b]">Create Photo Album</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    value={galTitle}
                    onChange={(e) => setGalTitle(e.target.value)}
                    placeholder="Album Title (e.g. Annual Day 2026)"
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
                  />
                  <input
                    type="date"
                    value={galDate}
                    onChange={(e) => setGalDate(e.target.value)}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                  <select
                    value={galStatus}
                    onChange={(e) => setGalStatus(e.target.value as 'Published' | 'Draft')}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white"
                  >
                    <option value="Published">Published</option>
                    <option value="Draft">Draft</option>
                  </select>
                </div>
                <textarea
                  rows={2}
                  value={galDesc}
                  onChange={(e) => setGalDesc(e.target.value)}
                  placeholder="Short description of the event..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b245b] text-white px-4 py-2 text-xs font-bold cursor-pointer">
                    {uploadingGal ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    {uploadingGal ? 'Uploading Photos...' : 'Upload Multiple Photos'}
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      onChange={handleUploadGalleryPhotos}
                      className="hidden"
                      disabled={uploadingGal}
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={savingGal || uploadingGal || galPhotos.length === 0}
                    className="rounded-xl bg-emerald-600 text-white px-5 py-2 text-xs font-extrabold disabled:opacity-50 cursor-pointer"
                  >
                    {savingGal ? 'Saving...' : `Publish Album (${galPhotos.length} photos)`}
                  </button>
                </div>
                {galPhotos.length > 0 && (
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {galPhotos.map((ph, idx) => (
                      <div key={`${ph.url}_${idx}`} className="relative rounded-xl overflow-hidden border border-slate-200 aspect-square">
                        <img src={ph.url} alt="" className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() => setGalPhotos((prev) => prev.filter((_, i) => i !== idx))}
                          className="absolute top-1 right-1 bg-rose-600 text-white rounded-full p-0.5 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </form>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {albums.map((album) => {
                  const shareUrl = `${window.location.origin}/#gallery`;
                  const waText = `${schoolName} — Photo Gallery\n${album.title}\n${album.description}\nView: ${shareUrl}`;
                  return (
                    <div key={album.id} className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-2xs">
                      {album.photos[0] && (
                        <img
                          src={album.photos[0].url}
                          alt={album.title}
                          className="w-full h-44 object-cover"
                        />
                      )}
                      <div className="p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-[#0b245b]">
                            {album.photos.length} photos · {album.eventDate}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                              album.status === 'Published'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {album.status}
                          </span>
                        </div>
                        <h4 className="text-sm font-extrabold text-[#0b245b]">{album.title}</h4>
                        <p className="text-xs text-slate-500 line-clamp-2">{album.description}</p>
                        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                          <a
                            href={`https://wa.me/?text=${encodeURIComponent(waText)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-bold"
                          >
                            <MessageCircle className="w-3 h-3" /> Share
                          </a>
                          <button
                            type="button"
                            onClick={async () => {
                              await updateGalleryAlbumApi(album.id, {
                                status: album.status === 'Published' ? 'Draft' : 'Published',
                              });
                              await loadAll();
                            }}
                            className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-bold text-slate-700 cursor-pointer"
                          >
                            {album.status === 'Published' ? 'Unpublish' : 'Publish'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteGalleryAlbumApi(album.id);
                              await loadAll();
                              showToast('success', 'Album deleted.');
                            }}
                            className="ml-auto p-1 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 8. WHATSAPP GROUP MANAGEMENT */}
          {tab === 'whatsapp-groups' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-[#0b245b] flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                <span>
                  <strong>Private Admin Directory:</strong> All WhatsApp invite links are stored securely on the server database and never shown on the public website or public JS.
                </span>
              </div>

              {/* Auto-Send Gateway Status */}
              <div
                className={`rounded-2xl border px-4 py-3 text-xs ${
                  gatewayStatus?.configured
                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                    : 'border-amber-200 bg-amber-50/80 text-amber-950'
                }`}
              >
                {gatewayStatus?.configured ? (
                  <>
                    <strong>Auto-Send Gateway Active ({gatewayStatus.provider}):</strong>{' '}
                    Endpoint <code>{gatewayStatus.webhookHost || 'api.green-api.com'}</code> connected ·{' '}
                    <strong>{gatewayStatus.mappedGroupsCount}/{gatewayStatus.totalActiveGroups}</strong> groups have a Group ID (<code>@g.us</code>).
                  </>
                ) : (
                  <>
                    <strong>Auto-Send Gateway Setup Optional:</strong> Direct background sending into WhatsApp groups ke liye Settings → Secrets me <code>WHATSAPP_GROUP_WEBHOOK_URL</code> (aur zarurat ho to <code>WHATSAPP_GATEWAY_PROVIDER</code> / <code>WHATSAPP_GROUP_WEBHOOK_TOKEN</code> / <code>WHATSAPP_INSTANCE_ID</code>) lagayein. Uske baad har group ka <strong>Group ID (@g.us)</strong> yahan save karein — tab website se publish karte hi message website + WhatsApp dono me automatically jayega!
                  </>
                )}
              </div>

              {canManageGroups && (
                <form
                  onSubmit={handleSaveGroup}
                  className="rounded-3xl bg-white border border-slate-200 p-5 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-extrabold text-[#0b245b]">
                      {groupEditId ? 'Edit WhatsApp Group' : 'Add New WhatsApp Group'}
                    </h3>
                    {groupEditId && (
                      <button
                        type="button"
                        onClick={() => {
                          setGroupEditId(null);
                          setGroupName('');
                          setGroupSubLabel('');
                          setGroupLink('');
                          setGroupJid('');
                          setGroupActive(true);
                        }}
                        className="text-xs font-bold text-slate-500 cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
                    <input
                      type="text"
                      required
                      value={groupName}
                      onChange={(e) => setGroupName(e.target.value)}
                      placeholder="Group Name (e.g. Parents Group)"
                      className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                    />
                    <select
                      value={groupCat}
                      onChange={(e) => setGroupCat(e.target.value as WhatsAppGroupCategory)}
                      className="rounded-xl border border-slate-200 px-3 py-2 text-xs bg-white"
                    >
                      {WHATSAPP_GROUP_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={groupSubLabel}
                      onChange={(e) => setGroupSubLabel(e.target.value)}
                      placeholder="Sub-label (e.g. Class VIII)"
                      className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                    <input
                      type="url"
                      required
                      value={groupLink}
                      onChange={(e) => setGroupLink(e.target.value)}
                      placeholder="https://chat.whatsapp.com/..."
                      className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
                    />
                    <input
                      type="text"
                      value={groupJid}
                      onChange={(e) => setGroupJid(e.target.value)}
                      placeholder="Group ID (optional): 12036...@g.us"
                      className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-mono"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={groupActive}
                        onChange={(e) => setGroupActive(e.target.checked)}
                        className="accent-emerald-600"
                      />
                      Active Group
                    </label>
                    <button
                      type="submit"
                      disabled={savingGroup}
                      className="rounded-xl bg-[#0b245b] text-white px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {savingGroup ? 'Saving...' : groupEditId ? 'Update Group' : '+ Save Group'}
                    </button>
                  </div>
                </form>
              )}

              <div className="flex flex-wrap items-center gap-1.5">
                {['ALL', ...WHATSAPP_GROUP_CATEGORIES].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setGroupFilterCat(c)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold border cursor-pointer ${
                      groupFilterCat === c
                        ? 'bg-[#0b245b] text-white border-[#0b245b]'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    {c === 'ALL' ? `All (${groups.length})` : c}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {filteredGroups.map((g, idx) => (
                  <div
                    key={g.id}
                    className={`rounded-2xl border p-4 bg-white space-y-2 ${
                      g.isActive ? 'border-slate-200' : 'border-slate-200 opacity-65'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[10px] font-mono text-slate-400">#{idx + 1}</span>
                        <h4 className="text-sm font-extrabold text-[#0b245b] truncate">{g.name}</h4>
                        <p className="text-[11px] text-slate-500">
                          {g.category}
                          {g.subLabel && g.subLabel !== g.category ? ` · ${g.subLabel}` : ''}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          g.isActive
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {g.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    {canManageGroups && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                        {g.inviteLink && (
                          <>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(g.inviteLink, 'Invite link')}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-bold text-slate-700 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" /> Copy Link
                            </button>
                            <a
                              href={g.inviteLink.startsWith('https://chat.whatsapp.com/') ? g.inviteLink : '#'}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-2 py-1 text-[11px] font-bold"
                            >
                              <ExternalLink className="w-3 h-3" /> Join
                            </a>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setGroupEditId(g.id);
                            setGroupName(g.name);
                            setGroupCat(g.category);
                            setGroupSubLabel(g.subLabel);
                            setGroupLink(g.inviteLink);
                            setGroupJid(g.groupJid || '');
                            setGroupActive(g.isActive);
                          }}
                          className="p-1 rounded-lg border border-slate-200 text-slate-600 hover:text-[#0b245b] cursor-pointer"
                          title="Edit"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await updateWhatsAppGroupApi(g.id, { isActive: !g.isActive });
                            await loadAll();
                          }}
                          className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-bold text-amber-800 cursor-pointer"
                        >
                          {g.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteWhatsAppGroupApi(g.id);
                            await loadAll();
                            showToast('success', 'Group deleted.');
                          }}
                          className="ml-auto p-1 rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 9. POST HISTORY & WHATSAPP SHARE AUDIT */}
          {tab === 'history' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setHistorySubTab('posts')}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer ${
                    historySubTab === 'posts'
                      ? 'bg-[#0b245b] text-white'
                      : 'bg-white border border-slate-200 text-slate-700'
                  }`}
                >
                  All Posts ({posts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setHistorySubTab('shares')}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer ${
                    historySubTab === 'shares'
                      ? 'bg-[#0b245b] text-white'
                      : 'bg-white border border-slate-200 text-slate-700'
                  }`}
                >
                  WhatsApp Share History ({shareHistory.length})
                </button>
              </div>
              {historySubTab === 'posts' ? (
                renderPostCards(posts)
              ) : (
                <div className="rounded-2xl bg-white border border-slate-200 overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                      <tr>
                        <th className="px-4 py-3">Post</th>
                        <th className="px-4 py-3">WhatsApp Group</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Updated By</th>
                        <th className="px-4 py-3 text-right">Manual Update</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {shareHistory.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                            No WhatsApp share records yet.
                          </td>
                        </tr>
                      ) : (
                        shareHistory.map((h) => (
                          <tr key={h.id}>
                            <td className="px-4 py-3">
                              <p className="font-bold text-[#0b245b]">{h.postTitle || 'Deleted Post'}</p>
                              <p className="text-[10px] text-slate-500">{h.postCategory}</p>
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-semibold text-slate-800">{h.groupName}</p>
                              <p className="text-[10px] text-slate-500">{h.groupSubLabel || h.groupCategory}</p>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  h.status === 'Shared'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : h.status === 'Failed'
                                    ? 'bg-rose-50 text-rose-700'
                                    : 'bg-amber-50 text-amber-800'
                                }`}
                              >
                                {h.status}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-slate-500">{h.updatedBy}</td>
                            <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                              {(['Pending', 'Shared', 'Failed'] as WhatsAppShareStatus[]).map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={async () => {
                                    await updateShareHistoryStatusApi(h.id, st);
                                    await loadAll();
                                    showToast('success', `Updated to ${st}.`);
                                  }}
                                  className={`rounded px-2 py-0.5 text-[10px] font-bold border cursor-pointer ${
                                    h.status === st
                                      ? 'bg-[#0b245b] text-white border-[#0b245b]'
                                      : 'bg-white text-slate-600 border-slate-200'
                                  }`}
                                >
                                  {st}
                                </button>
                              ))}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 10. ADMIN SETTINGS */}
          {tab === 'settings' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
                <h3 className="text-sm font-extrabold text-[#0b245b]">Public Website Links</h3>
                <div className="text-xs space-y-2 text-slate-600">
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 p-2.5">
                    <span className="font-mono truncate">{window.location.origin}/#notices</span>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(`${window.location.origin}/#notices`, 'Notices URL')}
                      className="text-[#0b245b] font-bold cursor-pointer"
                    >
                      Copy
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 p-2.5">
                    <span className="font-mono truncate">{window.location.origin}/#homework</span>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(`${window.location.origin}/#homework`, 'Homework URL')}
                      className="text-[#0b245b] font-bold cursor-pointer"
                    >
                      Copy
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 p-2.5">
                    <span className="font-mono truncate">{window.location.origin}/#gallery</span>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(`${window.location.origin}/#gallery`, 'Gallery URL')}
                      className="text-[#0b245b] font-bold cursor-pointer"
                    >
                      Copy
                    </button>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
                <h3 className="text-sm font-extrabold text-[#0b245b]">Security &amp; Signed-in Admin</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Signed in as <strong>{authUser.name}</strong> ({authUser.role}). All 16+ WhatsApp group invite links stay strictly private on the server database and require administrator authorization.
                </p>
                {onOpenPortalSettings && (
                  <button
                    type="button"
                    onClick={onOpenPortalSettings}
                    className="rounded-xl bg-[#0b245b] text-white px-4 py-2 text-xs font-bold cursor-pointer"
                  >
                    Open Full Portal Settings
                  </button>
                )}
              </div>
              <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3 md:col-span-2">
                <h3 className="text-sm font-extrabold text-[#0b245b]">
                  WhatsApp Group Auto-Send Gateway ({gatewayStatus?.configured ? 'Connected' : 'Not Connected'})
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Jab aap website se <strong>Notice, Homework ya Message</strong> publish karte hain, toh wo website par turant live ho jata hai. Agar aap chahte hain ki wahi message seedhe aapke selected WhatsApp groups me <strong>automatically</strong> chala jaye, to server <strong>Settings → Secrets</strong> me ye env vars set karein (secret values kabhi browser me store nahi hoti):
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
                  <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                    <strong>WHATSAPP_GATEWAY_PROVIDER</strong>=webhook | greenapi | ultramsg | evolution
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                    <strong>WHATSAPP_GROUP_WEBHOOK_URL</strong>=https://...
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                    <strong>WHATSAPP_GROUP_WEBHOOK_TOKEN</strong>=your-api-token
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                    <strong>WHATSAPP_INSTANCE_ID</strong>=optional-instance-id
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {activeShareModal && (
        <WhatsAppShareQueuePanel
          post={activeShareModal.post}
          postUrl={activeShareModal.postUrl}
          queue={activeShareModal.queue}
          allGroups={groups}
          canManageGroups={canManageGroups}
          gatewayStatus={gatewayStatus}
          onQueueChange={(next) =>
            setActiveShareModal((prev) => (prev ? { ...prev, queue: next } : null))
          }
          onClose={() => {
            setActiveShareModal(null);
            void loadAll();
          }}
          onToast={showToast}
        />
      )}
    </div>
  );
};
