const levelOrder = { debug: 0, info: 1, warn: 2, error: 3 };

export function createLogger(logLevel = 'info') {
  const min = levelOrder[logLevel] ?? levelOrder.info;

  function log(level, message, fields = {}) {
    if ((levelOrder[level] ?? levelOrder.info) < min) return;
    const line = JSON.stringify({
      ts: new Date().toISOString(),
      level,
      message,
      ...fields,
    });
    if (level === 'error') {
      console.error(line);
    } else {
      console.log(line);
    }
  }

  return {
    debug: (msg, fields) => log('debug', msg, fields),
    info: (msg, fields) => log('info', msg, fields),
    warn: (msg, fields) => log('warn', msg, fields),
    error: (msg, fields) => log('error', msg, fields),
  };
}