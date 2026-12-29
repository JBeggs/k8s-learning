import { createApp, getRuntimeInfo } from './app.js';

const port = Number(process.env.PORT) || 3000;
const { server, logger } = createApp();
const info = getRuntimeInfo();

logger.info('starting k8s-learning-app', {
  port,
  pod: info.podName,
  version: info.appVersion,
  namespace: info.namespace,
});

server.listen(port, () => {
  logger.info('listening', { port, pod: info.podName });
});

function shutdown(signal) {
  logger.info('shutdown signal received', { signal, pod: info.podName });
  server.close((err) => {
    if (err) {
      logger.error('error during server close', { error: String(err) });
      process.exit(1);
    }
    logger.info('server closed gracefully', { pod: info.podName });
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));