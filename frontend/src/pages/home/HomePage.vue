<template>
  <view class="home">
    <view class="hero">
      <view class="hero-glow" />
      <text class="brand">60321</text>
      <text class="hero-desc">查候车室 · 检票口 · 正晚点</text>

      <view class="search-panel anim-rise">
        <input
          class="search-input"
          v-model="keyword"
          placeholder="输入车站，如 北京 / BJ"
          placeholder-class="ph"
          confirm-type="search"
          @input="onKeywordInput"
          @confirm="onSearch"
        />
        <button class="btn-primary search-btn" @click="onSearch">查询</button>
        <button
          class="filter-btn"
          :class="{ active: filterOpen || hasActiveFilter }"
          @click="toggleFilter"
        >筛选</button>
      </view>

      <view v-if="filterOpen" class="filter-panel anim-rise">
        <view class="filter-block">
          <text class="filter-label">车站位置</text>
          <view class="select-row">
            <picker
              class="select-picker"
              mode="selector"
              :range="provincePickerLabels"
              :value="provincePickerIndex"
              @change="onProvincePick"
            >
              <view class="select-box">{{ filterProvince || '省级行政区' }}</view>
            </picker>
            <picker
              class="select-picker"
              mode="selector"
              :range="prefecturePickerLabels"
              :value="prefecturePickerIndex"
              :disabled="!filterProvince"
              @change="onPrefecturePick"
            >
              <view class="select-box" :class="{ disabled: !filterProvince }">
                {{ filterPrefecture || '地级行政区' }}
              </view>
            </picker>
            <picker
              class="select-picker"
              mode="selector"
              :range="countyPickerLabels"
              :value="countyPickerIndex"
              :disabled="!filterPrefecture"
              @change="onCountyPick"
            >
              <view class="select-box" :class="{ disabled: !filterPrefecture }">
                {{ filterCounty || '县级行政区' }}
              </view>
            </picker>
          </view>
        </view>

        <view class="filter-block">
          <text class="filter-label">区域管理</text>
          <picker
            mode="selector"
            :range="bureauPickerLabels"
            :value="bureauPickerIndex"
            @change="onBureauPick"
          >
            <view class="select-box full">{{ filterBureau || '全部' }}</view>
          </picker>
        </view>

        <view class="filter-block">
          <text class="filter-label">排序方式</text>
          <view class="select-row">
            <picker
              class="select-picker"
              mode="selector"
              :range="sortFieldLabels"
              :value="sortFieldIndex"
              @change="onSortFieldPick"
            >
              <view class="select-box">{{ sortFieldLabel }}</view>
            </picker>
            <picker
              class="select-picker"
              mode="selector"
              :range="sortOrderLabels"
              :value="sortOrderIndex"
              @change="onSortOrderPick"
            >
              <view class="select-box">{{ sortOrderLabel }}</view>
            </picker>
          </view>
        </view>

        <view class="filter-actions">
          <button class="btn-ghost filter-act-btn" @click="resetFilter">重置</button>
          <button class="btn-primary filter-act-btn filter-apply" @click="applyFilter">应用</button>
        </view>
      </view>
    </view>

    <view class="page-body">
      <view v-if="filterApplied && filteredStations.length" class="panel anim-rise filter-result-panel">
        <view class="section-head filter-result-head">
          <text class="section-label">筛选结果 · {{ filteredStations.length }} 站</text>
          <text class="hint clear-link" @click="resetFilter">清除</text>
        </view>
        <text class="filter-hint">每日车次为参考值（按车站等级估算）</text>
        <view class="table-head">
          <text class="col-name">车站名称</text>
          <text class="col-city">车站位置</text>
          <text class="col-bureau">区域管理</text>
          <text class="col-trains">每日车次</text>
        </view>
        <view
          v-for="s in filteredStations.slice(0, filterShowCount)"
          :key="'f-' + s.name"
          class="station-row"
          @click="goStation(s.name)"
        >
          <text class="col-name">{{ displayName(s.name) }}</text>
          <text class="col-city">{{ displayLocation(s) }}</text>
          <text class="col-bureau">{{ s.bureau || '—' }}</text>
          <text class="col-trains">{{ estimateDailyTrains(s) }}</text>
        </view>
        <view
          v-if="filteredStations.length > filterShowCount"
          class="more-row"
          @click="filterShowCount += 30"
        >
          查看更多（还有 {{ filteredStations.length - filterShowCount }} 个）
        </view>
      </view>

      <view v-else-if="filterApplied && !filteredStations.length" class="panel anim-rise">
        <text class="state-text">没有符合条件的车站，请调整筛选</text>
      </view>

      <view v-if="keyword.trim() && liveResults.length" class="panel anim-rise">
        <text class="section-label">搜索结果 · {{ Math.min(liveResults.length, 20) }}</text>
        <view class="table-head">
          <text class="col-name">车站名称</text>
          <text class="col-city">车站位置</text>
          <text class="col-grade">车站等级</text>
          <text class="col-bureau">区域管理</text>
        </view>
        <view
          v-for="s in liveResults.slice(0, 20)"
          :key="'live-' + s.name"
          class="station-row"
          @click="goStation(s.name)"
        >
          <text class="col-name">{{ displayName(s.name) }}</text>
          <text class="col-city">{{ displayLocation(s) }}</text>
          <text class="col-grade">{{ s.grade || '—' }}</text>
          <text class="col-bureau">{{ s.bureau || '—' }}</text>
        </view>
      </view>

      <view v-else-if="suggestions.length" class="panel anim-rise">
        <text class="section-label">相近站名建议</text>
        <view class="chip-wrap">
          <text v-for="s in suggestions" :key="s" class="chip" @click="goStation(s)">{{ s }}</text>
        </view>
      </view>

      <view v-if="favorites.length" class="section anim-rise">
        <text class="section-title">常用车站</text>
        <view class="hot-grid">
          <view
            v-for="s in favorites"
            :key="'f-' + s"
            class="hot-item"
            @click="goStation(s)"
          >{{ s }}</view>
        </view>
      </view>

      <view class="section anim-rise">
        <text class="section-title">热门车站</text>
        <view class="hot-grid">
          <view
            v-for="s in hotStations"
            :key="'h-' + s"
            class="hot-item"
            @click="goStation(s)"
          >{{ s }}</view>
        </view>
      </view>

      <view v-if="!filterApplied" class="section letter-section">
        <view class="section-head">
          <text class="section-title">全部车站</text>
          <text class="hint">共 {{ stationTotal }} 站</text>
        </view>

        <view v-if="loading" class="state-text">车站列表加载中…</view>
        <view v-else-if="loadError" class="state-text error">{{ loadError }}</view>

        <view v-for="letter in letterKeys" :id="'letter-' + letter" :key="letter" class="letter-group">
          <view class="letter-bar">
            <text class="letter-char">{{ letter }}</text>
            <text class="letter-count">{{ (groups[letter] || []).length }} 站</text>
          </view>
          <view class="panel station-panel">
            <view class="table-head">
              <text class="col-name">车站名称</text>
              <text class="col-city">车站位置</text>
              <text class="col-grade">车站等级</text>
              <text class="col-bureau">区域管理</text>
            </view>
            <view
              v-for="s in visibleStations(letter)"
              :key="s.name"
              class="station-row"
              @click="goStation(s.name)"
            >
              <text class="col-name">{{ displayName(s.name) }}</text>
              <text class="col-city">{{ displayLocation(s) }}</text>
              <text class="col-grade">{{ s.grade || '—' }}</text>
              <text class="col-bureau">{{ s.bureau || '—' }}</text>
            </view>
            <view
              v-if="(groups[letter] || []).length > 6 && !expanded[letter]"
              class="more-row"
              @click="expand(letter)"
            >
              查看更多（还有 {{ (groups[letter] || []).length - 6 }} 个）
            </view>
          </view>
        </view>
      </view>

      <view class="footer">
        © 2026 车站信息查询系统<br />
        数据来源 12306 · 共 {{ stationTotal }} 站
      </view>
    </view>

    <view v-if="!filterApplied" class="index-rail">
      <text class="index-item" @click="scrollTo('fav')">常</text>
      <text class="index-item" @click="scrollTo('hot')">热</text>
      <text
        v-for="l in letterKeys"
        :key="'idx-' + l"
        class="index-item"
        @click="scrollTo(l)"
      >{{ l }}</text>
    </view>
  </view>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { fetchStations, searchStation } from '@/api'
import { getFavorites, addFavorite } from '@/utils/helpers'
import prefectureProvince from '@/data/prefecture-province.json'

const keyword = ref('')
const favorites = ref([])
const hotStations = ref(['北京', '上海', '广州', '深圳', '杭州', '天津', '重庆北', '长沙南', '哈尔滨'])
const groups = ref({})
const flatStations = ref([])
const stationTotal = ref(0)
const expanded = ref({})
const loading = ref(false)
const loadError = ref('')
const suggestions = ref([])

const filterOpen = ref(false)
const filterApplied = ref(false)
const filterProvince = ref('')
const filterPrefecture = ref('')
const filterCounty = ref('')
const filterBureau = ref('')
const sortField = ref('pinyin')
const sortOrder = ref('asc')
const filterShowCount = ref(30)

const sortFieldOptions = [
  { value: 'pinyin', label: '拼音' },
  { value: 'trains', label: '车次数量' },
]
const sortOrderOptions = [
  { value: 'asc', label: '正序' },
  { value: 'desc', label: '倒序' },
]

const hasActiveFilter = computed(
  () =>
    !!(
      filterProvince.value ||
      filterPrefecture.value ||
      filterCounty.value ||
      filterBureau.value ||
      sortField.value !== 'pinyin' ||
      sortOrder.value !== 'asc'
    )
)

const stationAdminParts = computed(() =>
  flatStations.value.map((s) => ({
    station: s,
    ...splitLocation(s.location || s.city),
  }))
)

const bureauOptions = computed(() => {
  const set = new Set()
  for (const s of flatStations.value) {
    if (s.bureau && s.bureau !== '—' && s.bureau !== '其他') set.add(s.bureau)
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'zh'))
})

const provinceOptions = computed(() => {
  const set = new Set()
  for (const row of stationAdminParts.value) {
    if (row.province) set.add(row.province)
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'zh'))
})

const prefectureOptions = computed(() => {
  if (!filterProvince.value) return []
  const set = new Set()
  for (const row of stationAdminParts.value) {
    if (row.province === filterProvince.value && row.prefecture) set.add(row.prefecture)
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'zh'))
})

const countyOptions = computed(() => {
  if (!filterPrefecture.value) return []
  const set = new Set()
  for (const row of stationAdminParts.value) {
    if (row.prefecture === filterPrefecture.value && row.county) set.add(row.county)
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'zh'))
})

const provincePickerLabels = computed(() => ['全部', ...provinceOptions.value])
const prefecturePickerLabels = computed(() => ['全部', ...prefectureOptions.value])
const countyPickerLabels = computed(() => ['全部', ...countyOptions.value])
const bureauPickerLabels = computed(() => ['全部', ...bureauOptions.value])
const sortFieldLabels = computed(() => sortFieldOptions.map((o) => o.label))
const sortOrderLabels = computed(() => sortOrderOptions.map((o) => o.label))

const provincePickerIndex = computed(() => {
  const i = provinceOptions.value.indexOf(filterProvince.value)
  return i >= 0 ? i + 1 : 0
})
const prefecturePickerIndex = computed(() => {
  const i = prefectureOptions.value.indexOf(filterPrefecture.value)
  return i >= 0 ? i + 1 : 0
})
const countyPickerIndex = computed(() => {
  const i = countyOptions.value.indexOf(filterCounty.value)
  return i >= 0 ? i + 1 : 0
})
const bureauPickerIndex = computed(() => {
  const i = bureauOptions.value.indexOf(filterBureau.value)
  return i >= 0 ? i + 1 : 0
})
const sortFieldIndex = computed(() =>
  Math.max(0, sortFieldOptions.findIndex((o) => o.value === sortField.value))
)
const sortOrderIndex = computed(() =>
  Math.max(0, sortOrderOptions.findIndex((o) => o.value === sortOrder.value))
)
const sortFieldLabel = computed(
  () => sortFieldOptions.find((o) => o.value === sortField.value)?.label || '拼音'
)
const sortOrderLabel = computed(
  () => sortOrderOptions.find((o) => o.value === sortOrder.value)?.label || '正序'
)

const filteredStations = computed(() => {
  if (!filterApplied.value) return []
  let list = stationAdminParts.value.slice()
  if (filterProvince.value) {
    list = list.filter((r) => r.province === filterProvince.value)
  }
  if (filterPrefecture.value) {
    list = list.filter((r) => r.prefecture === filterPrefecture.value)
  }
  if (filterCounty.value) {
    list = list.filter((r) => r.county === filterCounty.value)
  }
  if (filterBureau.value) {
    list = list.filter((r) => r.station.bureau === filterBureau.value)
  }
  const dir = sortOrder.value === 'desc' ? -1 : 1
  if (sortField.value === 'trains') {
    list.sort(
      (a, b) =>
        (estimateDailyTrains(a.station) - estimateDailyTrains(b.station)) * dir ||
        a.station.name.localeCompare(b.station.name, 'zh')
    )
  } else {
    list.sort(
      (a, b) =>
        String(a.station.pinyinFull || a.station.pinyin || '').localeCompare(
          String(b.station.pinyinFull || b.station.pinyin || ''),
          'en'
        ) * dir || a.station.name.localeCompare(b.station.name, 'zh') * dir
    )
  }
  return list.map((r) => r.station)
})

const letterKeys = computed(() =>
  Object.keys(groups.value)
    .filter((k) => k !== '#')
    .sort()
    .concat(groups.value['#'] ? ['#'] : [])
)

const liveResults = computed(() => {
  const q = keyword.value.trim()
  if (!q) return []
  const qLower = q.toLowerCase()
  const qUpper = q.toUpperCase()
  const scored = []
  for (const s of flatStations.value) {
    const py = String(s.pinyin || '').toUpperCase()
    const full = String(s.pinyinFull || '').toLowerCase()
    let score = 0
    if (s.name === q) score = 100
    else if (s.name.startsWith(q)) score = 90
    else if (s.name.includes(q)) score = 70
    else if (py.startsWith(qUpper)) score = 60
    else if (full.startsWith(qLower)) score = 50
    else if (full.includes(qLower) || py.includes(qUpper)) score = 30
    if (score > 0) scored.push({ ...s, score })
  }
  return scored.sort((a, b) => b.score - a.score || a.name.length - b.name.length)
})

function prefectureOf(loc) {
  return splitLocation(loc).prefecture
}

function splitLocation(loc) {
  const raw = String(loc || '').trim()
  if (!raw || raw === '—') return { province: '', prefecture: '', county: '' }

  let province = ''
  let rest = raw
  const provM = raw.match(
    /^(?:([\u4e00-\u9fff]{2,12}(?:省|自治区|特别行政区))|(北京市|上海市|天津市|重庆市))/
  )
  if (provM) {
    province = provM[1] || provM[2]
    rest = raw.slice(province.length)
  }

  const pm = rest.match(/^(.+?(?:自治州|地区|盟|林区|市))/)
  if (!pm) {
    if (!province && ['北京市', '上海市', '天津市', '重庆市'].includes(raw)) {
      return { province: raw, prefecture: raw, county: '' }
    }
    return { province, prefecture: '', county: '' }
  }
  const prefecture = pm[1]
  const after = rest.slice(prefecture.length)
  const cm = after.match(/^(.+?(?:自治县|林区|特区|新区|矿区|区|县|旗|市|镇))/)
  const county = cm ? cm[1] : ''
  if (!province) {
    province =
      prefectureProvince[prefecture] ||
      (['北京市', '上海市', '天津市', '重庆市'].includes(prefecture) ? prefecture : '')
  }
  return { province, prefecture, county }
}

function formatFullLocation(loc) {
  const parts = splitLocation(loc)
  if (!parts.prefecture && !parts.province) return String(loc || '').trim() || '—'
  if (parts.province && parts.prefecture && parts.province === parts.prefecture) {
    return `${parts.province}${parts.county || ''}`
  }
  return `${parts.province || ''}${parts.prefecture || ''}${parts.county || ''}` || '—'
}

/** 参考每日车次：优先用数据字段，否则按等级/热门估算 */
function estimateDailyTrains(s) {
  if (s?.dailyTrains != null && Number.isFinite(Number(s.dailyTrains))) {
    return Number(s.dailyTrains)
  }
  const g = String(s?.grade || '')
  if (g.includes('特等')) return 120
  if (g.includes('一等')) return 68
  if (g.includes('二等')) return 36
  if (g.includes('三等')) return 22
  const hot = [
    '北京',
    '上海',
    '广州',
    '深圳',
    '杭州',
    '南京',
    '武汉',
    '成都',
    '重庆',
    '西安',
    '郑州',
    '天津',
    '长沙',
    '沈阳',
    '哈尔滨',
    '济南',
    '青岛',
    '厦门',
    '福州',
    '昆明',
    '南宁',
    '合肥',
    '苏州',
    '无锡',
  ]
  if (hot.some((h) => s.name === h || s.name.startsWith(h))) return 90
  return 12
}

function displayName(name) {
  const n = String(name || '')
  return n.endsWith('站') ? n : `${n}站`
}

function displayLocation(s) {
  const raw = s?.location || s?.city || ''
  if (!raw || raw === '—') return '—'
  return formatFullLocation(raw)
}

function toggleFilter() {
  filterOpen.value = !filterOpen.value
}

function onProvincePick(e) {
  const idx = Number(e.detail.value)
  filterProvince.value = idx <= 0 ? '' : provinceOptions.value[idx - 1] || ''
  filterPrefecture.value = ''
  filterCounty.value = ''
}

function onPrefecturePick(e) {
  const idx = Number(e.detail.value)
  filterPrefecture.value = idx <= 0 ? '' : prefectureOptions.value[idx - 1] || ''
  filterCounty.value = ''
}

function onCountyPick(e) {
  const idx = Number(e.detail.value)
  filterCounty.value = idx <= 0 ? '' : countyOptions.value[idx - 1] || ''
}

function onBureauPick(e) {
  const idx = Number(e.detail.value)
  filterBureau.value = idx <= 0 ? '' : bureauOptions.value[idx - 1] || ''
}

function onSortFieldPick(e) {
  const idx = Number(e.detail.value)
  sortField.value = sortFieldOptions[idx]?.value || 'pinyin'
}

function onSortOrderPick(e) {
  const idx = Number(e.detail.value)
  sortOrder.value = sortOrderOptions[idx]?.value || 'asc'
}

function resetFilter() {
  filterProvince.value = ''
  filterPrefecture.value = ''
  filterCounty.value = ''
  filterBureau.value = ''
  sortField.value = 'pinyin'
  sortOrder.value = 'asc'
  filterApplied.value = false
  filterShowCount.value = 30
  filterOpen.value = false
}

function applyFilter() {
  filterApplied.value = true
  filterShowCount.value = 30
  filterOpen.value = false
  uni.pageScrollTo({ scrollTop: 280, duration: 200 })
}

function visibleStations(letter) {
  const list = groups.value[letter] || []
  if (expanded.value[letter]) return list
  return list.slice(0, 6)
}

function expand(letter) {
  expanded.value = { ...expanded.value, [letter]: true }
}

function goStation(name) {
  addFavorite(name)
  favorites.value = getFavorites()
  uni.navigateTo({
    url: `/pages/train-info/TrainInfoPage?station=${name}`,
  })
}

function onKeywordInput() {
  suggestions.value = []
}

async function onSearch() {
  const q = keyword.value.trim()
  if (!q) {
    uni.showToast({ title: '请输入车站名', icon: 'none' })
    return
  }
  if (liveResults.value.length === 1) {
    goStation(liveResults.value[0].name)
    return
  }
  if (liveResults.value.length > 1 && liveResults.value[0].score >= 90) {
    goStation(liveResults.value[0].name)
    return
  }
  try {
    const res = await searchStation(q)
    if (res?.station?.name) {
      suggestions.value = []
      goStation(res.station.name)
      return
    }
  } catch (e) {
    const sug = e.payload?.suggestions || []
    if (sug.length) {
      suggestions.value = sug
      uni.showToast({ title: '请从建议中选择车站', icon: 'none' })
      return
    }
  }
  if (liveResults.value.length) {
    suggestions.value = liveResults.value.slice(0, 12).map((s) => s.name)
    uni.showToast({ title: '请选择车站', icon: 'none' })
    return
  }
  uni.showToast({ title: '车站名无法识别', icon: 'none' })
}

function scrollTo(key) {
  if (key === 'fav' || key === 'hot') {
    uni.pageScrollTo({ scrollTop: 0, duration: 220 })
    return
  }
  uni.pageScrollTo({
    selector: `#letter-${key}`,
    duration: 220,
  })
}

onMounted(async () => {
  favorites.value = getFavorites()
  loading.value = true
  try {
    const data = await fetchStations()
    groups.value = data.groups || {}
    stationTotal.value = data.total || 0
    const flat = []
    for (const letter of Object.keys(groups.value)) {
      for (const s of groups.value[letter]) flat.push(s)
    }
    flatStations.value = flat
    if (!stationTotal.value) stationTotal.value = flat.length
    if (data.hot?.length) hotStations.value = data.hot
  } catch (e) {
    loadError.value = '车站列表加载失败，请确认后端已启动'
  } finally {
    loading.value = false
  }
})
</script>

<style scoped lang="scss">
.home {
  min-height: 100vh;
  padding-right: 72rpx;
}

.hero {
  position: relative;
  padding: calc(36rpx + env(safe-area-inset-top)) 32rpx 36rpx;
  overflow: hidden;
}

.hero-glow {
  position: absolute;
  inset: -20% -10% auto -10%;
  height: 420rpx;
  background: radial-gradient(circle at 30% 40%, rgba(27, 110, 243, 0.28), transparent 55%);
  pointer-events: none;
}

.brand {
  position: relative;
  display: block;
  font-family: 'Sora', 'Noto Sans SC', sans-serif;
  font-size: 64rpx;
  font-weight: 700;
  color: #0e4fc7;
  letter-spacing: 1rpx;
  line-height: 1.15;
}

.hero-desc {
  position: relative;
  display: block;
  margin-top: 12rpx;
  font-size: 28rpx;
  color: #5c667a;
}

.search-panel {
  position: relative;
  margin-top: 32rpx;
  display: flex;
  gap: 16rpx;
  align-items: stretch;
  padding: 16rpx;
  background: rgba(255, 255, 255, 0.92);
  border: 1rpx solid rgba(255, 255, 255, 0.9);
  border-radius: 24rpx;
  box-shadow: 0 16rpx 40rpx rgba(21, 32, 51, 0.08);
  backdrop-filter: blur(8px);
}

.search-input {
  flex: 1;
  background: #f3f6fb;
  color: #152033;
  border-radius: 16rpx;
  padding: 0 24rpx;
  font-size: 30rpx;
  height: 84rpx;
  border: 1rpx solid #e4e9f0;
}

.ph {
  color: #9aa3b2;
  font-size: 28rpx;
}

.search-btn {
  flex-shrink: 0;
  margin: 0;
  height: 84rpx;
  display: flex;
  align-items: center;
  padding: 0 28rpx;
  border-radius: 16rpx;
  font-size: 30rpx;
}

.filter-btn {
  flex-shrink: 0;
  margin: 0;
  height: 84rpx;
  display: flex;
  align-items: center;
  padding: 0 26rpx;
  border-radius: 16rpx;
  font-size: 30rpx;
  font-weight: 600;
  color: #1b6ef3;
  background: #eef4ff;
  border: 1rpx solid #c9daf8;
}

.filter-btn.active {
  color: #fff;
  background: #1b6ef3;
  border-color: #1b6ef3;
}

.filter-btn::after,
.search-btn::after {
  border: none;
}

.filter-panel {
  position: relative;
  margin-top: 16rpx;
  padding: 22rpx 20rpx 18rpx;
  background: rgba(255, 255, 255, 0.96);
  border: 1rpx solid #e4e9f0;
  border-radius: 20rpx;
  box-shadow: 0 12rpx 32rpx rgba(21, 32, 51, 0.06);
}

.filter-block {
  margin-bottom: 20rpx;
}

.filter-label {
  display: block;
  font-size: 28rpx;
  font-weight: 700;
  color: #152033;
  margin-bottom: 12rpx;
}

.filter-input {
  width: 100%;
  height: 72rpx;
  background: #f3f6fb;
  border: 1rpx solid #e4e9f0;
  border-radius: 14rpx;
  padding: 0 20rpx;
  font-size: 28rpx;
  color: #152033;
  margin-bottom: 12rpx;
}

.chip-scroll {
  width: 100%;
  white-space: nowrap;
}

.chip-row {
  display: inline-flex;
  gap: 12rpx;
  padding-bottom: 4rpx;
}

.chip-row.wrap {
  display: flex;
  flex-wrap: wrap;
  white-space: normal;
}

.fchip {
  display: inline-flex;
  align-items: center;
  padding: 12rpx 22rpx;
  border-radius: 999rpx;
  background: #f3f6fb;
  color: #4a5568;
  font-size: 26rpx;
  border: 1rpx solid #e4e9f0;
  flex-shrink: 0;
}

.fchip.on {
  background: #eef4ff;
  color: #0e4fc7;
  border-color: #b7cff8;
  font-weight: 700;
}

.filter-actions {
  display: flex;
  gap: 16rpx;
  margin-top: 8rpx;
}

.select-row {
  display: flex;
  gap: 12rpx;
}

.select-picker {
  flex: 1;
  min-width: 0;
}

.select-box {
  height: 72rpx;
  padding: 0 20rpx;
  border-radius: 14rpx;
  background: #f3f6fb;
  border: 1rpx solid #e4e9f0;
  color: #152033;
  font-size: 26rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  box-sizing: border-box;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.select-box.full {
  width: 100%;
}

.select-box.disabled {
  color: #9aa3b2;
  background: #f7f8fa;
}

.filter-act-btn {
  flex: 1;
  margin: 0 !important;
  height: 76rpx;
  min-height: 76rpx;
  padding: 0 !important;
  border-radius: 14rpx;
  font-size: 28rpx;
  font-weight: 600;
  line-height: 1 !important;
  display: flex !important;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
}

.filter-act-btn::after {
  border: none;
}

.btn-ghost.filter-act-btn {
  background: #f3f6fb;
  color: #4a5568;
  border: 1rpx solid #e4e9f0;
  box-shadow: none;
}

.filter-apply {
  flex: 1.2;
}

.filter-result-head {
  padding: 8rpx 4rpx 4rpx;
  margin-bottom: 4rpx;
}

.clear-link {
  color: #1b6ef3;
  font-size: 26rpx;
}

.filter-hint {
  display: block;
  color: #8a93a3;
  font-size: 22rpx;
  padding: 0 8rpx 10rpx;
}

.filter-result-panel .col-name {
  width: 28%;
}

.filter-result-panel .col-city {
  width: 30%;
}

.filter-result-panel .col-bureau {
  width: 24%;
  text-align: left;
  color: #4a5568;
  font-weight: 500;
}

.filter-result-panel .col-trains {
  width: 18%;
}

.col-trains {
  width: 18%;
  color: #1b6ef3;
  font-size: 34rpx;
  font-weight: 600;
  text-align: right;
  line-height: 1.35;
}

.table-head .col-trains {
  color: #6b7585;
  font-size: 28rpx;
  font-weight: 700;
}

.page-body {
  padding: 8rpx 28rpx 0;
  padding-bottom: calc(140rpx + env(safe-area-inset-bottom));
}

.section {
  margin-top: 36rpx;
}

.section-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 16rpx;
}

.section-title {
  font-size: 34rpx;
  color: #152033;
  font-weight: 700;
  display: block;
  margin-bottom: 18rpx;
}

.section-label {
  color: #1b6ef3;
  font-size: 26rpx;
  font-weight: 600;
  margin-bottom: 12rpx;
  display: block;
}

.hint {
  font-size: 24rpx;
  color: #8a93a3;
}

.panel {
  background: #fff;
  border: 1rpx solid #e8edf4;
  border-radius: 20rpx;
  padding: 8rpx 8rpx;
  box-shadow: 0 10rpx 28rpx rgba(21, 32, 51, 0.04);
}

.hot-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 16rpx;
}

.hot-item {
  width: calc((100% - 32rpx) / 3);
  text-align: center;
  background: #fff;
  border: 1rpx solid #e8edf4;
  border-radius: 16rpx;
  padding: 22rpx 8rpx;
  color: #243049;
  font-size: 28rpx;
  font-weight: 600;
  box-shadow: 0 8rpx 20rpx rgba(21, 32, 51, 0.04);
}

.hot-item:active {
  background: #eef4ff;
  border-color: #c9daf8;
  color: #0e4fc7;
}

.chip-wrap {
  display: flex;
  flex-wrap: wrap;
  padding: 8rpx 12rpx 4rpx;
}

.letter-group {
  margin-top: 20rpx;
}

.letter-bar {
  padding: 12rpx 8rpx;
  display: flex;
  justify-content: space-between;
  align-items: center;
  position: sticky;
  top: 0;
  z-index: 10;
  background: linear-gradient(180deg, rgba(238, 242, 246, 0.96), rgba(238, 242, 246, 0.88));
  backdrop-filter: blur(6px);
}

.letter-char {
  color: #0e4fc7;
  font-family: 'Sora', sans-serif;
  font-weight: 700;
  font-size: 48rpx;
}

.letter-count {
  color: #8a93a3;
  font-size: 32rpx;
}

.station-panel {
  overflow: hidden;
}

.table-head {
  display: flex;
  align-items: center;
  padding: 26rpx 12rpx 20rpx;
  background: #f5f8fd;
  border-bottom: 1rpx solid #e6ebf3;
}

.table-head text {
  color: #6b7585;
  font-size: 32rpx;
  font-weight: 700;
  line-height: 1.3;
}

.station-row {
  display: flex;
  align-items: center;
  padding: 32rpx 12rpx;
  border-bottom: 1rpx solid #eef1f6;
  min-height: 124rpx;
}

.station-row:last-child {
  border-bottom: none;
}

.station-row:active {
  background: #f5f8fd;
}

.col-name {
  width: 24%;
  color: #1a2438;
  font-size: 40rpx;
  font-weight: 700;
  padding-right: 8rpx;
  line-height: 1.35;
  word-break: break-all;
}

.col-city {
  width: 34%;
  color: #4a5568;
  font-size: 36rpx;
  padding-right: 6rpx;
  line-height: 1.35;
  word-break: break-all;
}

.col-grade {
  width: 18%;
  color: #4a5568;
  font-size: 36rpx;
  padding-right: 6rpx;
  line-height: 1.35;
  word-break: break-all;
}

.col-bureau {
  width: 24%;
  color: #1b6ef3;
  font-size: 36rpx;
  font-weight: 600;
  line-height: 1.35;
  word-break: break-all;
  text-align: right;
}

.more-row {
  text-align: center;
  color: #1b6ef3;
  padding: 32rpx;
  font-size: 36rpx;
  font-weight: 600;
  border-top: 1rpx solid #eef1f6;
}

.more-row:active {
  background: #f5f8fd;
}

.state-text {
  color: #8a93a3;
  padding: 28rpx 0;
  font-size: 28rpx;
}

.state-text.error {
  color: #e03b4a;
}

.index-rail {
  position: fixed;
  right: 0;
  top: 0;
  bottom: 0;
  width: 72rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-evenly;
  z-index: 50;
  padding: calc(12rpx + env(safe-area-inset-top)) 0 calc(12rpx + env(safe-area-inset-bottom));
  background: rgba(255, 255, 255, 0.96);
  border-left: 1rpx solid #e4e9f0;
  box-shadow: -4rpx 0 16rpx rgba(21, 32, 51, 0.04);
}

.index-item {
  font-size: 28rpx;
  color: #1b6ef3;
  padding: 0;
  line-height: 1.15;
  font-weight: 700;
  font-family: 'Sora', 'Noto Sans SC', sans-serif;
  width: 100%;
  text-align: center;
  flex-shrink: 1;
}

.index-item:active {
  color: #0e4fc7;
  background: #eef4ff;
}
</style>
