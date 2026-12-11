
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorkerManager } from './worker-manager.js';

const applicationWorkerFile = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../application-worker/application-worker.js'
);

export function createApplicationWorkerManager(serverConfigs) {
  return createWorkerManager(serverConfigs, {
    workerEntryFile: applicationWorkerFile,
  });
}
