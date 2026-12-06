import 'dotenv/config';
import { StudioScheduler } from './agents/scheduler.js';
import { createStudioApp } from './app.js';

const PORT = Number(process.env.PORT || 3001);
const { app, orchestrator, autoUploader, clipperEngine } = createStudioApp({ stepDelayMs: 450 });
const scheduler = new StudioScheduler(orchestrator, autoUploader, clipperEngine);

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`[ClipOps Multi-Account Studio] API server listening on http://localhost:${PORT}`);
  scheduler.start(10_000);
});

process.on('SIGTERM', () => {
  scheduler.stop();
  server.close();
});
process.on('SIGINT', () => {
  scheduler.stop();
  server.close();
});
