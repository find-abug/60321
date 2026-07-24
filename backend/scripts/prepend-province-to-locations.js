/**
 * 为 stations.json 的 location/city 补上省级行政区前缀
 * 例：齐齐哈尔市昂昂溪区 → 黑龙江省齐齐哈尔市昂昂溪区
 */
const fs = require('fs')
const path = require('path')

const stationsPath = path.join(__dirname, '../src/data/stations.json')
const mapPath = path.join(
  __dirname,
  '../../frontend/src/data/prefecture-province.json'
)

const map = JSON.parse(fs.readFileSync(mapPath, 'utf8'))
const data = JSON.parse(fs.readFileSync(stationsPath, 'utf8'))

const PROVINCE_RE =
  /^(?:[\u4e00-\u9fff]{2,12}(?:省|自治区|特别行政区)|北京市|上海市|天津市|重庆市)/

function prefectureOf(loc) {
  const s = String(loc || '').replace(PROVINCE_RE, '')
  const m = s.match(/^(.+?(?:自治州|地区|盟|林区|市))/)
  return m ? m[1] : ''
}

function withProvince(loc) {
  const raw = String(loc || '').trim()
  if (!raw || raw === '—') return raw
  if (PROVINCE_RE.test(raw)) return raw
  const pref = prefectureOf(raw)
  const province = map[pref]
  if (!province) return raw
  if (province === pref || raw.startsWith(province)) return raw
  return province + raw
}

let updated = 0
let skipped = 0
for (const letter of Object.keys(data.groups || {})) {
  for (const s of data.groups[letter] || []) {
    const before = s.location || s.city || ''
    const next = withProvince(before)
    if (next && next !== before) {
      s.location = next
      if (!s.city || s.city === before || s.city === '—') s.city = next
      updated += 1
    } else {
      skipped += 1
    }
  }
}

data.updatedAt = new Date().toISOString()
data.locationFormat = '省级行政区+地级行政区+县级行政区'
fs.writeFileSync(stationsPath, JSON.stringify(data))
console.log({ updated, skipped, total: data.total })
