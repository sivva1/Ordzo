import type { Request, Response } from 'express';
import { createApiApp } from '../src/server/createApp.js';

const app = createApiApp();

export default function handler(req: Request, res: Response) {
  return app(req, res);
}
