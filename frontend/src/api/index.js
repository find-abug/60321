/**
 * 前端仅请求自家 API，禁止直连 12306 域名。
 */
const BASE = '/api'

function request(url, options = {}) {
  return new Promise((resolve, reject) => {
    uni.request({
      url: `${BASE}${url}`,
      method: options.method || 'GET',
      data: options.data,
      timeout: options.timeout || 20000,
      success: (res) => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data)
        } else {
          const err = new Error(res.data?.message || `HTTP ${res.statusCode}`)
          err.statusCode = res.statusCode
          err.payload = res.data
          reject(err)
        }
      },
      fail: (e) => reject(e),
    })
  })
}

export function fetchStations() {
  return request('/stations')
}

export function searchStation(q) {
  return request(`/stations/search?q=${encodeURIComponent(q)}`)
}

export function fetchStationTrains(stationName, { date, direction = 'depart', refresh = false } = {}) {
  const params = new URLSearchParams()
  if (date) params.set('date', date)
  params.set('direction', direction)
  params.set('refresh', refresh ? '1' : '0')
  return request(`/station/${encodeURIComponent(stationName)}/trains?${params.toString()}`)
}

export function fetchTrainDetail(trainCode, { date, refresh = false, trainNo = '' } = {}) {
  const params = new URLSearchParams()
  if (date) params.set('date', date)
  if (trainNo) params.set('trainNo', trainNo)
  params.set('refresh', refresh ? '1' : '0')
  return request(`/train/${encodeURIComponent(trainCode)}?${params.toString()}`)
}

export function fetchHealth() {
  return request('/health')
}
