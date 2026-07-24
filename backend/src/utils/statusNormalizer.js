/**
 * 统一状态枚举与中文文案
 * statusType: on_time | checking | stopped | delayed | early | cancelled | departed
 */
function normalizeStatus(rawStatus = '', delayMinutes = 0) {
  const s = String(rawStatus).trim()

  if (/取消|停运/.test(s)) {
    return { status: '取消', statusType: 'cancelled' }
  }
  if (/已发车|已离站|出站|开走/.test(s)) {
    return { status: '列车已离站', statusType: 'departed' }
  }
  if (/正在检票|检票中/.test(s)) {
    return { status: '正在检票', statusType: 'checking' }
  }
  if (/停止检票|已停止/.test(s)) {
    return { status: '停止检票', statusType: 'stopped' }
  }
  if (/晚点|延误/.test(s) || delayMinutes > 0) {
    const mins = delayMinutes || Number((s.match(/(\d+)/) || [])[1]) || 0
    return {
      status: mins > 0 ? `晚点${mins}分` : '晚点',
      statusType: 'delayed',
    }
  }
  if (/早点|提前/.test(s)) {
    const mins = Number((s.match(/(\d+)/) || [])[1]) || 0
    return {
      status: mins > 0 ? `早点${mins}分` : '早点',
      statusType: 'early',
    }
  }
  return { status: '正点', statusType: 'on_time' }
}

function statusFromSchedule(departDateTime, now = new Date()) {
  const depart = new Date(departDateTime.replace(/-/g, '/'))
  const diffMin = (depart.getTime() - now.getTime()) / 60000

  if (diffMin < 0) {
    return { status: '列车已离站', statusType: 'departed' }
  }
  if (diffMin <= 20) {
    return { status: '正在检票', statusType: 'checking' }
  }
  // 轻微扰动：部分车次模拟晚点/早点（稳定哈希）
  const seed = Math.abs(hashCode(departDateTime)) % 100
  if (seed < 8 && diffMin > 20) {
    const mins = 5 + (seed % 25)
    return { status: `晚点${mins}分`, statusType: 'delayed' }
  }
  if (seed > 96 && diffMin > 20) {
    return { status: '早点3分', statusType: 'early' }
  }
  return { status: '正点', statusType: 'on_time' }
}

function hashCode(str) {
  let h = 0
  for (let i = 0; i < str.length; i++) {
    h = (h << 5) - h + str.charCodeAt(i)
    h |= 0
  }
  return h
}

module.exports = { normalizeStatus, statusFromSchedule }
