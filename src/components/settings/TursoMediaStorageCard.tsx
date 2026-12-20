import React, { useCallback, useEffect, useState } from 'react';
import { Database, RefreshCw, Image as ImageIcon, CheckCircle2, AlertCircle, Table2 } from 'lucide-react';
import {
  fetchTursoMediaStatusApi,
  initTursoMediaTablesApi,
  migrateTursoMediaApi,
  type TursoMediaStatus,
} from '../../services/erpApiClient';
import { SettingsCard } from './SettingsPrimitives';

const CATEGORY_LABELS: Record<string, string> = {
  profile: 'Profile Photos',
  staff: 'Staff Photos',
  teacher: 'Teacher Photos',
  student: 'Student Photos',
  id_card: 'ID Card Photos & Sign',
  hostel_photo: 'Hostel Photos',
  hostel_document: 'Hostel Image Docs',
  admission_photo: 'Admission Photos',
  admission_aadhaar: 'Aadhaar Scans',
  site_asset: 'School Logo & Banners',
};

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const TursoMediaStorageCard: React.FC = () => {
  const [status, setStatus] = useState<TursoMediaStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<'init' | 'migrate' | null>(null);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchTursoMediaStatusApi();
      setStatus(data);
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to check Turso photo storage status.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleInitTables = async () => {
    setBusyAction('init');
    setMessage(null);
    try {
      const data = await initTursoMediaTablesApi();
      setStatus(data);
      setMessage({
        type: 'ok',
        text: `Turso schema verified: ${data.tables.length} tables and ${data.views.length} category views ready.`,
      });
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to initialize Turso tables.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleMigrateAll = async () => {
    setBusyAction('migrate');
    setMessage(null);
    try {
      const res = await migrateTursoMediaApi();
      setMessage({
        type: res.errorCount > 0 ? 'err' : 'ok',
        text: `Sync complete: ${res.migratedCount} photo(s) migrated, ${res.siteAssetsSynced} school asset(s) synced, ${res.skippedCount} already in Turso${res.errorCount ? `, ${res.errorCount} error(s)` : ''}.`,
      });
      await loadStatus();
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to sync photos into Turso.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const badgeText = !status
    ? 'Checking...'
    : !status.configured
      ? 'Not Configured'
      : status.tableReady
        ? `${status.totalImages} Photos Stored`
        : 'Connection Error';

  return (
    <SettingsCard
      title="Turso Cloud Photo Storage & Tables"
      description="All uploaded photos (profiles, staff, teachers, hostel, ID cards, admissions, Aadhaar scans, and school banners) are stored in Turso SQL tables and served via /api/media/."
      badge={badgeText}
    >
      {loading && !status ? (
        <div className="text-xs font-semibold text-slate-500 py-3">
          Checking Turso database connection and photo tables...
        </div>
      ) : (
        <div className="space-y-4">
          {status?.error && (
            <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{status.error}</span>
            </div>
          )}

          {message && (
            <div
              className={`flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold border ${
                message.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {message.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{message.text}</span>
            </div>
          )}

          {status?.configured && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl bg-[#eef1f6] border border-slate-200/80 p-3 text-center">
                  <div className="font-display text-lg font-black text-[#0b245b] tabular-nums">
                    {status.totalImages}
                  </div>
                  <div className="text-[11px] font-bold text-slate-600">Total Photos</div>
                </div>
                <div className="rounded-xl bg-[#eef1f6] border border-slate-200/80 p-3 text-center">
                  <div className="font-display text-lg font-black text-[#0b245b] tabular-nums">
                    {formatBytes(status.totalBytes)}
                  </div>
                  <div className="text-[11px] font-bold text-slate-600">Storage Used</div>
                </div>
                <div className="rounded-xl bg-[#eef1f6] border border-slate-200/80 p-3 text-center">
                  <div className="font-display text-lg font-black text-[#0b245b] tabular-nums">
                    {status.tables.length}
                  </div>
                  <div className="text-[11px] font-bold text-slate-600">Tables Ready</div>
                </div>
                <div className="rounded-xl bg-[#eef1f6] border border-slate-200/80 p-3 text-center">
                  <div className="font-display text-lg font-black text-[#0b245b] tabular-nums">
                    {status.views.length}
                  </div>
                  <div className="text-[11px] font-bold text-slate-600">Category Views</div>
                </div>
              </div>

              {Object.keys(status.byCategory).length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#0b245b] mb-2.5">
                    <ImageIcon className="w-3.5 h-3.5 text-[#e5a91f]" />
                    Photos by Category
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                    {Object.entries(status.byCategory).map(([cat, count]) => (
                      <div
                        key={cat}
                        className="rounded-lg bg-slate-50 border border-slate-200/70 px-2.5 py-2 flex items-center justify-between gap-2"
                      >
                        <span className="text-[11px] font-semibold text-slate-700 truncate">
                          {CATEGORY_LABELS[cat] || cat}
                        </span>
                        <span className="text-xs font-black text-[#0b245b] tabular-nums">{count}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {(status.tables.length > 0 || status.views.length > 0) && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#0b245b] mb-2">
                    <Table2 className="w-3.5 h-3.5 text-[#e5a91f]" />
                    Active Turso Tables & Views
                  </div>
                  <div className="text-[11px] font-medium text-slate-600 leading-relaxed break-words">
                    <span className="font-bold text-slate-800">Tables:</span>{' '}
                    {status.tables.join(', ') || '—'}
                    <br />
                    <span className="font-bold text-slate-800">Views:</span>{' '}
                    {status.views.join(', ') || '—'}
                  </div>
                </div>
              )}

              {status.recentMigrations.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1.5">
                  <div className="text-xs font-extrabold text-[#0b245b]">Recent Photo Sync Logs</div>
                  {status.recentMigrations.map((log) => (
                    <div
                      key={log.id}
                      className="text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-1.5 first:border-t-0 first:pt-0"
                    >
                      <span className="font-semibold text-slate-800">{log.actor}</span>
                      <span>
                        {log.migratedCount} migrated • {log.siteAssetsSynced} assets • {log.skippedCount} skipped
                      </span>
                      <span className="text-slate-400">
                        {new Date(log.runAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={busyAction !== null || !status?.configured}
              onClick={handleInitTables}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-50"
            >
              <Database className="w-3.5 h-3.5 text-[#e5a91f]" />
              {busyAction === 'init' ? 'Creating Tables...' : 'Create / Verify Tables'}
            </button>
            <button
              type="button"
              disabled={busyAction !== null || !status?.configured}
              onClick={handleMigrateAll}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'migrate' ? 'animate-spin' : ''}`} />
              {busyAction === 'migrate' ? 'Syncing All Photos...' : 'Sync All Photos to Turso'}
            </button>
            <button
              type="button"
              disabled={loading || busyAction !== null}
              onClick={loadStatus}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              Refresh Status
            </button>
          </div>
        </div>
      )}
    </SettingsCard>
  );
};
