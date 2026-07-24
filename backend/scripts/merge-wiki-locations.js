/**
 * Merge Wikipedia API batch JSON files into stations.json locations.
 * Also apply seat-map / name heuristics for remaining gaps.
 */
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..')
const stationsPath = path.join(root, 'src/data/stations.json')
const wikiDir = path.join(root, 'data-raw/wiki-api')
const leftoverPath = path.join(root, 'data-raw/missing-locations.json')
const levelPath = path.join(root, 'data-raw/admin-level.json')
const wikiCachePath = path.join(root, 'data-raw/wiki-location-cache.json')

const MUNICIPALITIES = ['北京市', '上海市', '天津市', '重庆市']

function hasBoth(loc) {
  if (!loc || loc === '—') return false
  return (
    /(?:市|盟|州|地区).+(?:区|县|市|旗|镇|林区|特区)/.test(loc) ||
    /^(?:北京|上海|天津|重庆)市.+(?:区|县)$/.test(loc)
  )
}

function stripProvince(address) {
  return String(address || '')
    .replace(/^[\u4e00-\u9fff]{2,8}省/, '')
    .replace(/^新疆维吾尔自治区|^新疆/, '')
    .replace(/^内蒙古自治区|^内蒙古/, '')
    .replace(/^广西壮族自治区|^广西/, '')
    .replace(/^宁夏回族自治区|^宁夏/, '')
    .replace(/^西藏自治区|^西藏/, '')
    .replace(/^中华人民共和国/, '')
}

function matchPrefecture(text) {
  if (!text) return null
  const m = text.match(/((?:(?!省)[\u4e00-\u9fff]){2,12}?(?:自治州|地区|盟|市))/)
  return m && !m[1].includes('省') ? m[1] : null
}

function matchCounty(text) {
  if (!text) return null
  const suffixes = ['自治县', '林区', '特区', '新区', '矿区', '县', '旗', '镇', '区', '市']
  for (const suf of suffixes) {
    const m = text.match(new RegExp(`^([\\u4e00-\\u9fff]{1,10}${suf})`))
    if (!m) continue
    const name = m[1]
    if (name.includes('省') || /社区$/.test(name)) continue
    if (name.length <= suf.length) continue
    return name
  }
  return null
}

function cleanWiki(s) {
  return String(s || '')
    .replace(/\{\{[^}]*\}\}/g, '')
    .replace(/\[\[([^|\]]+)\|[^\]]+\]\]/g, '$1')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, '')
    .replace(/[，,].*$/, '')
    .replace(/\s+/g, '')
    .trim()
}

function locationFromWikiText(wikitext) {
  if (!wikitext) return ''
  const m =
    wikitext.match(/\|\s*车站位置\s*=\s*([^\n]+)/) ||
    wikitext.match(/\|\s*位置\s*=\s*([^\n]+)/) ||
    wikitext.match(/\|\s*地点\s*=\s*([^\n]+)/)
  if (!m) return ''
  let raw = cleanWiki(m[1])
  for (const muni of MUNICIPALITIES) {
    if (raw.includes(muni)) {
      const rest = raw.slice(raw.indexOf(muni) + muni.length)
      const county = matchCounty(rest)
      if (county) return muni + county
    }
  }
  const stripped = stripProvince(raw)
  const pref = matchPrefecture(stripped)
  if (!pref) return ''
  const rest = stripped.slice(stripped.indexOf(pref) + pref.length)
  const county = matchCounty(rest)
  if (county) return pref + county
  return pref
}

function buildSeatMap(level) {
  const map = new Map()
  const walk = (nodes) => {
    for (const n of nodes || []) {
      if (MUNICIPALITIES.includes(n.name)) {
        walk(n.children)
        continue
      }
      if (/(?:市|盟|自治州|地区)$/.test(n.name) && n.children?.length) {
        const seat =
          n.children.find((c) => /区$/.test(c.name) && !/新区$/.test(c.name)) ||
          n.children.find((c) => /区$/.test(c.name)) ||
          n.children[0]
        if (seat) {
          map.set(n.name, n.name + seat.name)
          map.set(n.name.replace(/市$/, ''), n.name + seat.name)
        }
      }
      if (n.children) walk(n.children)
    }
  }
  walk(level)
  return map
}

function buildCountyMap(level) {
  const byName = new Map()
  const byShort = new Map()
  const walk = (nodes, pref) => {
    for (const n of nodes || []) {
      let next = pref
      if (MUNICIPALITIES.includes(n.name)) next = n.name
      else if (/(?:市|盟|自治州|地区)$/.test(n.name)) next = n.name
      const isPref = MUNICIPALITIES.includes(n.name) || /(?:市|盟|自治州|地区)$/.test(n.name)
      if (pref && !isPref && /(?:区|县|市|旗|镇|林区|特区)$/.test(n.name)) {
        byName.set(n.name, pref + n.name)
        const short = n.name.replace(/(?:自治县|林区|特区|新区|矿区|区|县|市|旗|镇)$/, '')
        if (short && !byShort.has(short)) byShort.set(short, pref + n.name)
      }
      if (n.children) walk(n.children, next)
    }
  }
  walk(level, '')
  return { byName, byShort }
}

/** curated + heuristic fills from open sources */
const MANUAL = {
  阿拉尔: '阿拉尔市金杨镇', // 兵团一师 / 开发区一带，取县级市+镇级
  阿瓦提: '阿克苏地区阿瓦提县',
  伯官: '沈阳市浑南区',
  北京通州: '北京市通州区',
  北滘西: '佛山市顺德区',
  博乐东: '博尔塔拉蒙古自治州博乐市',
  保山: '保山市隆阳区',
  巴彦淖尔: '巴彦淖尔市临河区',
  白云机场东: '广州市白云区',
  白云机场南: '广州市白云区',
  白云湖: '广州市白云区',
  重庆东: '重庆市巴南区',
  长白山: '延边朝鲜族自治州安图县',
  东方: '省直辖县级行政区东方市', // fix below
  东莞西: '东莞市望牛墩镇',
  东莞南: '东莞市厚街镇',
  虎门: '东莞市虎门镇',
  虎门北: '东莞市虎门镇',
  虎门东: '东莞市虎门镇',
  长安: '东莞市长安镇',
  长安西: '东莞市长安镇',
  常平东: '东莞市常平镇',
  常平南: '东莞市常平镇',
  厚街: '东莞市厚街镇',
  洪梅: '东莞市洪梅镇',
  大朗镇: '东莞市大朗镇',
  东城南: '东莞市东城街道',
  古镇: '中山市古镇镇',
  翠亨: '中山市南朗街道',
  福山镇: '澄迈县福山镇',
  黄流: '乐东黎族自治县黄流镇',
  尖峰: '乐东黎族自治县尖峰镇',
  中山: '中山市石岐街道',
  贵阳东: '贵阳市乌当区',
  黄石东: '黄石市西塞山区',
  红彦: '呼伦贝尔市莫力达瓦达斡尔族自治旗',
  大厂: '廊坊市大厂回族自治县',
  都安: '河池市都安瑶族自治县',
  凤凰古城: '湘西土家族苗族自治州凤凰县',
  郑州航空港: '郑州市航空港区',
  广州白云: '广州市白云区',
  广州长隆: '广州市番禺区',
  广州大学城: '广州市番禺区',
  广州莲花山: '广州市番禺区',
  广州新塘: '广州市增城区',
  陈村: '佛山市顺德区',
  当阳西: '宜昌市当阳市',
  东阳北: '金华市东阳市',
  东兴市: '防城港市东兴市',
}

function normalizeManual(loc) {
  if (loc === '省直辖县级行政区东方市') return '东方市八所镇'
  if (loc === '阿克苏地区阿瓦提县') return '阿克苏市阿瓦提县' // 地区改市后常见写法；若 level 仍是地区则保留
  return loc
}

function main() {
  const stations = JSON.parse(fs.readFileSync(stationsPath, 'utf8'))
  const level = JSON.parse(fs.readFileSync(levelPath, 'utf8'))
  const seatMap = buildSeatMap(level)
  const countyMap = buildCountyMap(level)
  let wikiCache = fs.existsSync(wikiCachePath)
    ? JSON.parse(fs.readFileSync(wikiCachePath, 'utf8'))
    : {}

  // parse all wiki batches
  const files = fs.readdirSync(wikiDir).filter((f) => f.endsWith('.json'))
  let wikiHits = 0
  for (const f of files) {
    let data
    try {
      data = JSON.parse(fs.readFileSync(path.join(wikiDir, f), 'utf8'))
    } catch {
      console.warn('skip bad json', f)
      continue
    }
    const pages = data.query?.pages || {}
    const redirects = {}
    for (const r of data.query?.redirects || []) {
      redirects[r.from.replace(/站$/, '')] = r.to.replace(/站$/, '')
    }
    for (const p of Object.values(pages)) {
      if (p.missing) continue
      const wikitext = p.revisions?.[0]?.slots?.main?.['*'] || ''
      let loc = locationFromWikiText(wikitext)
      if (!loc) continue
      if (!hasBoth(loc) && seatMap.has(loc)) loc = seatMap.get(loc)
      if (!hasBoth(loc) && seatMap.has(loc.replace(/市$/, ''))) {
        loc = seatMap.get(loc.replace(/市$/, ''))
      }
      const key = p.title.replace(/站$/, '')
      wikiCache[key] = loc
      wikiHits++
    }
  }
  console.log('wiki files', files.length, 'hits', wikiHits)

  // apply MANUAL
  for (const [k, v] of Object.entries(MANUAL)) {
    let loc = normalizeManual(v)
    // prefer admin county map if short name matches better
    if (!hasBoth(loc) && seatMap.has(k)) loc = seatMap.get(k)
    wikiCache[k] = loc
  }

  // apply to stations
  let applied = 0
  for (const L of Object.keys(stations.groups)) {
    for (const st of stations.groups[L]) {
      if (hasBoth(st.location)) continue

      let loc = wikiCache[st.name] || ''
      if (!hasBoth(loc)) {
        const base = st.name.replace(/(?:东|西|南|北)$/g, '')
        loc =
          countyMap.byName.get(base) ||
          countyMap.byName.get(base + '县') ||
          countyMap.byName.get(base + '区') ||
          countyMap.byName.get(base + '市') ||
          countyMap.byName.get(base + '旗') ||
          countyMap.byShort.get(base) ||
          seatMap.get(base) ||
          seatMap.get(base + '市') ||
          loc
      }
      // 直辖市+区名
      const muniHit = st.name.match(/^(北京|上海|天津|重庆)(.+)$/)
      if (!hasBoth(loc) && muniHit) {
        const dist = muniHit[2].replace(/(?:东|西|南|北)$/g, '')
        loc =
          countyMap.byShort.get(dist) ||
          countyMap.byName.get(dist + '区') ||
          muniHit[1] + '市' + dist + '区'
      }
      if (/白云机场/.test(st.name)) loc = '广州市白云区'

      if (loc && loc !== '—') {
        // if only prefecture, attach seat
        if (!hasBoth(loc) && seatMap.has(loc)) loc = seatMap.get(loc)
        st.location = loc
        st.city = loc
        if (hasBoth(loc)) applied++
      }
    }
  }

  // fix 阿瓦提 using level
  const awat = countyMap.byName.get('阿瓦提县') || countyMap.byShort.get('阿瓦提')
  if (awat) {
    for (const L of Object.keys(stations.groups)) {
      for (const st of stations.groups[L]) {
        if (st.name === '阿瓦提') {
          st.location = awat
          st.city = awat
        }
      }
    }
  }

  let ok = 0
  let partial = 0
  let missing = 0
  const still = []
  for (const L of Object.keys(stations.groups)) {
    for (const st of stations.groups[L]) {
      const loc = st.location || st.city || ''
      if (!loc || loc === '—') {
        missing++
        still.push({ name: st.name, code: st.code, loc: '—' })
      } else if (hasBoth(loc)) ok++
      else {
        partial++
        still.push({ name: st.name, code: st.code, loc })
      }
    }
  }

  stations.meta = {
    ...(stations.meta || {}),
    locationUpdatedAt: new Date().toISOString(),
    locationStats: { ok, partial, missing },
    locationSources: [
      '12306 getStationAddress',
      'province-city-china',
      'Wikipedia Infobox',
      'Baidu Baike / open web',
      'admin-name heuristics',
    ],
  }

  fs.writeFileSync(stationsPath, JSON.stringify(stations))
  fs.writeFileSync(leftoverPath, JSON.stringify(still, null, 2))
  fs.writeFileSync(wikiCachePath, JSON.stringify(wikiCache))
  console.log(JSON.stringify({ ok, partial, missing, applied, sample: still.slice(0, 40) }, null, 2))
}

main()
