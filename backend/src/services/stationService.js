const path = require('path')
const fs = require('fs')
const { pinyin } = require('pinyin-pro')

const stationsPath = path.join(__dirname, '../data/stations.json')

function loadStations() {
  return JSON.parse(fs.readFileSync(stationsPath, 'utf8'))
}

function getGroupedStations() {
  return loadStations()
}

function allStations(data) {
  const list = []
  for (const letter of Object.keys(data.groups || {})) {
    for (const s of data.groups[letter]) list.push(s)
  }
  return list
}

function findStation(name) {
  const data = loadStations()
  const q = String(name || '').trim()
  if (!q) return { exact: null, suggestions: [] }

  const qLower = q.toLowerCase()
  const qUpper = q.toUpperCase()
  const list = allStations(data)

  const exact = list.find((s) => s.name === q)
  if (exact) return { exact, suggestions: [] }

  const scored = []
  for (const s of list) {
    const py = String(s.pinyin || '').toUpperCase()
    const full = String(s.pinyinFull || '').toLowerCase()
    let score = 0
    if (s.name.startsWith(q)) score = 100
    else if (s.name.includes(q)) score = 80
    else if (py === qUpper) score = 70
    else if (py.startsWith(qUpper)) score = 60
    else if (full === qLower) score = 55
    else if (full.startsWith(qLower)) score = 50
    else if (full.includes(qLower)) score = 40
    else if (py.includes(qUpper)) score = 30
    if (score > 0) scored.push({ s, score })
  }

  if (!scored.length) {
    try {
      const py = pinyin(q, { pattern: 'first', toneType: 'none', type: 'array' })
        .join('')
        .toUpperCase()
      for (const s of list) {
        if (String(s.pinyin || '').startsWith(py)) scored.push({ s, score: 20 })
      }
    } catch {
      /* ignore */
    }
  }

  scored.sort((a, b) => b.score - a.score || a.s.name.length - b.s.name.length)
  return {
    exact: null,
    suggestions: scored.slice(0, 12).map((x) => x.s.name),
  }
}

module.exports = { getGroupedStations, findStation }
