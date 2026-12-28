import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Film,
  Globe2,
  GraduationCap,
  Link2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type { AuthUser, SchoolClass } from '../../types/school';
import {
  buildYouTubeThumbnailUrl,
  formatFileSizeLabel,
  parseGoogleDriveFileId,
  parseYouTubeVideoId,
  VIDEO_CATEGORIES,
  type SchoolVideoRecord,
  type VideoCategory,
  type VideoScope,
} from '../../types/videos';
import {
  createVideoApi,
  deleteVideoApi,
  fetchVideosApi,
  requestVideoUploadAuthApi,
  updateVideoApi,
  uploadVideoDirectlyToImageKit,
} from '../../services/videoApiClient';
import { VideoPlayerModal } from './VideoPlayerModal';

interface SchoolVideosViewProps {
  authUser: AuthUser;
  classes: SchoolClass[];
}

export const SchoolVideosView: React.FC<SchoolVideosViewProps> = ({ authUser, classes }) => {
  const [videos, setVideos] = useState<SchoolVideoRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [imagekitConfigured, setImagekitConfigured] = useState(true);
  const [canUploadAll, setCanUploadAll] = useState(false);
  const [canManage, setCanManage] = useState(false);

  // Filters
  const [activeScopeTab, setActiveScopeTab] = useState<'all_view' | VideoScope>('all_view');
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  // Modals
  const [playingVideo, setPlayingVideo] = useState<SchoolVideoRecord | null>(null);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [editingVideo, setEditingVideo] = useState<SchoolVideoRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SchoolVideoRecord | null>(null);

  // Upload / Edit Form State
  const [formScope, setFormScope] = useState<VideoScope>('class');
  const [formSourceMode, setFormSourceMode] = useState<'file' | 'link'>('file');
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formClassName, setFormClassName] = useState('');
  const [formSubject, setFormSubject] = useState('');
  const [formCategory, setFormCategory] = useState<VideoCategory>('Lecture / Class');
  const [formLinkUrl, setFormLinkUrl] = useState('');
  const [formIsPublic, setFormIsPublic] = useState(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadPct, setUploadPct] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const classOptions = useMemo(() => {
    const names = classes
      .slice()
      .sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
      .map((c) => c.name)
      .filter(Boolean);
    if (authUser.role === 'super_admin' || authUser.isDirectorOrPrincipal) return names;
    const allowed = new Set<string>();
    if (authUser.assignedClass) allowed.add(authUser.assignedClass.trim().toUpperCase());
    for (const c of authUser.assignedClasses || []) {
      if (c) allowed.add(c.trim().toUpperCase());
    }
    const filtered = names.filter((n) => allowed.has(n.trim().toUpperCase()));
    return filtered.length > 0 ? filtered : names;
  }, [classes, authUser]);

  const loadVideos = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchVideosApi();
      setVideos(res.videos || []);
      setImagekitConfigured(Boolean(res.imagekitConfigured));
      setCanUploadAll(Boolean(res.canUploadAll));
      setCanManage(Boolean(res.canManage));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load school videos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadVideos();
  }, [loadVideos]);

  const openNewVideoModal = (preferredScope?: VideoScope) => {
    const nextScope: VideoScope =
      preferredScope === 'all' && canUploadAll
        ? 'all'
        : preferredScope === 'class'
          ? 'class'
          : canUploadAll
            ? 'all'
            : 'class';
    setEditingVideo(null);
    setFormScope(nextScope);
    setFormSourceMode(imagekitConfigured ? 'file' : 'link');
    setFormTitle('');
    setFormDescription('');
    setFormClassName(classOptions[0] || '');
    setFormSubject('');
    setFormCategory(nextScope === 'class' ? 'Lecture / Class' : 'School Event');
    setFormLinkUrl('');
    setFormIsPublic(true);
    setSelectedFile(null);
    setUploadPct(0);
    setFormError(null);
    setShowUploadModal(true);
  };

  const openEditModal = (vid: SchoolVideoRecord) => {
    setEditingVideo(vid);
    setFormScope(vid.scope);
    setFormSourceMode(vid.sourceType === 'imagekit' ? 'file' : 'link');
    setFormTitle(vid.title);
    setFormDescription(vid.description);
    setFormClassName(vid.className || classOptions[0] || '');
    setFormSubject(vid.subject || '');
    setFormCategory(vid.category);
    setFormLinkUrl(vid.videoUrl);
    setFormIsPublic(vid.isPublic);
    setSelectedFile(null);
    setUploadPct(0);
    setFormError(null);
    setShowUploadModal(true);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setFormError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const okExt = /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name);
    const okMime = !file.type || file.type.startsWith('video/');
    if (!okMime && !okExt) {
      setFormError('Please select a valid video file (MP4, WebM, MOV, or M4V).');
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      setFormError('Video file exceeds 100 MB limit. Please compress or use a YouTube link.');
      return;
    }
    setSelectedFile(file);
    if (!formTitle.trim()) {
      setFormTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 80));
    }
  };

  const linkPreviewThumb = useMemo(() => {
    const ytId = parseYouTubeVideoId(formLinkUrl);
    return ytId ? buildYouTubeThumbnailUrl(ytId) : '';
  }, [formLinkUrl]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formTitle.trim() || formTitle.trim().length < 2) {
      setFormError('Please enter a video title.');
      return;
    }
    if (formScope === 'class' && !formClassName.trim()) {
      setFormError('Please select a class for this class-wise video.');
      return;
    }

    setSubmitting(true);
    try {
      if (editingVideo) {
        const res = await updateVideoApi(editingVideo.id, {
          title: formTitle.trim(),
          description: formDescription.trim(),
          scope: formScope,
          className: formScope === 'class' ? formClassName : '',
          subject: formSubject.trim(),
          category: formCategory,
          isPublic: formScope === 'all' ? formIsPublic : false,
        });
        setVideos((prev) => prev.map((v) => (v.id === res.video.id ? res.video : v)));
        setNotice(`Updated video "${res.video.title}".`);
        setShowUploadModal(false);
        return;
      }

      if (formSourceMode === 'file') {
        if (!selectedFile) {
          setFormError('Please choose a video file to upload.');
          setSubmitting(false);
          return;
        }
        setUploadPct(2);
        const auth = await requestVideoUploadAuthApi(formScope);
        const uploaded = await uploadVideoDirectlyToImageKit(selectedFile, auth, setUploadPct);
        const res = await createVideoApi({
          title: formTitle.trim(),
          description: formDescription.trim(),
          scope: formScope,
          className: formScope === 'class' ? formClassName : '',
          subject: formSubject.trim(),
          category: formCategory,
          sourceType: 'imagekit',
          videoUrl: uploaded.url,
          thumbnailUrl: uploaded.thumbnailUrl,
          storageFileId: uploaded.fileId,
          fileSize: uploaded.size,
          mimeType: uploaded.mimeType,
          isPublic: formScope === 'all' ? formIsPublic : false,
        });
        setVideos((prev) => [res.video, ...prev]);
        setNotice(
          `Uploaded "${res.video.title}" (${
            res.video.scope === 'all' ? 'For Everyone' : res.video.className
          })!`
        );
        setShowUploadModal(false);
      } else {
        const url = formLinkUrl.trim();
        if (!url) {
          setFormError('Please paste a YouTube, Google Drive, or HTTPS video link.');
          setSubmitting(false);
          return;
        }
        const isYt = Boolean(parseYouTubeVideoId(url));
        const isDrive = Boolean(parseGoogleDriveFileId(url));
        if (!isYt && !isDrive && !url.startsWith('https://')) {
          setFormError('Link must start with https:// (YouTube, Google Drive, or direct MP4 URL).');
          setSubmitting(false);
          return;
        }
        const res = await createVideoApi({
          title: formTitle.trim(),
          description: formDescription.trim(),
          scope: formScope,
          className: formScope === 'class' ? formClassName : '',
          subject: formSubject.trim(),
          category: formCategory,
          sourceType: isYt ? 'youtube' : 'link',
          videoUrl: url,
          isPublic: formScope === 'all' ? formIsPublic : false,
        });
        setVideos((prev) => [res.video, ...prev]);
        setNotice(
          `Added video "${res.video.title}" (${
            res.video.scope === 'all' ? 'For Everyone' : res.video.className
          })!`
        );
        setShowUploadModal(false);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save video.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setError(null);
    try {
      await deleteVideoApi(deleteTarget.id);
      setVideos((prev) => prev.filter((v) => v.id !== deleteTarget.id));
      setNotice(`Deleted video "${deleteTarget.title}".`);
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete video.');
    }
  };

  const counts = useMemo(
    () => ({
      total: videos.length,
      allScope: videos.filter((v) => v.scope === 'all').length,
      classScope: videos.filter((v) => v.scope === 'class').length,
      publicCount: videos.filter((v) => v.scope === 'all' && v.isPublic).length,
    }),
    [videos]
  );

  const filteredVideos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return videos.filter((v) => {
      if (activeScopeTab === 'all' && v.scope !== 'all') return false;
      if (activeScopeTab === 'class' && v.scope !== 'class') return false;
      if (classFilter !== 'ALL' && v.className.toUpperCase() !== classFilter.toUpperCase()) {
        return false;
      }
      if (categoryFilter !== 'ALL' && v.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        v.title.toLowerCase().includes(q) ||
        v.description.toLowerCase().includes(q) ||
        v.className.toLowerCase().includes(q) ||
        v.subject.toLowerCase().includes(q) ||
        v.uploadedBy.toLowerCase().includes(q)
      );
    });
  }, [videos, activeScopeTab, classFilter, categoryFilter, search]);

  const canModifyVideo = (v: SchoolVideoRecord): boolean => {
    if (authUser.role === 'super_admin' || authUser.isDirectorOrPrincipal) return true;
    return Boolean(authUser.id && v.uploadedById && authUser.id === v.uploadedById);
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#081b45] via-[#0b245b] to-[#173982] text-white p-4 sm:p-6 shadow-md border-b-2 border-[#e5a91f]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#e5a91f] text-[#0b245b] flex items-center justify-center shrink-0 shadow-sm">
              <Video className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-black tracking-tight">
                School Video Library
              </h2>
              <p className="text-xs text-white/80 mt-0.5">
                Do tarike se video upload karein — <strong>Class ke hisab se</strong> ya{' '}
                <strong>Sabhi ke liye</strong> (direct file upload ya YouTube/Drive link).
              </p>
            </div>
          </div>

          {canManage && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openNewVideoModal('class')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white px-3.5 py-2.5 text-xs font-extrabold cursor-pointer transition-colors"
              >
                <GraduationCap className="w-4 h-4 text-[#e5a91f]" />
                Class Video Upload
              </button>
              {canUploadAll && (
                <button
                  type="button"
                  onClick={() => openNewVideoModal('all')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#e5a91f] hover:bg-[#f0b936] text-[#0b245b] px-4 py-2.5 text-xs font-black shadow-sm cursor-pointer transition-colors"
                >
                  <Globe2 className="w-4 h-4" />
                  Sabhi ke Liye Upload
                </button>
              )}
              <button
                type="button"
                onClick={() => void loadVideos()}
                className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                title="Refresh videos"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          )}
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4 pt-4 border-t border-white/15">
          <div className="rounded-xl bg-white/10 px-3 py-2">
            <div className="text-[10px] font-bold uppercase text-white/70">Total Videos</div>
            <div className="text-xl font-black font-mono-num text-white">{counts.total}</div>
          </div>
          <div className="rounded-xl bg-white/10 px-3 py-2">
            <div className="text-[10px] font-bold uppercase text-purple-200">Class-wise</div>
            <div className="text-xl font-black font-mono-num text-white">{counts.classScope}</div>
          </div>
          <div className="rounded-xl bg-white/10 px-3 py-2">
            <div className="text-[10px] font-bold uppercase text-emerald-200">Sabhi ke Liye</div>
            <div className="text-xl font-black font-mono-num text-white">{counts.allScope}</div>
          </div>
          <div className="rounded-xl bg-white/10 px-3 py-2">
            <div className="text-[10px] font-bold uppercase text-[#fff1b8]">Public Homepage</div>
            <div className="text-xl font-black font-mono-num text-[#e5a91f]">{counts.publicCount}</div>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-rose-800">
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
          </span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {notice && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-emerald-900">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Mode Switcher + Filters */}
      <div className="rounded-2xl bg-white border border-slate-200 p-3.5 sm:p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all_view', label: `All Videos (${counts.total})` },
                { id: 'class', label: `Class-wise (${counts.classScope})` },
                { id: 'all', label: `Sabhi ke Liye (${counts.allScope})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveScopeTab(tab.id);
                  if (tab.id === 'all') setClassFilter('ALL');
                }}
                className={`rounded-xl px-3.5 py-2 text-xs font-extrabold cursor-pointer transition-colors ${
                  activeScopeTab === tab.id
                    ? 'bg-[#0b245b] text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, class, subject..."
              className="w-full rounded-xl border border-slate-300 pl-8 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#0b245b]/20"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {activeScopeTab !== 'all' && (
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800"
            >
              <option value="ALL">All Classes</option>
              {classOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800"
          >
            <option value="ALL">All Categories</option>
            {VIDEO_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Video Cards Grid */}
      {loading && videos.length === 0 ? (
        <div className="py-12 text-center text-xs text-slate-500">Loading videos...</div>
      ) : filteredVideos.length === 0 ? (
        <div className="rounded-2xl bg-white border-2 border-dashed border-slate-200 p-10 text-center space-y-3">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#0b245b]/10 text-[#0b245b] flex items-center justify-center">
            <Film className="w-7 h-7" />
          </div>
          <div>
            <div className="text-sm font-black text-[#0b245b]">Abhi koi video nahi mila</div>
            <p className="text-xs text-slate-500 mt-0.5">
              Class-wise study video ya Sabhi ke liye school video upload karne ke liye button dabayein.
            </p>
          </div>
          {canManage && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => openNewVideoModal('class')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b245b] text-white px-4 py-2 text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Upload Class Video
              </button>
              {canUploadAll && (
                <button
                  type="button"
                  onClick={() => openNewVideoModal('all')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#e5a91f] text-[#0b245b] px-4 py-2 text-xs font-black cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Upload For Everyone
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredVideos.map((vid) => (
            <div
              key={vid.id}
              className="group rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-2xs hover:shadow-md hover:border-[#0b245b]/30 transition-all flex flex-col"
            >
              {/* Thumbnail */}
              <button
                type="button"
                onClick={() => setPlayingVideo(vid)}
                className="relative aspect-video w-full bg-gradient-to-br from-[#071940] via-[#0b245b] to-[#1a408c] overflow-hidden cursor-pointer text-left"
              >
                {vid.thumbnailUrl ? (
                  <img
                    src={vid.thumbnailUrl}
                    alt={vid.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Film className="w-12 h-12 text-white/30" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="w-12 h-12 rounded-full bg-[#e5a91f] text-[#0b245b] flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  </span>
                </div>
                <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
                  {vid.scope === 'class' ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-purple-700/95 text-white px-2.5 py-0.5 text-[10px] font-black shadow-xs">
                      <GraduationCap className="w-3 h-3" /> {vid.className}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/95 text-white px-2.5 py-0.5 text-[10px] font-black shadow-xs">
                      <Globe2 className="w-3 h-3" /> Everyone
                    </span>
                  )}
                  {vid.scope === 'all' && vid.isPublic && (
                    <span className="rounded-full bg-[#e5a91f] text-[#0b245b] px-2 py-0.5 text-[9.5px] font-black shadow-xs">
                      Public
                    </span>
                  )}
                </div>
                <div className="absolute bottom-2 right-2.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[9.5px] font-bold text-white uppercase">
                  {vid.sourceType === 'imagekit'
                    ? formatFileSizeLabel(vid.fileSize) || 'Uploaded'
                    : vid.sourceType}
                </div>
              </button>

              {/* Details */}
              <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                    <span className="rounded-md bg-[#0b245b]/10 text-[#0b245b] px-2 py-0.5">
                      {vid.category}
                    </span>
                    {vid.subject && (
                      <span className="rounded-md bg-slate-100 text-slate-700 px-2 py-0.5">
                        {vid.subject}
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-black text-slate-900 line-clamp-2">{vid.title}</h3>
                  {vid.description && (
                    <p className="text-[11px] text-slate-600 line-clamp-2">{vid.description}</p>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[10px] text-slate-500">
                  <span className="truncate">
                    {vid.uploadedBy} •{' '}
                    {new Date(vid.createdAt).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                    })}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPlayingVideo(vid)}
                      className="rounded-lg bg-[#0b245b] text-white px-2.5 py-1 font-bold hover:bg-[#081b45] cursor-pointer"
                    >
                      Play
                    </button>
                    {canModifyVideo(vid) && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(vid)}
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                          title="Edit"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(vid)}
                          className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Upload / Edit Modal */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 bg-[#071940]/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-xl max-h-[93vh] flex flex-col rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="bg-gradient-to-r from-[#081b45] to-[#0b245b] text-white px-5 py-3.5 flex items-center justify-between border-b-2 border-[#e5a91f]">
              <div>
                <h3 className="text-sm sm:text-base font-black">
                  {editingVideo ? 'Edit Video Details' : 'Upload School Video'}
                </h3>
                <p className="text-[11px] text-white/75">
                  Chunein: Class ke hisab se ya Sabhi ke liye
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                disabled={submitting}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
              {formError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-rose-800 font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" /> {formError}
                </div>
              )}

              {/* 2-Mode Target Picker */}
              <div className="space-y-1.5">
                <label className="block font-black text-slate-700">
                  1. Video kiske liye hai? (Upload Mode)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setFormScope('class')}
                    className={`rounded-xl border-2 p-3 text-left cursor-pointer transition-all ${
                      formScope === 'class'
                        ? 'border-purple-600 bg-purple-50 text-purple-950 shadow-2xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-black text-xs">
                      <GraduationCap className="w-4 h-4 text-purple-700" />
                      Class ke Hisab Se
                    </div>
                    <div className="text-[10.5px] opacity-80 mt-0.5">
                      Sirf chuni hui class ke liye study/lecture video
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={!canUploadAll}
                    onClick={() => setFormScope('all')}
                    className={`rounded-xl border-2 p-3 text-left cursor-pointer transition-all disabled:opacity-45 disabled:cursor-not-allowed ${
                      formScope === 'all'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-950 shadow-2xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-black text-xs">
                      <Globe2 className="w-4 h-4 text-emerald-700" />
                      Sabhi ke Liye (All)
                    </div>
                    <div className="text-[10.5px] opacity-80 mt-0.5">
                      {canUploadAll
                        ? 'Pure school, sabhi classes & public website ke liye'
                        : 'Admin permission required'}
                    </div>
                  </button>
                </div>
              </div>

              {/* Class selector when scope === 'class' */}
              {formScope === 'class' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Select Class *</label>
                    <select
                      value={formClassName}
                      onChange={(e) => setFormClassName(e.target.value)}
                      required
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-bold"
                    >
                      <option value="">-- Choose Class --</option>
                      {classOptions.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Subject (Optional)
                    </label>
                    <input
                      type="text"
                      value={formSubject}
                      onChange={(e) => setFormSubject(e.target.value)}
                      placeholder="e.g. Maths, Science, English"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2"
                    />
                  </div>
                </div>
              ) : (
                <label className="flex items-center gap-2.5 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formIsPublic}
                    onChange={(e) => setFormIsPublic(e.target.checked)}
                    className="rounded border-emerald-400 accent-emerald-700"
                  />
                  <div>
                    <div className="font-bold text-emerald-950">
                      Show on Public School Website (Homepage)
                    </div>
                    <div className="text-[10.5px] text-emerald-800">
                      Parents bina login ke bhi yeh video website par dekh sakenge.
                    </div>
                  </div>
                </label>
              )}

              {/* Source picker (only for new uploads) */}
              {!editingVideo && (
                <div className="space-y-2">
                  <label className="block font-black text-slate-700">2. Video Source</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={!imagekitConfigured}
                      onClick={() => setFormSourceMode('file')}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 font-bold cursor-pointer disabled:opacity-45 ${
                        formSourceMode === 'file'
                          ? 'bg-[#0b245b] text-white border-[#0b245b]'
                          : 'bg-slate-50 text-slate-700 border-slate-300'
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload Video File
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormSourceMode('link')}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 font-bold cursor-pointer ${
                        formSourceMode === 'link'
                          ? 'bg-[#0b245b] text-white border-[#0b245b]'
                          : 'bg-slate-50 text-slate-700 border-slate-300'
                      }`}
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      YouTube / Video Link
                    </button>
                  </div>

                  {formSourceMode === 'file' ? (
                    <div
                      onClick={() => !submitting && fileInputRef.current?.click()}
                      className="rounded-xl border-2 border-dashed border-[#0b245b]/30 bg-slate-50 hover:bg-slate-100/80 p-4 text-center cursor-pointer transition-colors"
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime,video/x-m4v,.mp4,.webm,.mov,.m4v"
                        className="hidden"
                        onChange={handleFileChange}
                      />
                      <Upload className="w-7 h-7 mx-auto text-[#0b245b] mb-1.5" />
                      {selectedFile ? (
                        <div>
                          <div className="font-black text-[#0b245b] truncate">{selectedFile.name}</div>
                          <div className="text-[11px] text-emerald-700 font-bold">
                            {formatFileSizeLabel(selectedFile.size)} • Ready to upload
                          </div>
                        </div>
                      ) : (
                        <div>
                          <div className="font-bold text-slate-800">
                            Click to choose video (Phone / Laptop)
                          </div>
                          <div className="text-[10.5px] text-slate-500 mt-0.5">
                            MP4, WebM, MOV • Direct secure upload up to 100 MB
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <input
                        type="url"
                        value={formLinkUrl}
                        onChange={(e) => setFormLinkUrl(e.target.value)}
                        placeholder="https://youtube.com/watch?v=... or Google Drive / MP4 link"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2.5"
                      />
                      {linkPreviewThumb && (
                        <div className="rounded-xl overflow-hidden border border-slate-200 max-w-xs">
                          <img src={linkPreviewThumb} alt="YouTube preview" className="w-full aspect-video object-cover" />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Title / Category / Description */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">Video Title *</label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="e.g. Chapter 4 Fractions Explanation"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Category</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as VideoCategory)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 font-bold"
                  >
                    {VIDEO_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Description / Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Write short instructions or details for students/parents..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>

              {submitting && formSourceMode === 'file' && uploadPct > 0 && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-bold text-[#0b245b]">
                    <span>Uploading video...</span>
                    <span className="font-mono-num">{uploadPct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#0b245b] to-[#e5a91f] transition-all duration-200"
                      style={{ width: `${uploadPct}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowUploadModal(false)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white px-5 py-2 text-xs font-black disabled:opacity-50 cursor-pointer"
              >
                {submitting
                  ? formSourceMode === 'file'
                    ? `Uploading ${uploadPct}%...`
                    : 'Saving...'
                  : editingVideo
                    ? 'Save Changes'
                    : 'Publish Video'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Theater Player Modal */}
      {playingVideo && (
        <VideoPlayerModal video={playingVideo} onClose={() => setPlayingVideo(null)} />
      )}

      {/* Delete Confirm Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-[#071940]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full shadow-2xl border border-slate-200 p-5 space-y-3 text-xs">
            <h4 className="text-sm font-black text-rose-800">Delete Video?</h4>
            <p className="text-slate-600">
              Permanently remove <strong>{deleteTarget.title}</strong>?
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
