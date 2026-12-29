import 'dotenv/config';
import path from 'path';
import express from 'express';
import { apiApp } from './src/server/apiApp.ts';
import { startHostelBillingScheduler } from './src/db/erpRepo.ts';
import { startAutoMonthlySmsScheduler } from './src/server/autoSmsEngine.ts';
import { startSchoolFeeAutoBillingScheduler } from './src/server/schoolAutoBillingEngine.ts';
import { isTursoConfigured } from './src/db/tursoMedia.ts';
import { isImageKitConfigured } from './src/db/imagekitMedia.ts';
import { ensureTursoDataTables } from './src/db/tursoTables.ts';
import {
  ensureTeacherDocsTables,
  isDedicatedTeacherDocsTursoConfigured,
} from './src/db/tursoTeacherDocs.ts';
import { syncStudentsAndAdmissionsToTurso } from './src/server/tursoMigrationService.ts';

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: process.env.DISABLE_HMR === 'true' ? null : undefined,
      },
      appType: 'spa',
    });
    apiApp.get('/@vite/client', (_req, res) => {
      res.type('application/javascript');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  if (typeof document === 'undefined') return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
    });
    apiApp.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    apiApp.use(express.static(distDir));
    apiApp.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = apiApp.listen(PORT, '0.0.0.0', () => {
    console.log(`SV Gurukulam Server running on http://0.0.0.0:${PORT}`);
    startHostelBillingScheduler();
    startSchoolFeeAutoBillingScheduler();
    startAutoMonthlySmsScheduler();
    if (isImageKitConfigured()) {
      console.log('ImageKit cloud image storage configured and ready.');
    } else {
      console.warn('ImageKit is not configured yet (set IMAGEKIT_PRIVATE_KEY, IMAGEKIT_PUBLIC_KEY, IMAGEKIT_URL_ENDPOINT).');
    }
    if (isTursoConfigured()) {
      ensureTursoDataTables()
        .then(async (ready) => {
          if (!ready) return;
          console.log('Turso primary tables (students, online_admissions, online_admission_config, media_assets) and 10 v_ik_* views verified.');
          const res = await syncStudentsAndAdmissionsToTurso('Startup Auto-Sync');
          if (res.errorCount > 0) {
            console.warn(
              `Turso data sync finished with ${res.errorCount} warning(s): ${res.studentsSynced} students, ${res.onlineAdmissionsSynced} online admissions.`
            );
          } else {
            console.log(
              `Turso data sync complete: ${res.studentsSynced} student(s) and ${res.onlineAdmissionsSynced} online admission(s) synced.`
            );
          }
        })
        .catch((err) => {
          console.error('Turso startup table sync warning:', err instanceof Error ? err.message : err);
        });
    }
    if (isDedicatedTeacherDocsTursoConfigured() || isTursoConfigured()) {
      ensureTeacherDocsTables()
        .then(() => {
          console.log(
            isDedicatedTeacherDocsTursoConfigured()
              ? 'Dedicated Teacher Docs Turso database tables verified.'
              : 'Teacher Docs tables verified on primary Turso database.'
          );
        })
        .catch((err) => {
          console.warn('Turso teacher_documents init warning:', err instanceof Error ? err.message : err);
        });
    }
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down HTTP server gracefully...`);
    server.close(() => {
      console.log('HTTP server closed cleanly.');
      process.exit(0);
    });
    const forceTimer = setTimeout(() => {
      console.warn('Forcing exit after graceful shutdown timeout.');
      process.exit(1);
    }, 8000);
    forceTimer.unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
