import { useCallback, useEffect, useRef, useState } from 'react'
import { GlassButton, GlassTabs } from '@/components/liquid-glass'
import { Switch } from '@/components/liquid-glass/controls/Switch'
import { cn } from '@/lib/cn'
import { ble, isNativeApp, openExternal, type DeviceInfo } from '@/lib/bleTransport'
import { getHaUrl, getHaToken, saveHaConfig, HA_STORE } from '@/lib/haConfig'
import {
  COMMANDS, ACTION_COMMAND, buildFrame, toHex, fromHex, parseState, stateToUi,
  switchCommand, SEAT_TEMP_VALUE, CHAR_UUID,
} from '@/lib/jomooBle'

/* ============ HA CONFIG ============
 * 地址与令牌不再硬编码，改为运行时从本机设置读取（见 lib/haConfig.ts）。
 * 同源部署到 HA 时会自动复用 HA 前端登录令牌，无需填 token。
 */
const apiBase = () => getHaUrl()
const authHeaders = (): Record<string, string> => {
  const token = getHaToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

const IDS: Record<string, string> = {
  work: 'sensor.ke_ting_jiu_mu_ma_tong_gong_zuo_zhuang_tai',
  bt: 'binary_sensor.ke_ting_jiu_mu_ma_tong_lan_ya_lian_jie',
  seat: 'binary_sensor.ke_ting_jiu_mu_ma_tong_zhao_zuo',
  lid: 'binary_sensor.ke_ting_jiu_mu_ma_tong_gai_ban',
  ring: 'binary_sensor.ke_ting_jiu_mu_ma_tong_zuo_quan',
  flush: 'binary_sensor.ke_ting_jiu_mu_ma_tong_chong_shui',
  fault: 'binary_sensor.ke_ting_jiu_mu_ma_tong_gu_zhang',
  temp: 'select.ke_ting_jiu_mu_ma_tong_zuo_wen',
  sw01: 'switch.ke_ting_jiu_mu_ma_tong_sw01_zi_dong_chong_shua',
  sw02: 'switch.ke_ting_jiu_mu_ma_tong_sw02_guan_gai_chong_ce',
  sw03: 'switch.ke_ting_jiu_mu_ma_tong_sw03_jiao_gan_kong_zhi',
  sw04: 'switch.ke_ting_jiu_mu_ma_tong_sw04_ye_deng',
  sw05: 'switch.ke_ting_jiu_mu_ma_tong_sw05_zhi_neng_ye_deng',
  sw06: 'switch.ke_ting_jiu_mu_ma_tong_sw06_yu_run_shi',
  sw07: 'switch.ke_ting_jiu_mu_ma_tong_sw07_luo_zuo_fa_pao',
}
const BUTTONS: Record<string, string> = {
  connect: 'button.ke_ting_jiu_mu_ma_tong_bt01_lian_jie',
  small: 'button.ke_ting_jiu_mu_ma_tong_bt03_xiao_chong',
  big: 'button.ke_ting_jiu_mu_ma_tong_bt04_da_chong',
  lidOpen: 'button.ke_ting_jiu_mu_ma_tong_bt05_fan_gai_kai',
  lidClose: 'button.ke_ting_jiu_mu_ma_tong_bt06_fan_gai_guan',
  ringOpen: 'button.ke_ting_jiu_mu_ma_tong_bt07_fan_quan_kai',
  ringClose: 'button.ke_ting_jiu_mu_ma_tong_bt08_fan_quan_guan',
  bubble: 'button.ke_ting_jiu_mu_ma_tong_bt09_mo_li_pao',
  standby: 'button.ke_ting_jiu_mu_ma_tong_bt10_dai_ji',
  disconnect: 'button.ke_ting_jiu_mu_ma_tong_bt02_duan_kai_lian_jie',
}
const DEMO: Record<string, string> = {
  work: '工作中', bt: 'off', seat: 'off', lid: 'on', ring: 'off', flush: 'off', fault: 'off', temp: '常温',
  sw01: 'on', sw02: 'on', sw03: 'on', sw04: 'on', sw05: 'off', sw06: 'on', sw07: 'off',
}
type States = Record<string, string>

const BACKGROUNDS = [
  { id: 'prism', label: '流彩', swatch: 'conic-gradient(from 0deg,#a9c0ff,#ffb6de,#9fe8ff,#c9b0ff,#a9c0ff)' },
  { id: 'pearl', label: '珍珠', swatch: 'linear-gradient(135deg,#f4f5f9,#e8ebf5)' },
  { id: 'aurora', label: '极光', swatch: 'linear-gradient(135deg,#c9d4ff,#ffd0e6,#bfe9ff)' },
  { id: 'sunset', label: '日落', swatch: 'linear-gradient(135deg,#ffd3ac,#ffb3c6)' },
  { id: 'ocean', label: '海洋', swatch: 'linear-gradient(135deg,#a9dfff,#bcd0ff)' },
  { id: 'forest', label: '森林', swatch: 'linear-gradient(135deg,#bfe6c9,#dcecae)' },
  { id: 'night', label: '夜色', swatch: 'linear-gradient(135deg,#263252,#5b3a72)' },
] as const
type BgId = typeof BACKGROUNDS[number]['id']

/* ============ HELPERS ============ */

/* ============ ICONS ============ */
type IconProps = { className?: string }
const S = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>{children}</svg>
)
const IconBluetooth = (p: IconProps) => <S {...p}><path d="m7 7 10 10-5 5V2l5 5L7 17"/></S>
const IconDrop = (p: IconProps) => <S {...p}><path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11Z"/></S>
const IconLid = (p: IconProps) => <S {...p}><path d="M4 14h16a8 8 0 0 0-16 0Z"/><path d="M4 14v3a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-3"/></S>
const IconFoot = (p: IconProps) => <S {...p}><path d="M8 13V5a2 2 0 0 1 4 0v6M12 11V4a2 2 0 0 1 4 0v8M16 12V7a2 2 0 0 1 4 0v9a6 6 0 0 1-6 6h-2a6 6 0 0 1-6-6v-3a2 2 0 0 1 4 0"/></S>
const IconBulb = (p: IconProps) => <S {...p}><path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2Z"/></S>
const IconRefresh = (p: IconProps) => <S {...p}><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></S>
const IconChevron = (p: IconProps) => <S {...p}><path d="m9 18 6-6-6-6"/></S>
const IconPower = (p: IconProps) => <S {...p}><path d="M12 3v9"/><path d="M6.3 6.3a9 9 0 1 0 11.4 0"/></S>
const IconBubble = (p: IconProps) => <S {...p}><circle cx="12" cy="12" r="3"/><circle cx="6" cy="8" r="2"/><circle cx="18" cy="7" r="2.5"/><circle cx="17" cy="17" r="2"/></S>
const IconUnplug = (p: IconProps) => <S {...p}><path d="M7 7l10 10M17 7 7 17"/></S>
const IconHeart = (p: IconProps) => <S {...p}><path d="M12 21s-8-4.6-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 3.5C20 16.4 12 21 12 21Z"/></S>
const IconThermometer = (p: IconProps) => <S {...p}><path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0Z"/><path d="M12 9v6"/></S>

/* ============ APP ============ */
export default function App() {
  const [states, setStates] = useState<States>(DEMO)
  const [live, setLive] = useState(false)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [bg, setBg] = useState<BgId>(() => {
    try { return (localStorage.getItem('jomoo_bg_v2') as BgId) || 'prism' } catch { return 'prism' }
  })
  const [speed, setSpeed] = useState<'off'|'calm'|'normal'|'fast'>(() => {
    try { return (localStorage.getItem('jomoo_speed') as 'off'|'calm'|'normal'|'fast') || 'fast' } catch { return 'fast' }
  })
  // 液态玻璃(true=WebGL折射) / 毛玻璃(false=CSS backdrop-filter)。旧设备可关闭省电。
  const [liquidGlass, setLiquidGlass] = useState<boolean>(() => {
    try { return localStorage.getItem('jomoo_liquid_glass') !== 'off' } catch { return true }
  })
  const [more, setMore] = useState(false)
  const [toast, setToast] = useState('')
  // HA 连接设置（仅网页版用；App 内 hides）
  const [haUrl, setHaUrl] = useState(() => getHaUrl())
  const [haToken, setHaToken] = useState(() => localStorage.getItem(HA_STORE.token) || '')

  /* ---- BLE 直连（原生 App）状态 ---- */
  const NATIVE = isNativeApp()
  const [bleConnected, setBleConnected] = useState(false)
  const [bleDevices, setBleDevices] = useState<DeviceInfo[]>([])
  const [scanning, setScanning] = useState(false)
  const [showDevices, setShowDevices] = useState(false)
  const bleReady = useRef(false)
  // 自动重连：记录上次成功连接的地址，并用 ref 避免监听器闭包读到过期连接状态
  const lastAddr = useRef<string | null>(null)
  const bleConnectedRef = useRef(false)
  const autoConnecting = useRef(false)

  const toastTimer = useRef<number | undefined>(undefined)
  // keys currently being verified after an optimistic update; load() must not overwrite them
  const pending = useRef<Record<string, string>>({})
  const verifyTimers = useRef<number[]>([])

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 2400)
  }, [])

  /* ================= BLE 直连（原生 App） ================= */
  // 收到马桶 0x30 状态上报 -> 解析 -> 更新界面状态（复用同一套 states，界面无需改动）
  const handleNotification = useCallback((d: { hex: string }) => {
    const s = parseState(fromHex(d.hex))
    if (!s) return
    setStates(prev => {
      const ui = stateToUi(s)
      // 落座发泡不在状态帧里，保留当前乐观值
      delete ui.sw07
      return { ...prev, ...ui }
    })
    setLive(true)
  }, [])

  useEffect(() => {
    if (!NATIVE) return
    let disposed = false
    const subs: Array<{ remove: () => void }> = []
    // 上次成功连接的设备地址（App 重启后自动重连）
    let savedAddr: string | null = null
    try { savedAddr = localStorage.getItem('jomoo_last_device') } catch { /* ignore */ }
    if (savedAddr) lastAddr.current = savedAddr

    const setup = async () => {
      try {
        const p = ble.plugin
        subs.push(await p.addListener('notification', handleNotification))
        subs.push(await p.addListener('connectionState', (d: any) => {
          const ok = !!d.connected
          bleConnectedRef.current = ok
          setBleConnected(ok)
          setStates(prev => ({ ...prev, bt: ok ? 'on' : 'off' }))
          if (ok) {
            // 连接成功后记住地址，供下次打开 App 自动重连
            const addr = lastAddr.current
            if (addr) { try { localStorage.setItem('jomoo_last_device', addr) } catch { /* ignore */ } }
            showToast('✓ 已连接马桶')
          } else if (d.error) {
            showToast('连接失败：' + d.error)
          }
        }))
        subs.push(await p.addListener('deviceFound', (d: DeviceInfo) => {
          setBleDevices(prev => prev.some(x => x.address === d.address) ? prev : [...prev, d])
          // 静默自动重连：扫到上次设备时自动连接一次
          if (disposed) return
          if (autoConnecting.current && savedAddr && d.address === savedAddr && !bleConnectedRef.current) {
            autoConnecting.current = false
            savedAddr = null
            lastAddr.current = d.address
            p.connect({ address: d.address }).catch(() => {})
            showToast('正在自动重连上次的马桶…')
          }
        }))
        subs.push(await p.addListener('scanError', (d: any) => showToast(d.error || '扫描失败')))
        bleReady.current = true
        // 已有权限则跳过请求（插件内部会判断）
        try { await p.requestPermissions() } catch { /* 用户可稍后在连接时再授权 */ }
        // 有历史设备：启动一次静默扫描，扫到即自动连接
        if (savedAddr && !bleConnectedRef.current) {
          autoConnecting.current = true
          try { await p.scan() } catch { autoConnecting.current = false }
        }
      } catch (e) {
        console.warn('BLE init failed', e)
      }
    }
    setup()
    return () => { disposed = true; subs.forEach(s => { try { s.remove() } catch {} }) }
  }, [NATIVE, handleNotification, showToast])

  /** BLE 下发一帧：同时接受语义动作键(small/lidOpen…)与协议命令键(foot_on…)。 */
  const bleWrite = useCallback(async (cmdKey: string) => {
    // 优先按协议命令键取；取不到再按语义动作键翻译（修复小冲/大冲/翻盖/翻圈「未知命令」）
    const resolved = COMMANDS[cmdKey] ? cmdKey : ACTION_COMMAND[cmdKey]
    const hex = resolved ? COMMANDS[resolved] : undefined
    if (!hex) throw new Error('未知命令：' + cmdKey)
    const r = await ble.plugin.write({ hex })
    if (!(r as any).sent) throw new Error('蓝牙写入失败')
  }, [])

  /** 扫描附近马桶 */
  const scanDevices = useCallback(async () => {
    if (!NATIVE) { showToast('请在 App 内使用蓝牙直连'); return }
    setShowDevices(true)
    setBleDevices([])
    setScanning(true)
    try {
      await ble.plugin.requestPermissions()
      await ble.plugin.scan()
      showToast('正在扫描附近的马桶…')
      window.setTimeout(() => setScanning(false), 8000)
    } catch (e) {
      setScanning(false)
      showToast('扫描失败：' + (e instanceof Error ? e.message : String(e)))
    }
  }, [NATIVE, showToast])

  /** 连接指定马桶 */
  const connectDevice = useCallback(async (address: string) => {
    try {
      setBusy(true)
      // 记录本次目标地址；连接成功后 connectionState 监听器会写入 localStorage
      lastAddr.current = address
      autoConnecting.current = false
      await ble.plugin.connect({ address })
      setShowDevices(false)
      showToast('正在连接马桶…')
    } catch (e) {
      showToast('连接失败：' + (e instanceof Error ? e.message : String(e)))
    } finally {
      setBusy(false)
    }
  }, [showToast])

  const load = useCallback(async () => {
    // 原生 App 走 BLE：连接后主动查询一次状态；未连接则保持界面
    if (NATIVE) {
      try {
        const c = await ble.plugin.isConnected()
        if (c.connected) await ble.plugin.write({ hex: COMMANDS.query_state })
      } catch { /* ignore */ }
      return
    }
    setLoading(true)
    try {
      const entries = await Promise.all(Object.entries(IDS).map(async ([k, id]) => {
        const r = await fetch(`${apiBase()}/api/states/${id}`, { headers: authHeaders() })
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return [k, (await r.json()).state as string]
      }))
      setStates(prev => {
        const next = Object.fromEntries(entries) as Record<string, string>
        // keep optimistic values for keys still awaiting verification
        for (const k of Object.keys(pending.current)) {
          if (pending.current[k] !== undefined) next[k] = prev[k]
        }
        return next
      })
      setLive(true)
    } catch {
      setLive(false)
      // keep optimistic values even on failure so a pending action isn't visually reset
      setStates(prev => {
        const merged = { ...DEMO }
        for (const k of Object.keys(pending.current)) merged[k] = prev[k]
        return merged
      })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
    const t = window.setInterval(load, 15000)
    return () => window.clearInterval(t)
  }, [load])

  useEffect(() => {
    document.documentElement.setAttribute('data-bg', bg)
    try { localStorage.setItem('jomoo_bg_v2', bg) } catch { /* ignore */ }
  }, [bg])

  useEffect(() => {
    document.documentElement.setAttribute('data-speed', speed)
    // off 档：停流彩动画 + 通知玻璃引擎停止常开采样
    document.documentElement.setAttribute('data-motion', speed === 'off' ? 'off' : 'on')
    try { localStorage.setItem('jomoo_speed', speed) } catch { /* ignore */ }
  }, [speed])

  useEffect(() => {
    document.documentElement.setAttribute('data-glass-mode', liquidGlass ? 'liquid' : 'frost')
    try { localStorage.setItem('jomoo_liquid_glass', liquidGlass ? 'on' : 'off') } catch { /* ignore */ }
  }, [liquidGlass])

  async function callService(domain: string, service: string, entity_id: string, extra?: Record<string, unknown>) {
    const res = await fetch(`${apiBase()}/api/services/${domain}/${service}`, {
      method: 'POST',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ entity_id, ...extra }),
    })
    if (!res.ok) {
      let msg = `HTTP ${res.status}`
      try { const j = await res.json(); if (j.message) msg = j.message } catch { /* ignore */ }
      throw new Error(msg)
    }
  }

  const failMsg = (e: unknown) => {
    // 原生 App（蓝牙直连）下必须显示真实错误，不能被"部署到 HA"的预览文案覆盖
    if (NATIVE) {
      const m = e instanceof Error ? e.message : '未知错误'
      return '操作失败：' + (m.length > 68 ? m.slice(0, 68) + '…' : m)
    }
    if (!getHaToken()) return '未配置 HA：请在「更多 → HA 连接设置」填写地址与令牌'
    const m = e instanceof Error ? e.message : '未知错误'
    return '操作失败：' + (m.length > 68 ? m.slice(0, 68) + '…' : m)
  }

  const VERIFY_MS = 2600   // wait for the device (BLE toilet is slow) before checking state
  const RETRY_MS = 1400    // if not yet updated, re-check once more

  /** Read a single entity's state from HA. */
  const readState = useCallback(async (id: string): Promise<string> => {
    const r = await fetch(`${apiBase()}/api/states/${id}`, { headers: authHeaders() })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return (await r.json()).state as string
  }, [])

  /**
   * Optimistic update → verify against the entity. The UI slides to the target immediately;
   * we only slide back if the entity did NOT follow. This avoids the jarring "slide, snap back,
   * then settle" caused by an unconditional reload 900ms after the click.
   */
  const verifyState = useCallback((key: string, id: string, target: string, before: string, okMsg: string) => {
    const check = async (attempt: number) => {
      try {
        const actual = await readState(id)
        if (actual === target) {
          delete pending.current[key]          // confirmed: let normal loads through
          setStates(s => ({ ...s, [key]: target }))
          showToast(okMsg)
          return
        }
      } catch { /* treat as not-yet-updated; retry once */ }
      if (attempt === 0) {
        const t = window.setTimeout(() => check(1), RETRY_MS)
        verifyTimers.current.push(t)
      } else {
        delete pending.current[key]
        setStates(s => ({ ...s, [key]: before }))   // entity didn't follow → slide back
        showToast('✗ 操作失败：设备未响应，已还原')
      }
    }
    const t = window.setTimeout(() => check(0), VERIFY_MS)
    verifyTimers.current.push(t)
  }, [readState, showToast])

  // clear any pending verify timers on unmount
  useEffect(() => () => { verifyTimers.current.forEach(t => window.clearTimeout(t)) }, [])

  const pressButton = useCallback(async (key: string, label: string) => {
    if (busy) return
    setBusy(true)
    try {
      if (NATIVE) {
        // 连接按钮：触发扫描
        if (key === 'connect') { setBusy(false); await scanDevices(); return }
        // 断开按钮：断开 BLE 链路
        if (key === 'disconnect') {
          await ble.plugin.disconnect()
          setBleConnected(false)
          setStates(s => ({ ...s, bt: 'off' }))
          showToast('✓ 已断开蓝牙连接')
          return
        }
        if (!bleConnected) { showToast('请先扫描并连接马桶'); return }
        await bleWrite(key)
        setStates(s => ({ ...s, bt: 'on' }))
        showToast(`✓ 已下发：${label}`)
      } else {
        await callService('button', 'press', BUTTONS[key])
        showToast(`✓ 已下发：${label}`)
      }
    } catch (e) {
      showToast(failMsg(e))
    } finally {
      setBusy(false)
    }
  }, [busy, showToast, NATIVE, bleConnected, bleWrite, scanDevices])

  const toggleSwitch = useCallback(async (key: string, next: boolean, label: string) => {
    if (busy) return
    const target = next ? 'on' : 'off'
    setBusy(true)
    setStates(s => {
      pending.current[key] = s[key]   // remember value before the optimistic change
      return { ...s, [key]: target }
    })
    showToast('正在下发…')
    try {
      if (NATIVE) {
        if (!bleConnected) throw new Error('请先连接马桶')
        const cmd = switchCommand(key, next)
        await bleWrite(cmd)
        // BLE 靠 0x30 状态上报回写；落座发泡无上报，保留乐观值即可
        delete pending.current[key]
        showToast(`✓ 已${next ? '开启' : '关闭'}：${label}`)
        // 请求一次状态确认（状态帧若不含该位则维持乐观值）
        window.setTimeout(async () => {
          try { await ble.plugin.write({ hex: COMMANDS.query_state }) } catch {}
        }, 400)
      } else {
        await callService('switch', next ? 'turn_on' : 'turn_off', IDS[key])
        const before = pending.current[key] ?? (next ? 'off' : 'on')
        verifyState(key, IDS[key], target, before, `✓ 已${next ? '开启' : '关闭'}：${label}`)
      }
    } catch (e) {
      delete pending.current[key]
      setStates(s => ({ ...s, [key]: target === 'on' ? 'off' : 'on' }))   // immediate rollback
      showToast(failMsg(e))
    } finally {
      setBusy(false)
    }
  }, [busy, showToast, verifyState, NATIVE, bleConnected, bleWrite])

  const setTemp = useCallback(async (value: string) => {
    if (busy) return
    setBusy(true)
    const old = states.temp
    pending.current.temp = old
    setStates(s => ({ ...s, temp: value }))
    showToast('正在下发…')
    try {
      if (NATIVE) {
        if (!bleConnected) throw new Error('请先连接马桶')
        const hv = SEAT_TEMP_VALUE[value]
        if (hv === undefined) throw new Error('未知座温档位')
        await bleWrite('seat_' + (hv === 0 ? 'ambient' : hv === 3 ? 'mid' : 'high'))
        delete pending.current.temp
        showToast(`✓ 座温已设为：${value}`)
        window.setTimeout(async () => {
          try { await ble.plugin.write({ hex: COMMANDS.query_state }) } catch {}
        }, 400)
      } else {
        await callService('select', 'select_option', IDS.temp, { option: value })
        verifyState('temp', IDS.temp, value, old, `✓ 座温已设为：${value}`)
      }
    } catch (e) {
      delete pending.current.temp
      setStates(s => ({ ...s, temp: old }))
      showToast(failMsg(e))
    } finally {
      setBusy(false)
    }
  }, [busy, showToast, verifyState, states.temp, NATIVE, bleConnected, bleWrite])

  // 原生 App：绿点严格跟随真实 GATT 连接状态，不再用演示默认值
  const btOn = NATIVE ? bleConnected : states.bt === 'on'
  const tempOptions = [
    { value: '常温', label: '常温' },
    { value: '中温', label: '中温' },
    { value: '高温', label: '高温' },
  ]
  const lidButtons = [
    ['lidOpen', '翻盖开', <S key="a"><path d="M12 19V5M6 11l6-6 6 6"/></S>],
    ['lidClose', '翻盖关', <S key="b"><path d="M12 5v14M6 13l6 6 6-6"/></S>],
    ['ringOpen', '翻圈开', <S key="c"><ellipse cx="12" cy="14" rx="8" ry="4"/><path d="M12 10V3M8 6l4-3 4 3"/></S>],
    ['ringClose', '翻圈关', <S key="d"><ellipse cx="12" cy="14" rx="8" ry="4"/><path d="M12 3v7M8 7l4 3 4-3"/></S>],
  ] as const

  return (
    <>
      <div className="bg-field" aria-hidden="true"><span/><span/><span/><span/></div>
      <div className="app">

        {/* HEADER */}
        <header className="hdr">
          <div className="hdr-logo"><IconBluetooth className="size-5"/></div>
          <div className="hdr-titles">
            <h1>九牧 SQ9650</h1>
            <p>客厅 · 智能马桶</p>
          </div>
          <div className="hdr-right">
            <button className="icon-btn" onClick={load} aria-label="刷新状态"><IconRefresh className={cn('size-4', loading && 'spin')}/></button>
            <span className={cn('live-chip', live && 'live')}>
              <i/>{NATIVE ? (btOn ? '已连接' : '未连接') : (live ? '实时' : '演示')}
            </span>
          </div>
        </header>

        {/* CONTROLS — inset grouped list */}
        <div className="section-label">控制</div>
        <section className="panel">
          {/* connect row */}
          <div className="row">
            <div className="row-icon"><IconBluetooth className="size-[18px]"/></div>
            <div className="row-body">
              <div className="row-title">蓝牙连接</div>
              <div className="row-sub">{btOn ? '已连接' : '未连接'}</div>
            </div>
            <span className={cn('state-dot', btOn ? 'ok' : 'off')}/>
            <GlassButton tint={0.12} size="md" className="gbtn connect-btn" onClick={() => pressButton('connect', '连接')}>连接</GlassButton>
          </div>

          <div className="sep"/>

          {/* flush */}
          <div className="pad-row">
            <div className="row-title mb-2.5">冲水</div>
            <div className="grid grid-cols-2 gap-2.5">
              <GlassButton tint={0.12} size="lg" className="gbtn action-btn" icon={<IconDrop className="size-6"/>} onClick={() => pressButton('small', '小冲')}>小冲</GlassButton>
              <GlassButton tint={0.12} size="lg" className="gbtn action-btn" icon={<IconDrop className="size-6"/>} onClick={() => pressButton('big', '大冲')}>大冲</GlassButton>
            </div>
          </div>

          <div className="sep"/>

          {/* seat temp */}
          <div className="pad-row temp-block">
            <div className="flex items-center justify-between mb-3">
              <div className="row-title flex items-center gap-2"><IconThermometer className="size-[18px]"/>座圈温度</div>
              <span className="row-sub">{states.temp}</span>
            </div>
            <GlassTabs aria-label="座圈温度" size="lg" className="temp-tabs !w-full" value={states.temp || null}
              onValueChange={setTemp} options={tempOptions} highlightClassName="!bg-white/35 dark:!bg-white/15" />
          </div>
        </section>

        {/* LID / RING */}
        <div className="section-label">盖板与座圈</div>
        <section className="panel pad-row">
          <div className="grid grid-cols-4 gap-2">
            {lidButtons.map(([key, label, icon]) => (
              <GlassButton tint={0.12} key={key} size="sm" className="gbtn lid-btn" icon={<span className="[&_svg]:size-5">{icon}</span>}
                onClick={() => pressButton(key, label)}>{label}</GlassButton>
            ))}
          </div>
        </section>

        {/* PREFERENCES */}
        <div className="section-label">偏好</div>
        <section className="panel">
          <div className="row pref-row">
            <div className="row-icon"><IconFoot className="size-[18px]"/></div>
            <div className="row-body">
              <Switch size="sm" label="脚感控制" labelSide="left" description="脚感感应开关"
                checked={states.sw03 === 'on'} onChange={v => toggleSwitch('sw03', v, '脚感控制')} color="#34C759" />
            </div>
          </div>
          <div className="sep"/>
          <div className="row pref-row">
            <div className="row-icon"><IconBulb className="size-[18px]"/></div>
            <div className="row-body">
              <Switch size="sm" label="夜灯" labelSide="left" description="夜间照明"
                checked={states.sw04 === 'on'} onChange={v => toggleSwitch('sw04', v, '夜灯')} color="#34C759" />
            </div>
          </div>
        </section>

        {/* MORE */}
        <section className="panel more-panel">
          <button className="more-head" onClick={() => setMore(!more)}>
            <span className="more-badge">更多</span>
            <span className="more-title">其他功能与状态</span>
            <IconChevron className={cn('size-4 more-chev', more && 'open')}/>
          </button>
          {more && (
            <div className="more-body">
              <div className="group-cap">其他开关</div>
              <div className="switch-list">
                {([['sw01','自动冲刷'],['sw02','关盖冲厕'],['sw05','智能夜灯'],['sw06','预润湿'],['sw07','落座发泡']] as const).map(([k, label]) => (
                  <div key={k} className="py-1">
                    <Switch size="sm" label={label} labelSide="left" checked={states[k] === 'on'}
                      onChange={v => toggleSwitch(k, v, label)} color="#34C759" />
                  </div>
                ))}
              </div>

              <div className="group-cap mt-3">其他操作</div>
              <div className="grid grid-cols-2 gap-2">
                <GlassButton tint={0.12} size="sm" className="gbtn mini-btn" icon={<IconBubble className="size-4"/>} onClick={() => pressButton('bubble', '魔力泡')}>魔力泡</GlassButton>
                <GlassButton tint={0.12} size="sm" className="gbtn mini-btn" icon={<IconPower className="size-4"/>} onClick={() => pressButton('standby', '待机')}>待机</GlassButton>
                <GlassButton tint={0.12} size="sm" className="gbtn mini-btn" icon={<IconUnplug className="size-4"/>} onClick={() => pressButton('disconnect', '断开连接')}>断开连接</GlassButton>
                <GlassButton tint={0.12} size="sm" className="gbtn mini-btn" icon={<IconRefresh className="size-4"/>} onClick={load}>刷新状态</GlassButton>
              </div>

              <div className="group-cap mt-3">传感器</div>
              <div className="sensor-grid">
                {([['seat','着座',states.seat==='on'?'有人':'无人'],['lid','盖板',states.lid==='on'?'打开':'关闭'],
                  ['ring','座圈',states.ring==='on'?'打开':'关闭'],['flush','冲水',states.flush==='on'?'冲水中':'待机'],
                  ['fault','故障',states.fault==='on'?'异常':'正常']] as const).map(([k, l, v]) => (
                  <div key={k} className="sensor-cell">
                    <div className="sensor-label">{l}</div>
                    <div className={cn('sensor-value', k==='fault' && states.fault==='on' && 'bad')}>{v}</div>
                  </div>
                ))}
              </div>

              <div className="group-cap mt-3">背景外观</div>
              <div className="bg-picker">
                {BACKGROUNDS.map(b => (
                  <button key={b.id} className={cn('bg-opt', bg === b.id && 'sel')} onClick={() => setBg(b.id)} title={b.label}>
                    <span className="bg-swatch" style={{ background: b.swatch }}/>
                    <span>{b.label}</span>
                  </button>
                ))}
              </div>
              <div className="row-line">
                <span className="row-title">流动速度</span>
                <div className="speed-seg">
                  {([['off','关闭'],['calm','舒缓'],['normal','标准'],['fast','疾速']] as const).map(([id, label]) => (
                    <button key={id} className={cn('speed-opt', speed === id && 'sel')} onClick={() => setSpeed(id)}>{label}</button>
                  ))}
                </div>
              </div>
              <div className="row-line">
                <span className="row-title">液态玻璃</span>
                <div className="speed-seg">
                  <button className={cn('speed-opt', liquidGlass && 'sel')} onClick={() => setLiquidGlass(true)}>开启</button>
                  <button className={cn('speed-opt', !liquidGlass && 'sel')} onClick={() => setLiquidGlass(false)}>毛玻璃</button>
                </div>
              </div>
              <div className="ble-tip">关闭流动或切换毛玻璃可显著降低耗电，适合旧设备。</div>

              {/* HA 连接设置：仅网页版显示。令牌只存在你自己浏览器里，不会随项目分发 */}
              {!NATIVE && (
                <>
                  <div className="group-cap mt-3">HA 连接设置</div>
                  <div className="ha-config">
                    <input value={haUrl} onChange={e => setHaUrl(e.target.value)}
                      placeholder="留空=同源部署(http://<你的HA>:8123)" autoComplete="off" spellCheck={false}/>
                    <input value={haToken} onChange={e => setHaToken(e.target.value)}
                      placeholder="长期访问令牌（同源可留空）" type="password" autoComplete="off" spellCheck={false}/>
                    <button onClick={() => {
                      saveHaConfig(haUrl, haToken)
                      showToast('✓ HA 连接设置已保存到本机')
                      load()
                    }}>保存并连接</button>
                    <div className="ble-tip">同源部署到 HA 时可留空，会自动用 HA 登录态。令牌只保存在这台设备的浏览器，不会上传。</div>
                  </div>
                </>
              )}

              {/* 支持作者：一次性赞助，纯自愿，不影响任何功能 */}
              <div className="group-cap mt-3">支持作者</div>
              <button className="sponsor-card" onClick={() => {
                showToast('感谢支持 ❤️ 正在打开爱发电…')
                void openExternal('https://afdian.com/a/vanvansa')
              }}>
                <span className="sponsor-icon"><IconHeart className="size-5"/></span>
                <span className="sponsor-body">
                  <span className="sponsor-title">请我喝杯咖啡</span>
                  <span className="sponsor-sub">觉得好用？¥9.9 一次性赞助，纯随缘</span>
                </span>
                <IconChevron className="size-4"/>
              </button>
              <div className="ble-tip">完全自愿，不解锁任何功能。开源不易，你的支持是我适配更多马桶型号的动力。</div>
            </div>
          )}
        </section>

        <footer className="foot">
          {NATIVE
            ? <>九牧 SQ9650 · 蓝牙直连 · 无需 Home Assistant<br/>{bleConnected ? '已连接马桶' : '点顶部「连接」扫描附近的马桶'}</>
            : <>九牧 SQ9650 · 液态玻璃 · 浏览器版走 Home Assistant REST<br/>在「更多 → HA 连接设置」里配置地址与令牌</>}
        </footer>
      </div>

      {/* BLE 设备选择弹层（仅原生 App） */}
      {showDevices && (
        <div className="ble-sheet" onClick={() => setShowDevices(false)}>
          <div className="ble-sheet-inner" onClick={e => e.stopPropagation()}>
            <div className="ble-sheet-head">
              <div>
                <div className="row-title">附近的马桶</div>
                <div className="row-sub">{scanning ? '正在扫描…' : `找到 ${bleDevices.length} 个设备`}</div>
              </div>
              <button className="icon-btn" onClick={() => setShowDevices(false)} aria-label="关闭">✕</button>
            </div>
            <div className="ble-dev-list">
              {bleDevices.length === 0 && (
                <div className="ble-empty">{scanning ? '正在搜索蓝牙设备，请稍候…' : '没有找到设备，请重新扫描'}</div>
              )}
              {bleDevices.map(d => (
                <button key={d.address} className="ble-dev" onClick={() => connectDevice(d.address)}>
                  <span className="ble-dev-icon"><IconBluetooth className="size-5"/></span>
                  <span className="ble-dev-body">
                    <span className="ble-dev-name">{d.name || '九牧马桶'}</span>
                    <span className="ble-dev-addr">{d.address}{d.rssi !== undefined ? ` · ${d.rssi} dBm` : ''}</span>
                  </span>
                  <IconChevron className="size-4"/>
                </button>
              ))}
            </div>
            <button className="btn primary ble-rescan" onClick={scanDevices} disabled={scanning}>
              {scanning ? '扫描中…' : '重新扫描'}
            </button>
            <div className="ble-tip">首次使用需授权蓝牙权限。马桶只需连接一次，之后自动重连附近设备。</div>
          </div>
        </div>
      )}

      <div className={cn('toast', toast && 'show')}>{toast}</div>
    </>
  )
}
