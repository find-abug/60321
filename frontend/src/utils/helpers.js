const FAVORITES_KEY = 'station_board_favorites'

export function getFavorites() {
  try {
    const raw = uni.getStorageSync(FAVORITES_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

export function addFavorite(name) {
  const list = getFavorites().filter((n) => n !== name)
  list.unshift(name)
  uni.setStorageSync(FAVORITES_KEY, JSON.stringify(list.slice(0, 12)))
  return list
}

export function formatUpdatedAt(iso) {
  if (!iso) return '--:--:--'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) {
    const m = String(iso).match(/T(\d{2}:\d{2}:\d{2})/)
    return m ? m[1] : iso
  }
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

export function todayStr(offset = 0) {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function statusClass(statusType) {
  const map = {
    on_time: 'st-on-time',
    checking: 'st-checking',
    stopped: 'st-stopped',
    delayed: 'st-delayed',
    early: 'st-early',
    cancelled: 'st-cancelled',
    departed: 'st-departed',
  }
  return map[statusType] || 'st-on-time'
}

export function trainTypeOf(code) {
  const c = String(code || '').toUpperCase()
  if (c.startsWith('G')) return 'G'
  if (c.startsWith('D')) return 'D'
  if (c.startsWith('C')) return 'C'
  if (c.startsWith('Z')) return 'Z'
  if (c.startsWith('T')) return 'T'
  if (c.startsWith('K')) return 'K'
  return '其他'
}

export function parseTimeMinutes(hhmm) {
  const [h, m] = String(hhmm || '00:00').split(':').map(Number)
  return h * 60 + m
}
