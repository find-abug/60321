<template>
  <view class="train-info">
    <view class="navbar">
      <view class="nav-left" @click="goBack">
        <text class="back">‹</text>
        <text class="navbar-title">{{ station }}站</text>
      </view>
      <text class="navbar-sub">车站大屏</text>
    </view>

    <view class="toolbar">
      <view class="date-tabs">
        <text class="chip" :class="{ active: dateMode === 'today' }" @click="setDateMode('today')">今天</text>
        <text class="chip" :class="{ active: dateMode === 'tomorrow' }" @click="setDateMode('tomorrow')">明天</text>
        <picker mode="date" :value="date" @change="onPickDate">
          <text class="chip" :class="{ active: dateMode === 'custom' }">选日期 {{ date }}</text>
        </picker>
      </view>
      <view class="dir-tabs">
        <text class="chip" :class="{ active: direction === 'depart' }" @click="setDirection('depart')">出发</text>
        <text class="chip" :class="{ active: direction === 'arrive' }" @click="setDirection('arrive')">到达</text>
      </view>
    </view>

    <view class="filter-bar">
      <scroll-view scroll-x class="filter-scroll">
        <view class="filter-inner">
          <text
            v-for="f in timeFilters"
            :key="f.key"
            class="chip"
            :class="{ active: timeFilter === f.key }"
            @click="timeFilter = f.key"
          >{{ f.label }}</text>
          <text class="sep">|</text>
          <text
            v-for="t in typeFilters"
            :key="t"
            class="chip"
            :class="{ active: typeFilter === t }"
            @click="typeFilter = t"
          >{{ t }}</text>
        </view>
      </scroll-view>
    </view>

    <view class="meta-bar">
      <text class="meta-text">
        共 {{ filteredList.length }} 趟 · 更新于 {{ updatedDisplay }}
        <text v-if="stale" class="stale">（缓存）</text>
      </text>
      <button class="btn-ghost refresh-btn" size="mini" :loading="refreshing" @click="load(true)">刷新</button>
    </view>

    <view v-if="stale" class="stale-banner">
      当前为缓存数据，更新于 {{ updatedDisplay }}{{ staleReason ? ' · ' + staleReason : '' }}
    </view>

    <view v-if="loading && !list.length" class="state-box">数据加载中，请稍候...</view>
    <view v-else-if="errorMsg" class="state-box error">{{ errorMsg }}</view>
    <view v-else-if="!filteredList.length" class="state-box">{{ emptyText }}</view>

    <view v-else class="table-wrap anim-rise">
      <view class="board-panel">
        <view class="result-title">{{ station }}站 · {{ direction === 'depart' ? '出发' : '到达' }}</view>
        <scroll-view scroll-x class="table-scroll" :show-scrollbar="false">
          <view class="table">
            <view class="tr thead">
              <text class="th c-code">车次</text>
              <text class="th c-st">始发站</text>
              <text class="th c-st">终点站</text>
              <text class="th c-time">{{ direction === 'depart' ? '开车时间' : '到达时间' }}</text>
              <text class="th c-gate">候车室|检票口</text>
              <text class="th c-status">状态</text>
            </view>
            <view
              v-for="row in displayList"
              :key="row.trainCode + (row.departDateTime || row.arriveDateTime)"
              class="tr"
              :class="{ dimmed: row.dimmed }"
              @click="openDetail(row)"
            >
              <text class="td c-code train-code">{{ row.trainCode }}</text>
              <text class="td c-st">{{ row.startStation }}</text>
              <text class="td c-st">{{ row.endStation }}</text>
              <text class="td c-time">
                {{ direction === 'depart' ? row.departTime : (row.arriveTime || row.departTime) }}
              </text>
              <text class="td c-gate" @click.stop="showGate(row)">
                <text class="ellipsis">{{ row.waitingGateText || '--' }}</text>
              </text>
              <view class="td c-status">
                <text
                  class="status-badge"
                  :class="statusClass(row.statusType)"
                >{{ row.status }}</text>
              </view>
            </view>
          </view>
        </scroll-view>
      </view>
    </view>

    <view class="footer">© 2026 车站信息查询系统 · 数据来自 12306</view>
  </view>
</template>

<script setup>
import { ref, computed, onUnmounted } from 'vue'
import { onLoad, onShow, onHide } from '@dcloudio/uni-app'
import { fetchStationTrains } from '@/api'
import {
  todayStr,
  formatUpdatedAt,
  statusClass,
  trainTypeOf,
  parseTimeMinutes,
} from '@/utils/helpers'

const station = ref('')
const date = ref(todayStr())
const dateMode = ref('today')
const direction = ref('depart')
const timeFilter = ref('all')
const typeFilter = ref('全部')
const list = ref([])
const updatedAt = ref('')
const stale = ref(false)
const staleReason = ref('')
const loading = ref(false)
const refreshing = ref(false)
const errorMsg = ref('')
const emptyReason = ref('')
/** 驱动「是否已过开车时间」的本地时钟 */
const nowMs = ref(Date.now())

let timer = null
let clockTimer = null
let pageVisible = true

const timeFilters = [
  { key: 'all', label: '全天' },
  { key: 'soon', label: '即将发出' },
  { key: 'morning', label: '上午' },
  { key: 'afternoon', label: '下午' },
  { key: 'evening', label: '晚间' },
]
const typeFilters = ['全部', 'G', 'D', 'C', 'Z', 'T', 'K', '其他']
const updatedDisplay = computed(() => formatUpdatedAt(updatedAt.value))

const filteredList = computed(() => {
  let rows = list.value.slice()
  const now = new Date(nowMs.value)
  const nowMin = now.getHours() * 60 + now.getMinutes()

  if (timeFilter.value === 'soon') {
    rows = rows.filter((r) => {
      const t = parseTimeMinutes(direction.value === 'arrive' ? (r.arriveTime || r.departTime) : r.departTime)
      const diff = t - nowMin
      return diff >= 0 && diff <= 120
    })
  } else if (timeFilter.value === 'morning') {
    rows = rows.filter((r) => inRange(r, 0, 12 * 60 - 1))
  } else if (timeFilter.value === 'afternoon') {
    rows = rows.filter((r) => inRange(r, 12 * 60, 18 * 60 - 1))
  } else if (timeFilter.value === 'evening') {
    rows = rows.filter((r) => inRange(r, 18 * 60, 24 * 60))
  }

  if (typeFilter.value !== '全部') {
    rows = rows.filter((r) => trainTypeOf(r.trainCode) === typeFilter.value)
  }
  return rows
})

/** 过开车时间 → 列车已离站，并标记浅色 */
const displayList = computed(() => {
  const now = nowMs.value
  return filteredList.value.map((row) => {
    if (row.statusType === 'cancelled') {
      return { ...row, dimmed: true }
    }
    if (isPastDepartTime(row, now)) {
      return {
        ...row,
        status: '列车已离站',
        statusType: 'departed',
        dimmed: true,
      }
    }
    return {
      ...row,
      dimmed: row.statusType === 'departed',
    }
  })
})

const emptyText = computed(() => {
  if (emptyReason.value === 'NO_BOARD_DATA') return '对不起，暂未查询到当前车站的大屏数据'
  if (errorMsg.value) return errorMsg.value
  if (timeFilter.value !== 'all' || typeFilter.value !== '全部') return '当前筛选条件下无车次'
  return '最近时段暂无相关车辆信息'
})

function inRange(row, start, end) {
  const t = parseTimeMinutes(
    direction.value === 'arrive' ? (row.arriveTime || row.departTime) : row.departTime
  )
  return t >= start && t <= end
}

/** 当前时刻是否已晚于该车在本站的开车时间 */
function isPastDepartTime(row, now = Date.now()) {
  const raw =
    row.departDateTime ||
    (row.departTime && date.value ? `${date.value} ${row.departTime}:00` : '')
  if (!raw) return false
  const t = new Date(String(raw).replace(/-/g, '/')).getTime()
  return !Number.isNaN(t) && now > t
}

function showGate(row) {
  const text = row.waitingGateText || '--'
  uni.showModal({ title: '候车室|检票口', content: text, showCancel: false })
}

function goBack() {
  uni.navigateBack({ fail: () => uni.reLaunch({ url: '/pages/home/HomePage' }) })
}

function setDateMode(mode) {
  dateMode.value = mode
  if (mode === 'today') date.value = todayStr(0)
  if (mode === 'tomorrow') date.value = todayStr(1)
  load(true)
}

function onPickDate(e) {
  dateMode.value = 'custom'
  date.value = e.detail.value
  load(true)
}

function setDirection(dir) {
  direction.value = dir
  load(true)
}

function openDetail(row) {
  const trainNo = row.trainNo ? `&trainNo=${encodeURIComponent(row.trainNo)}` : ''
  uni.navigateTo({
    url: `/pages/train-detail/TrainDetailPage?trainCode=${row.trainCode}&date=${date.value}${trainNo}`,
  })
}

async function load(force = false) {
  if (!station.value) return
  if (force) refreshing.value = true
  else loading.value = true
  errorMsg.value = ''

  try {
    const res = await fetchStationTrains(station.value, {
      date: date.value,
      direction: direction.value,
      refresh: force,
    })
    list.value = res.data || []
    updatedAt.value = res.updatedAt || ''
    stale.value = Boolean(res.stale)
    staleReason.value = res.staleReason || ''
    emptyReason.value = res.emptyReason || ''
  } catch (e) {
    if (e.payload?.code === 'STATION_NOT_FOUND') {
      errorMsg.value = '车站名无法识别'
      const sug = e.payload.suggestions || []
      if (sug.length) {
        uni.showModal({ title: '车站名无法识别', content: `建议：${sug.join('、')}`, showCancel: false })
      }
    } else if (e.payload?.code === 'UPSTREAM_UNAVAILABLE') {
      errorMsg.value = '上游暂不可用，请稍后刷新'
    } else {
      errorMsg.value = e.message || '加载失败'
    }
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

function startAutoRefresh() {
  stopAutoRefresh()
  nowMs.value = Date.now()
  clockTimer = setInterval(() => {
    nowMs.value = Date.now()
  }, 30_000)
  timer = setInterval(() => {
    nowMs.value = Date.now()
    if (pageVisible) load(false)
  }, 60_000)
}

function stopAutoRefresh() {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
  if (clockTimer) {
    clearInterval(clockTimer)
    clockTimer = null
  }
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

onLoad((query) => {
  station.value = safeDecode(query.station) || '北京'
  date.value = todayStr(0)
  load(true)
  startAutoRefresh()
})

onShow(() => {
  pageVisible = true
  nowMs.value = Date.now()
  load(false)
})

onHide(() => {
  pageVisible = false
})

onUnmounted(() => {
  stopAutoRefresh()
})
</script>

<style scoped lang="scss">
.train-info {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.nav-left {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.back {
  font-size: 52rpx;
  line-height: 1;
  padding-right: 8rpx;
  font-weight: 500;
}

.toolbar {
  padding: 20rpx 28rpx 0;
}

.date-tabs,
.dir-tabs {
  display: flex;
  flex-wrap: wrap;
  margin-bottom: 8rpx;
}

.filter-bar {
  padding: 4rpx 0 0;
}

.filter-scroll {
  white-space: nowrap;
  width: 100%;
}

.filter-inner {
  display: inline-flex;
  align-items: center;
  padding: 0 28rpx 8rpx;
}

.sep {
  color: #c5ccd8;
  margin: 0 10rpx 14rpx;
}

.meta-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin: 8rpx 28rpx 0;
  padding: 18rpx 22rpx;
  background: #fff;
  border: 1rpx solid #e8edf4;
  border-radius: 18rpx;
  gap: 16rpx;
  box-shadow: 0 8rpx 20rpx rgba(21, 32, 51, 0.04);
}

.meta-text {
  color: #5c667a;
  font-size: 26rpx;
  flex: 1;
}

.stale {
  color: #d97706;
  font-weight: 600;
}

.refresh-btn {
  margin: 0;
  flex-shrink: 0;
}

.stale-banner {
  margin: 12rpx 28rpx 0;
  background: rgba(217, 119, 6, 0.1);
  color: #b45309;
  font-size: 26rpx;
  padding: 14rpx 20rpx;
  border-radius: 14rpx;
}

.state-box {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  text-align: center;
  color: #6b7385;
  padding: 100rpx 28rpx;
  font-size: 30rpx;
}

.state-box.error {
  color: #e03b4a;
}

.table-wrap {
  padding: 16rpx 28rpx 24rpx;
}

.board-panel {
  background: #fff;
  border: 1rpx solid #e8edf4;
  border-radius: 22rpx;
  overflow: hidden;
  box-shadow: 0 12rpx 32rpx rgba(21, 32, 51, 0.05);
}

.result-title {
  text-align: left;
  font-size: 32rpx;
  font-weight: 700;
  padding: 22rpx 24rpx 12rpx;
  color: #152033;
}

.table-scroll {
  width: 100%;
}

.table {
  min-width: 1080rpx;
  padding: 0 8rpx 12rpx;
}

.tr {
  display: flex;
  align-items: center;
  border-bottom: 1rpx solid #eef1f6;
  min-height: 88rpx;
}

.tr:active {
  background: #f5f8fd;
}

.tr.dimmed {
  opacity: 0.5;
}

.tr.dimmed .td,
.tr.dimmed .train-code {
  color: #9aa3b2 !important;
}

.tr.dimmed .status-badge {
  opacity: 0.85;
}

.thead {
  background: #f3f6fb;
  font-weight: 700;
  position: sticky;
  top: 0;
  z-index: 5;
  border-bottom: 1rpx solid #e4e9f0;
}

.th,
.td {
  flex: 1;
  padding: 18rpx 8rpx;
  text-align: center;
  font-size: 28rpx;
  color: #3a4558;
}

.th {
  font-size: 24rpx;
  color: #6b7385;
}

.c-code {
  flex: 0 0 120rpx;
  width: 120rpx;
}

.c-st {
  flex: 0 0 150rpx;
  width: 150rpx;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.c-time {
  flex: 0 0 130rpx;
  width: 130rpx;
  font-variant-numeric: tabular-nums;
  font-family: 'Sora', 'Noto Sans SC', sans-serif;
  font-weight: 600;
  color: #152033;
}

.c-gate {
  flex: 0 0 280rpx;
  width: 280rpx;
}

.c-status {
  flex: 0 0 180rpx;
  width: 180rpx;
  display: flex;
  align-items: center;
  justify-content: center;
}

.status-badge {
  display: inline-block;
  max-width: 100%;
  padding: 6rpx 12rpx;
  border-radius: 999rpx;
  font-size: 24rpx;
  font-weight: 700;
  line-height: 1.3;
  color: #fff !important;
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

.train-code {
  color: #1b6ef3 !important;
  font-weight: 700;
  font-size: 30rpx;
  font-family: 'Sora', 'Noto Sans SC', sans-serif;
}

.ellipsis {
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  font-size: 24rpx;
  color: #6b7385;
}

.footer {
  text-align: center;
  color: #8a93a3;
  font-size: 24rpx;
  padding: 28rpx 16rpx 48rpx;
}
</style>
