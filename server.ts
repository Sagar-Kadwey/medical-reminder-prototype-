// Medical Reminder — Firebase Edition (v2.0.0)
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import authRouter from './src/server/authRoutes.ts';
import apiRouter from './src/server/routes.ts';
import { closePool, dbMode } from './src/db/index.ts';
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
  const parsedPort = Number(process.env.PORT);
  const PORT = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : 3000;
  const isProd = process.env.NODE_ENV === 'production';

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
    res.json({ status: 'ok', database: dbMode });
  });

  app.use('/api/auth', authRouter);
  app.use('/api', apiRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const indexHtmlPath = path.join(distPath, 'index.html');
    if (!fs.existsSync(indexHtmlPath)) {
      console.error('Production build missing: dist/index.html not found. Run `npm run build` first.');
      process.exit(1);
    }

    app.use(
      '/assets',
      express.static(path.join(distPath, 'assets'), {
        dotfiles: 'deny',
        immutable: true,
        maxAge: '1y',
      }),
    );
    app.use(express.static(distPath, { dotfiles: 'deny', index: false }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexHtmlPath);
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

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Medical Reminder server running on http://0.0.0.0:${PORT} (${isProd ? 'production' : 'development'}, db=${dbMode})`);
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err instanceof Error ? err.message : 'Unknown error');
  process.exit(1);
});
