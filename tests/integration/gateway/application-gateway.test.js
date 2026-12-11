
import { afterEach, describe, expect, it } from 'vitest';
import { startApplicationGateway } from '../../../simulator/gateway/local-gateway/start-application-gateway.js';

describe('application HTTP gateway', () => {
  let instance;

  afterEach(async () => {
    await instance?.close();
    instance = undefined;
  });

  it('distributes requests across three application workers', async () => {
    const ports = [4211, 4212, 4213];

    instance = await startApplicationGateway({
      gatewayPort: 0,
      serverConfigs: ports.map((port, index) => ({
        id: `app-server-${index + 1}`,
        name: `Application Server ${index + 1}`,
        host: '127.0.0.1',
        port,
        capacity: 2,
        weight: 1,
      })),
    });

    const results = [];

    for (let index = 0; index < 6; index += 1) {
      const response = await fetch(
        `http://127.0.0.1:${instance.gateway.port}/app/api/demo`,
        {
          headers: {
            'x-lbs-algorithm': 'round-robin',
            'x-lbs-session-id': 'application-test',
          },
        },
      );

      expect(response.status).toBe(200);

      const body = await response.json();
      results.push(body.workerId);
    }

    expect(results).toEqual([
      'app-server-1',
      'app-server-2',
      'app-server-3',
      'app-server-1',
      'app-server-2',
      'app-server-3',
    ]);
  });

  it('avoids a failed worker and uses it again after recovery', async () => {
    const ports = [4221, 4222, 4223];

    instance = await startApplicationGateway({
      gatewayPort: 0,
      serverConfigs: ports.map((port, index) => ({
        id: `app-server-${index + 1}`,
        name: `Application Server ${index + 1}`,
        host: '127.0.0.1',
        port,
        capacity: 2,
        weight: 1,
      })),
    });

    const manager = instance.workerManager;
    await manager.fail('app-server-2');

    // Wait for the health checker to detect the stopped worker.
    await new Promise((resolve) => setTimeout(resolve, 900));

    for (let index = 0; index < 6; index += 1) {
      const response = await fetch(
        `http://127.0.0.1:${instance.gateway.port}/app/api/demo`,
        {
          headers: {
            'x-lbs-algorithm': 'round-robin',
            'x-lbs-session-id': 'failure-test',
          },
        },
      );

      expect(response.status).toBe(200);

      const body = await response.json();
      expect(body.workerId).not.toBe('app-server-2');
    }

    await manager.recover('app-server-2');

    // Wait for health checker to observe the recovered worker.
    await new Promise((resolve) => setTimeout(resolve, 900));

    const recoveredWorkers = new Set();

    for (let index = 0; index < 9; index += 1) {
      const response = await fetch(
        `http://127.0.0.1:${instance.gateway.port}/app/api/demo`,
        {
          headers: {
            'x-lbs-algorithm': 'round-robin',
            'x-lbs-session-id': 'recovery-test',
          },
        },
      );

      expect(response.status).toBe(200);

      const body = await response.json();
      recoveredWorkers.add(body.workerId);
    }

    expect(recoveredWorkers).toContain('app-server-2');
  });
});
