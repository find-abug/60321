/**
 *  enrichment: city (12306 getStationAddress) + bureau (sale-time) + grade (Wikipedia)
 */
const fs = require('fs')
const path = require('path')
const https = require('https')

const root = path.join(__dirname, '..')
const rawDir = path.join(root, 'data-raw')

const BUREAU_MAP = {
  P: '北京局',
  B: '哈尔滨局',
  T: '沈阳局',
  V: '太原局',
  C: '呼和浩特局',
  F: '郑州局',
  N: '武汉局',
  Y: '西安局',
  K: '济南局',
  H: '上海局',
  G: '南昌局',
  Q: '广州局',
  Z: '南宁局',
  W: '成都局',
  M: '昆明局',
  J: '兰州局',
  R: '乌鲁木齐局',
  O: '青藏集团',
  X: '青藏集团',
  U: '其他',
  '': '—',
}

function postForm(url, fields) {
  return new Promise((resolve, reject) => {
    const u = new URL(url)
    const body = new URLSearchParams(fields).toString()
    const req = https.request(
      {
        hostname: u.hostname,
        path: u.pathname,
        method: 'POST',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 MicroMessenger/8.0.40',
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(body),
        },
        rejectUnauthorized: false,
        timeout: 20000,
      },
      (res) => {
        let d = ''
        res.on('data', (c) => (d += c))
        res.on('end', () => {
          try {
            resolve(JSON.parse(d))
          } catch (e) {
            reject(e)
          }
        })
      }
    )
    req.on('error', reject)
    req.write(body)
    req.end()
  })
}

function normalizeStationKey(name) {
  return String(name || '')
    .replace(/站$/, '')
    .replace(/（.*?）/g, '')
    .replace(/\(.*?\)/g, '')
    .trim()
}

function parseWikiGrades() {
  const grade = new Map()
  const cityHint = new Map()

  // 特等站 from saved wiki dump
  const specialFile = path.join(
    process.env.USERPROFILE || '',
    '.cursor/projects/c-Users-cjk87-Projects-station-board/agent-tools/f58e9e2e-1580-4282-bf92-b8a03f162b77.txt'
  )
  if (fs.existsSync(specialFile)) {
    const text = fs.readFileSync(specialFile, 'utf8')
    const re = /\|\[([^\]]+站)\]\([^)]+\)\|[^|]*\|[^|]*\|\[([^\]]+)\]/g
    let m
    while ((m = re.exec(text))) {
      const key = normalizeStationKey(m[1])
      grade.set(key, '特等站')
      cityHint.set(key, m[2])
    }
    // also from nav list bullets like [哈尔滨]
    const re2 = /\* \[([^\]]+)\]\(https:\/\/zh\.wikipedia\.org\/wiki\//g
    // skip - less reliable
  }

  // hardcoded high-confidence special stations (from Wikipedia 特等站列表)
  const specials = [
    ['哈尔滨', '哈尔滨市'],
    ['哈尔滨西', '哈尔滨市'],
    ['齐齐哈尔', '齐齐哈尔市'],
    ['牡丹江', '牡丹江市'],
    ['佳木斯', '佳木斯市'],
    ['沈阳', '沈阳市'],
    ['沈阳北', '沈阳市'],
    ['长春', '长春市'],
    ['山海关', '秦皇岛市'],
    ['北京', '北京市'],
    ['北京西', '北京市'],
    ['北京南', '北京市'],
    ['北京丰台', '北京市'],
    ['丰台西', '北京市'],
    ['天津', '天津市'],
    ['天津西', '天津市'],
    ['滨海西', '天津市'],
    ['南仓', '天津市'],
    ['石家庄', '石家庄市'],
    ['太原', '太原市'],
    ['大同', '大同市'],
    ['济南', '济南市'],
    ['济南西', '济南市'],
    ['济西', '济南市'],
    ['青岛', '青岛市'],
    ['上海', '上海市'],
    ['上海虹桥', '上海市'],
    ['南翔', '上海市'],
    ['北郊', '上海市'],
    ['徐州北', '徐州市'],
    ['南京南', '南京市'],
    ['南京东', '南京市'],
    ['无锡', '无锡市'],
    ['常州', '常州市'],
    ['合肥南', '合肥市'],
    ['郑州', '郑州市'],
    ['郑州东', '郑州市'],
    ['郑州北', '郑州市'],
    ['圃田西', '郑州市'],
    ['汉口', '武汉市'],
    ['武昌', '武汉市'],
    ['武汉', '武汉市'],
    ['武汉北', '武汉市'],
    ['襄阳北', '襄阳市'],
    ['广州', '广州市'],
    ['广州东', '广州市'],
    ['广州南', '广州市'],
    ['江村', '广州市'],
    ['深圳北', '深圳市'],
    ['长沙南', '长沙市'],
    ['株洲', '株洲市'],
    ['株洲北', '株洲市'],
    ['衡阳', '衡阳市'],
    ['衡阳东', '衡阳市'],
    ['衡阳北', '衡阳市'],
    ['向塘西', '南昌市'],
    ['鹰潭', '鹰潭市'],
    ['昆明南', '昆明市'],
    ['南宁', '南宁市'],
    ['南宁东', '南宁市'],
    ['柳州', '柳州市'],
    ['柳州南', '柳州市'],
    ['桂林北', '桂林市'],
    ['成都', '成都市'],
    ['成都东', '成都市'],
    ['成都北', '成都市'],
    ['重庆北', '重庆市'],
    ['重庆西', '重庆市'],
    ['兴隆场', '重庆市'],
    ['贵阳北', '贵阳市'],
    ['贵阳南', '贵阳市'],
    ['乌鲁木齐', '乌鲁木齐市'],
    ['兰州西', '兰州市'],
    ['兰州北', '兰州市'],
    ['西安', '西安市'],
    ['西安北', '西安市'],
    ['莲湖', '西安市'],
    ['新丰镇', '西安市'],
  ]
  for (const [n, c] of specials) {
    grade.set(n, '特等站')
    cityHint.set(n, c)
  }

  // 一等站 from WebFetch content (partial list we have)
  const firstClass = `
广安门 塘沽 秦皇岛 北京东 北京北 保定 石家庄南 邢台 邯郸 承德 沙城 石景山南 秦皇岛东 秦皇岛南 唐山 唐山南 德州 古冶 白羊墅 阳泉 衡水
蚌埠 蚌埠东 镇江 苏州西 苏州 上海西 上海南 淮南西 合肥 南京 芜湖东 何家湾 乔司 杭州 徐州西 阜阳 阜阳北 宁波 宁波北 金华 义乌
淄博 潍坊 聊城 兖州 蓝村 烟台
上饶 来舟 福州 福州南 莆田 泉州 厦门北 厦门 漳州 福州东
哈尔滨东 哈尔滨南 齐齐哈尔南 富拉尔基 三间房 大庆 大庆西 大庆东 海拉尔 满洲里 香坊 滨江 绥化 加格达奇 南岔 鹤岗 双鸭山 七台河
锦州 四平 白城 吉林 图们 通化 大成 沈阳东 梅河口 大官屯 本溪 丹东 灵山 大石桥 南关岭 大连 大连北 营口 甘井子 阜新 通辽 长春北
商丘 开封 洛阳 安阳 新乡 许昌 月山 洛阳东 南阳 长治北 晋城北 焦作北
漯河 信阳 汉西 武昌南 平顶山东 襄阳 十堰 宜昌 宜昌东 江岸 武昌东
安康东 浐灞 宝鸡东 宝鸡 绥德 铜川南
天水 兰州 银川 迎水桥 武威南 嘉峪关 颖川堡
榆次 湖东 原平 大新 太原北 太原东 口泉 太原西 门沟 介休 临汾 运城
贵阳 广元 内江 内江北 绵阳 达州 绵阳东 重庆南
岳阳北 岳阳 长沙 韶关东 龙川北 笋岗 深圳 娄底 惠阳 潮汕 汕头
南昌西 南昌 九江 新余 萍乡 向塘 鹰潭南
桂林 柳州东 湛江
包头 包头东 包头北 包头西
昆明 昆明东
拉萨 西宁
乌鲁木齐南
温州
`.trim().split(/\s+/)
  for (const n of firstClass) {
    const key = normalizeStationKey(n)
    if (!grade.has(key)) grade.set(key, '一等站')
  }

  return { grade, cityHint }
}

async function fetchCities(codes, concurrency = 12) {
  const cachePath = path.join(rawDir, 'station-address-cache.json')
  let cache = {}
  if (fs.existsSync(cachePath)) {
    try {
      cache = JSON.parse(fs.readFileSync(cachePath, 'utf8'))
    } catch {
      cache = {}
    }
  }

  const missing = codes.filter((c) => c && !cache[c])
  console.log('address cache', Object.keys(cache).length, 'missing', missing.length)

  let i = 0
  async function worker() {
    while (i < missing.length) {
      const idx = i++
      const code = missing[idx]
      try {
        const res = await postForm(
          'https://mobile.12306.cn/wxxcx/wechat/bigScreen/getStationAddress',
          { stationCode: code }
        )
        if (res?.data?.cityName) {
          cache[code] = {
            city: res.data.cityName,
            address: res.data.stationAddress || '',
            fullName: res.data.stationName || '',
          }
        } else {
          cache[code] = { city: '', address: '', fullName: '' }
        }
      } catch {
        cache[code] = cache[code] || { city: '', address: '', fullName: '' }
      }
      if (idx % 50 === 0) {
        fs.writeFileSync(cachePath, JSON.stringify(cache))
        console.log('address progress', idx + 1, '/', missing.length)
      }
      await new Promise((r) => setTimeout(r, 40))
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()))
  fs.writeFileSync(cachePath, JSON.stringify(cache))
  return cache
}

async function main() {
  const sale = JSON.parse(fs.readFileSync(path.join(rawDir, 'sale-time.json'), 'utf8'))
  const stations = JSON.parse(fs.readFileSync(path.join(root, 'src/data/stations.json'), 'utf8'))
  const { grade, cityHint } = parseWikiGrades()

  const byName = new Map()
  for (const row of sale.data || []) {
    byName.set(row.station_name, row)
  }

  const codes = []
  for (const letter of Object.keys(stations.groups || {})) {
    for (const s of stations.groups[letter]) {
      if (s.code) codes.push(s.code)
    }
  }
  const uniqueCodes = [...new Set(codes)]
  const addressCache = await fetchCities(uniqueCodes)

  let withCity = 0
  let withGrade = 0

  for (const letter of Object.keys(stations.groups || {})) {
    stations.groups[letter] = stations.groups[letter].map((s) => {
      const saleRow = byName.get(s.name)
      const bureauCode = saleRow?.bureau_code || ''
      const bureau = BUREAU_MAP[bureauCode] || '—'
      const addr = addressCache[s.code] || {}
      let city = addr.city || cityHint.get(s.name) || ''
      if (!city && cityHint.has(normalizeStationKey(s.name))) {
        city = cityHint.get(normalizeStationKey(s.name))
      }
      // heuristic: strip direction suffix and match cityHint / common pattern
      if (!city) {
        const base = s.name.replace(/(东|西|南|北|站)$/g, '')
        if (cityHint.has(base)) city = cityHint.get(base)
      }
      if (!city) city = '—'

      let g = grade.get(s.name) || grade.get(normalizeStationKey(s.name)) || '—'
      if (g !== '—') withGrade++
      if (city !== '—') withCity++

      return {
        name: s.name,
        pinyin: s.pinyin,
        pinyinFull: s.pinyinFull,
        code: s.code,
        city,
        grade: g,
        bureau,
      }
    })
  }

  stations.meta = {
    enrichedAt: new Date().toISOString(),
    sources: [
      '12306 queryAllCacheSaleTime (bureau)',
      '12306 getStationAddress (city)',
      'Wikipedia 特等站/一等站列表 (grade)',
    ],
    withCity,
    withGrade,
  }

  fs.writeFileSync(path.join(root, 'src/data/stations.json'), JSON.stringify(stations))
  console.log(
    JSON.stringify({
      total: stations.total,
      withCity,
      withGrade,
      sample: stations.groups.Z?.find((x) => x.name === '郑州') || stations.groups.B?.find((x) => x.name === '北京'),
    })
  )
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
