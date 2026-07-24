const logger = require('../utils/logger')
const { config } = require('../config')

/**
 * CacheProvider 装饰器：按 station+date+direction 缓存 30–60s。
 * 上游失败时返回最近成功缓存，并标记 stale。
 */
class CacheProvider {
  /**
   * @param {object} inner 真正的 TrainDataProvider
   * @param {{ ttlSeconds?: number }} options
   */
  constructor(inner, options = {}) {
    this.inner = inner
    this.ttlMs = (options.ttlSeconds ?? config.cacheTtlSeconds) * 1000
    /** @type {Map<string, { value: any, updatedAt: number, stale?: boolean, staleReason?: string }>} */
    this.store = new Map()
    this.stats = {
      hits: 0,
      misses: 0,
      staleServes: 0,
      lastSuccessAt: null,
      lastErrorAt: null,
      lastError: null,
    }
  }

  cacheKey(kind, ...parts) {
    return [kind, ...parts].join('|')
  }

  getFresh(key) {
    const hit = this.store.get(key)
    if (!hit) return null
    if (Date.now() - hit.updatedAt <= this.ttlMs) return hit
    return null
  }

  getAny(key) {
    return this.store.get(key) || null
  }

  set(key, value) {
    this.store.set(key, {
      value,
      updatedAt: Date.now(),
      stale: false,
      staleReason: null,
    })
    this.stats.lastSuccessAt = new Date().toISOString()
  }

  async getStationDayBoard(station, date, direction = 'depart', { refresh = false } = {}) {
    const key = this.cacheKey('board', station, date, direction)
    const started = Date.now()

    if (!refresh) {
      const fresh = this.getFresh(key)
      if (fresh) {
        this.stats.hits += 1
        logger.info('cache_hit', { key, ageMs: Date.now() - fresh.updatedAt, ms: Date.now() - started })
        return wrapBoard(fresh, station, date, direction, false)
      }
    }

    this.stats.misses += 1
    try {
      const rows = await this.inner.getStationDayBoard(station, date, direction)
      this.set(key, rows)
      logger.info('cache_fill', { key, count: rows.length, ms: Date.now() - started, refresh })
      return wrapBoard(this.store.get(key), station, date, direction, false)
    } catch (err) {
      this.stats.lastErrorAt = new Date().toISOString()
      this.stats.lastError = err.message
      const fallback = this.getAny(key)
      if (fallback) {
        this.stats.staleServes += 1
        logger.warn('cache_stale_serve', {
          key,
          reason: err.message,
          ageMs: Date.now() - fallback.updatedAt,
        })
        return wrapBoard(fallback, station, date, direction, true, err.message)
      }
      throw err
    }
  }

  async getTrainDetail(trainCode, date, { refresh = false, trainNo = '' } = {}) {
    const key = this.cacheKey('train', trainCode, date || 'na')
    if (!refresh) {
      const fresh = this.getFresh(key)
      if (fresh) {
        this.stats.hits += 1
        return { ...fresh.value, updatedAt: new Date(fresh.updatedAt).toISOString(), stale: false }
      }
    }
    this.stats.misses += 1
    try {
      const detail = await this.inner.getTrainDetail(trainCode, date, { trainNo })
      this.set(key, detail)
      return {
        ...detail,
        updatedAt: new Date().toISOString(),
        stale: false,
      }
    } catch (err) {
      const fallback = this.getAny(key)
      if (fallback) {
        this.stats.staleServes += 1
        return {
          ...fallback.value,
          updatedAt: new Date(fallback.updatedAt).toISOString(),
          stale: true,
          staleReason: err.message,
        }
      }
      throw err
    }
  }

  health() {
    const ages = [...this.store.values()].map((v) => Date.now() - v.updatedAt)
    const newest = ages.length ? Math.min(...ages) : null
    return {
      cacheEntries: this.store.size,
      cacheTtlSeconds: Math.round(this.ttlMs / 1000),
      hits: this.stats.hits,
      misses: this.stats.misses,
      staleServes: this.stats.staleServes,
      lastSuccessAt: this.stats.lastSuccessAt,
      lastErrorAt: this.stats.lastErrorAt,
      lastError: this.stats.lastError,
      cacheAgeSeconds: newest == null ? null : Math.round(newest / 1000),
    }
  }
}

function wrapBoard(entry, station, date, direction, stale, staleReason) {
  const data = entry.value || []
  return {
    station,
    date,
    direction,
    updatedAt: toIsoShanghai(entry.updatedAt),
    source: '12306',
    total: data.length,
    data,
    stale: Boolean(stale),
    staleReason: stale ? staleReason || 'upstream_error' : undefined,
    cacheAgeSeconds: Math.round((Date.now() - entry.updatedAt) / 1000),
  }
}

function toIsoShanghai(ms) {
  const d = new Date(ms)
  // 格式化为带 +08:00 的本地展示友好 ISO（服务器按本地时区）
  const pad = (n) => String(n).padStart(2, '0')
  const offset = -d.getTimezoneOffset()
  const sign = offset >= 0 ? '+' : '-'
  const oh = pad(Math.floor(Math.abs(offset) / 60))
  const om = pad(Math.abs(offset) % 60)
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${oh}:${om}`
  )
}

module.exports = { CacheProvider }
