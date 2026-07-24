/**
 * 从 12306 官方 station_name.js 生成全量车站 JSON
 * 源：https://kyfw.12306.cn/otn/resources/js/framework/station_name.js
 */
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..')
const rawPath = path.join(root, 'data-raw', 'station_name.js')
const raw = fs.readFileSync(rawPath, 'utf8')

const m = raw.match(/['"]@([\s\S]+)['"]\s*;?\s*$/)
if (!m) {
  console.error('无法解析 station_name.js')
  process.exit(1)
}

let body = m[1]
if (body.endsWith("'") || body.endsWith('"')) body = body.slice(0, -1)

const parts = body.split('@').filter(Boolean)
const stations = []
const codes = {}
const seenName = new Set()
let rawEntries = 0

for (const part of parts) {
  const f = part.split('|')
  // short|站名|电报码|全拼|简拼|序号
  if (f.length < 4) continue
  rawEntries += 1
  const name = f[1]
  const telecode = f[2]
  const pinyinFull = (f[3] || '').toLowerCase()
  const shortPy = String(f[4] || f[0] || '').toUpperCase()
  if (!name || !telecode) continue
  // 同一站名保留第一条（与 12306 购票站选择一致）
  if (seenName.has(name)) continue
  seenName.add(name)
  stations.push({
    name,
    code: telecode,
    pinyin: shortPy || pinyinFull.slice(0, 3).toUpperCase(),
    pinyinFull,
  })
  codes[name] = telecode
}

stations.sort(
  (a, b) => a.pinyin.localeCompare(b.pinyin) || a.name.localeCompare(b.name, 'zh-CN')
)

const groups = {}
for (const s of stations) {
  const letter = /^[A-Z]/.test(s.pinyin[0] || '') ? s.pinyin[0] : '#'
  if (!groups[letter]) groups[letter] = []
  groups[letter].push({
    name: s.name,
    pinyin: s.pinyin,
    pinyinFull: s.pinyinFull,
    code: s.code,
  })
}

const hotCandidates = [
  '北京', '北京南', '北京西', '上海', '上海虹桥', '广州', '广州南',
  '深圳', '深圳北', '杭州', '杭州东', '天津', '重庆北', '长沙南',
  '哈尔滨', '武汉', '成都东', '西安北', '南京南', '郑州东',
]
const hot = hotCandidates.filter((n) => codes[n])

const payload = {
  updatedAt: new Date().toISOString(),
  source: 'https://kyfw.12306.cn/otn/resources/js/framework/station_name.js',
  total: stations.length,
  rawEntries,
  hot,
  groups,
}

fs.writeFileSync(path.join(root, 'src/data/stations.json'), JSON.stringify(payload))
fs.writeFileSync(
  path.join(root, 'src/data/station-codes.json'),
  JSON.stringify(codes, null, 2)
)
fs.writeFileSync(
  path.join(root, '../examples/stations.sample.json'),
  JSON.stringify(
    {
      updatedAt: payload.updatedAt,
      source: payload.source,
      total: payload.total,
      rawEntries: payload.rawEntries,
      hot: payload.hot,
      note: '完整 A-Z 分组数据见 backend/src/data/stations.json（12306 官方 station_name.js）',
    },
    null,
    2
  )
)

console.log(
  JSON.stringify({
    total: stations.length,
    rawEntries,
    letters: Object.keys(groups).sort().length,
    hot: hot.length,
    first: stations[0],
    last: stations[stations.length - 1],
  })
)
