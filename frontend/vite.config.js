import { defineConfig, loadEnv } from 'vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env };
  const frontendPort = Number(env.FRONTEND_PORT ?? 5173);
  const apiPort = Number(env.API_PORT ?? 3000);
  const applicationGatewayPort = Number(
  env.APPLICATION_GATEWAY_PORT ?? 4200,
);
  return {
    root: fileURLToPath(new URL('.', import.meta.url)),
    server: {
      host: '127.0.0.1',
      port: frontendPort,
      strictPort: true,
      proxy: {
        '/api': `http://127.0.0.1:${apiPort}`,
        '/socket.io': {
          target: `ws://127.0.0.1:${apiPort}`,
          ws: true,
        },
        '/v2': {
          target: `http://127.0.0.1:${applicationGatewayPort}`,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/v2/, ''),
        },
      },
    },
    preview: {
      host: '127.0.0.1',
      port: frontendPort,
      strictPort: true,
    },
  };
});
