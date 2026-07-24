const express = require('express')
const { config } = require('../config')

function createHealthRouter(provider) {
  const router = express.Router()

  router.get('/health', (_req, res) => {
    const h = typeof provider.health === 'function' ? provider.health() : {}
    res.json({
      ok: true,
      service: 'station-board-api',
      provider: config.provider,
      cacheTtlSeconds: config.cacheTtlSeconds,
      lastSuccessAt: h.lastSuccessAt || null,
      cacheAgeSeconds: h.cacheAgeSeconds,
      cacheEntries: h.cacheEntries,
      hits: h.hits,
      misses: h.misses,
      staleServes: h.staleServes,
      lastErrorAt: h.lastErrorAt,
      lastError: h.lastError,
      now: new Date().toISOString(),
    })
  })

  return router
}

module.exports = { createHealthRouter }
