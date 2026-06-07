import { createApp } from './app.js';
import { config } from './config/env.js';
import { pool } from './db/pool.js';
import { ProcesService } from './services/procesService.js';

const app = createApp(pool, config.camundaUrl);

const server = app.listen(config.port, () => {
  console.log(`SUA API listening on http://127.0.0.1:${config.port}`);
  const procesService = new ProcesService(config.camundaUrl, pool);
  procesService.deployBpmn().catch((err) => console.error('BPMN deploy failed:', err.message));
});

server.on('error', (error) => {
  console.error(error);
  process.exitCode = 1;
});
