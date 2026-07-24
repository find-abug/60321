require('dotenv').config()

const config = {
  port: Number(process.env.PORT || 3001),
  // mock | official | real
  provider: (process.env.DATA_PROVIDER || 'official').toLowerCase(),
  cacheTtlSeconds: Number(process.env.CACHE_TTL_SECONDS || 45),
  upstream: {
    baseUrl: process.env.UPSTREAM_BASE_URL || '',
    apiKey: process.env.UPSTREAM_API_KEY || '',
    rateLimitPerMin: Number(process.env.UPSTREAM_RATE_LIMIT_PER_MIN || 20),
  },
  logLevel: process.env.LOG_LEVEL || 'info',
}

module.exports = { config }
