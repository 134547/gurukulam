import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Database,
  Download,
  ExternalLink,
  FolderPlus,
  History,
  Image as ImageIcon,
  Link2,
  Plus,
  RefreshCw,
  Replace,
  Save,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  isSafeHttpOrRelativeImageUrl,
  type ImageAssetRecord,
  type ImageCategoryRecord,
  type ImageManagementStats,
  type ImageUploadLogRecord,
} from '../../types/imageManagement';
import {
  addImageUsageApi,
  createImageCategoryApi,
  deleteImageAssetApi,
  exportImageBackupApi,
  fetchImageCategoriesApi,
  fetchImageLogsApi,
  fetchImagesApi,
  fetchImageStatsApi,
  migrateLegacyMediaToImageManagerApi,
  removeImageUsageApi,
  replaceImageAssetApi,
  updateImageAssetApi,
  uploadImageAssetApi,
} from '../../services/imageManagementApi';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.readAsDataURL(file);
  });
}

async function prepareImageForUpload(file: File, maxDim = 1800, quality = 0.85): Promise<string> {
  const isGif = file.type.toLowerCase() === 'image/gif' || /\.gif$/i.test(file.name);
  if (isGif || file.size < 350 * 1024) {
    return fileToDataUrl(file);
  }
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        if (!srcW || !srcH) {
          URL.revokeObjectURL(objectUrl);
          void fileToDataUrl(file).then(resolve);
          return;
        }
        const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
        const outW = Math.max(1, Math.round(srcW * scale));
        const outH = Math.max(1, Math.round(srcH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          void fileToDataUrl(file).then(resolve);
          return;
        }
        const outMime = file.type.toLowerCase() === 'image/png' ? 'image/png' : 'image/jpeg';
        if (outMime === 'image/jpeg') {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, outW, outH);
        }
        ctx.drawImage(img, 0, 0, outW, outH);
        const compressed = canvas.toDataURL(outMime, quality);
        URL.revokeObjectURL(objectUrl);
        resolve(compressed.length > 0 ? compressed : '');
      } catch {
        URL.revokeObjectURL(objectUrl);
        void fileToDataUrl(file).then(resolve);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      void fileToDataUrl(file).then(resolve);
    };
    img.src = objectUrl;
  });
}

const SafeThumb: React.FC<{ src: string; alt: string; className?: string }> = ({ src, alt, className }) => {
  const [broken, setBroken] = useState(false);
  if (broken || !isSafeHttpOrRelativeImageUrl(src)) {
    return (
      <div className={`flex flex-col items-center justify-center bg-slate-100 text-slate-400 ${className || ''}`}>
        <ImageIcon className="w-6 h-6" />
        <span className="text-[10px] font-semibold mt-1">Image unavailable</span>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className={className}
    />
  );
};

export const TursoImageManagerPanel: React.FC = () => {
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);

  const [subView, setSubView] = useState<'gallery' | 'logs'>('gallery');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [stats, setStats] = useState<ImageManagementStats | null>(null);
  const [categories, setCategories] = useState<ImageCategoryRecord[]>([]);
  const [items, setItems] = useState<ImageAssetRecord[]>([]);
  const [logs, setLogs] = useState<ImageUploadLogRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const pageSize = 12;

  // Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Add Category Modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');

  // Upload Modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadPreview, setUploadPreview] = useState('');
  const [uploadForm, setUploadForm] = useState({
    fileName: '',
    categoryId: 'cat_school_gallery',
    altText: '',
    description: '',
    moduleName: '',
    recordId: '',
  });

  // Detail / Edit / Replace / Usage Modal
  const [selected, setSelected] = useState<ImageAssetRecord | null>(null);
  const [selectedLogs, setSelectedLogs] = useState<ImageUploadLogRecord[]>([]);
  const [editForm, setEditForm] = useState({
    fileName: '',
    categoryId: 'cat_other_images',
    altText: '',
    description: '',
    isActive: true,
  });
  const [usageForm, setUsageForm] = useState({ moduleName: '', recordId: '', usageType: 'primary' });
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadMeta = useCallback(async () => {
    try {
      const [sRes, cRes] = await Promise.all([fetchImageStatsApi(), fetchImageCategoriesApi()]);
      setStats(sRes);
      setCategories(cRes.categories || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Turso image metadata.');
    }
  }, []);

  const loadGallery = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchImagesApi({
        search: search.trim() || undefined,
        categoryId: categoryFilter !== 'ALL' ? categoryFilter : undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        page,
        pageSize,
      });
      setItems(res.items || []);
      setTotal(res.total || 0);
      setTotalPages(res.totalPages || 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load images from Turso.');
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter, dateFrom, dateTo, page]);

  const loadGlobalLogs = useCallback(async () => {
    try {
      const res = await fetchImageLogsApi(undefined, 80);
      setLogs(res.logs || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load image logs.');
    }
  }, []);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    if (subView === 'gallery') {
      void loadGallery();
    } else {
      void loadGlobalLogs();
    }
  }, [subView, loadGallery, loadGlobalLogs]);

  const openDetail = async (asset: ImageAssetRecord) => {
    setSelected(asset);
    setEditForm({
      fileName: asset.fileName,
      categoryId: asset.categoryId,
      altText: asset.altText,
      description: asset.description,
      isActive: asset.isActive,
    });
    setUsageForm({ moduleName: '', recordId: '', usageType: 'primary' });
    try {
      const res = await fetchImageLogsApi(asset.id, 30);
      setSelectedLogs(res.logs || []);
    } catch {
      setSelectedLogs([]);
    }
  };

  const handleSelectUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const isValidType =
      /^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.type) ||
      (!file.type && /\.(jpe?g|png|webp|gif)$/i.test(file.name));
    if (!isValidType) {
      setError('Please select a JPG, PNG, WebP, or GIF image.');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setError('Image size must be 12 MB or less.');
      return;
    }
    try {
      const dataUrl = await prepareImageForUpload(file);
      if (!dataUrl || !dataUrl.startsWith('data:image/')) {
        setError('Could not read the selected image file. Please try another photo.');
        return;
      }
      setError(null);
      setUploadPreview(dataUrl);
      setUploadForm((p) => ({
        ...p,
        fileName: file.name,
        altText: p.altText || file.name.replace(/\.[^.]+$/, ''),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to prepare image for upload.');
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadPreview) {
      setError('Choose an image file to upload.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await uploadImageAssetApi({
        dataUrl: uploadPreview,
        fileName: uploadForm.fileName || 'image',
        categoryId: uploadForm.categoryId,
        altText: uploadForm.altText,
        description: uploadForm.description,
        moduleName: uploadForm.moduleName.trim() || undefined,
        recordId: uploadForm.recordId.trim() || undefined,
      });
      setUploadOpen(false);
      setUploadPreview('');
      setUploadForm({
        fileName: '',
        categoryId: 'cat_school_gallery',
        altText: '',
        description: '',
        moduleName: '',
        recordId: '',
      });
      setNotice(
        res.duplicate
          ? 'This image URL was already registered in Turso; linked cleanly without creating a duplicate.'
          : `Uploaded "${res.asset.originalFileName}" to ImageKit and indexed metadata in Turso.`
      );
      await Promise.all([loadMeta(), loadGallery()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveMetadata = async () => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      const res = await updateImageAssetApi(selected.id, editForm);
      setSelected(res.asset);
      setNotice('Image metadata updated in Turso.');
      await Promise.all([loadMeta(), loadGallery()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update metadata.');
    } finally {
      setBusy(false);
    }
  };

  const handleReplaceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selected) return;
    e.target.value = '';
    if (!/^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.type) || file.size > 5 * 1024 * 1024) {
      setError('Replacement image must be JPG/PNG/WebP/GIF and under 5 MB.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const dataUrl = await fileToDataUrl(file);
      const res = await replaceImageAssetApi(selected.id, { dataUrl, fileName: file.name });
      setSelected(res.asset);
      setNotice(`Replaced image while keeping all ${res.asset.usageCount || 0} existing module usage link(s).`);
      const logRes = await fetchImageLogsApi(selected.id, 30);
      setSelectedLogs(logRes.logs || []);
      await Promise.all([loadMeta(), loadGallery()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image replacement failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddUsage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !usageForm.moduleName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await addImageUsageApi(selected.id, {
        moduleName: usageForm.moduleName.trim(),
        recordId: usageForm.recordId.trim(),
        usageType: usageForm.usageType,
      });
      setSelected((prev) =>
        prev
          ? {
              ...prev,
              usages: [res.usage, ...(prev.usages || [])],
              usageCount: (prev.usages?.length || 0) + 1,
            }
          : prev
      );
      setUsageForm({ moduleName: '', recordId: '', usageType: 'primary' });
      await Promise.all([loadMeta(), loadGallery()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not link module usage.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveUsage = async (usageId: string) => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      await removeImageUsageApi(selected.id, usageId);
      setSelected((prev) =>
        prev
          ? {
              ...prev,
              usages: (prev.usages || []).filter((u) => u.id !== usageId),
              usageCount: Math.max(0, (prev.usages?.length || 1) - 1),
            }
          : prev
      );
      await Promise.all([loadMeta(), loadGallery()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove usage link.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAsset = async (asset: ImageAssetRecord) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await deleteImageAssetApi(asset.id);
      if (selected?.id === asset.id) setSelected(null);
      setNotice(`Soft-deleted unused image "${asset.originalFileName || asset.fileName}".`);
      await Promise.all([loadMeta(), loadGallery()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete image.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await createImageCategoryApi({ categoryName: newCatName.trim(), description: newCatDesc.trim() });
      setNewCatName('');
      setNewCatDesc('');
      setCatModalOpen(false);
      setNotice('New image category created in Turso.');
      await loadMeta();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create category.');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncLegacy = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await migrateLegacyMediaToImageManagerApi();
      setNotice(
        `Existing media synced into Turso Image Manager: ${res.imported} imported, ${res.skipped} already indexed (${res.scanned} scanned).`
      );
      await Promise.all([loadMeta(), loadGallery()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Legacy media sync failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportBackup = async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await exportImageBackupApi();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `turso-image-metadata-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice('Downloaded Turso image metadata backup JSON.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backup export failed.');
    } finally {
      setBusy(false);
    }
  };

  const copyUrl = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setError('Could not copy URL automatically.');
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      {/* Header */}
      <div className="p-4 sm:p-5 border-b border-slate-100 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#0b245b]">
              <Database className="w-3.5 h-3.5 text-[#e5a91f]" />
              Turso Cloud Image Metadata Manager
            </div>
            <h3 className="font-display text-base sm:text-lg font-black text-[#0f1b33] mt-0.5">
              Central Image Catalog, Categories, Usage &amp; Logs
            </h3>
            <p className="text-xs text-slate-500">
              Actual image binaries stay in ImageKit. Turso stores URLs, metadata, module usage protection, and audit logs.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0b245b] hover:bg-[#13347d] text-white text-xs font-bold cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#e5a91f]" />
              Upload Image
            </button>
            <button
              type="button"
              onClick={() => setCatModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              Add Category
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSyncLegacy()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              Sync Existing
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleExportBackup()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Backup JSON
            </button>
          </div>
        </div>

        {/* Stats Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="rounded-xl bg-[#eef1f6] border border-slate-200/80 p-3">
            <div className="text-[10px] font-bold uppercase text-slate-500">Active Images</div>
            <div className="text-lg font-black text-[#0b245b] tabular-nums">{stats?.activeImages ?? 0}</div>
          </div>
          <div className="rounded-xl bg-[#eef1f6] border border-slate-200/80 p-3">
            <div className="text-[10px] font-bold uppercase text-slate-500">Categories</div>
            <div className="text-lg font-black text-[#0b245b] tabular-nums">{stats?.categoriesCount ?? categories.length}</div>
          </div>
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
            <div className="text-[10px] font-bold uppercase text-emerald-700">Protected (In Use)</div>
            <div className="text-lg font-black text-emerald-800 tabular-nums">{stats?.inUseImages ?? 0}</div>
          </div>
          <div className="rounded-xl bg-[#eef1f6] border border-slate-200/80 p-3">
            <div className="text-[10px] font-bold uppercase text-slate-500">Indexed Size</div>
            <div className="text-lg font-black text-[#0b245b] tabular-nums">{formatBytes(stats?.totalBytes ?? 0)}</div>
          </div>
        </div>

        {/* Sub-view Toggle & Filters */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setSubView('gallery')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                subView === 'gallery' ? 'bg-[#0b245b] text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              Image Catalog ({total})
            </button>
            <button
              type="button"
              onClick={() => setSubView('logs')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                subView === 'logs' ? 'bg-[#0b245b] text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Upload &amp; Deletion Logs
            </button>
          </div>

          {subView === 'gallery' && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search name, uploader..."
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-200"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 font-semibold"
              >
                <option value="ALL">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.categoryName} ({c.imageCount ?? 0})
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(1);
                }}
                title="From date"
                className="px-2.5 py-1.5 rounded-lg border border-slate-200"
              />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
                title="To date"
                className="px-2.5 py-1.5 rounded-lg border border-slate-200"
              />
            </div>
          )}
        </div>
      </div>

      {/* Banners */}
      {error && (
        <div className="mx-4 mt-4 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-semibold text-red-800 flex items-start justify-between gap-2">
          <span className="flex items-start gap-2"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}
      {notice && (
        <div className="mx-4 mt-4 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 flex items-start justify-between gap-2">
          <span className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Gallery Grid */}
      {subView === 'gallery' ? (
        <div className="p-4 sm:p-5 space-y-4">
          {loading ? (
            <div className="py-10 text-center text-xs text-slate-500">Loading images from Turso Cloud...</div>
          ) : items.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 space-y-2">
              <p>No images match the current filter.</p>
              <p className="text-[11px] text-slate-400">
                Click <strong>Sync Existing</strong> to import previously uploaded ImageKit URLs or <strong>Upload Image</strong> to add a new asset.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {items.map((asset) => {
                const inUse = (asset.usageCount || 0) > 0;
                return (
                  <div
                    key={asset.id}
                    className="rounded-xl border border-slate-200 overflow-hidden bg-white hover:shadow-sm transition-shadow flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => void openDetail(asset)}
                      className="relative h-40 w-full bg-slate-100 overflow-hidden cursor-pointer text-left"
                    >
                      <SafeThumb
                        src={asset.thumbnailUrl || asset.imageUrl}
                        alt={asset.altText || asset.fileName}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#0b245b]/85 text-white text-[10px] font-bold">
                        {asset.categoryName || 'Other'}
                      </span>
                      {inUse && (
                        <span className="absolute top-2 right-2 px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">
                          In Use ({asset.usageCount})
                        </span>
                      )}
                    </button>
                    <div className="p-3 space-y-1.5 flex-1 flex flex-col justify-between text-xs">
                      <div>
                        <div className="font-bold text-[#0f1b33] truncate" title={asset.originalFileName || asset.fileName}>
                          {asset.originalFileName || asset.fileName}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {formatBytes(asset.fileSize)}
                          {asset.width > 0 && asset.height > 0 ? ` · ${asset.width}×${asset.height}` : ''}
                          {' · '}
                          {asset.fileFormat ? asset.fileFormat.toUpperCase() : asset.storageProvider}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          By {asset.uploadedBy || 'Portal'} · {formatDateTime(asset.createdAt)}
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-1 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => void openDetail(asset)}
                          className="text-[11px] font-bold text-[#0b245b] hover:underline cursor-pointer"
                        >
                          Manage / Usage
                        </button>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void copyUrl(asset.id, asset.imageUrl)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                            title="Copy URL"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                          {copiedId === asset.id && (
                            <span className="text-[10px] font-bold text-emerald-700">Copied</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs">
              <span className="text-slate-500 font-semibold">
                Page {page} of {totalPages} ({total} total images)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 font-bold disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Prev
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 font-bold disabled:opacity-40 cursor-pointer"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Global Audit Logs */
        <div className="overflow-x-auto max-h-96">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500 sticky top-0">
              <tr>
                <th className="px-4 py-2.5 font-bold">Date / Time</th>
                <th className="px-4 py-2.5 font-bold">Action</th>
                <th className="px-4 py-2.5 font-bold">Image / File</th>
                <th className="px-4 py-2.5 font-bold">User</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                    No upload or deletion logs yet.
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2.5 whitespace-nowrap text-slate-500">{formatDateTime(l.createdAt)}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          l.action === 'deleted'
                            ? 'bg-red-50 text-red-700'
                            : l.action === 'replaced'
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {l.action}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-[#0f1b33]">
                      {l.fileName || l.imageId}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{l.userId}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Upload Image Modal */}
      {uploadOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setUploadOpen(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-display text-base font-black text-[#0f1b33]">Upload Image to ImageKit &amp; Turso</h3>
              <button type="button" onClick={() => setUploadOpen(false)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleUploadSubmit} className="p-5 space-y-3 text-xs">
              <input
                ref={uploadInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleSelectUploadFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                className="w-full h-36 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 flex flex-col items-center justify-center overflow-hidden cursor-pointer"
              >
                {uploadPreview ? (
                  <img src={uploadPreview} alt="Preview" className="w-full h-full object-contain" />
                ) : (
                  <>
                    <Upload className="w-6 h-6 text-[#0b245b]" />
                    <span className="font-bold text-[#0b245b] mt-1">Click to choose image (max 5 MB)</span>
                    <span className="text-[10px] text-slate-500">JPG, PNG, WebP, or GIF</span>
                  </>
                )}
              </button>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Category *</label>
                  <select
                    required
                    value={uploadForm.categoryId}
                    onChange={(e) => setUploadForm((p) => ({ ...p, categoryId: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.categoryName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Alt Text</label>
                  <input
                    type="text"
                    value={uploadForm.altText}
                    onChange={(e) => setUploadForm((p) => ({ ...p, altText: e.target.value }))}
                    placeholder="Short descriptive text"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Description</label>
                <input
                  type="text"
                  value={uploadForm.description}
                  onChange={(e) => setUploadForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Optional caption or context"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Link Module (optional)</label>
                  <input
                    type="text"
                    value={uploadForm.moduleName}
                    onChange={(e) => setUploadForm((p) => ({ ...p, moduleName: e.target.value }))}
                    placeholder="e.g. hostel_gallery"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Record ID (optional)</label>
                  <input
                    type="text"
                    value={uploadForm.recordId}
                    onChange={(e) => setUploadForm((p) => ({ ...p, recordId: e.target.value }))}
                    placeholder="e.g. stu_101"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setUploadOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={busy || !uploadPreview} className="px-5 py-2 rounded-xl bg-[#0b245b] text-white font-bold disabled:opacity-50 cursor-pointer">
                  {busy ? 'Uploading...' : 'Upload & Index'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Category Modal */}
      {catModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setCatModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-display text-base font-black text-[#0f1b33]">Add Image Category</h3>
              <button type="button" onClick={() => setCatModalOpen(false)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddCategory} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Category Name *</label>
                <input
                  type="text"
                  required
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="e.g. Science Lab"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Description</label>
                <input
                  type="text"
                  value={newCatDesc}
                  onChange={(e) => setNewCatDesc(e.target.value)}
                  placeholder="What images belong in this category?"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCatModalOpen(false)} className="px-4 py-2 rounded-xl border border-slate-200 font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl bg-[#0b245b] text-white font-bold cursor-pointer">
                  Create Category
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detail / Edit / Replace / Usage Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white z-10">
              <h3 className="font-display text-base font-black text-[#0f1b33] truncate pr-4">
                {selected.originalFileName || selected.fileName}
              </h3>
              <button type="button" onClick={() => setSelected(null)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-5 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <div className="h-52 rounded-xl border border-slate-200 overflow-hidden bg-slate-100">
                    <SafeThumb src={selected.imageUrl} alt={selected.altText} className="w-full h-full object-contain" />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      ref={replaceInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      onChange={handleReplaceFile}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => replaceInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#e5a91f] text-[#0b245b] font-extrabold cursor-pointer"
                    >
                      <Replace className="w-3.5 h-3.5" />
                      Replace Image
                    </button>
                    <a
                      href={selected.imageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 font-bold text-slate-700"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open Full
                    </a>
                    <button
                      type="button"
                      onClick={() => void copyUrl(selected.id, selected.imageUrl)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 font-bold text-slate-700 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copiedId === selected.id ? 'Copied' : 'Copy URL'}
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div>
                    <label className="block font-bold text-slate-600 mb-1">File Name</label>
                    <input
                      type="text"
                      value={editForm.fileName}
                      onChange={(e) => setEditForm((p) => ({ ...p, fileName: e.target.value }))}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-600 mb-1">Category</label>
                    <select
                      value={editForm.categoryId}
                      onChange={(e) => setEditForm((p) => ({ ...p, categoryId: e.target.value }))}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 font-semibold"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>{c.categoryName}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-600 mb-1">Alt Text</label>
                    <input
                      type="text"
                      value={editForm.altText}
                      onChange={(e) => setEditForm((p) => ({ ...p, altText: e.target.value }))}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-600 mb-1">Description</label>
                    <textarea
                      rows={2}
                      value={editForm.description}
                      onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200"
                    />
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSaveMetadata()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0b245b] text-white font-bold cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Save Changes
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeleteAsset(selected)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 font-bold cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              </div>

              {/* Usage Tracking & Deletion Protection */}
              <div className="border-t border-slate-100 pt-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="font-extrabold text-[#0f1b33] flex items-center gap-1.5">
                    <Link2 className="w-4 h-4 text-[#0b245b]" />
                    Module Usage Tracking ({selected.usages?.length || 0})
                  </h4>
                  {(selected.usages?.length || 0) > 0 && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Protected from accidental deletion
                    </span>
                  )}
                </div>

                {selected.usages && selected.usages.length > 0 ? (
                  <div className="space-y-1.5">
                    {selected.usages.map((u) => (
                      <div key={u.id} className="flex items-center justify-between rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
                        <div>
                          <span className="font-bold text-[#0b245b]">{u.moduleName}</span>
                          {u.recordId && <span className="text-slate-600"> · Record: {u.recordId}</span>}
                          <span className="text-[10px] text-slate-400"> ({u.usageType})</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRemoveUsage(u.id)}
                          className="text-red-600 hover:underline text-[11px] font-bold cursor-pointer"
                        >
                          Unlink
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-500">No module usage links yet (safe to delete).</div>
                )}

                <form onSubmit={handleAddUsage} className="flex flex-wrap gap-2 pt-1">
                  <input
                    type="text"
                    required
                    value={usageForm.moduleName}
                    onChange={(e) => setUsageForm((p) => ({ ...p, moduleName: e.target.value }))}
                    placeholder="Module (e.g. student, hostel)"
                    className="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg border border-slate-200"
                  />
                  <input
                    type="text"
                    value={usageForm.recordId}
                    onChange={(e) => setUsageForm((p) => ({ ...p, recordId: e.target.value }))}
                    placeholder="Record ID"
                    className="w-32 px-2.5 py-1.5 rounded-lg border border-slate-200"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 text-white font-bold cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Link
                  </button>
                </form>
              </div>

              {/* Per-image Audit Logs */}
              <div className="border-t border-slate-100 pt-4 space-y-2">
                <h4 className="font-extrabold text-[#0f1b33] flex items-center gap-1.5">
                  <History className="w-4 h-4 text-[#0b245b]" />
                  Activity History
                </h4>
                {selectedLogs.length === 0 ? (
                  <div className="text-[11px] text-slate-500">No activity recorded yet.</div>
                ) : (
                  <div className="space-y-1 max-h-36 overflow-y-auto">
                    {selectedLogs.map((l) => (
                      <div key={l.id} className="flex items-center justify-between text-[11px] text-slate-600 bg-slate-50 rounded px-2.5 py-1.5">
                        <span><strong className="text-[#0b245b]">{l.action}</strong> by {l.userId}</span>
                        <span className="text-slate-400">{formatDateTime(l.createdAt)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
