const { RateLimiter } = require('../utils/rateLimiter')
const { withRetry } = require('../utils/retry')
const { normalizeStatus, statusFromSchedule } = require('../utils/statusNormalizer')
const logger = require('../utils/logger')
const { config } = require('../config')

/**
 * 官方数据 Provider（仅 12306）：
 * 1) mobile.12306.cn 微信 bigScreen — 全天车站大屏
 * 2) mobile.12306.cn travelServiceQrcodeTrainInfo — 车次详情
 * 3) search.12306.cn + kyfw.12306.cn queryTrainInfo — 详情空数据时的经停兜底
 *
 * 前端永不直连上述域名，仅由本后端拉取。
 */
class Official12306Provider {
  constructor(options = {}) {
    this.wxBase = 'https://mobile.12306.cn/wxxcx/wechat'
    this.limiter = new RateLimiter(options.rateLimitPerMin || config.upstream.rateLimitPerMin || 20)
    this.stationCodeMap = options.stationCodeMap || null
  }

  resolveStationCode(station) {
    if (this.stationCodeMap?.[station]) return this.stationCodeMap[station]
    try {
      const codes = require('../data/station-codes.json')
      return codes[station] || null
    } catch {
      return null
    }
  }

  async getStationDayBoard(station, date, direction = 'depart') {
    const code = this.resolveStationCode(station)
    if (!code) {
      const err = new Error(`无法识别车站：${station}`)
      err.code = 'STATION_NOT_FOUND'
      throw err
    }

    // bigScreen 必须用 YYYY-MM-DD；用 YYYYMMDD 会返回残缺/错乱数据
    const dateDash = toDateDash(date)
    const ymd = toYmd(dateDash)
    await this.limiter.acquire()
    const started = Date.now()

    const payload = await withRetry(
      () =>
        this.postForm(`${this.wxBase}/bigScreen/queryTrainByStation`, {
          train_start_date: dateDash,
          train_station_code: code,
        }),
      { retries: 2, baseDelayMs: 400, label: 'wx_bigscreen' }
    )

    if (!payload || payload.status === false) {
      const err = new Error(payload?.errorMsg || '12306 大屏暂不可用')
      err.code = 'UPSTREAM_HTTP_ERROR'
      throw err
    }

    const rawRows = Array.isArray(payload.data) ? payload.data : []
    logger.info('wx_bigscreen_ok', {
      station,
      code,
      date: dateDash,
      raw: rawRows.length,
      ms: Date.now() - started,
    })

    const mapped = []
    for (const raw of rawRows) {
      const row = mapWxBoardRow(raw, station, dateDash, direction)
      if (row) mapped.push(row)
    }

    return dedupeSort(mapped, direction)
  }

  async getTrainDetail(trainCode, date, { trainNo = '' } = {}) {
    const ymd = toYmd(date || todayYmd())
    const dateNorm = date || fromYmd(ymd)
    await this.limiter.acquire()

    const payload = await withRetry(
      () =>
        this.postForm(`${this.wxBase}/main/travelServiceQrcodeTrainInfo`, {
          trainCode,
          startDay: ymd,
          startTime: '',
          endDay: '',
          endTime: '',
        }),
      { retries: 2, baseDelayMs: 400, label: 'wx_train_info' }
    )

    if (payload?.data?.trainDetail?.stopTime?.length) {
      return mapWxTrainDetail(payload, trainCode, dateNorm)
    }

    // 微信详情偶发空数据 → search + kyfw 经停（同属 12306）
    const kyfw = await this.fetchKyfwTrainDetailSafe(trainCode, ymd, trainNo)
    if (kyfw) return kyfw

    const err = new Error(payload?.errorMsg || '车次详情暂不可用')
    err.code = 'UPSTREAM_HTTP_ERROR'
    throw err
  }

  /** 搜索接口拿 train_no，再查 kyfw 经停站 */
  async fetchKyfwTrainDetailSafe(trainCode, ymd, trainNoHint = '') {
    try {
      let trainNo = String(trainNoHint || '').trim()
      if (!trainNo) {
        await this.limiter.acquire()
        const search = await this.getJson(
          `https://search.12306.cn/search/v1/train/search?keyword=${encodeURIComponent(trainCode)}&date=${ymd}`
        )
        const hit = (search.data || []).find(
          (x) => String(x.station_train_code || '').toUpperCase() === String(trainCode).toUpperCase()
        )
        trainNo = hit?.train_no || ''
      }
      if (!trainNo) {
        logger.warn('kyfw_train_no_missing', { trainCode, ymd })
        return null
      }

      await this.limiter.acquire()
      const dateDash = fromYmd(ymd)
      const payload = await this.getJson(
        `https://kyfw.12306.cn/otn/queryTrainInfo/query?leftTicketDTO.train_no=${encodeURIComponent(trainNo)}&leftTicketDTO.train_date=${encodeURIComponent(dateDash)}&rand_code=`
      )
      const rows = payload?.data?.data
      if (!Array.isArray(rows) || !rows.length) {
        logger.warn('kyfw_train_empty', { trainCode, trainNo, ymd })
        return null
      }
      logger.info('kyfw_train_ok', { trainCode, trainNo, stops: rows.length })
      return mapKyfwTrainDetail(rows, trainCode, dateDash)
    } catch (e) {
      logger.warn('kyfw_train_fail', { trainCode, message: e.message })
      return null
    }
  }

  async postForm(url, fields) {
    const body = new URLSearchParams(fields).toString()
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.40 NetType/WIFI Language/zh_CN',
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    })
    if (!res.ok) {
      const err = new Error(`上游 HTTP ${res.status}`)
      err.code = 'UPSTREAM_HTTP_ERROR'
      err.status = res.status
      throw err
    }
    return res.json()
  }

  async getJson(url, headers = {}) {
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        Accept: 'application/json, text/javascript, */*; q=0.01',
        Referer: 'https://www.12306.cn/',
        ...headers,
      },
    })
    if (!res.ok) {
      const err = new Error(`上游 HTTP ${res.status}`)
      err.code = 'UPSTREAM_HTTP_ERROR'
      throw err
    }
    return res.json()
  }
}

function mapWxBoardRow(raw, station, date, direction) {
  const trainCode = String(raw.station_train_code || '').toUpperCase()
  if (!trainCode) return null

  const startStation = raw.start_station_name || ''
  const endStation = raw.end_station_name || ''
  const arriveTime = normalizeHm(raw.arrive_time)
  const departTime = normalizeHm(raw.start_time)
  const isTerminus = endStation === station && arriveTime && departTime && arriveTime === departTime
  const isOrigin = startStation === station

  if (direction === 'depart') {
    if (isTerminus && !isOrigin) return null
    if (!departTime || departTime === '----') return null
  } else {
    if (isOrigin && arriveTime === departTime) return null
    if (!arriveTime || arriveTime === '----') return null
  }

  const time = direction === 'arrive' ? arriveTime : departTime
  const dateTime = `${date} ${time}:00`
  const waitingGateText = formatPlatformGate(raw.platform_no)

  // 正晚点：优先用 12306 更新时刻相对计划时刻的偏差，否则按计划时刻推算检票/离站
  const updateHm =
    direction === 'arrive'
      ? formatHmCompact(raw.update_arrive_time)
      : formatHmCompact(raw.update_start_time)
  const delayMinutes = minutesDelta(time, updateHm)
  let statusInfo = statusFromSchedule(dateTime)
  if (
    statusInfo.statusType !== 'departed' &&
    statusInfo.statusType !== 'cancelled' &&
    delayMinutes > 0
  ) {
    statusInfo = normalizeStatus(`晚点${delayMinutes}分`, delayMinutes)
  } else if (
    statusInfo.statusType === 'on_time' &&
    delayMinutes < 0
  ) {
    statusInfo = normalizeStatus(`早点${Math.abs(delayMinutes)}分`, 0)
  }

  return {
    trainCode,
    startStation,
    endStation,
    departTime,
    departDateTime: departTime ? `${date} ${departTime}:00` : null,
    arriveTime,
    arriveDateTime: arriveTime ? `${date} ${arriveTime}:00` : null,
    waitingRoom: waitingGateText.includes('候车') ? waitingGateText : '',
    ticketGate: waitingGateText.includes('检票') ? waitingGateText : '',
    waitingGateText: waitingGateText || '--',
    status: statusInfo.status,
    statusType: statusInfo.statusType,
    trainTypeName: raw.train_type_name || '',
    trainClassName: raw.train_class_name || '',
    trainNo: raw.train_no || '',
  }
}

function mapWxTrainDetail(payload, trainCode, date) {
  const data = payload.data || {}
  const stopsRaw = data.trainDetail?.stopTime || []
  const first = stopsRaw[0] || {}
  const last = stopsRaw[stopsRaw.length - 1] || {}

  const stops = stopsRaw.map((s, idx) => {
    const arrive = formatHmCompact(s.arriveTime || s.local_arrive_time)
    const depart = formatHmCompact(s.startTime || s.local_start_time)
    let stay = Number(s.stopover_time)
    if (!Number.isFinite(stay) && idx > 0 && idx < stopsRaw.length - 1) {
      stay = stayMinutesBetween(arrive, depart)
    }
    return {
      station: s.stationName,
      arriveTime: idx === 0 ? '----' : arrive || '----',
      departTime: idx === stopsRaw.length - 1 ? '----' : depart || '----',
      stayMinutes: Number.isFinite(stay) ? stay : null,
      isStart: idx === 0,
      isEnd: idx === stopsRaw.length - 1,
      exitGate: s.exit && s.exit !== '--' ? s.exit : null,
      waitingRoom: s.waitingRoom || null,
      ticketGate: s.wicket || null,
      statusDelay: s.ticketDelay && s.ticketDelay !== '0' ? `晚点${s.ticketDelay}分` : null,
    }
  })

  return {
    trainCode: data.startTrainCode || trainCode,
    date,
    startStation: first.stationName || first.start_station_name,
    endStation: last.stationName || first.end_station_name,
    departTime: formatHmCompact(data.startTime),
    arriveTime: formatHmCompact(data.arriveTime),
    trainType: first.train_style || first.jiaolu_train_style || '',
    bureau: first.jiaolu_corporation_code || '',
    coachType: first.jiaolu_train_style || first.train_style || '',
    coachDepot: first.jiaolu_dept_train || '',
    status: '正点',
    statusType: 'on_time',
    stops,
  }
}

function mapKyfwTrainDetail(rows, trainCode, date) {
  const first = rows[0] || {}
  const last = rows[rows.length - 1] || {}
  const stops = rows.map((s, idx) => {
    const arrive = normalizeHm(s.arrive_time)
    const depart = normalizeHm(s.start_time)
    let stayMinutes = parseStay(s.stopover_time)
    if (stayMinutes == null && idx > 0 && idx < rows.length - 1) {
      stayMinutes = stayMinutesBetween(arrive, depart)
    }
    return {
      station: s.station_name,
      arriveTime: idx === 0 ? '----' : arrive || '----',
      departTime: idx === rows.length - 1 ? '----' : depart || '----',
      stayMinutes,
      isStart: idx === 0 || s.is_start === 'Y',
      isEnd: idx === rows.length - 1,
      exitGate: null,
      waitingRoom: null,
      ticketGate: null,
    }
  })

  return {
    trainCode: first.station_train_code || trainCode,
    date,
    startStation: first.station_name || first.start_station_name || '',
    endStation: last.station_name || first.end_station_name || '',
    departTime: normalizeHm(first.start_time) || '',
    arriveTime: normalizeHm(last.arrive_time) || normalizeHm(last.start_time) || '',
    trainType: first.train_class_name || '',
    bureau: '',
    coachType: '',
    coachDepot: '',
    status: '正点',
    statusType: 'on_time',
    source: 'kyfw',
    stops,
  }
}

/** 发车 − 到达（分钟），跨 24:00 时按次日发车处理 */
function stayMinutesBetween(arriveHm, departHm) {
  const a = parseHmMinutes(arriveHm)
  const b = parseHmMinutes(departHm)
  if (a == null || b == null) return null
  let diff = b - a
  if (diff < 0) diff += 24 * 60
  if (diff < 0 || diff > 24 * 60) return null
  return diff
}

function normalizeHm(v) {
  if (!v || v === '----' || v === '24:00') return ''
  const s = String(v).trim()
  if (/^\d{2}:\d{2}/.test(s)) return s.slice(0, 5)
  if (/^\d{4}$/.test(s)) return `${s.slice(0, 2)}:${s.slice(2)}`
  return s
}

function formatHmCompact(v) {
  if (!v || v === '----') return ''
  const s = String(v).trim()
  if (/^\d{2}:\d{2}/.test(s)) return s.slice(0, 5)
  if (/^\d{4}$/.test(s)) return `${s.slice(0, 2)}:${s.slice(2)}`
  return s
}

function toYmd(date) {
  return String(date || todayYmd()).replace(/-/g, '')
}

/** bigScreen 等接口要求 YYYY-MM-DD */
function toDateDash(date) {
  const s = String(date || '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  const ymd = toYmd(s || todayYmd())
  if (ymd.length === 8) return `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`
  return fromYmd(todayYmd())
}

function fromYmd(ymd) {
  const s = String(ymd)
  if (s.length === 8) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`
  return s
}

function todayYmd() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
}

function formatPlatformGate(platformNo) {
  return String(platformNo || '')
    .replace(/#+$/g, '')
    .replace(/＃+$/g, '')
    .replace(/\s+/g, '')
    .trim()
}

/** 计划时刻 vs 12306 更新时刻，正数晚点、负数早点；无法比较返回 0 */
function minutesDelta(scheduledHm, updatedHm) {
  const a = parseHmMinutes(scheduledHm)
  const b = parseHmMinutes(updatedHm)
  if (a == null || b == null) return 0
  let diff = b - a
  if (diff > 12 * 60) diff -= 24 * 60
  if (diff < -12 * 60) diff += 24 * 60
  return diff
}

function parseHmMinutes(hm) {
  const s = String(hm || '').trim()
  if (!s || s === '----') return null
  const m = s.match(/^(\d{1,2}):(\d{2})$/)
  if (m) return Number(m[1]) * 60 + Number(m[2])
  if (/^\d{4}$/.test(s)) return Number(s.slice(0, 2)) * 60 + Number(s.slice(2))
  return null
}

function parseStay(text) {
  if (!text) return null
  const m = String(text).match(/(\d+)/)
  return m ? Number(m[1]) : null
}

function dedupeSort(rows, direction) {
  const map = new Map()
  for (const row of rows) {
    const key = `${row.trainCode}|${direction === 'arrive' ? row.arriveDateTime : row.departDateTime}`
    if (!map.has(key)) map.set(key, row)
  }
  return [...map.values()].sort((a, b) => {
    const ta = direction === 'arrive' ? a.arriveDateTime || a.departDateTime : a.departDateTime
    const tb = direction === 'arrive' ? b.arriveDateTime || b.departDateTime : b.departDateTime
    return String(ta).localeCompare(String(tb))
  })
}

module.exports = { Official12306Provider }
