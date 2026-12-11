
import { pathToFileURL } from 'node:url';
import { readConfig } from '../../../backend/config/validate-config.js';
import { createApplicationWorkerManager } from '../../workers/worker-manager/application-worker-manager.js';
import { startLocalGateway } from './start-gateway.js';

export async function startApplicationGateway({
  host = '127.0.0.1',
  gatewayPort = 4000,
  serverConfigs = [4101, 4102, 4103].map((port, index) => ({
    id: `app-server-${index + 1}`,
    name: `Application Server ${index + 1}`,
    host: '127.0.0.1',
    port,
    capacity: 2,
    weight: index + 1,
  })),
} = {}) {
  if (host !== '127.0.0.1') {
    throw new Error('Application gateway must bind to 127.0.0.1.');
  }

  const workerManager = createApplicationWorkerManager(serverConfigs);

  let gateway;

  try {
    await workerManager.startAll();

    gateway = await startLocalGateway({
      host,
      port: gatewayPort,
      serverConfigs,
    });

    console.log('Application workers and gateway started successfully.');

    return {
      gateway,
      workerManager,
      serverConfigs,

      async close() {
        await gateway.close();
        await workerManager.stopAll();
      },
    };
  } catch (error) {
    await gateway?.close();
    await workerManager.stopAll();
    throw error;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const config = readConfig();

  const serverConfigs = config.workerPorts.map((port, index) => ({
    id: `app-server-${index + 1}`,
    name: `Application Server ${index + 1}`,
    host: '127.0.0.1',
    port,
    capacity: 2,
    weight: index + 1,
  }));

  await startApplicationGateway({
    host: '127.0.0.1',
    gatewayPort: config.gatewayPort,
    serverConfigs,
  });
}
