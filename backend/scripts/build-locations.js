/**
 * Rebuild station.location as 地级行政区+县级行政区 from address cache.
 * e.g. 广州市越秀区 / 九江市德安县 / 北京市东城区
 */
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..')
const stationsPath = path.join(root, 'src/data/stations.json')
const cachePath = path.join(root, 'data-raw/station-address-cache.json')

const MUNICIPALITIES = ['北京市', '上海市', '天津市', '重庆市']

/**
 * @param {string} address
 * @param {string} cityHint
 * @returns {string}
 */
function parseLocation(address, cityHint) {
  const addr = String(address || '').trim()
  const hint = String(cityHint || '').trim()

  if (!addr && !hint) return '—'

  // Municipality addresses: 北京市东城区…
  for (const m of MUNICIPALITIES) {
    if (addr.startsWith(m) || (addr.includes(m) && !addr.includes('省'))) {
      const idx = addr.indexOf(m)
      const rest = addr.slice(idx + m.length)
      const county = matchCounty(rest)
      if (county) return m + county
    }
  }
  // Also 北京市… when address is exactly under muni
  for (const m of MUNICIPALITIES) {
    if (addr.includes(m)) {
      const idx = addr.indexOf(m)
      const rest = addr.slice(idx + m.length)
      const county = matchCounty(rest)
      if (county) return m + county
    }
  }

  // Strip province / autonomous region first
  const stripped = stripProvince(addr)
  const fromStripped = matchPrefectureCounty(stripped)
  if (fromStripped) return fromStripped

  const fromAddr = matchPrefectureCounty(addr)
  if (fromAddr && !fromAddr.includes('省')) return fromAddr

  // Fallback: cityHint is county-level (德安县 / 安达市)
  if (hint && /(?:县|区|旗|市)$/.test(hint) && !MUNICIPALITIES.includes(hint)) {
    const pref = matchPrefecture(stripped) || matchPrefecture(addr)
    if (pref && hint !== pref && !pref.includes(hint) && !hint.includes(pref)) {
      return pref + hint
    }
  }

  // cityHint is prefecture only — try attach county from address
  if (hint && /(?:市|盟|州|地区)$/.test(hint)) {
    const after = stripped.includes(hint)
      ? stripped.slice(stripped.indexOf(hint) + hint.length)
      : stripped
    const county = matchCounty(after)
    if (county && !hint.includes(county)) return normalizeCity(hint) + county
    // incomplete (e.g. 中山市 with no district in address)
    return normalizeCity(hint)
  }

  if (hint) return normalizeCity(hint)
  return '—'
}

function stripProvince(address) {
  return String(address || '')
    .replace(/^[\u4e00-\u9fff]{2,8}省/, '')
    .replace(/^新疆维吾尔自治区|^新疆/, '')
    .replace(/^内蒙古自治区|^内蒙古/, '')
    .replace(/^广西壮族自治区|^广西/, '')
    .replace(/^宁夏回族自治区|^宁夏/, '')
    .replace(/^西藏自治区|^西藏/, '')
    .replace(/^香港特别行政区|^澳门特别行政区/, '')
}

function normalizeCity(name) {
  if (!name || name === '—') return name
  if (/[市州盟县区旗]$/.test(name)) return name
  if (['北京', '上海', '天津', '重庆'].includes(name)) return name + '市'
  return name + '市'
}

function matchPrefecture(text) {
  if (!text) return null
  // Non-greedy: 绥化市安达市 → 绥化市 (not 绥化市安达市)
  const m = text.match(
    /((?:(?!省)[\u4e00-\u9fff]){2,8}?(?:自治州|地区|盟|市))/
  )
  return m && !m[1].includes('省') ? m[1] : null
}

function matchCounty(text) {
  if (!text) return null
  // Priority matters: 镇 before 区, so 石龙镇西湖社区 → 石龙镇 (not …社区)
  const suffixes = [
    '自治县',
    '林区',
    '特区',
    '新区',
    '矿区',
    '县',
    '旗',
    '镇',
    '区', // before 市, avoid 越秀区环市西路 → 越秀区环市
    '市',
  ]
  for (const suf of suffixes) {
    const m = text.match(new RegExp(`^([\\u4e00-\\u9fff]{1,8}${suf})`))
    if (!m) continue
    const name = m[1]
    if (name.includes('省')) continue
    if (suf === '区' && /社区$/.test(name)) continue
    if (name.length <= suf.length) continue
    return name
  }
  return null
}

function matchPrefectureCounty(text) {
  if (!text) return null
  const pref = matchPrefecture(text)
  if (!pref || pref.includes('省')) return null
  const rest = text.slice(text.indexOf(pref) + pref.length)
  const county = matchCounty(rest)
  if (!county) return null
  // Guard against duplicated units
  if (county === pref || pref.endsWith(county) || county.startsWith(pref)) return null
  return pref + county
}

function main() {
  const stations = JSON.parse(fs.readFileSync(stationsPath, 'utf8'))
  const cache = JSON.parse(fs.readFileSync(cachePath, 'utf8'))

  let ok = 0
  let partial = 0
  let missing = 0
  const samples = []

  for (const letter of Object.keys(stations.groups || {})) {
    stations.groups[letter] = stations.groups[letter].map((s) => {
      const addr = cache[s.code] || {}
      const location = parseLocation(addr.address, addr.city || s.city)
      const hasBoth =
        /(?:市|盟|州|地区).+(?:区|县|市|旗|镇|林区|特区)/.test(location) ||
        /^((?:北京|上海|天津|重庆)市).+(?:区|县)$/.test(location)

      if (location === '—') missing++
      else if (hasBoth) ok++
      else partial++

      if (
        ['广州', '德安', '北京', '郑州', '安达', '东莞', '常平', '广州南'].includes(s.name)
      ) {
        samples.push({ name: s.name, address: addr.address, location })
      }

      return {
        ...s,
        city: location, // keep city as display location for backward compat
        location,
      }
    })
  }

  stations.meta = {
    ...(stations.meta || {}),
    locationFormat: '地级行政区+县级行政区',
    locationUpdatedAt: new Date().toISOString(),
    locationStats: { ok, partial, missing },
  }

  fs.writeFileSync(stationsPath, JSON.stringify(stations))
  console.log(JSON.stringify({ ok, partial, missing, samples }, null, 2))
}

main()
