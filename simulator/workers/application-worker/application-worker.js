
import express from 'express';
import { pathToFileURL } from 'node:url';

export function createApplicationWorker({
  id,
  capacity = 2,
}) {
  const state = {
    id,
    capacity,
    active: 0,
    completed: 0,
    failed: 0,
    startedAt: Date.now(),
  };

  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (request, response) => {
    response.json({
      status: 'healthy',
      workerId: id,
      active: state.active,
      capacity,
    });
  });

  app.get('/metrics', (request, response) => {
    response.json({
      ...state,
      uptimeMs: Date.now() - state.startedAt,
    });
  });

  // Example application endpoint
  app.get('/api/demo', (request, response) => {
    state.completed += 1;

    response.json({
      message: 'Application request handled successfully',
      workerId: id,
      query: request.query,
    });
  });

  app.post('/api/demo', (request, response) => {
    state.completed += 1;

    response.status(201).json({
      message: 'Application data received',
      workerId: id,
      receivedData: request.body,
    });
  });

  return { app, state };
}

export async function startApplicationWorker({
  id = process.env.WORKER_ID ?? 'app-server-1',
  host = process.env.HOST ?? '127.0.0.1',
  port = Number(process.env.WORKER_PORT ?? 4101),
  capacity = Number(process.env.WORKER_CAPACITY ?? 2),
} = {}) {
  if (host !== '127.0.0.1') {
    throw new Error('Application workers must bind to 127.0.0.1.');
  }

  const { app, state } = createApplicationWorker({
    id,
    capacity,
  });

  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(port, host, () => resolve(listener));
    listener.once('error', reject);
  });

  console.log(
    `${id} ready at http://${host}:${server.address().port}`,
  );

  return {
    id,
    app,
    state,
    server,
    port: server.address().port,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

if (process.argv[1] &&
    import.meta.url === pathToFileURL(process.argv[1]).href) {
  const instance = await startApplicationWorker();

  const shutdown = async () => {
    await instance.close();
    process.exit(0);
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
