import express, { NextFunction, Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import authRouter from './src/server/authRoutes.ts';
import apiRouter from './src/server/routes.ts';
import {
  corsMiddleware,
  createRateLimiter,
  exposedFilesGuard,
  securityHeadersMiddleware,
} from './src/middleware/security.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(exposedFilesGuard);
  app.use(securityHeadersMiddleware);

  const apiLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 120,
    keyPrefix: 'api-global',
    message: 'Rate limit exceeded. Please wait a minute before making more requests.',
  });

  app.use('/api', corsMiddleware);
  app.use('/api', apiLimiter);
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api', apiRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath, { dotfiles: 'deny', index: false }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const isJsonSyntaxError =
      err instanceof SyntaxError &&
      'status' in err &&
      (err as { status?: unknown }).status === 400;

    if (isJsonSyntaxError) {
      return res.status(400).json({ error: 'Invalid JSON request payload.' });
    }

    const safeMessage = err instanceof Error ? err.message : 'Unexpected server error';
    console.error(`Server error on ${req.method} ${req.path}: ${safeMessage}`);
    if (res.headersSent) {
      return;
    }
    return res.status(500).json({ error: 'Internal server error.' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Medical Reminder server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
