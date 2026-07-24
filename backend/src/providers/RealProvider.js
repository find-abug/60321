const { withRetry } = require('../utils/retry')
const { RateLimiter } = require('../utils/rateLimiter')
const { normalizeStatus } = require('../utils/statusNormalizer')
const logger = require('../utils/logger')
const { config } = require('../config')

/**
 * RealProvider 骨架：接入你可用的合法数据源 / 自有采集服务。
 *
 * 配置：
 *   UPSTREAM_BASE_URL  例如 https://your-collector.example.com
 *   UPSTREAM_API_KEY   鉴权密钥
 *
 * 约定上游接口（示例，可按实际改写 map* 方法）：
 *   GET {base}/board?stationCode=xxx&date=YYYY-MM-DD&direction=depart&page=1
 *     → { items: [...], hasMore: boolean }
 *   GET {base}/train/{trainCode}?date=YYYY-MM-DD
 *
 * 注意：12306 无长期稳定公众商业 API。请使用自有合规采集或授权数据。
 * 本类默认在未配置 baseUrl 时抛错，由 CacheProvider 回落缓存。
 */
class RealProvider {
  constructor(options = {}) {
    this.baseUrl = (options.baseUrl || config.upstream.baseUrl || '').replace(/\/$/, '')
    this.apiKey = options.apiKey || config.upstream.apiKey || ''
    this.stationCodeMap = options.stationCodeMap || {}
    this.limiter = new RateLimiter(options.rateLimitPerMin || config.upstream.rateLimitPerMin)
  }

  async getStationDayBoard(station, date, direction = 'depart') {
    if (!this.baseUrl) {
      const err = new Error('UPSTREAM_BASE_URL 未配置，无法使用 RealProvider')
      err.code = 'UPSTREAM_NOT_CONFIGURED'
      throw err
    }

    const stationCode = this.resolveStationCode(station)
    if (!stationCode) {
      const err = new Error(`无法识别车站：${station}`)
      err.code = 'STATION_NOT_FOUND'
      throw err
    }

    // 上游若分页，必须在此自动翻页聚合为全天完整列表
    const all = []
    let page = 1
    let hasMore = true
    const maxPages = 50

    while (hasMore && page <= maxPages) {
      await this.limiter.acquire()
      const payload = await withRetry(
        () => this.fetchJson(`/board`, {
          stationCode,
          station,
          date,
          direction,
          page,
          pageSize: 100,
        }),
        { retries: 3, label: 'upstream_board' }
      )

      const items = payload.items || payload.data || []
      all.push(...items.map((it) => this.mapBoardRow(it, date, direction)))
      hasMore = Boolean(payload.hasMore ?? payload.nextPage)
      page += 1
    }

    return dedupeSort(all, direction)
  }

  async getTrainDetail(trainCode, date) {
    if (!this.baseUrl) {
      const err = new Error('UPSTREAM_BASE_URL 未配置')
      err.code = 'UPSTREAM_NOT_CONFIGURED'
      throw err
    }
    await this.limiter.acquire()
    const payload = await withRetry(
      () => this.fetchJson(`/train/${encodeURIComponent(trainCode)}`, { date }),
      { retries: 3, label: 'upstream_train' }
    )
    return this.mapTrainDetail(payload, trainCode, date)
  }

  resolveStationCode(station) {
    if (this.stationCodeMap[station]) return this.stationCodeMap[station]
    // 也可在此接入本地 station-codes.json
    try {
      const codes = require('../data/station-codes.json')
      return codes[station] || null
    } catch {
      return null
    }
  }

  async fetchJson(pathname, query = {}) {
    const url = new URL(this.baseUrl + pathname)
    Object.entries(query).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v))
    })

    const started = Date.now()
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
      },
    })
    const ms = Date.now() - started
    if (!res.ok) {
      logger.error('upstream_http_error', { status: res.status, path: pathname, ms })
      const err = new Error(`上游 HTTP ${res.status}`)
      err.code = 'UPSTREAM_HTTP_ERROR'
      err.status = res.status
      throw err
    }
    logger.info('upstream_ok', { path: pathname, ms })
    return res.json()
  }

  mapBoardRow(raw, date, direction) {
    const departTime = raw.departTime || raw.start_time || raw.depart_time || ''
    const arriveTime = raw.arriveTime || raw.arrive_time || ''
    const statusInfo = normalizeStatus(raw.status || raw.ticket_status || '', Number(raw.delayMinutes || 0))
    return {
      trainCode: raw.trainCode || raw.station_train_code || raw.train_code,
      startStation: raw.startStation || raw.from_station || raw.start_station_name,
      endStation: raw.endStation || raw.to_station || raw.end_station_name,
      departTime,
      departDateTime: raw.departDateTime || (departTime ? `${date} ${departTime}:00` : null),
      arriveTime,
      arriveDateTime: raw.arriveDateTime || (arriveTime ? `${date} ${arriveTime}:00` : null),
      waitingRoom: raw.waitingRoom || raw.waiting_room || '',
      ticketGate: raw.ticketGate || raw.ticket_gate || raw.gate || '',
      waitingGateText:
        raw.waitingGateText ||
        [raw.waitingRoom || raw.waiting_room, raw.ticketGate || raw.ticket_gate || raw.gate]
          .filter(Boolean)
          .join('/'),
      exitGate: raw.exitGate || raw.exit_gate || '',
      status: statusInfo.status,
      statusType: statusInfo.statusType,
      direction,
    }
  }

  mapTrainDetail(raw, trainCode, date) {
    return {
      trainCode: raw.trainCode || trainCode,
      date: raw.date || date,
      startStation: raw.startStation,
      endStation: raw.endStation,
      departTime: raw.departTime,
      arriveTime: raw.arriveTime,
      trainType: raw.trainType,
      bureau: raw.bureau || raw.passengerBureau,
      coachType: raw.coachType,
      coachDepot: raw.coachDepot,
      status: raw.status,
      statusType: raw.statusType,
      stops: (raw.stops || raw.stations || []).map((s) => ({
        station: s.station || s.stationName,
        arriveTime: s.arriveTime || s.arrive || '----',
        departTime: s.departTime || s.depart || '----',
        stayMinutes: s.stayMinutes ?? s.stay,
        isStart: Boolean(s.isStart),
        isEnd: Boolean(s.isEnd),
        exitGate: s.exitGate || null,
      })),
    }
  }
}

function dedupeSort(rows, direction) {
  const map = new Map()
  for (const row of rows) {
    const key = `${row.trainCode}|${row.departDateTime || row.arriveDateTime}`
    if (!map.has(key)) map.set(key, row)
  }
  return [...map.values()].sort((a, b) => {
    const ta = direction === 'arrive' ? a.arriveDateTime || a.departDateTime : a.departDateTime
    const tb = direction === 'arrive' ? b.arriveDateTime || b.departDateTime : b.departDateTime
    return String(ta).localeCompare(String(tb))
  })
}

module.exports = { RealProvider }
