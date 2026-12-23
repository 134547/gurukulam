import React, { useCallback, useEffect, useState } from 'react';
import {
  Database,
  RefreshCw,
  Image as ImageIcon,
  CheckCircle2,
  AlertCircle,
  CloudUpload,
  ShieldCheck,
} from 'lucide-react';
import {
  fetchStorageStatusApi,
  migrateAllToImageKitApi,
  syncTursoDataTablesApi,
  type CombinedStorageStatus,
} from '../../services/erpApiClient';
import { SettingsCard } from './SettingsPrimitives';
import { TursoImageManagerPanel } from './TursoImageManagerPanel';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const TursoMediaStorageCard: React.FC = () => {
  const [status, setStatus] = useState<CombinedStorageStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<'turso' | 'imagekit' | null>(null);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchStorageStatusApi();
      setStatus(data);
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to check storage status.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleSyncTurso = async () => {
    setBusyAction('turso');
    setMessage(null);
    try {
      const res = await syncTursoDataTablesApi();
      setMessage({
        type: res.errorCount > 0 ? 'err' : 'ok',
        text: `Turso sync complete: ${res.studentsSynced} student(s) and ${res.onlineAdmissionsSynced} online admission(s) synced${res.errorCount ? ` (${res.errorCount} warning(s))` : ''}.`,
      });
      await loadStatus();
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to sync Turso tables.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleMigrateImageKit = async () => {
    setBusyAction('imagekit');
    setMessage(null);
    try {
      const res = await migrateAllToImageKitApi();
      setMessage({
        type: res.errorCount > 0 ? 'err' : 'ok',
        text: `ImageKit migration done: ${res.migratedCount} photo(s) moved, ${res.siteAssetsSynced} branding asset(s) uploaded, ${res.skippedCount} skipped${res.errorCount ? `, ${res.errorCount} warning(s)` : ''}.`,
      });
      await loadStatus();
    } catch (err) {
      setMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to migrate photos to ImageKit.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const ikBadge = !status
    ? 'Checking...'
    : !status.imagekit.configured
      ? 'Keys Pending'
      : status.imagekit.connected
        ? 'Connected'
        : 'Auth Error';

  const tursoBadge = !status
    ? 'Checking...'
    : !status.tursoData.configured
      ? 'Not Configured'
      : status.tursoData.tablesReady
        ? `${status.tursoData.studentsCount} Students • ${status.tursoData.onlineAdmissionsCount} Admissions`
        : 'Connection Error';

  return (
    <div className="space-y-5">
      <SettingsCard
        title="ImageKit Cloud Photo Storage"
        description="All new photos (profiles, staff, teachers, hostel, ID cards, online admissions, and Aadhaar scans) upload directly to ImageKit (https://ik.imagekit.io/...)."
        badge={ikBadge}
      >
        {loading && !status ? (
          <div className="text-xs font-semibold text-slate-500 py-2">Checking ImageKit connection...</div>
        ) : (
          <div className="space-y-4">
            {!status?.imagekit.configured && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs font-semibold text-amber-800">
                Add <strong>IMAGEKIT_PUBLIC_KEY</strong>, <strong>IMAGEKIT_PRIVATE_KEY</strong>, and{' '}
                <strong>IMAGEKIT_URL_ENDPOINT</strong> in <strong>Settings → Secrets</strong> to activate ImageKit photo uploads.
              </div>
            )}
            {status?.imagekit.error && (
              <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{status.imagekit.error}</span>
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

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl bg-[#eef1f6] border border-slate-200/80 p-3 text-center">
                <div className="text-sm font-black text-[#0b245b]">
                  {status?.imagekit.connected ? 'Live' : status?.imagekit.configured ? 'Error' : 'Pending'}
                </div>
                <div className="text-[11px] font-bold text-slate-600 mt-0.5">ImageKit Status</div>
              </div>
              <div className="rounded-xl bg-[#eef1f6] border border-slate-200/80 p-3 text-center">
                <div className="text-xs font-bold text-[#0b245b] truncate" title={status?.imagekit.urlEndpoint || ''}>
                  {status?.imagekit.urlEndpoint || 'Not set'}
                </div>
                <div className="text-[11px] font-bold text-slate-600 mt-0.5">URL Endpoint</div>
              </div>
              <div className="rounded-xl bg-[#eef1f6] border border-slate-200/80 p-3 text-center">
                <div className="font-display text-lg font-black text-[#0b245b] tabular-nums">
                  {status?.legacyMediaCount ?? 0}
                  {status?.legacyMediaBytes ? (
                    <span className="text-[10px] font-bold text-slate-500 ml-1">
                      ({formatBytes(status.legacyMediaBytes)})
                    </span>
                  ) : null}
                </div>
                <div className="text-[11px] font-bold text-slate-600">Legacy Turso Photos</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={busyAction !== null || !status?.imagekit.configured}
                onClick={handleMigrateImageKit}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-50"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                {busyAction === 'imagekit' ? 'Migrating Photos...' : 'Migrate All Photos to ImageKit'}
              </button>
              <button
                type="button"
                disabled={loading || busyAction !== null}
                onClick={loadStatus}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                Refresh Status
              </button>
            </div>
          </div>
        )}
      </SettingsCard>

      <SettingsCard
        title="Turso Primary Database — Students, Admissions & Media Index"
        description="Turso is the sole primary database for `students`, `online_admissions` (AES-256-GCM encrypted payload), `online_admission_config`, and `media_assets` (ImageKit URL registry + 10 `v_ik_*` views). Zero student or online admission data goes to Supabase."
        badge={tursoBadge}
      >
        {status?.tursoData.error && (
          <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{status.tursoData.error}</span>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="rounded-xl bg-[#eef1f6] border border-slate-200/80 p-3 text-center">
            <div className="font-display text-lg font-black text-[#0b245b] tabular-nums">
              {status?.tursoData.studentsCount ?? 0}
            </div>
            <div className="text-[11px] font-bold text-slate-600">Students Table</div>
          </div>
          <div className="rounded-xl bg-[#eef1f6] border border-slate-200/80 p-3 text-center">
            <div className="font-display text-lg font-black text-[#0b245b] tabular-nums">
              {status?.tursoData.onlineAdmissionsCount ?? 0}
            </div>
            <div className="text-[11px] font-bold text-slate-600">Online Admissions</div>
          </div>
          <div className="rounded-xl bg-[#eef1f6] border border-slate-200/80 p-3 text-center">
            <div className="font-display text-lg font-black text-[#0b245b] tabular-nums">
              {status?.tursoData.mediaAssetsCount ?? 0}
            </div>
            <div className="text-[11px] font-bold text-slate-600">ImageKit URLs</div>
          </div>
          <div className="rounded-xl bg-[#eef1f6] border border-slate-200/80 p-3 text-center">
            <div className="text-sm font-black text-[#0b245b]">
              {status?.tursoData.admissionConfigOpen ? 'OPEN' : 'OFF'}
            </div>
            <div className="text-[11px] font-bold text-slate-600 mt-0.5">Admission Status</div>
          </div>
          <div className="rounded-xl bg-[#eef1f6] border border-slate-200/80 p-3 text-center col-span-2 sm:col-span-1">
            <div className="font-display text-lg font-black text-[#0b245b] tabular-nums">
              {(status?.tursoData.tables.length ?? 0) + (status?.tursoData.views?.length ?? 0)}
            </div>
            <div className="text-[11px] font-bold text-slate-600">Tables & Views</div>
          </div>
        </div>

        {status?.tursoData.tables && status.tursoData.tables.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-[11px] font-medium text-slate-600 space-y-1">
            <div>
              <span className="font-bold text-slate-800">Turso Tables ({status.tursoData.tables.length}):</span>{' '}
              {status.tursoData.tables.join(', ')}
            </div>
            {status.tursoData.views && status.tursoData.views.length > 0 && (
              <div>
                <span className="font-bold text-slate-800">Turso Views ({status.tursoData.views.length}):</span>{' '}
                {status.tursoData.views.join(', ')}
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busyAction !== null || !status?.tursoData.configured}
            onClick={handleSyncTurso}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-50"
          >
            {busyAction === 'turso' ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#e5a91f]" />
            ) : (
              <Database className="w-3.5 h-3.5 text-[#e5a91f]" />
            )}
            {busyAction === 'turso'
              ? 'Verifying Tables...'
              : 'Verify / Bootstrap Turso Tables'}
          </button>
        </div>
      </SettingsCard>

      <TursoImageManagerPanel />

      {status?.secrets && (
        <SettingsCard
          title="Server Secrets Readiness"
          description="Live server-side check showing whether each secret is configured (values are never sent to the browser)."
          badge={
            status.secrets.tursoDatabaseUrl &&
            status.secrets.tursoAuthToken &&
            status.secrets.imagekitPrivateKey &&
            status.secrets.imagekitUrlEndpoint &&
            status.secrets.supabaseUrl &&
            status.secrets.supabaseServiceRoleKey
              ? 'Core Ready'
              : 'Action Needed'
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {[
              { label: 'TURSO_DATABASE_URL', ok: status.secrets.tursoDatabaseUrl, req: true },
              { label: 'TURSO_AUTH_TOKEN', ok: status.secrets.tursoAuthToken, req: true },
              { label: 'IMAGEKIT_URL_ENDPOINT', ok: status.secrets.imagekitUrlEndpoint, req: true },
              { label: 'IMAGEKIT_PRIVATE_KEY', ok: status.secrets.imagekitPrivateKey, req: true },
              { label: 'IMAGEKIT_PUBLIC_KEY', ok: status.secrets.imagekitPublicKey, req: true },
              { label: 'SUPABASE_URL', ok: status.secrets.supabaseUrl, req: true },
              { label: 'SUPABASE_SERVICE_ROLE_KEY', ok: status.secrets.supabaseServiceRoleKey, req: true },
              { label: 'DATA_ENCRYPTION_KEY', ok: status.secrets.dataEncryptionKey, req: true },
              { label: 'GEMINI_API_KEY', ok: status.secrets.geminiApiKey, req: false },
              { label: 'SESSION_SECRET', ok: status.secrets.sessionSecret, req: false },
              { label: 'SUPER_ADMIN_PASSWORD', ok: status.secrets.superAdminPassword, req: false },
              { label: 'FEE_ADMIN_USERNAME', ok: status.secrets.feeAdminUsername, req: false },
              { label: 'FEE_ADMIN_PASSWORD', ok: status.secrets.feeAdminPassword, req: false },
              { label: 'TWILIO_SMS (SID/Token/From)', ok: status.secrets.twilioConfigured, req: false },
              { label: 'SMS_WEBHOOK / API_KEY', ok: status.secrets.smsWebhookConfigured, req: false },
              { label: 'APP_URL', ok: status.secrets.appUrl, req: false },
            ].map((item) => (
              <div
                key={item.label}
                className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-[11px] font-bold ${
                  item.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : item.req
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}
              >
                <span className="truncate font-mono text-[10px]" title={item.label}>
                  {item.label}
                </span>
                <span className="inline-flex items-center gap-1 shrink-0">
                  {item.ok ? (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Set
                    </>
                  ) : item.req ? (
                    'Missing'
                  ) : (
                    'Optional'
                  )}
                </span>
              </div>
            ))}
          </div>
        </SettingsCard>
      )}
    </div>
  );
};
