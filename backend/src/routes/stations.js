const express = require('express')
const { getGroupedStations, findStation } = require('../services/stationService')

function createStationsRouter() {
  const router = express.Router()

  router.get('/stations', (_req, res) => {
    const data = getGroupedStations()
    res.json(data)
  })

  router.get('/stations/search', (req, res) => {
    const q = req.query.q || req.query.name || ''
    const result = findStation(q)
    if (result.exact) {
      return res.json({ ok: true, station: result.exact })
    }
    return res.status(404).json({
      ok: false,
      code: 'STATION_NOT_FOUND',
      message: '车站名无法识别',
      suggestions: result.suggestions,
    })
  })

  return router
}

module.exports = { createStationsRouter, findStation }
