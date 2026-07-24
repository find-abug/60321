<template>
  <view class="detail">
    <view class="navbar">
      <view class="nav-left" @click="goBack">
        <text class="back">‹</text>
        <text class="navbar-title">{{ trainCode }}</text>
      </view>
      <text class="navbar-sub">车次详情</text>
    </view>

    <view v-if="loading" class="state-box">正在查询车次信息...</view>
    <view v-else-if="errorMsg" class="state-box error">{{ errorMsg }}</view>

    <scroll-view v-else-if="detail" scroll-y class="content">
      <view v-if="detail.stale" class="stale-banner">
        当前为缓存数据，更新于 {{ formatUpdatedAt(detail.updatedAt) }}
      </view>

      <view class="route-card anim-rise">
        <view class="route-row">
          <view class="route-end">
            <text class="route-name">{{ detail.startStation }}</text>
            <text class="route-time">{{ detail.departTime }}</text>
          </view>
          <view class="route-mid">
            <view class="route-mid-main">
              <text class="route-code">{{ detail.trainCode }}</text>
              <view class="route-line" />
              <text class="route-date">{{ detail.date }}</text>
            </view>
            <text
              class="status-badge"
              :class="statusClass(detail.statusType)"
            >{{ detail.status || '正点' }}</text>
          </view>
          <view class="route-end right">
            <text class="route-name">{{ detail.endStation }}</text>
            <text class="route-time">{{ displayEndTime }}</text>
          </view>
        </view>
      </view>

      <view class="info-section anim-rise">
        <text class="info-title">基本信息</text>
        <view class="info-panel">
          <view class="info-item"><text class="label">客运担当</text><text class="value">{{ detail.bureau || '-' }}</text></view>
          <view class="info-item"><text class="label">车底类型</text><text class="value">{{ detail.coachType || '-' }}</text></view>
          <view class="info-item"><text class="label">车底配属</text><text class="value">{{ detail.coachDepot || '-' }}</text></view>
          <view class="info-item"><text class="label">正点运行时长</text><text class="value">{{ onTimeDuration }}</text></view>
          <view class="info-item"><text class="label">途径地级行政区数量</text><text class="value">{{ prefectureCountText }}</text></view>
        </view>
      </view>

      <view class="info-section anim-rise">
        <text class="info-title">停站信息</text>
        <view class="stops-panel">
          <view class="table">
            <view class="tr thead">
              <text class="th c-st">站点</text>
              <text class="th c-t">到达</text>
              <text class="th c-t">发车</text>
              <text class="th c-stay">停留</text>
            </view>
            <view v-for="(s, idx) in stopsWithDay" :key="idx" class="tr">
              <view class="td c-st st-cell">
                <text class="st-name">{{ displayStation(s) }}</text>
                <text v-if="s.isStart" class="tag">始</text>
                <text v-if="s.isEnd" class="tag end">终</text>
              </view>
              <text class="td c-t">{{ displayArrive(s) }}</text>
              <text class="td c-t">{{ displayDepart(s) }}</text>
              <text class="td c-stay">{{ displayStay(s) }}</text>
            </view>
          </view>
        </view>
      </view>

      <view class="footer">© 2026 车站信息查询系统</view>
    </scroll-view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { fetchTrainDetail, fetchStations } from '@/api'
import { formatUpdatedAt, statusClass, todayStr } from '@/utils/helpers'

const trainCode = ref('')
const date = ref(todayStr())
const trainNo = ref('')
const detail = ref(null)
const loading = ref(false)
const errorMsg = ref('')
/** stationName -> 地级行政区 */
const prefectureMap = ref({})

function goBack() {
  uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/home/HomePage' }) })
}

function prefectureOf(loc) {
  const s = String(loc || '')
    .trim()
    .replace(/^(?:[\u4e00-\u9fff]{2,12}(?:省|自治区|特别行政区)|北京市|上海市|天津市|重庆市)/, '')
  if (!s || s === '—') return ''
  const m = s.match(/^(.+?(?:自治州|地区|盟|林区|市))/)
  return m ? m[1] : ''
}

function buildPrefectureMap(groups) {
  const map = {}
  for (const letter of Object.keys(groups || {})) {
    for (const st of groups[letter] || []) {
      const pref = prefectureOf(st.location || st.city)
      if (pref) map[st.name] = pref
    }
  }
  return map
}

function displayStation(s) {
  const name = String(s.station || '').replace(/站$/, '')
  const pref = prefectureMap.value[name] || prefectureMap.value[s.station] || ''
  return pref ? `${name}（${pref}）` : name
}

function parseMinutes(t) {
  const m = String(t || '').trim().match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return null
  return Number(m[1]) * 60 + Number(m[2])
}

function withDayOffset(time, day) {
  if (!time) return '----'
  if (!day) return time
  return `${time}(+${day})`
}

/** 按时刻表顺序推算跨日：时间回绕一次则 +1，以此类推 */
const stopsWithDay = computed(() => {
  const stops = detail.value?.stops || []
  let day = 0
  let lastMin = null
  const out = []

  for (const s of stops) {
    let arriveDay = day
    let departDay = day

    const arriveMin = s.isStart ? null : parseMinutes(s.arriveTime)
    if (arriveMin != null) {
      if (lastMin != null && arriveMin < lastMin) day += 1
      arriveDay = day
      lastMin = arriveMin
    }

    const departMin = s.isEnd ? null : parseMinutes(s.departTime)
    if (departMin != null) {
      if (lastMin != null && departMin < lastMin) day += 1
      departDay = day
      lastMin = departMin
    }

    out.push({
      ...s,
      arriveDay,
      departDay,
    })
  }
  return out
})

const displayEndTime = computed(() => {
  const stops = stopsWithDay.value
  if (!stops.length) return detail.value?.arriveTime || ''
  const last = stops[stops.length - 1]
  const t = last.arriveTime || detail.value?.arriveTime
  return withDayOffset(t, last.arriveDay || 0)
})

/** 始发发车 → 终到到达的正点总时长 */
const onTimeDuration = computed(() => {
  const stops = stopsWithDay.value
  if (!stops.length) return '-'
  const first = stops[0]
  const last = stops[stops.length - 1]
  const startMin = parseMinutes(first.departTime || detail.value?.departTime)
  const endMin = parseMinutes(last.arriveTime || detail.value?.arriveTime)
  if (startMin == null || endMin == null) return '-'
  const endDay = last.arriveDay || 0
  const total = endDay * 24 * 60 + endMin - startMin
  if (total < 0) return '-'
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h <= 0) return `${m}分`
  if (m === 0) return `${h}小时`
  return `${h}小时${m}分`
})

/** 停站途径的地级行政区去重数量 */
const prefectureCountText = computed(() => {
  const stops = detail.value?.stops || []
  if (!stops.length) return '-'
  const set = new Set()
  for (const s of stops) {
    const name = String(s.station || '').replace(/站$/, '')
    const pref = prefectureMap.value[name] || prefectureMap.value[s.station]
    if (pref) set.add(pref)
  }
  if (!set.size) return '-'
  return `${set.size}个`
})

function displayArrive(s) {
  if (s.isStart) return '始发站'
  return withDayOffset(s.arriveTime, s.arriveDay || 0)
}

function displayDepart(s) {
  if (s.isEnd) return '终点站'
  return withDayOffset(s.departTime, s.departDay || 0)
}

function displayStay(s) {
  if (s.isStart) return '始发'
  if (s.isEnd) return '终到'
  if (s.stayMinutes != null && Number.isFinite(Number(s.stayMinutes))) {
    return `${Number(s.stayMinutes)}分`
  }
  const mins = stayMinutesFromTimes(s)
  if (mins == null) return '-'
  return `${mins}分`
}

/** 发车 − 到达；跨日用 arriveDay/departDay，缺省则时刻回绕按 +1 天 */
function stayMinutesFromTimes(s) {
  const arriveMin = parseMinutes(s.arriveTime)
  const departMin = parseMinutes(s.departTime)
  if (arriveMin == null || departMin == null) return null
  const arriveDay = Number(s.arriveDay) || 0
  let departDay = Number(s.departDay)
  if (!Number.isFinite(departDay)) {
    departDay = departMin < arriveMin ? arriveDay + 1 : arriveDay
  }
  const total = departDay * 24 * 60 + departMin - (arriveDay * 24 * 60 + arriveMin)
  if (total < 0 || total > 24 * 60) return null
  return total
}

function safeDecode(v) {
  if (!v) return ''
  try {
    let cur = String(v)
    for (let i = 0; i < 2; i++) {
      const next = decodeURIComponent(cur)
      if (next === cur) break
      cur = next
    }
    return cur
  } catch {
    return String(v)
  }
}

onLoad(async (query) => {
  trainCode.value = safeDecode(query.trainCode).toUpperCase()
  date.value = safeDecode(query.date) || todayStr()
  trainNo.value = safeDecode(query.trainNo || '')
  loading.value = true
  try {
    const [train, stations] = await Promise.all([
      fetchTrainDetail(trainCode.value, { date: date.value, trainNo: trainNo.value }),
      fetchStations().catch(() => null),
    ])
    detail.value = train
    if (stations?.groups) {
      prefectureMap.value = buildPrefectureMap(stations.groups)
    }
  } catch (e) {
    errorMsg.value = e.payload?.message || e.message || '加载失败'
  } finally {
    loading.value = false
  }
})
</script>

<style scoped lang="scss">
.detail {
  min-height: 100vh;
}

.nav-left {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.back {
  font-size: 52rpx;
  line-height: 1;
}

.content {
  height: calc(100vh - 100rpx);
  padding: 24rpx 28rpx;
  box-sizing: border-box;
}

.stale-banner {
  background: rgba(217, 119, 6, 0.1);
  color: #b45309;
  font-size: 26rpx;
  padding: 14rpx 18rpx;
  margin-bottom: 18rpx;
  border-radius: 14rpx;
}

.route-card {
  background: linear-gradient(135deg, #1b6ef3, #0e4fc7);
  border-radius: 24rpx;
  padding: 28rpx 24rpx 22rpx;
  color: #fff;
  box-shadow: 0 16rpx 36rpx rgba(14, 79, 199, 0.28);
  margin-bottom: 28rpx;
}

.route-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.route-end {
  flex: 1;
  min-width: 0;
}

.route-end.right {
  text-align: right;
}

.route-name {
  display: block;
  font-size: 40rpx;
  font-weight: 700;
  line-height: 1.3;
}

.route-time {
  display: block;
  margin-top: 8rpx;
  font-size: 42rpx;
  font-family: 'Sora', sans-serif;
  font-weight: 700;
  opacity: 0.96;
}

.route-mid {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14rpx;
  min-width: 0;
}

.route-mid-main {
  text-align: center;
}

.route-code {
  display: block;
  font-family: 'Sora', sans-serif;
  font-size: 38rpx;
  font-weight: 700;
  letter-spacing: 1rpx;
}

.route-line {
  height: 4rpx;
  margin: 10rpx 4rpx;
  border-radius: 4rpx;
  background: rgba(255, 255, 255, 0.45);
}

.route-date {
  display: block;
  font-size: 30rpx;
  opacity: 0.9;
}

.status-badge {
  display: inline-block;
  flex-shrink: 0;
  padding: 8rpx 16rpx;
  border-radius: 999rpx;
  font-size: 28rpx;
  font-weight: 700;
  color: #fff !important;
  line-height: 1.3;
  white-space: nowrap;
}

.status-badge.st-on-time {
  background: #149a5a;
}

.status-badge.st-checking {
  background: #149a5a;
}

.status-badge.st-early {
  background: #149a5a;
}

.status-badge.st-stopped {
  background: #e03b4a;
}

.status-badge.st-delayed {
  background: #e03b4a;
}

.status-badge.st-cancelled,
.status-badge.st-departed {
  background: #8a93a3;
}

.info-section {
  margin-bottom: 32rpx;
}

.info-title {
  display: block;
  font-size: 36rpx;
  font-weight: 700;
  color: #152033;
  margin-bottom: 16rpx;
}

.info-panel,
.stops-panel {
  background: #fff;
  border: 1rpx solid #e8edf4;
  border-radius: 20rpx;
  overflow: hidden;
  box-shadow: 0 10rpx 28rpx rgba(21, 32, 51, 0.04);
}

.info-item {
  display: flex;
  justify-content: space-between;
  gap: 20rpx;
  padding: 28rpx 24rpx;
  border-bottom: 1rpx solid #eef1f6;
}

.info-item:last-child {
  border-bottom: none;
}

.label {
  color: #8a93a3;
  font-size: 30rpx;
}

.value {
  color: #243049;
  font-size: 30rpx;
  font-weight: 500;
  text-align: right;
  max-width: 65%;
}

.table {
  width: 100%;
}

.tr {
  display: flex;
  align-items: center;
  border-bottom: 1rpx solid #eef1f6;
  min-height: 104rpx;
}

.tr:last-child {
  border-bottom: none;
}

.thead {
  background: #f3f6fb;
  min-height: 88rpx;
}

.th,
.td {
  flex: 1;
  padding: 24rpx 12rpx;
  text-align: center;
  font-size: 32rpx;
  color: #3a4558;
  line-height: 1.35;
  word-break: break-all;
}

.th {
  font-size: 30rpx;
  font-weight: 700;
  color: #6b7385;
}

.c-st {
  flex: 0 0 36%;
  width: 36%;
}

.st-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 10rpx;
  font-weight: 700;
  padding: 24rpx 10rpx;
  text-align: center;
}

.st-name {
  text-align: center;
  line-height: 1.35;
}

.c-t {
  flex: 0 0 24%;
  width: 24%;
  font-variant-numeric: tabular-nums;
  font-family: 'Sora', 'Noto Sans SC', sans-serif;
  font-weight: 600;
  font-size: 30rpx;
}

.c-stay {
  flex: 0 0 16%;
  width: 16%;
}

.tag {
  font-size: 24rpx;
  color: #1b6ef3;
  border: 1rpx solid rgba(27, 110, 243, 0.45);
  padding: 2rpx 10rpx;
  border-radius: 8rpx;
  font-weight: 600;
}

.tag.end {
  color: #149a5a;
  border-color: rgba(20, 154, 90, 0.45);
}

.state-box {
  text-align: center;
  color: #6b7385;
  padding: 100rpx 28rpx;
  font-size: 30rpx;
}

.state-box.error {
  color: #e03b4a;
}

.footer {
  text-align: center;
  color: #8a93a3;
  font-size: 24rpx;
  padding: 32rpx 0 60rpx;
}
</style>
