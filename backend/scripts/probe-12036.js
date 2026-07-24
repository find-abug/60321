const https = require('https')
const http = require('http')

function get(url) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https') ? https : http
    const req = lib.get(
      url,
      {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          Accept: '*/*',
          Referer: 'https://www.12036.com/',
        },
        timeout: 20000,
      },
      (res) => {
        let data = ''
        res.setEncoding('utf8')
        res.on('data', (c) => (data += c))
        res.on('end', () =>
          resolve({ status: res.statusCode, headers: res.headers, body: data })
        )
      }
    )
    req.on('error', reject)
  })
}

;(async () => {
  const home = await get('https://www.12036.com/')
  console.log('home', home.status, home.body.length)
  const scripts = [...home.body.matchAll(/src="([^"]+)"/g)].map((m) => m[1])
  console.log('scripts', scripts.slice(0, 30))

  for (const s of scripts) {
    if (!/\.js/i.test(s)) continue
    const url = s.startsWith('http') ? s : new URL(s, 'https://www.12036.com/').href
    try {
      const r = await get(url)
      const hits = []
      const patterns = [
        /https?:\/\/[^"'`\s]+api[^"'`\s]*/gi,
        /\/api\/[a-zA-Z0-9_\-\/{}\.]+/g,
        /station[^"'`\s]{0,40}train/gi,
        /baseURL['"`:\s]+['"`][^'"`]+['"`]/g,
        /VITE_[A-Z0-9_]+/g,
      ]
      for (const p of patterns) {
        const m = r.body.match(p)
        if (m) hits.push(...m.slice(0, 20))
      }
      if (hits.length) {
        console.log('\nFILE', url, 'len', r.body.length)
        console.log([...new Set(hits)].slice(0, 40).join('\n'))
      }
    } catch (e) {
      console.log('fail', url, e.message)
    }
  }
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
