const { config } = require('../config')
const { MockProvider } = require('./MockProvider')
const { RealProvider } = require('./RealProvider')
const { Official12306Provider } = require('./Official12306Provider')
const { CacheProvider } = require('./CacheProvider')
const logger = require('../utils/logger')

function createProvider() {
  let inner
  if (config.provider === 'mock') {
    inner = new MockProvider()
  } else if (config.provider === 'real') {
    inner = new RealProvider()
  } else {
    // default: official（仅 12306）
    inner = new Official12306Provider()
  }

  logger.info('provider_selected', { provider: config.provider })
  return new CacheProvider(inner, { ttlSeconds: config.cacheTtlSeconds })
}

module.exports = { createProvider }
