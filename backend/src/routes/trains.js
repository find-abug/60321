const express = require('express')
const { findStation } = require('../services/stationService')
const logger = require('../utils/logger')

function todayStr() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function createTrainsRouter(provider) {
  const router = express.Router()

  // GET /api/station/:stationName/trains
  router.get('/station/:stationName/trains', async (req, res) => {
    const stationName = decodeURIComponent(req.params.stationName || '').trim()
    const date = (req.query.date || todayStr()).trim()
    const direction = (req.query.direction || 'depart').trim() === 'arrive' ? 'arrive' : 'depart'
    const refresh = String(req.query.refresh || '0') === '1'

    if (!stationName) {
      return res.status(400).json({ ok: false, message: '缺少车站名' })
    }

    const resolved = findStation(stationName)
    if (!resolved.exact && resolved.suggestions.length === 0 && stationName.length > 0) {
      // 允许直接使用传入站名（mock 可生成），但给出提示
    }
    if (!resolved.exact && resolved.suggestions.length > 0 && !looksLikeStation(stationName)) {
      return res.status(404).json({
        ok: false,
        code: 'STATION_NOT_FOUND',
        message: '车站名无法识别',
        suggestions: resolved.suggestions,
      })
    }

    const station = resolved.exact?.name || stationName
    const started = Date.now()

    try {
      const payload = await provider.getStationDayBoard(station, date, direction, { refresh })
      logger.info('api_station_trains', {
        station,
        date,
        direction,
        refresh,
        total: payload.total,
        stale: payload.stale,
        ms: Date.now() - started,
      })

      if (!payload.data?.length) {
        return res.json({
          ...payload,
          emptyReason: 'NO_BOARD_DATA',
          message: '该站今日暂无大屏数据',
        })
      }

      res.json(payload)
    } catch (err) {
      logger.error('api_station_trains_error', { station, message: err.message })
      if (err.code === 'STATION_NOT_FOUND') {
        return res.status(404).json({
          ok: false,
          code: 'STATION_NOT_FOUND',
          message: '车站名无法识别',
          suggestions: findStation(stationName).suggestions,
        })
      }
      res.status(503).json({
        ok: false,
        code: 'UPSTREAM_UNAVAILABLE',
        message: '上游暂不可用',
        detail: err.message,
      })
    }
  })

  // GET /api/train/:trainCode
  router.get('/train/:trainCode', async (req, res) => {
    const trainCode = decodeURIComponent(req.params.trainCode || '').trim().toUpperCase()
    const date = (req.query.date || todayStr()).trim()
    const refresh = String(req.query.refresh || '0') === '1'
    const trainNo = String(req.query.trainNo || '').trim()

    if (!trainCode) {
      return res.status(400).json({ ok: false, message: '缺少车次' })
    }

    try {
      const detail = await provider.getTrainDetail(trainCode, date, { refresh, trainNo })
      res.json(detail)
    } catch (err) {
      logger.error('api_train_detail_error', { trainCode, message: err.message })
      res.status(503).json({
        ok: false,
        code: 'UPSTREAM_UNAVAILABLE',
        message: '上游暂不可用',
        detail: err.message,
      })
    }
  })

  return router
}

function looksLikeStation(name) {
  return /^[\u4e00-\u9fa5]{2,10}$/.test(name)
}

module.exports = { createTrainsRouter }
