/**
 * 简易滑动窗口限流（进程内）
 */
class RateLimiter {
  constructor(maxPerMinute) {
    this.maxPerMinute = maxPerMinute
    this.timestamps = []
  }

  async acquire() {
    const now = Date.now()
    this.timestamps = this.timestamps.filter((t) => now - t < 60_000)
    if (this.timestamps.length >= this.maxPerMinute) {
      const wait = 60_000 - (now - this.timestamps[0]) + 10
      await new Promise((r) => setTimeout(r, wait))
      return this.acquire()
    }
    this.timestamps.push(Date.now())
  }
}

module.exports = { RateLimiter }
