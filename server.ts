import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { handleApiRequest } from './src/server/handlers';
import { checkpointLocalDb, closeDb, getDb } from './src/server/db';
import { ensureDemoSeeded } from './src/server/seedDemo';

const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  // Initialize DB & ensure demo seed is ready on boot
  const db = await getDb();
  await ensureDemoSeeded(db);
  await checkpointLocalDb();

  // Unified API route mirroring netlify/functions/*
  app.all('/api/:endpoint', async (req, res) => {
    const endpoint = req.params.endpoint;
    const headers: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(req.headers)) {
      headers[k] = Array.isArray(v) ? v[0] : v;
    }

    const isSecure = req.secure || headers['x-forwarded-proto'] === 'https';
    const result = await handleApiRequest(endpoint, {
      method: req.method,
      url: req.originalUrl,
      headers,
      body: req.body,
      ip: req.ip || '127.0.0.1',
      isSecure,
    });

    if (result.headers) {
      for (const [k, v] of Object.entries(result.headers)) {
        res.setHeader(k, v);
      }
    }
    if (result.setCookie) {
      res.setHeader('Set-Cookie', result.setCookie);
    }
    res.status(result.status).json(result.body);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`KindLoop server running on http://localhost:${PORT}`);
  });

  const shutdown = async () => {
    await closeDb();
    httpServer.close(() => process.exit(0));
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
