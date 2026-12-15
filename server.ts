import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { Server as SocketIOServer } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import { createKinTexExpressMiddleware } from '@kintex/self-healing-agent';
import { getApplicationById, initDatabase } from './server/db';
import { createKinTexRouter } from './server/kintexRoutes';
import { createStoreRouter } from './server/storeRoutes';

async function startServer() {
  await initDatabase();

  const app = express();
  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    cors: { origin: true, credentials: true },
  });

  app.use(express.json({ limit: '1mb' }));

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'kintex-control-center', timestamp: new Date().toISOString() });
  });

  // Server-side KinTex Express instrumentation middleware example on store routes
  app.use(
    '/api/stores/:appId',
    createKinTexExpressMiddleware({
      appId: 'server-gateway',
      apiKey: 'internal',
      isConnected: () => true,
      onServerIncident: () => {
        // Server-side passive hook; client SDK manages end-to-end recovery & verification
      },
    })
  );

  // Mount KinTex Control Center & Store APIs
  app.use('/api/kintex', createKinTexRouter(io));
  app.use('/api/stores', createStoreRouter(io));

  io.on('connection', async (socket) => {
    const store1 = await getApplicationById('app_kintex_store');
    const store2 = await getApplicationById('app_vespera_home');
    socket.emit('init', {
      applications: [store1, store2].filter(Boolean),
    });
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true' ? { server } : false,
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

  const port = Number(process.env.PORT || 3000);
  server.listen(port, '0.0.0.0', () => {
    console.log(`[KinTex] Server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('[KinTex] Fatal startup error:', err);
  process.exit(1);
});
