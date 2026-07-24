const fs = require('fs')
const path = require('path')
const { statusFromSchedule } = require('../utils/statusNormalizer')
const logger = require('../utils/logger')

/**
 * MockProvider：本地假数据，保证全天（00:00–23:59）可演示。
 * 大站生成 120+ 车次，明显超过 8 小时窗口。
 */
class MockProvider {
  constructor() {
    this.sampleDir = path.join(__dirname, '../data/mock')
  }

  async getStationDayBoard(station, date, direction = 'depart') {
    const started = Date.now()
    const samplePath = path.join(
      this.sampleDir,
      `${sanitize(station)}-${direction}-${date}.json`
    )

    let rows
    if (fs.existsSync(samplePath)) {
      rows = JSON.parse(fs.readFileSync(samplePath, 'utf8'))
      logger.info('mock_board_from_file', { station, date, direction, count: rows.length })
    } else {
      rows = generateFullDayBoard(station, date, direction)
      logger.info('mock_board_generated', { station, date, direction, count: rows.length })
    }

    // 近实时：按「当前时刻」刷新状态，刷新后 status 可能变化
    const now = new Date()
    const enriched = rows.map((row) => {
      const dt = direction === 'arrive'
        ? row.arriveDateTime || `${date} ${row.arriveTime || row.departTime}:00`
        : row.departDateTime || `${date} ${row.departTime}:00`
      const live = statusFromSchedule(dt, now)
      return {
        ...row,
        waitingGateText:
          row.waitingGateText ||
          [row.waitingRoom, row.ticketGate].filter(Boolean).join('/'),
        status: live.status,
        statusType: live.statusType,
      }
    })

    logger.info('mock_board_done', { ms: Date.now() - started, total: enriched.length })
    return enriched
  }

  async getTrainDetail(trainCode, date) {
    const detailPath = path.join(this.sampleDir, `train-${trainCode}-${date}.json`)
    if (fs.existsSync(detailPath)) {
      return JSON.parse(fs.readFileSync(detailPath, 'utf8'))
    }
    return generateTrainDetail(trainCode, date)
  }
}

function sanitize(name) {
  return String(name).replace(/[\\/:*?"<>|]/g, '_')
}

const DESTINATIONS = [
  '上海虹桥', '广州南', '深圳北', '杭州东', '南京南', '武汉', '成都东',
  '西安北', '天津', '沈阳', '大连北', '哈尔滨西', '青岛', '济南西',
  '郑州东', '长沙南', '福州', '厦门北', '重庆西', '昆明南', '贵阳北',
  '石家庄', '太原南', '合肥南', '南昌西', '兰州西', '银川', '呼和浩特东',
]

const WAITING_ROOMS = ['1候车室', '2候车室', '3候车室', '4候车室', '5候车室', '地下候车室']
const GATES = [
  'A检票口', 'B检票口', 'C检票口', '1候东侧检票口', '1候西侧检票口',
  '3候西侧检票口', '检票口5', '检票口8', '检票口12',
]

function generateFullDayBoard(station, date, direction) {
  const bigStations = new Set([
    '北京', '北京西', '北京南', '北京朝阳', '上海', '上海虹桥', '广州', '广州南',
    '深圳', '深圳北', '杭州', '杭州东', '天津', '重庆北', '长沙', '长沙南', '哈尔滨', '哈尔滨西',
  ])
  const isBig = bigStations.has(station) || station.length <= 3
  const count = isBig ? 160 + (hash(station + date) % 40) : 48 + (hash(station) % 30)

  const prefixes = ['G', 'D', 'C', 'Z', 'T', 'K', '']
  const rows = []
  const used = new Set()

  // 均匀覆盖 05:10 – 23:40，确保全天而非仅未来 8 小时
  for (let i = 0; i < count; i++) {
    const totalMinutes = 5 * 60 + 10 + Math.floor((i / Math.max(count - 1, 1)) * (18 * 60 + 30))
    const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0')
    const mm = String(totalMinutes % 60).padStart(2, '0')
    const time = `${hh}:${mm}`

    const prefix = prefixes[i % prefixes.length]
    let num = 100 + ((hash(`${station}${i}${date}`) % 800))
    let trainCode = prefix ? `${prefix}${num}` : `Y${num}`
    while (used.has(trainCode + time)) {
      num += 1
      trainCode = prefix ? `${prefix}${num}` : `Y${num}`
    }
    used.add(trainCode + time)

    const dest = DESTINATIONS[(i + hash(station)) % DESTINATIONS.length]
    const start = direction === 'depart' ? station : dest
    const end = direction === 'depart' ? dest : station
    const room = WAITING_ROOMS[i % WAITING_ROOMS.length]
    const gate = GATES[i % GATES.length]
    const dateTime = `${date} ${time}:00`

    if (direction === 'depart') {
      rows.push({
        trainCode,
        startStation: start,
        endStation: end,
        departTime: time,
        departDateTime: dateTime,
        waitingRoom: room,
        ticketGate: gate,
        waitingGateText: `${room}/${gate}`,
        status: '正点',
        statusType: 'on_time',
      })
    } else {
      rows.push({
        trainCode,
        startStation: start,
        endStation: end,
        arriveTime: time,
        arriveDateTime: dateTime,
        departTime: time,
        departDateTime: dateTime,
        waitingRoom: '',
        ticketGate: '',
        exitGate: `${(i % 12) + 1}号出站口`,
        waitingGateText: `${(i % 12) + 1}号出站口`,
        status: '正点',
        statusType: 'on_time',
      })
    }
  }

  return dedupeAndSort(rows, direction)
}

function generateTrainDetail(trainCode, date) {
  const stopsPool = [
    '北京南', '廊坊', '天津南', '沧州西', '德州东', '济南西', '泰安',
    '曲阜东', '滕州东', '枣庄', '徐州东', '宿州东', '蚌埠南', '定远',
    '滁州', '南京南', '镇江南', '丹阳北', '常州北', '无锡东', '苏州北', '上海虹桥',
  ]
  const startIdx = Math.abs(hash(trainCode)) % 4
  const endIdx = Math.min(stopsPool.length - 1, startIdx + 8 + (Math.abs(hash(trainCode + 'e')) % 10))
  const stops = stopsPool.slice(startIdx, endIdx + 1)

  let minute = 7 * 60 + (Math.abs(hash(trainCode)) % 180)
  const stopList = stops.map((name, idx) => {
    const arriveMin = minute
    const stay = idx === 0 || idx === stops.length - 1 ? 0 : 2 + (idx % 3)
    const departMin = arriveMin + stay
    const fmt = (m) => {
      const dayOffset = Math.floor(m / (24 * 60))
      const mm = ((m % (24 * 60)) + 24 * 60) % (24 * 60)
      const h = String(Math.floor(mm / 60)).padStart(2, '0')
      const mi = String(mm % 60).padStart(2, '0')
      return { time: `${h}:${mi}`, dayOffset }
    }
    const a = fmt(arriveMin)
    const d = fmt(departMin)
    minute = departMin + 18 + (idx % 7)

    if (idx === 0) {
      return {
        station: name,
        arriveTime: '----',
        departTime: d.time,
        stayMinutes: null,
        isStart: true,
        isEnd: false,
        exitGate: null,
      }
    }
    if (idx === stops.length - 1) {
      return {
        station: name,
        arriveTime: a.time,
        departTime: '----',
        stayMinutes: null,
        isStart: false,
        isEnd: true,
        exitGate: `${(idx % 8) + 1}号出站口`,
      }
    }
    return {
      station: name,
      arriveTime: a.time,
      departTime: d.time,
      stayMinutes: stay,
      isStart: false,
      isEnd: false,
      exitGate: null,
    }
  })

  const first = stopList[0]
  const last = stopList[stopList.length - 1]
  return {
    trainCode,
    date,
    startStation: first.station,
    endStation: last.station,
    departTime: first.departTime,
    arriveTime: last.arriveTime,
    trainType: trainCode[0] || 'Y',
    bureau: '北京局',
    coachType: /^(G|D|C)/.test(trainCode) ? '复兴号/和谐号动车组' : '25T/25G 型客车',
    coachDepot: '北京车辆段',
    status: '正点',
    statusType: 'on_time',
    stops: stopList,
  }
}

function dedupeAndSort(rows, direction) {
  const map = new Map()
  for (const row of rows) {
    const key = `${row.trainCode}|${row.departDateTime || row.arriveDateTime}`
    if (!map.has(key)) map.set(key, row)
  }
  const list = [...map.values()]
  list.sort((a, b) => {
    const ta = direction === 'arrive'
      ? a.arriveDateTime || a.departDateTime
      : a.departDateTime
    const tb = direction === 'arrive'
      ? b.arriveDateTime || b.departDateTime
      : b.departDateTime
    return String(ta).localeCompare(String(tb))
  })
  return list
}

function hash(str) {
  let h = 0
  for (let i = 0; i < str.length; i++) {
    h = (h << 5) - h + str.charCodeAt(i)
    h |= 0
  }
  return Math.abs(h)
}

module.exports = { MockProvider, generateFullDayBoard, generateTrainDetail }
