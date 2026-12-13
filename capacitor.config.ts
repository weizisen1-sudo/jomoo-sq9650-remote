import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.jomoo.sq9650.remote',
  appName: 'SQ9650',
  webDir: 'dist',
  bundledWebRuntime: false,
  android: {
    // 允许 WebView 混合内容（页面本身是本地 assets，无跨域需求）
    allowMixedContent: false,
  },
  plugins: {
    JomooBle: {
      // 权限请求时的说明文案由系统处理
    },
  },
}

export default config
