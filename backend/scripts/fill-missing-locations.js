/**
 * Retry 12306 getStationAddress for stations still missing address,
 * then fill location via admin-name match + Wikipedia API + Baidu Baike.
 */
const fs = require('fs')
const path = require('path')
const https = require('https')
const http = require('http')

const root = path.join(__dirname, '..')
const stationsPath = path.join(root, 'src/data/stations.json')
const cachePath = path.join(root, 'data-raw/station-address-cache.json')
const wikiCachePath = path.join(root, 'data-raw/wiki-location-cache.json')
const missingPath = path.join(root, 'data-raw/missing-locations.json')

const MUNICIPALITIES = ['北京市', '上海市', '天津市', '重庆市']

function request(url, opts = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url)
    const lib = u.protocol === 'http:' ? http : https
    const req = lib.request(
      {
        hostname: u.hostname,
        path: u.pathname + u.search,
        method: opts.method || 'GET',
        headers: opts.headers || {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/122.0.0.0 Safari/537.36',
          Accept: 'application/json,text/html,*/*',
        },
        rejectUnauthorized: false,
        timeout: opts.timeout || 25000,
      },
      (res) => {
        let d = ''
        res.setEncoding('utf8')
        res.on('data', (c) => (d += c))
        res.on('end', () => resolve({ status: res.statusCode, body: d }))
      }
    )
    req.on('error', reject)
    req.on('timeout', () => {
      req.destroy()
      reject(new Error('timeout'))
    })
    if (opts.body) req.write(opts.body)
    req.end()
  })
}

async function postForm(url, fields) {
  const body = new URLSearchParams(fields).toString()
  const res = await request(url, {
    method: 'POST',
    headers: {
      'User-Agent':
        'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 MicroMessenger/8.0.40',
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(body),
    },
    body,
  })
  try {
    return JSON.parse(res.body)
  } catch {
    return null
  }
}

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
}

function matchPrefecture(text) {
  if (!text) return null
  const m = text.match(/((?:(?!省)[\u4e00-\u9fff]){2,8}?(?:自治州|地区|盟|市))/)
  return m && !m[1].includes('省') ? m[1] : null
}

function matchCounty(text) {
  if (!text) return null
  const suffixes = ['自治县', '林区', '特区', '新区', '矿区', '县', '旗', '镇', '区', '市']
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

function parseLocation(address, cityHint) {
  const addr = String(address || '').trim()
  const hint = String(cityHint || '').trim()
  if (!addr && !hint) return ''

  for (const m of MUNICIPALITIES) {
    if (addr.includes(m)) {
      const rest = addr.slice(addr.indexOf(m) + m.length)
      const county = matchCounty(rest)
      if (county) return m + county
    }
  }

  const stripped = stripProvince(addr)
  const pref = matchPrefecture(stripped)
  if (pref) {
    const county = matchCounty(stripped.slice(stripped.indexOf(pref) + pref.length))
    if (county && !pref.includes(county)) return pref + county
  }

  if (hint && /(?:县|区|旗|市)$/.test(hint) && !MUNICIPALITIES.includes(hint)) {
    const p = matchPrefecture(stripped) || matchPrefecture(addr)
    if (p && hint !== p && !p.includes(hint) && !hint.includes(p)) return p + hint
  }

  if (hint && /(?:市|盟|州|地区)$/.test(hint)) {
    const after = stripped.includes(hint)
      ? stripped.slice(stripped.indexOf(hint) + hint.length)
      : stripped
    const county = matchCounty(after)
    if (county && !hint.includes(county)) return hint + county
  }

  return ''
}

function cleanWikiText(s) {
  return String(s || '')
    .replace(/\{\{[^}]*\}\}/g, '')
    .replace(/\[\[([^|\]]+)\|[^\]]+\]\]/g, '$1')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, '')
    .replace(/\s+/g, '')
    .trim()
}

function locationFromWikiText(wikitext) {
  if (!wikitext) return ''
  const m =
    wikitext.match(/\|\s*车站位置\s*=\s*([^\n|]+)/) ||
    wikitext.match(/\|\s*位置\s*=\s*([^\n|]+)/) ||
    wikitext.match(/\|\s*地点\s*=\s*([^\n|]+)/)
  if (!m) return ''
  const raw = cleanWikiText(m[1])
  // e.g. 新疆维吾尔自治区阿拉尔市 / 山西省临汾市安泽县
  const stripped = stripProvince(raw)
  const pref = matchPrefecture(stripped) || matchPrefecture(raw)
  if (!pref) {
    // 直辖市区: 天津市宝坻区
    for (const muni of MUNICIPALITIES) {
      if (raw.includes(muni)) {
        const rest = raw.slice(raw.indexOf(muni) + muni.length)
        const county = matchCounty(rest)
        if (county) return muni + county
        return muni
      }
    }
    return ''
  }
  const rest = stripped.slice(stripped.indexOf(pref) + pref.length)
  const county = matchCounty(rest)
  if (county) return pref + county
  // only prefecture in wiki (阿拉尔市) — keep for later enrichment
  return pref
}

async function fetchWikiLocation(stationName, wikiCache) {
  if (wikiCache[stationName] !== undefined) return wikiCache[stationName]
  const title = stationName.endsWith('站') ? stationName : stationName + '站'
  const candidates = [title, stationName]

  for (const t of candidates) {
    try {
      // try direct title
      let url =
        'https://zh.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&redirects=1&format=json&titles=' +
        encodeURIComponent(t)
      let res = await request(url, { timeout: 20000 })
      let data = JSON.parse(res.body)
      let page = Object.values(data.query?.pages || {})[0]
      if (page?.missing) {
        // search
        const sUrl =
          'https://zh.wikipedia.org/w/api.php?action=query&list=search&srlimit=1&format=json&srsearch=' +
          encodeURIComponent(t)
        const sRes = await request(sUrl, { timeout: 20000 })
        const sData = JSON.parse(sRes.body)
        const hit = sData.query?.search?.[0]?.title
        if (!hit) continue
        url =
          'https://zh.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&redirects=1&format=json&titles=' +
          encodeURIComponent(hit)
        res = await request(url, { timeout: 20000 })
        data = JSON.parse(res.body)
        page = Object.values(data.query?.pages || {})[0]
      }
      const wikitext = page?.revisions?.[0]?.slots?.main?.['*'] || ''
      const loc = locationFromWikiText(wikitext)
      if (loc) {
        wikiCache[stationName] = loc
        return loc
      }
    } catch {
      /* try next */
    }
  }

  wikiCache[stationName] = ''
  return ''
}

async function fetchBaikeSnippet(stationName) {
  const title = stationName.endsWith('站') ? stationName : stationName + '站'
  try {
    const url = 'https://baike.baidu.com/item/' + encodeURIComponent(title)
    const res = await request(url, {
      timeout: 20000,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/122.0.0.0 Safari/537.36',
        Accept: 'text/html',
      },
    })
    const html = res.body || ''
    // meta description / first paragraph-ish
    const desc =
      html.match(/<meta\s+name="description"\s+content="([^"]+)"/i)?.[1] ||
      html.match(/lemma-desc[^>]*>([^<]+)/)?.[1] ||
      ''
    const text = cleanWikiText(desc)
    const stripped = stripProvince(text)
    const pref = matchPrefecture(stripped) || matchPrefecture(text)
    if (!pref) {
      for (const muni of MUNICIPALITIES) {
        if (text.includes(muni)) {
          const rest = text.slice(text.indexOf(muni) + muni.length)
          const county = matchCounty(rest)
          if (county) return muni + county
        }
      }
      return ''
    }
    const rest = stripped.slice(stripped.indexOf(pref) + pref.length)
    const county = matchCounty(rest)
    if (county) return pref + county
    return pref
  } catch {
    return ''
  }
}

function loadAdminIndexes() {
  const areaPath = path.join(root, 'data-raw/admin-area.json')
  const cityPath = path.join(root, 'data-raw/admin-city.json')
  const levelPath = path.join(root, 'data-raw/admin-level.json')
  const byAreaName = new Map() // 安泽县 -> 临汾市安泽县
  const byShort = new Map() // 安泽 -> 临汾市安泽县

  if (fs.existsSync(levelPath)) {
    const level = JSON.parse(fs.readFileSync(levelPath, 'utf8'))
    const walk = (nodes, prefName) => {
      for (const n of nodes || []) {
        const name = n.name
        if (!name) continue
        const isPref =
          MUNICIPALITIES.includes(name) ||
          /(?:市|盟|自治州|地区)$/.test(name)
        const isCounty = /(?:区|县|市|旗|镇|林区|特区)$/.test(name) && !isPref

        if (prefName && isCounty) {
          const loc = prefName + name
          byAreaName.set(name, loc)
          const short = name.replace(
            /(?:自治县|林区|特区|新区|矿区|区|县|市|旗|镇)$/,
            ''
          )
          if (short && !byShort.has(short)) byShort.set(short, loc)
        }

        let nextPref = prefName
        if (MUNICIPALITIES.includes(name)) nextPref = name
        else if (/(?:市|盟|自治州|地区)$/.test(name)) nextPref = name

        if (n.children) walk(n.children, nextPref)
      }
    }
    walk(level, '')
  } else if (fs.existsSync(areaPath) && fs.existsSync(cityPath)) {
    const areas = JSON.parse(fs.readFileSync(areaPath, 'utf8'))
    const cities = JSON.parse(fs.readFileSync(cityPath, 'utf8'))
    const cityByPrefix = new Map()
    for (const c of cities) {
      cityByPrefix.set(String(c.code).slice(0, 4), c.name)
    }
    for (const a of areas) {
      const pref = cityByPrefix.get(String(a.code).slice(0, 4))
      if (!pref || !a.name) continue
      // 直辖市 code 110101 -> city prefix 1101 maps oddly; use 11xx
      let cityName = pref
      if (String(a.code).startsWith('11')) cityName = '北京市'
      else if (String(a.code).startsWith('12')) cityName = '天津市'
      else if (String(a.code).startsWith('31')) cityName = '上海市'
      else if (String(a.code).startsWith('50')) cityName = '重庆市'
      const loc = cityName + a.name
      byAreaName.set(a.name, loc)
      const short = a.name.replace(
        /(?:自治县|林区|特区|新区|矿区|区|县|市|旗|镇)$/,
        ''
      )
      if (short && !byShort.has(short)) byShort.set(short, loc)
    }
  }

  return { byAreaName, byShort }
}

function matchByAdminName(stationName, indexes) {
  const base = stationName
    .replace(/(?:东|西|南|北|站)$/g, '')
    .replace(/(?:东|西|南|北)$/g, '')
  const variants = [
    stationName,
    base,
    base + '县',
    base + '区',
    base + '市',
    base + '旗',
    stationName.replace(/站$/, ''),
  ]
  for (const v of variants) {
    if (indexes.byAreaName.has(v)) return indexes.byAreaName.get(v)
    if (indexes.byShort.has(v)) return indexes.byShort.get(v)
  }
  // 直辖市区：宝坻 -> 天津市宝坻区
  for (const muni of ['北京', '上海', '天津', '重庆']) {
    for (const suf of ['区', '县']) {
      const key = base + suf
      const hit = indexes.byAreaName.get(key)
      if (hit && hit.startsWith(muni)) return hit
    }
  }
  return ''
}

/** 东莞/中山等不设区城市：站名即镇名 */
const DONGUAN_TOWNS = [
  '长安', '常平', '虎门', '厚街', '洪梅', '道滘', '沙田', '厚街', '寮步', '大朗',
  '大岭山', '黄江', '樟木头', '清溪', '塘厦', '凤岗', '谢岗', '桥头', '东坑',
  '横沥', '企石', '石排', '茶山', '石碣', '高埗', '中堂', '望牛墩', '麻涌',
  '石龙', '石碣', '东城', '南城', '万江', '莞城', '松山湖',
]
const ZHONGSHAN_TOWNS = [
  '古镇', '小榄', '东凤', '南头', '阜沙', '黄圃', '三角', '民众', '南朗',
  '港口', '大涌', '沙溪', '横栏', '东升', '板芙', '三乡', '神湾', '坦洲', '五桂山',
]

function matchSpecialCityTown(stationName, currentLoc) {
  const base = stationName.replace(/(?:东|西|南|北)$/g, '')
  if (currentLoc === '东莞市' || (!currentLoc && DONGUAN_TOWNS.includes(base))) {
    if (DONGUAN_TOWNS.includes(base)) return '东莞市' + base + '镇'
    // 大朗镇 station
    if (stationName.endsWith('镇')) return '东莞市' + stationName
  }
  if (currentLoc === '中山市' || (!currentLoc && ZHONGSHAN_TOWNS.includes(base))) {
    if (ZHONGSHAN_TOWNS.includes(base)) return '中山市' + base + '镇'
  }
  return ''
}

async function retryEmptyAddresses(stations, cache) {
  const need = []
  for (const L of Object.keys(stations.groups)) {
    for (const st of stations.groups[L]) {
      const c = cache[st.code]
      if (!c || !c.address) need.push(st)
    }
  }
  console.log('retry address', need.length)
  let i = 0
  const concurrency = 10
  async function worker() {
    while (i < need.length) {
      const idx = i++
      const st = need[idx]
      try {
        const res = await postForm(
          'https://mobile.12306.cn/wxxcx/wechat/bigScreen/getStationAddress',
          { stationCode: st.code }
        )
        if (res?.data?.stationAddress || res?.data?.cityName) {
          cache[st.code] = {
            city: res.data.cityName || '',
            address: res.data.stationAddress || '',
            fullName: res.data.stationName || '',
          }
        }
      } catch {
        /* ignore */
      }
      if (idx % 40 === 0) {
        fs.writeFileSync(cachePath, JSON.stringify(cache))
        console.log('address retry', idx + 1, '/', need.length)
      }
      await new Promise((r) => setTimeout(r, 30))
    }
  }
  await Promise.all(Array.from({ length: concurrency }, () => worker()))
  fs.writeFileSync(cachePath, JSON.stringify(cache))
}

async function main() {
  const stations = JSON.parse(fs.readFileSync(stationsPath, 'utf8'))
  let cache = {}
  if (fs.existsSync(cachePath)) cache = JSON.parse(fs.readFileSync(cachePath, 'utf8'))
  let wikiCache = {}
  if (fs.existsSync(wikiCachePath)) wikiCache = JSON.parse(fs.readFileSync(wikiCachePath, 'utf8'))

  await retryEmptyAddresses(stations, cache)

  const indexes = loadAdminIndexes()
  console.log('admin index sizes', indexes.byAreaName.size, indexes.byShort.size)

  const stillMissing = []
  let filled = 0

  for (const L of Object.keys(stations.groups)) {
    for (const st of stations.groups[L]) {
      let loc = st.location || st.city || ''
      if (hasBoth(loc)) continue

      const addr = cache[st.code] || {}
      // 1) re-parse address
      let next = parseLocation(addr.address, addr.city)
      // 2) special town cities
      if (!hasBoth(next)) {
        const town = matchSpecialCityTown(st.name, loc || next || addr.city || '')
        if (town) next = town
      }
      // 3) admin name match
      if (!hasBoth(next)) {
        const byName = matchByAdminName(st.name, indexes)
        if (byName) next = byName
      }

      if (hasBoth(next)) {
        st.location = next
        st.city = next
        filled++
      } else {
        stillMissing.push(st)
        if (next) {
          st.location = next
          st.city = next
        }
      }
    }
  }

  console.log('filled before wiki', filled, 'still', stillMissing.length)

  const skipWiki = process.env.SKIP_WIKI === '1'
  // 4) Wikipedia + Baike for remaining
  if (!skipWiki) {
    let wi = 0
    for (const st of stillMissing) {
      wi++
      let loc = st.location || ''
      if (!hasBoth(loc)) {
        loc = (await fetchWikiLocation(st.name, wikiCache)) || loc
      }
      if (!hasBoth(loc)) {
        const baike = await fetchBaikeSnippet(st.name)
        if (baike) loc = hasBoth(baike) ? baike : loc || baike
      }
      if (loc) {
        st.location = loc
        st.city = loc
        if (hasBoth(loc)) filled++
      }
      if (wi % 20 === 0) {
        fs.writeFileSync(wikiCachePath, JSON.stringify(wikiCache))
        console.log('wiki/baike', wi, '/', stillMissing.length)
      }
      await new Promise((r) => setTimeout(r, 80))
    }
    fs.writeFileSync(wikiCachePath, JSON.stringify(wikiCache))
  } else {
    console.log('SKIP_WIKI=1, skip online encyclopedia fetch')
  }

  // write back stations (mutate in place already)
  let ok = 0
  let partial = 0
  let missing = 0
  for (const L of Object.keys(stations.groups)) {
    for (const st of stations.groups[L]) {
      const loc = st.location || st.city || ''
      if (!loc || loc === '—') missing++
      else if (hasBoth(loc)) ok++
      else partial++
    }
  }

  stations.meta = {
    ...(stations.meta || {}),
    locationUpdatedAt: new Date().toISOString(),
    locationStats: { ok, partial, missing },
    locationSources: [
      '12306 getStationAddress',
      'province-city-china admin match',
      'Wikipedia Infobox',
      'Baidu Baike',
    ],
  }

  fs.writeFileSync(stationsPath, JSON.stringify(stations))
  const leftover = []
  for (const L of Object.keys(stations.groups)) {
    for (const st of stations.groups[L]) {
      const loc = st.location || st.city || ''
      if (!hasBoth(loc)) leftover.push({ name: st.name, code: st.code, loc })
    }
  }
  fs.writeFileSync(missingPath, JSON.stringify(leftover, null, 2))
  console.log(JSON.stringify({ ok, partial, missing, leftover: leftover.length, sample: leftover.slice(0, 25) }, null, 2))
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
