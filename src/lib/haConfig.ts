/**
 * Home Assistant 连接配置（网页版专用，原生 BLE App 不走这里）。
 *
 * 设计原则：仓库里不出现任何服务器地址或令牌。
 *  1. 用户可在页面「更多 → HA 连接设置」里填写并保存到本机 localStorage；
 *  2. 同源部署到 HA 时，自动复用 HA 前端自己的登录令牌，零配置可用；
 *  3. 也支持构建时通过 VITE_HA_URL / VITE_HA_TOKEN 注入（仅本地私有构建用）。
 */

export const HA_STORE = { url: 'jomoo_ha_url', token: 'jomoo_ha_token' }

/** 服务器根地址；返回 '' 表示与页面同源（部署在 HA 里就是这个情况）。 */
export function getHaUrl(): string {
  const saved = localStorage.getItem(HA_STORE.url)
  if (saved) return saved.replace(/\/+$/, '')
  return (import.meta.env.VITE_HA_URL as string | undefined)?.replace(/\/+$/, '') || ''
}

/** 访问令牌：用户填写的优先，其次尝试读取 HA 前端自身的令牌。 */
export function getHaToken(): string {
  const saved = localStorage.getItem(HA_STORE.token)
  if (saved) return saved.trim()
  // 同源部署时复用 HA 前端登录态，避免每个用户都要手动生成长期令牌
  try {
    const raw = localStorage.getItem('hassTokens')
    if (raw) {
      const parsed = JSON.parse(raw)
      const entry = parsed?.ha || parsed
      if (typeof entry?.access_token === 'string' && entry.access_token) return entry.access_token
    }
  } catch { /* 非 HA 环境没有这项，忽略 */ }
  return (import.meta.env.VITE_HA_TOKEN as string | undefined) || ''
}

export function saveHaConfig(url: string, token: string) {
  localStorage.setItem(HA_STORE.url, url.trim().replace(/\/+$/, ''))
  localStorage.setItem(HA_STORE.token, token.trim())
}

export function hasHaConfig(): boolean {
  return !!getHaToken()
}
