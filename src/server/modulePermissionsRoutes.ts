import type { Express, NextFunction, Request, Response } from 'express';
import type { AuthUser } from '../types/school.ts';
import {
  MODULE_PERMISSION_LIST,
  type ModulePermissionKey,
} from '../types/modulePermissions.ts';
import {
  getModulePermissions,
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

  // Super Admin ONLY: toggle any of the 12 module permissions
  app.put('/api/module-permissions', requireAuth, async (req: AuthedStaffReq, res) => {
    try {
      const actor = req.authUser!;
      if (!isSuperActor(actor)) {
        res.status(403).json({ error: 'Only Super Admin can change module permissions.' });
        return;
      }

      const body = req.body ?? {};
      const validKeys = new Set<string>(MODULE_PERMISSION_LIST.map((m) => m.key));
      const cleanPatch: Partial<Record<ModulePermissionKey, boolean>> = {};
      if (body.permissions && typeof body.permissions === 'object') {
        for (const [k, v] of Object.entries(body.permissions as Record<string, unknown>)) {
          if (validKeys.has(k) && typeof v === 'boolean') {
            cleanPatch[k as ModulePermissionKey] = v;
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
