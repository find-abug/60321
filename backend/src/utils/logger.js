const { config } = require('../config')

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 }
const current = LEVELS[config.logLevel] ?? LEVELS.info

function log(level, message, meta = {}) {
  if ((LEVELS[level] ?? 99) > current) return
  const line = {
    ts: new Date().toISOString(),
    level,
    message,
    ...meta,
  }
  const fn = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log
  fn(JSON.stringify(line))
}

module.exports = {
  info: (message, meta) => log('info', message, meta),
  warn: (message, meta) => log('warn', message, meta),
  error: (message, meta) => log('error', message, meta),
  debug: (message, meta) => log('debug', message, meta),
}
