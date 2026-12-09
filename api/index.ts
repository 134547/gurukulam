import type { IncomingMessage, ServerResponse } from 'http';
import { apiApp } from '../src/server/apiApp.ts';

type VercelRequest = IncomingMessage & {
  body?: unknown;
  _body?: boolean;
};

export default function handler(req: VercelRequest, res: ServerResponse) {
  if (req.body !== undefined && req._body === undefined) {
    req._body = true;
  }
  return apiApp(req as never, res as never);
}
