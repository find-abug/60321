const path = require('path')
const fs = require('fs')
const express = require('express')
const cors = require('cors')

// 加载 .env
const envPath = path.join(__dirname, '../.env')
if (fs.existsSync(envPath)) {
  require('dotenv').config({ path: envPath })
} else {
  require('dotenv').config({ path: path.join(__dirname, '../.env.example') })
}

const { config } = require('./config')
const { createProvider } = require('./providers')
const { createStationsRouter } = require('./routes/stations')
const { createTrainsRouter } = require('./routes/trains')
const { createHealthRouter } = require('./routes/health')
const logger = require('./utils/logger')

const app = express()
const provider = createProvider()

app.use(cors())
app.use(express.json())

app.use((req, res, next) => {
  const started = Date.now()
  res.on('finish', () => {
    logger.info('http', {
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      ms: Date.now() - started,
    })
  })
  next()
})

app.use('/api', createStationsRouter())
app.use('/api', createTrainsRouter(provider))
app.use('/api', createHealthRouter(provider))

app.get('/', (_req, res) => {
  res.json({
    name: '车站小屏 API',
    docs: ['/api/health', '/api/stations', '/api/station/{name}/trains', '/api/train/{code}'],
  })
})

app.listen(config.port, () => {
  logger.info('server_started', {
    port: config.port,
    provider: config.provider,
    cacheTtlSeconds: config.cacheTtlSeconds,
  })
  console.log(`车站小屏 API 已启动: http://localhost:${config.port}`)
})
