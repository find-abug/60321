<script setup>
import { onLaunch } from '@dcloudio/uni-app'

onLaunch(() => {})
</script>

<style lang="scss">
@import url('https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;600;700&family=Sora:wght@500;600;700&display=swap');

:root,
page {
  --bg: #eef2f6;
  --bg-accent: #dfeaff;
  --surface: #ffffff;
  --ink: #152033;
  --muted: #6b7385;
  --line: #e4e9f0;
  --brand: #1b6ef3;
  --brand-deep: #0e4fc7;
}

page {
  background:
    radial-gradient(1200rpx 600rpx at 12% -10%, rgba(27, 110, 243, 0.16), transparent 60%),
    radial-gradient(900rpx 500rpx at 100% 0%, rgba(14, 79, 199, 0.1), transparent 55%),
    linear-gradient(180deg, #eaf1fb 0%, var(--bg) 28%, #f4f6f9 100%);
  background-attachment: fixed;
  color: var(--ink);
  font-family: 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  font-size: 30rpx;
  line-height: 1.5;
  min-height: 100%;
}

view,
text,
input,
button {
  box-sizing: border-box;
}

.navbar {
  background: linear-gradient(135deg, #1b6ef3 0%, #0e4fc7 100%);
  color: #fff;
  padding: 28rpx 32rpx;
  padding-top: calc(28rpx + env(safe-area-inset-top));
  display: flex;
  align-items: center;
  justify-content: space-between;
  position: sticky;
  top: 0;
  z-index: 100;
  min-height: 100rpx;
  box-shadow: 0 8rpx 28rpx rgba(14, 79, 199, 0.22);
}

.navbar-title {
  font-family: 'Sora', 'Noto Sans SC', sans-serif;
  font-size: 40rpx;
  font-weight: 700;
  letter-spacing: 0.5rpx;
  line-height: 1.2;
}

.navbar-sub {
  font-size: 26rpx;
  opacity: 0.92;
  font-weight: 500;
}

.page-body {
  padding: 28rpx 28rpx 0;
  padding-bottom: calc(140rpx + env(safe-area-inset-bottom));
}

.footer {
  text-align: center;
  color: #8a93a3;
  font-size: 24rpx;
  padding: 48rpx 16rpx 56rpx;
  line-height: 1.7;
}

.st-on-time {
  color: #149a5a;
}
.st-checking {
  color: #149a5a;
}
.st-stopped {
  color: #e03b4a;
}
.st-delayed {
  color: #e03b4a;
}
.st-early {
  color: #149a5a;
}
.st-cancelled {
  color: #8a93a3;
}
.st-departed {
  color: #8a93a3;
}

.btn-primary {
  background: linear-gradient(135deg, #1b6ef3, #0e4fc7);
  color: #fff;
  border: none;
  border-radius: 16rpx;
  padding: 20rpx 32rpx;
  font-size: 30rpx;
  font-weight: 600;
  line-height: 1.35;
  box-shadow: 0 10rpx 24rpx rgba(27, 110, 243, 0.28);
}

.btn-primary:active {
  transform: scale(0.98);
  opacity: 0.92;
}

.btn-ghost {
  background: #fff;
  color: var(--brand);
  border: 1rpx solid rgba(27, 110, 243, 0.28);
  border-radius: 14rpx;
  padding: 12rpx 22rpx;
  font-size: 26rpx;
  font-weight: 600;
}

.chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 14rpx 26rpx;
  background: #fff;
  border: 1rpx solid var(--line);
  border-radius: 14rpx;
  color: #3a4558;
  font-size: 28rpx;
  font-weight: 500;
  margin: 0 14rpx 14rpx 0;
  line-height: 1.3;
  transition: background 0.2s ease, border-color 0.2s ease, color 0.2s ease;
}

.chip.active {
  border-color: transparent;
  color: #fff;
  background: linear-gradient(135deg, #1b6ef3, #0e4fc7);
  font-weight: 600;
  box-shadow: 0 8rpx 18rpx rgba(27, 110, 243, 0.25);
}

.chip:active {
  background: #eef4ff;
}
.chip.active:active {
  background: linear-gradient(135deg, #1b6ef3, #0e4fc7);
}

@keyframes rise-in {
  from {
    opacity: 0;
    transform: translateY(16rpx);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.anim-rise {
  animation: rise-in 0.45s ease both;
}
</style>
