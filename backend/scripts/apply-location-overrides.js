/**
 * 将 location-overrides 写入 stations.json；
 * 缺站（如扎音河）则插入；再用维基百科补漏。
 */
const fs = require('fs')
const path = require('path')
const overrides = require('../data-raw/location-overrides')

const root = path.join(__dirname, '..')
const stationsPath = path.join(root, 'src/data/stations.json')

function pinyinInitial(name) {
  // 粗略：用已有同名站或按常见映射；新站放进首字母组需电报码拼音
  const map = {
    扎音河: 'Z',
  }
  return map[name] || 'Z'
}

function ensureStation(data, name, loc) {
  for (const letter of Object.keys(data.groups || {})) {
    const hit = (data.groups[letter] || []).find((s) => s.name === name)
    if (hit) {
      hit.location = loc
      if (!hit.city || hit.city === '—') hit.city = loc
      return 'updated'
    }
  }
  const letter = pinyinInitial(name)
  if (!data.groups[letter]) data.groups[letter] = []
  data.groups[letter].push({
    name,
    pinyin: name === '扎音河' ? 'ZYH' : name,
    pinyinFull: name === '扎音河' ? 'zhayinhe' : name,
    code: name === '扎音河' ? 'ZYH' : '',
    city: loc,
    grade: '—',
    bureau: name === '扎音河' ? '哈尔滨局' : '—',
    location: loc,
  })
  data.groups[letter].sort((a, b) => a.name.localeCompare(b.name, 'zh'))
  data.total = (data.total || 0) + 1
  return 'inserted'
}

async function wikiLocation(name) {
  const titles = [`${name}站`, name]
  for (const title of titles) {
    try {
      const url =
        'https://zh.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&format=json&redirects=1&titles=' +
        encodeURIComponent(title)
      const res = await fetch(url, {
        headers: { 'User-Agent': 'station-board-location-fill/1.0' },
      })
      if (!res.ok) continue
      const json = await res.json()
      const pages = json.query?.pages || {}
      const page = Object.values(pages)[0]
      if (!page || page.missing != null) continue
      const text = page.revisions?.[0]?.slots?.main?.['*'] || ''
      const m =
        text.match(/\|\s*车站位置\s*=\s*([^\n]+)/) ||
        text.match(/\|\s*位置\s*=\s*([^\n]+)/)
      if (!m) continue
      let raw = String(m[1])
        .replace(/\{\{[^}]*\}\}/g, '')
        .replace(/\[\[([^|\]]+)\|[^\]]+\]\]/g, '$1')
        .replace(/\[\[([^\]]+)\]\]/g, '$1')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, '')
        .replace(/[，,].*$/, '')
        .replace(/\s+/g, '')
        .replace(/^[\u4e00-\u9fff]{2,8}省/, '')
        .replace(/^新疆维吾尔自治区|^内蒙古自治区|^广西壮族自治区|^宁夏回族自治区|^西藏自治区/, '')
        .trim()
      const pref = raw.match(/^(.+?(?:自治州|地区|盟|市|林区))/)
      if (!pref) continue
      // 尽量截到县级
      const rest = raw.slice(pref[1].length)
      const county = rest.match(/^(.+?(?:自治县|林区|特区|新区|矿区|区|县|旗|市|镇))/)
      return county ? pref[1] + county[1] : pref[1]
    } catch {
      /* next */
    }
  }
  return ''
}

async function main() {
  const data = JSON.parse(fs.readFileSync(stationsPath, 'utf8'))
  let updated = 0
  let inserted = 0

  for (const [name, loc] of Object.entries(overrides)) {
    const r = ensureStation(data, name, loc)
    if (r === 'inserted') inserted += 1
    else updated += 1
  }

  const missing = []
  for (const letter of Object.keys(data.groups || {})) {
    for (const s of data.groups[letter] || []) {
      const loc = String(s.location || '').trim()
      if (!loc || loc === '—') missing.push(s.name)
    }
  }

  console.log('overrides applied', { updated, inserted, stillMissing: missing.length })

  let wikiFilled = 0
  for (const name of missing) {
    const loc = await wikiLocation(name)
    if (!loc) {
      console.log('wiki miss', name)
      continue
    }
    ensureStation(data, name, loc)
    wikiFilled += 1
    console.log('wiki ok', name, loc)
    await new Promise((r) => setTimeout(r, 200))
  }

  let left = 0
  for (const letter of Object.keys(data.groups || {})) {
    for (const s of data.groups[letter] || []) {
      const loc = String(s.location || '').trim()
      if (!loc || loc === '—') left += 1
    }
  }

  data.updatedAt = new Date().toISOString()
  fs.writeFileSync(stationsPath, JSON.stringify(data))
  console.log('done', { wikiFilled, left })
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
