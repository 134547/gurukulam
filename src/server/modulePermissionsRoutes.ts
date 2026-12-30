import type { Express, NextFunction, Request, Response } from 'express';
import type { AuthUser } from '../types/school.ts';
import { MODULE_PERMISSION_LIST } from '../types/modulePermissions.ts';
import {
  addModulePermissionEntry,
  getModulePermissions,
  removeModulePermissionEntry,
  updateModulePermissions,
} from '../db/modulePermissionsRepo.ts';

interface AuthedStaffReq extends Request {
  authUser?: AuthUser;
}

function isSuperActor(user: AuthUser): boolean {
  return user.role === 'super_admin' || Boolean(user.isDirectorOrPrincipal);
}

function canToggleResultPublish(user: AuthUser): boolean {
  if (isSuperActor(user)) return true;
  if (user.role === 'class_admin') return true;
  return (
    Array.isArray(user.permissions) &&
    (user.permissions.includes('manage_exams') || user.permissions.includes('manage_school'))
  );
}

export function registerModulePermissionsRoutes(
  app: Express,
  deps: {
    requireAuth: (req: AuthedStaffReq, res: Response, next: NextFunction) => void;
    appendActivityLog: (user: string, action: string, module: string, details: string) => Promise<void>;
    sendRouteError: (res: Response, label: string, err: unknown) => void;
  }
): void {
  const { requireAuth, appendActivityLog, sendRouteError } = deps;

  // Public minimal status (non-sensitive flags for homepage Online Admission button)
  app.get('/api/module-permissions/public', async (_req, res) => {
    try {
      const state = await getModulePermissions();
      res.json({
        onlineAdmission: state.permissions.onlineAdmission,
        resultsPublished: state.permissions.results && state.studentResultPublished,
        studentLogin: state.permissions.studentLogin !== false,
      });
    } catch (err) {
      sendRouteError(res, 'GET /api/module-permissions/public', err);
    }
  });

  // Authenticated staff read (so App.tsx sidebar reflects ON/OFF modules live)
  app.get('/api/module-permissions', requireAuth, async (_req, res) => {
    try {
      const state = await getModulePermissions();
      res.json(state);
    } catch (err) {
      sendRouteError(res, 'GET /api/module-permissions', err);
    }
  });

  // Super Admin ONLY: toggle built-in or added custom module permissions
  app.put('/api/module-permissions', requireAuth, async (req: AuthedStaffReq, res) => {
    try {
      const actor = req.authUser!;
      if (!isSuperActor(actor)) {
        res.status(403).json({ error: 'Only Super Admin can change module permissions.' });
        return;
      }

      const body = req.body ?? {};
      const current = await getModulePermissions();
      const validKeys = new Set<string>([
        ...MODULE_PERMISSION_LIST.map((m) => m.key),
        ...(current.customModules || []).map((m) => m.key),
      ]);
      const cleanPatch: Record<string, boolean> = {};
      if (body.permissions && typeof body.permissions === 'object') {
        for (const [k, v] of Object.entries(body.permissions as Record<string, unknown>)) {
          if (validKeys.has(k) && typeof v === 'boolean') {
            cleanPatch[k] = v;
          }
        }
      }
      const studentResultPublished =
        typeof body.studentResultPublished === 'boolean'
          ? body.studentResultPublished
          : undefined;

      const updated = await updateModulePermissions(
        {
          permissions: cleanPatch,
          studentResultPublished,
        },
        actor.name
      );

      await appendActivityLog(
        actor.name,
        'Updated Module Permissions',
        'Settings',
        `Changed: ${Object.entries(cleanPatch)
          .map(([k, v]) => `${k}=${v ? 'ON' : 'OFF'}`)
          .join(', ')}${
          studentResultPublished !== undefined
            ? ` studentResultPublished=${studentResultPublished ? 'ON' : 'OFF'}`
            : ''
        }`
      ).catch(() => {});

      res.json(updated);
    } catch (err) {
      sendRouteError(res, 'PUT /api/module-permissions', err);
    }
  });

  // Super Admin ONLY: add a new module permission entry directly from Settings -> Permission
  app.post('/api/module-permissions/modules', requireAuth, async (req: AuthedStaffReq, res) => {
    try {
      const actor = req.authUser!;
      if (!isSuperActor(actor)) {
        res.status(403).json({ error: 'Only Super Admin can add new permissions.' });
        return;
      }
      const body = req.body ?? {};
      const updated = await addModulePermissionEntry(
        {
          label: String(body.label ?? ''),
          description: body.description !== undefined ? String(body.description) : undefined,
          navTabId: body.navTabId !== undefined ? String(body.navTabId) : undefined,
          enabled: typeof body.enabled === 'boolean' ? body.enabled : true,
        },
        actor.name
      );
      await appendActivityLog(
        actor.name,
        'Added Module Permission',
        'Settings',
        `Added "${String(body.label ?? '').slice(0, 60)}"`
      ).catch(() => {});
      res.status(201).json(updated);
    } catch (err) {
      if (err instanceof Error) {
        res.status(400).json({ error: err.message });
        return;
      }
      sendRouteError(res, 'POST /api/module-permissions/modules', err);
    }
  });

  // Super Admin ONLY: remove a custom added module permission entry
  app.delete(
    '/api/module-permissions/modules/:key',
    requireAuth,
    async (req: AuthedStaffReq, res) => {
      try {
        const actor = req.authUser!;
        if (!isSuperActor(actor)) {
          res.status(403).json({ error: 'Only Super Admin can remove custom permissions.' });
          return;
        }
        const key = String(req.params.key || '').trim();
        if (!/^custom_[a-z0-9_]{1,40}$/.test(key)) {
          res.status(400).json({ error: 'Invalid permission key.' });
          return;
        }
        const updated = await removeModulePermissionEntry(key, actor.name);
        await appendActivityLog(
          actor.name,
          'Removed Module Permission',
          'Settings',
          `Removed custom permission "${key}"`
        ).catch(() => {});
        res.json(updated);
      } catch (err) {
        if (err instanceof Error) {
          res.status(400).json({ error: err.message });
          return;
        }
        sendRouteError(res, 'DELETE /api/module-permissions/modules/:key', err);
      }
    }
  );

  // Super Admin OR Teacher / Exam Officer: toggle Student Dashboard Result visibility button ON/OFF
  app.put(
    '/api/module-permissions/result-publish',
    requireAuth,
    async (req: AuthedStaffReq, res) => {
      try {
        const actor = req.authUser!;
        if (!canToggleResultPublish(actor)) {
          res.status(403).json({
            error: 'Only Super Admin or authorized Teachers can publish student results.',
          });
          return;
        }
        const published = Boolean(req.body?.published);
        const updated = await updateModulePermissions(
          { studentResultPublished: published },
          actor.name
        );

        await appendActivityLog(
          actor.name,
          published ? 'Published Student Results' : 'Unpublished Student Results',
          'Results',
          `Student Portal results visibility set to ${published ? 'ON' : 'OFF'}`
        ).catch(() => {});

        res.json({
          ok: true,
          studentResultPublished: updated.studentResultPublished,
          updatedBy: updated.updatedBy,
          updatedAt: updated.updatedAt,
        });
      } catch (err) {
        sendRouteError(res, 'PUT /api/module-permissions/result-publish', err);
      }
    }
  );
}
