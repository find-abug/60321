/**
 * 指数退避重试
 */
async function withRetry(fn, { retries = 3, baseDelayMs = 300, label = 'op' } = {}) {
  let lastError
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn(attempt)
    } catch (err) {
      lastError = err
      if (attempt === retries) break
      const delay = baseDelayMs * Math.pow(2, attempt)
      await new Promise((r) => setTimeout(r, delay))
    }
  }
  const e = lastError || new Error(`${label} failed`)
  e.retryExhausted = true
  throw e
}

module.exports = { withRetry }
