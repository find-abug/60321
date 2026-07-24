/**
 * Batch-fetch Wikipedia infobox locations for leftover stations via curl,
 * then merge into stations.json. Also apply prefecture-seat heuristics.
 */
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const root = path.join(__dirname, '..')
const stationsPath = path.join(root, 'src/data/stations.json')
const leftoverPath = path.join(root, 'data-raw/missing-locations.json')
const wikiCachePath = path.join(root, 'data-raw/wiki-location-cache.json')
const levelPath = path.join(root, 'data-raw/admin-level.json')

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
  // drop trailing street/village details after 镇/街道 if we already have county
  raw = raw.replace(/(?:街道|镇|乡).*$/, (x) => {
    // keep 镇 if it's the county-level for 东莞
    if (/镇$/.test(x) && x.length <= 6) return x
    return ''
  })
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

function curlWikiTitles(titles) {
  const joined = titles.join('|')
  const url =
    'https://zh.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&redirects=1&format=json&titles=' +
    encodeURIComponent(joined)
  try {
    const out = execFileSync(
      'curl.exe',
      ['-sL', '--connect-timeout', '20', '--max-time', '60', '-A', 'station-board/1.0', url],
      { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 }
    )
    return JSON.parse(out)
  } catch (e) {
    console.error('curl wiki fail', e.message)
    return null
  }
}

function buildPrefectureSeatMap(level) {
  const map = new Map() // 保山 / 保山市 -> 保山市隆阳区
  const walk = (nodes, pref) => {
    for (const n of nodes || []) {
      const name = n.name
      if (!name) continue
      if (MUNICIPALITIES.includes(name)) {
        walk(n.children, name)
        continue
      }
      if (/(?:市|盟|自治州|地区)$/.test(name) && n.children?.length) {
        const seat =
          n.children.find((c) => /区$/.test(c.name) && !/新区$/.test(c.name)) ||
          n.children.find((c) => /区$/.test(c.name)) ||
          n.children[0]
        if (seat) {
          const loc = name + seat.name
          map.set(name, loc)
          map.set(name.replace(/市$/, ''), loc)
        }
        walk(n.children, name)
      } else if (pref && /(?:区|县|市|旗)$/.test(name)) {
        // county under pref already handled elsewhere
      } else {
        walk(n.children, pref)
      }
    }
  }
  walk(level, '')
  return map
}

function buildCountyMap(level) {
  const byName = new Map()
  const byShort = new Map()
  const walk = (nodes, pref) => {
    for (const n of nodes || []) {
      const name = n.name
      if (!name) continue
      let next = pref
      if (MUNICIPALITIES.includes(name)) next = name
      else if (/(?:市|盟|自治州|地区)$/.test(name)) next = name

      const isPref = MUNICIPALITIES.includes(name) || /(?:市|盟|自治州|地区)$/.test(name)
      if (pref && !isPref && /(?:区|县|市|旗|镇|林区|特区)$/.test(name)) {
        const loc = pref + name
        byName.set(name, loc)
        const short = name.replace(/(?:自治县|林区|特区|新区|矿区|区|县|市|旗|镇)$/, '')
        if (short && !byShort.has(short)) byShort.set(short, loc)
      }
      if (n.children) walk(n.children, next)
    }
  }
  walk(level, '')
  return { byName, byShort }
}

/** name heuristics without wiki */
function heuristicLocation(name, countyMap, seatMap) {
  // 北京通州 / 上海松江
  const muniHit = name.match(/^(北京|上海|天津|重庆)(.+)$/)
  if (muniHit) {
    const muni = muniHit[1] + '市'
    let dist = muniHit[2].replace(/(?:东|西|南|北)$/g, '')
    for (const suf of ['区', '县', '']) {
      const key = dist + suf
      if (countyMap.byName.has(key)) return countyMap.byName.get(key)
      if (countyMap.byShort.has(dist)) {
        const loc = countyMap.byShort.get(dist)
        if (loc.startsWith(muni)) return loc
      }
    }
    if (countyMap.byName.has(dist + '区')) return muni + dist + '区'
  }

  // 白云机场东/南 → 广州市白云区
  if (/白云机场/.test(name)) return '广州市白云区'
  if (/重庆东|重庆西|重庆北|重庆南/.test(name) && name.startsWith('重庆')) {
    // need wiki for exact district; fallback
    if (name === '重庆东') return '重庆市巴南区'
    if (name === '重庆西') return '重庆市沙坪坝区'
    if (name === '重庆北') return '重庆市渝北区'
    if (name === '重庆南') return '重庆市九龙坡区'
  }

  const base = name.replace(/(?:东|西|南|北)$/g, '')
  if (countyMap.byName.has(base)) return countyMap.byName.get(base)
  if (countyMap.byName.has(base + '县')) return countyMap.byName.get(base + '县')
  if (countyMap.byName.has(base + '区')) return countyMap.byName.get(base + '区')
  if (countyMap.byName.has(base + '市')) return countyMap.byName.get(base + '市')
  if (countyMap.byName.has(base + '旗')) return countyMap.byName.get(base + '旗')
  if (countyMap.byShort.has(base)) return countyMap.byShort.get(base)

  // prefecture city seat
  if (seatMap.has(base)) return seatMap.get(base)
  if (seatMap.has(base + '市')) return seatMap.get(base + '市')

  // 东莞/中山 towns
  const DG = [
    '长安', '常平', '虎门', '厚街', '洪梅', '道滘', '寮步', '大朗', '大岭山', '黄江',
    '樟木头', '清溪', '塘厦', '凤岗', '谢岗', '桥头', '东坑', '横沥', '企石', '石排',
    '茶山', '石碣', '高埗', '中堂', '望牛墩', '麻涌', '石龙', '东城', '南城', '万江',
    '莞城', '松山湖', '沙田',
  ]
  const ZS = [
    '古镇', '小榄', '东凤', '南头', '阜沙', '黄圃', '三角', '民众', '南朗', '港口',
    '大涌', '沙溪', '横栏', '东升', '板芙', '三乡', '神湾', '坦洲', '五桂山', '翠亨',
  ]
  if (DG.includes(base)) return '东莞市' + base + '镇'
  if (ZS.includes(base)) return '中山市' + base + '镇'
  if (base === '北滘' || name.startsWith('北滘')) return '佛山市顺德区'
  if (base === '陈村') return '佛山市顺德区'
  if (name === '伯官') return '沈阳市浑南区'
  if (name === '长白山') return '延边州安图县'
  if (name === '博乐东') return '博尔塔拉蒙古自治州博乐市'

  return ''
}

function main() {
  const stations = JSON.parse(fs.readFileSync(stationsPath, 'utf8'))
  const leftover = JSON.parse(fs.readFileSync(leftoverPath, 'utf8'))
  let wikiCache = {}
  if (fs.existsSync(wikiCachePath)) {
    wikiCache = JSON.parse(fs.readFileSync(wikiCachePath, 'utf8'))
  }
  const level = JSON.parse(fs.readFileSync(levelPath, 'utf8'))
  const seatMap = buildPrefectureSeatMap(level)
  const countyMap = buildCountyMap(level)

  // Phase 1: heuristics
  let filled = 0
  const needWiki = []
  for (const row of leftover) {
    let loc = heuristicLocation(row.name, countyMap, seatMap)
    if (!hasBoth(loc) && wikiCache[row.name] && hasBoth(wikiCache[row.name])) {
      loc = wikiCache[row.name]
    }
    if (hasBoth(loc)) {
      wikiCache[row.name] = loc
      filled++
    } else {
      needWiki.push(row)
      if (loc) wikiCache[row.name] = loc
    }
  }
  console.log('heuristic filled', filled, 'need wiki', needWiki.length)

  // Phase 2: Wikipedia batches of 20
  for (let i = 0; i < needWiki.length; i += 20) {
    const batch = needWiki.slice(i, i + 20)
    const titles = batch.map((r) => (r.name.endsWith('站') ? r.name : r.name + '站'))
    console.log('wiki batch', i + 1, '-', i + batch.length)
    const data = curlWikiTitles(titles)
    if (!data?.query?.pages) continue
    const byTitle = new Map()
    for (const p of Object.values(data.query.pages)) {
      if (p.missing) continue
      const wikitext = p.revisions?.[0]?.slots?.main?.['*'] || ''
      const loc = locationFromWikiText(wikitext)
      if (loc) byTitle.set(p.title.replace(/站$/, ''), loc)
      byTitle.set(p.title, loc)
    }
    // redirects map
    const normalized = new Map()
    for (const r of data.query.redirects || []) {
      normalized.set(r.from.replace(/站$/, ''), r.to.replace(/站$/, ''))
    }
    for (const row of batch) {
      let loc =
        byTitle.get(row.name) ||
        byTitle.get(row.name + '站') ||
        byTitle.get(normalized.get(row.name)) ||
        ''
      if (!loc) continue
      // if only prefecture, try seat map
      if (!hasBoth(loc) && seatMap.has(loc)) loc = seatMap.get(loc)
      if (!hasBoth(loc) && seatMap.has(loc.replace(/市$/, ''))) {
        loc = seatMap.get(loc.replace(/市$/, ''))
      }
      wikiCache[row.name] = loc
      if (hasBoth(loc)) filled++
    }
    fs.writeFileSync(wikiCachePath, JSON.stringify(wikiCache))
  }

  // Phase 3: apply to stations.json
  const byName = new Map()
  for (const L of Object.keys(stations.groups)) {
    for (const st of stations.groups[L]) byName.set(st.name, st)
  }

  let applied = 0
  for (const [name, loc] of Object.entries(wikiCache)) {
    if (!loc || !hasBoth(loc)) continue
    const st = byName.get(name)
    if (!st) continue
    if (hasBoth(st.location)) continue
    st.location = loc
    st.city = loc
    applied++
  }

  // also apply heuristics again for any still missing
  let ok = 0
  let partial = 0
  let missing = 0
  const still = []
  for (const L of Object.keys(stations.groups)) {
    for (const st of stations.groups[L]) {
      if (!hasBoth(st.location)) {
        const loc = heuristicLocation(st.name, countyMap, seatMap)
        if (hasBoth(loc)) {
          st.location = loc
          st.city = loc
        }
      }
      const loc = st.location || st.city || ''
      if (!loc || loc === '—') {
        missing++
        still.push({ name: st.name, code: st.code, loc: loc || '—' })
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
      'name heuristics',
    ],
  }

  fs.writeFileSync(stationsPath, JSON.stringify(stations))
  fs.writeFileSync(leftoverPath, JSON.stringify(still, null, 2))
  fs.writeFileSync(wikiCachePath, JSON.stringify(wikiCache))
  console.log(JSON.stringify({ ok, partial, missing, applied, sample: still.slice(0, 30) }, null, 2))
}

main()
