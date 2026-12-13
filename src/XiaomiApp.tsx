import { useCallback, useEffect, useRef, useState } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { Switch } from '@/components/liquid-glass/controls/Switch'
import { cn } from '@/lib/cn'

/* ============ HA CONFIG ============
 * 不再硬编码地址/令牌，改为在页面设置里填写并保存到本机 localStorage。
 * 同源部署到 HA 时可留空，自动复用 HA 前端登录态。
 */

type KeyId = 'arrow_up' | 'arrow_down' | 'arrow_left' | 'arrow_right' | 'select' |
  'back' | 'information' | 'volume_up' | 'volume_down' | 'play_pause' | 'menu' | 'settings'

const MAP: Record<KeyId, { entity: string; label: string }> = {
  arrow_up:    { entity: 'button.xiaomi_cn_2130324626_mih1_press_up_a_7_8',        label: '上' },
  arrow_down:  { entity: 'button.xiaomi_cn_2130324626_mih1_press_down_a_7_9',      label: '下' },
  arrow_left:  { entity: 'button.xiaomi_cn_2130324626_mih1_press_left_a_7_6',      label: '左' },
  arrow_right: { entity: 'button.xiaomi_cn_2130324626_mih1_press_right_a_7_7',     label: '右' },
  select:      { entity: 'button.xiaomi_cn_2130324626_mih1_press_ok_a_7_10',       label: '确定' },
  back:        { entity: 'button.xiaomi_cn_2130324626_mih1_press_back_a_7_5',      label: '返回' },
  information: { entity: 'button.xiaomi_cn_2130324626_mih1_press_home_a_7_2',      label: '主页' },
  volume_up:   { entity: 'button.xiaomi_cn_2130324626_mih1_press_volume_up_a_7_12', label: '音量+' },
  volume_down: { entity: 'button.xiaomi_cn_2130324626_mih1_press_volume_down_a_7_11', label: '音量−' },
  play_pause:  { entity: 'button.xiaomi_cn_2130324626_mih1_press_play_pause_a_7_16', label: '播放' },
  menu:        { entity: 'button.xiaomi_cn_2130324626_mih1_press_menu_a_7_3',      label: '菜单' },
  settings:    { entity: 'button.xiaomi_cn_2130324626_mih1_press_settings_a_7_4',  label: '设置' },
}
const PREFIX = 'button.xiaomi_cn_2130324626_mih1_'
const STORE = { url: 'mi_tv_ha_url', token: 'mi_tv_ha_token', sim: 'mi_tv_sim', hold: 'mi_tv_hold' }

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

/* ============ ICONS ============ */
type IconProps = { className?: string }
const S = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>{children}</svg>
)
const IconChevron = (p: IconProps) => <S {...p}><path d="M6 15l6-6 6 6"/></S>
const IconBack = (p: IconProps) => <S {...p}><path d="M15 18l-6-6 6-6"/></S>
const IconHome = (p: IconProps) => <S {...p}><path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V21h13V9.5"/><path d="M9.5 21v-6h5v6"/></S>
const IconPlay = (p: IconProps) => <S {...p}><path d="M8 5.5v13l11-6.5z"/></S>
const IconPause = (p: IconProps) => <S {...p}><path d="M9 6v12M15 6v12"/></S>
const IconMenu = (p: IconProps) => <S {...p}><path d="M4 7h16M4 12h16M4 17h16"/></S>
const IconGear = (p: IconProps) => <S {...p}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.88.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.88l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15 4.6a1.7 1.7 0 0 0 1.88-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.2.6.77 1.03 1.56 1.03H21a2 2 0 1 1 0 4h-.09A1.7 1.7 0 0 0 19.4 15Z"/></S>
const IconTv = (p: IconProps) => <S {...p}><rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></S>
const IconRefresh = (p: IconProps) => <S {...p}><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></S>
const IconChevronDown = (p: IconProps) => <S {...p}><path d="m6 9 6 6 6-6"/></S>

type LogItem = { id: number; t: string; label: string; entity: string; status: string }

/* ============ APP ============ */
export default function XiaomiApp() {
  const [url, setUrl] = useState(() => {
    try { return localStorage.getItem(STORE.url) || location.origin } catch { return location.origin }
  })
  const [token, setToken] = useState(() => {
    try { return localStorage.getItem(STORE.token) || '' } catch { return '' }
  })
  const [sim, setSim] = useState(() => {
    try { const v = localStorage.getItem(STORE.sim); return v === null ? false : v === '1' } catch { return false }
  })
  const [hold, setHold] = useState(() => {
    try { return localStorage.getItem(STORE.hold) === '1' } catch { return false }
  })
  const [status, setStatus] = useState(sim ? '演示' : '待连接')
  const [logs, setLogs] = useState<LogItem[]>([])
  const [flash, setFlash] = useState<Record<string, boolean>>({})
  const [toast, setToast] = useState('')
  const [showSettings, setShowSettings] = useState(false)
  const [showLog, setShowLog] = useState(false)
  const [bg, setBg] = useState<BgId>(() => {
    try { return (localStorage.getItem('jomoo_bg_v2') as BgId) || 'prism' } catch { return 'prism' }
  })
  const [speed, setSpeed] = useState<'calm' | 'normal' | 'fast'>(() => {
    try { return (localStorage.getItem('jomoo_speed') as 'calm' | 'normal' | 'fast') || 'fast' } catch { return 'fast' }
  })

  const flashTimers = useRef<Record<string, number>>({})
  const holds = useRef<Record<string, { t1?: number; t2?: number }>>({})
  const toastTimer = useRef<number | undefined>(undefined)
  const logId = useRef(0)

  const KIOSK = /[?&]kiosk=1/.test(location.search)

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 1900)
  }, [])

  useEffect(() => {
    document.documentElement.setAttribute('data-bg', bg)
    try { localStorage.setItem('jomoo_bg_v2', bg) } catch { /* ignore */ }
  }, [bg])
  useEffect(() => {
    document.documentElement.setAttribute('data-speed', speed)
    try { localStorage.setItem('jomoo_speed', speed) } catch { /* ignore */ }
  }, [speed])
  useEffect(() => () => {
    window.clearTimeout(toastTimer.current)
    Object.values(flashTimers.current).forEach(t => window.clearTimeout(t))
    Object.values(holds.current).forEach(h => { window.clearTimeout(h.t1); window.clearInterval(h.t2) })
  }, [])

  const saveCfg = useCallback(() => {
    try {
      localStorage.setItem(STORE.url, url.trim())
      localStorage.setItem(STORE.token, token.trim())
      localStorage.setItem(STORE.sim, sim ? '1' : '0')
      localStorage.setItem(STORE.hold, hold ? '1' : '0')
    } catch { /* ignore */ }
  }, [url, token, sim, hold])

  const baseUrl = () => url.trim().replace(/\/+$/, '')

  const stamp = () => {
    const d = new Date(), p = (n: number) => n < 10 ? '0' + n : '' + n
    return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds())
  }

  const addLog = useCallback((key: KeyId, state: 'ok' | 'sim' | string, isRepeat: boolean) => {
    const m = MAP[key]
    const entity = m.entity.indexOf(PREFIX) === 0 ? m.entity.slice(PREFIX.length) : m.entity
    const item: LogItem = {
      id: ++logId.current,
      t: stamp(),
      label: m.label + (isRepeat ? ' ↻' : ''),
      entity,
      status: state === 'ok' ? '200' : state === 'sim' ? '模拟' : state,
    }
    setLogs(prev => [item, ...prev].slice(0, 40))
  }, [])

  const doFlash = useCallback((key: KeyId) => {
    setFlash(f => ({ ...f, [key]: true }))
    window.clearTimeout(flashTimers.current[key])
    flashTimers.current[key] = window.setTimeout(() => setFlash(f => ({ ...f, [key]: false })), 150)
  }, [])

  const send = useCallback((key: KeyId, isRepeat: boolean) => {
    const m = MAP[key]
    if (sim) {
      addLog(key, 'sim', isRepeat)
      if (!isRepeat) showToast('演示 · ' + m.label)
      return
    }
    const base = baseUrl(), tok = token.trim()
    if (!base || !tok) {
      addLog(key, '未配置', isRepeat)
      setStatus('未配置')
      if (!isRepeat) showToast('请先在设置里填写地址和令牌')
      return
    }
    fetch(base + '/api/services/button/press', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
      body: JSON.stringify({ entity_id: m.entity }),
    }).then(res => {
      if (!res.ok) { addLog(key, 'HTTP ' + res.status, isRepeat); if (!isRepeat) setStatus('HTTP ' + res.status); return }
      addLog(key, 'ok', isRepeat); setStatus('已连接')
      if (!isRepeat) showToast('✓ 已发送：' + m.label)
    }).catch(() => {
      addLog(key, '网络', isRepeat); setStatus('请求失败')
      if (!isRepeat) showToast('请求失败：检查 HA 地址、令牌或跨域设置')
    })
  }, [sim, token, addLog, showToast])

  const fire = useCallback((key: KeyId, isRepeat = false) => {
    doFlash(key)
    send(key, isRepeat)
  }, [doFlash, send])

  const repeatable = (key: KeyId) => key.indexOf('arrow_') === 0 || key.indexOf('volume_') === 0

  const onDown = (key: KeyId) => (e: React.PointerEvent) => {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return
    fire(key, false)
    if (!hold || !repeatable(key)) return
    const h = holds.current[key] || {}
    window.clearTimeout(h.t1); window.clearInterval(h.t2)
    h.t1 = window.setTimeout(() => { h.t2 = window.setInterval(() => fire(key, true), 150) }, 380)
    holds.current[key] = h
  }
  const onUp = (key: KeyId) => () => {
    const h = holds.current[key]
    if (!h) return
    window.clearTimeout(h.t1); window.clearInterval(h.t2)
    delete holds.current[key]
  }

  /* keyboard shortcuts */
  useEffect(() => {
    const KEYS: Record<string, KeyId> = {
      ArrowUp: 'arrow_up', ArrowDown: 'arrow_down', ArrowLeft: 'arrow_left', ArrowRight: 'arrow_right',
      Enter: 'select', ' ': 'play_pause', Backspace: 'back', Escape: 'back',
      h: 'information', H: 'information', '+': 'volume_up', '=': 'volume_up', '-': 'volume_down', '_': 'volume_down',
    }
    const onKey = (ev: KeyboardEvent) => {
      const tag = (ev.target as HTMLElement)?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea') return
      const key = KEYS[ev.key]
      if (!key) return
      ev.preventDefault()
      fire(key, ev.repeat)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fire])

  const testConn = () => {
    saveCfg()
    const base = baseUrl(), tok = token.trim()
    if (!base || !tok) { setStatus('未配置'); showToast('请先填写地址和令牌'); return }
    setStatus('连接中…')
    fetch(base + '/api/', { headers: { Authorization: 'Bearer ' + tok } })
      .then(res => { if (!res.ok) throw new Error('HTTP ' + res.status); setStatus('已连接'); showToast('✓ HA 连接成功') })
      .catch(() => { setStatus('连接失败'); showToast('连接失败：检查地址 / 令牌 / 跨域') })
  }

  const statusKind = status === '已连接' ? 'ok' : status === '演示' ? 'sim' :
    (status === '连接失败' || status === '请求失败' || status === '未配置' || status.indexOf('HTTP') === 0) ? 'err' : ''
  const keyCls = (key: KeyId) => cn('xm-key', flash[key] && 'flash')

  return (
    <>
      <div className="bg-field" aria-hidden="true"><span/><span/><span/><span/></div>
      <div className={cn('app xm-app', KIOSK && 'kiosk')}>

        {/* HEADER */}
        <header className="hdr">
          <div className="hdr-logo"><IconTv className="size-5"/></div>
          <div className="hdr-titles">
            <h1>小米电视 S85</h1>
            <p>MINI LED · 客厅</p>
          </div>
          <div className="hdr-right">
            <span className={cn('live-chip', statusKind && statusKind, status === '已连接' && 'live')}>
              <i/>{status}
            </span>
            <button className="icon-btn" onClick={() => setShowSettings(v => !v)} aria-label="设置">
              <IconGear className={cn('size-4', showSettings && 'gear-on')}/>
            </button>
          </div>
        </header>

        {/* D-PAD */}
        <div className="xm-pad">
          <div className="xm-pad-ring"/>
          <GlassButton tint={0.12} size="lg" className={cn(keyCls('arrow_up'), 'xm-dir xm-dir-up')}
            aria-label="上" icon={<IconChevron className="xm-chev up"/>} iconPosition="start"
            onPointerDown={onDown('arrow_up')} onPointerUp={onUp('arrow_up')} onPointerLeave={onUp('arrow_up')} onPointerCancel={onUp('arrow_up')} onContextMenu={(e: React.MouseEvent) => e.preventDefault()}/>
          <GlassButton tint={0.12} size="lg" className={cn(keyCls('arrow_right'), 'xm-dir xm-dir-right')}
            aria-label="右" icon={<IconChevron className="xm-chev right"/>} iconPosition="start"
            onPointerDown={onDown('arrow_right')} onPointerUp={onUp('arrow_right')} onPointerLeave={onUp('arrow_right')} onPointerCancel={onUp('arrow_right')} onContextMenu={(e: React.MouseEvent) => e.preventDefault()}/>
          <GlassButton tint={0.12} size="lg" className={cn(keyCls('arrow_down'), 'xm-dir xm-dir-down')}
            aria-label="下" icon={<IconChevron className="xm-chev down"/>} iconPosition="start"
            onPointerDown={onDown('arrow_down')} onPointerUp={onUp('arrow_down')} onPointerLeave={onUp('arrow_down')} onPointerCancel={onUp('arrow_down')} onContextMenu={(e: React.MouseEvent) => e.preventDefault()}/>
          <GlassButton tint={0.12} size="lg" className={cn(keyCls('arrow_left'), 'xm-dir xm-dir-left')}
            aria-label="左" icon={<IconChevron className="xm-chev left"/>} iconPosition="start"
            onPointerDown={onDown('arrow_left')} onPointerUp={onUp('arrow_left')} onPointerLeave={onUp('arrow_left')} onPointerCancel={onUp('arrow_left')} onContextMenu={(e: React.MouseEvent) => e.preventDefault()}/>
          <GlassButton tint={0.12} size="lg" className={cn(keyCls('select'), 'xm-ok')}
            onPointerDown={onDown('select')} onPointerUp={onUp('select')} onPointerLeave={onUp('select')} onPointerCancel={onUp('select')} onContextMenu={(e: React.MouseEvent) => e.preventDefault()}>OK</GlassButton>
        </div>

        {/* SHORTCUT ROW */}
        <div className="xm-row2">
          <GlassButton tint={0.12} size="lg" className={cn(keyCls('back'), 'xm-tile')}
            icon={<IconBack className="size-[18px]"/>} iconPosition="start"
            onPointerDown={onDown('back')} onPointerUp={onUp('back')} onPointerLeave={onUp('back')} onPointerCancel={onUp('back')}>返回</GlassButton>
          <GlassButton tint={0.12} size="lg" className={cn(keyCls('information'), 'xm-tile')}
            icon={<IconHome className="size-[18px]"/>} iconPosition="start"
            onPointerDown={onDown('information')} onPointerUp={onUp('information')} onPointerLeave={onUp('information')} onPointerCancel={onUp('information')}>主页</GlassButton>
        </div>

        {/* PLAY / PAUSE */}
        <GlassButton tint={0.12} size="lg" className={cn(keyCls('play_pause'), 'xm-tile xm-wide')}
          icon={<IconPlay className="size-[19px]"/>} iconPosition="start"
          onPointerDown={onDown('play_pause')} onPointerUp={onUp('play_pause')} onPointerLeave={onUp('play_pause')} onPointerCancel={onUp('play_pause')}>播放 / 暂停</GlassButton>

        {/* VOLUME ROCKER */}
        <div className="xm-rocker">
          <GlassButton tint={0.12} size="lg" className={cn(keyCls('volume_down'), 'xm-rock-btn')}
            aria-label="音量减"
            onPointerDown={onDown('volume_down')} onPointerUp={onUp('volume_down')} onPointerLeave={onUp('volume_down')} onPointerCancel={onUp('volume_down')}>−</GlassButton>
          <span className="xm-rock-label">音量</span>
          <GlassButton tint={0.12} size="lg" className={cn(keyCls('volume_up'), 'xm-rock-btn')}
            aria-label="音量加"
            onPointerDown={onDown('volume_up')} onPointerUp={onUp('volume_up')} onPointerLeave={onUp('volume_up')} onPointerCancel={onUp('volume_up')}>+</GlassButton>
        </div>

        {/* MENU / SETTINGS */}
        <div className="xm-row2 xm-last">
          <GlassButton tint={0.12} size="md" className={cn(keyCls('menu'), 'xm-mini')}
            icon={<IconMenu className="size-4"/>} iconPosition="start"
            onPointerDown={onDown('menu')} onPointerUp={onUp('menu')} onPointerLeave={onUp('menu')} onPointerCancel={onUp('menu')}>菜单</GlassButton>
          <GlassButton tint={0.12} size="md" className={cn(keyCls('settings'), 'xm-mini')}
            icon={<IconGear className="size-4"/>} iconPosition="start"
            onPointerDown={onDown('settings')} onPointerUp={onUp('settings')} onPointerLeave={onUp('settings')} onPointerCancel={onUp('settings')}>设置</GlassButton>
        </div>

        <div className="xm-caption">键盘：方向键 · Enter 确定 · Backspace 返回 · H 主页 · 空格 播放暂停 · +− 音量</div>

        {/* SETTINGS (collapsible) */}
        {showSettings && (
          <section className="panel xm-settings">
            <div className="card-head">
              <h2>连接与偏好</h2>
              <span className={cn('status', statusKind)}>{status}</span>
            </div>

            <label className="field">
              <span>HA 地址</span>
              <input value={url} onChange={e => setUrl(e.target.value)} placeholder="http://你的HA地址:8123" autoComplete="off" spellCheck={false}/>
            </label>
            <label className="field">
              <span>长效令牌</span>
              <input type="password" value={token} onChange={e => setToken(e.target.value)} placeholder="eyJ0eXAiOiJKV1Qi..." autoComplete="off" spellCheck={false}/>
            </label>

            <div className="xm-switches">
              <Switch size="sm" label="演示模式" description="不发送请求，仅看映射" labelSide="left"
                checked={sim} onChange={v => { setSim(v); saveCfg() }} color="#34C759"/>
              <Switch size="sm" label="长按连发" description="方向 / 音量 每 150ms 补发" labelSide="left"
                checked={hold} onChange={v => { setHold(v); saveCfg() }} color="#34C759"/>
            </div>

            <div className="actions">
              <button className="btn primary" onClick={() => { saveCfg(); showToast('设置已保存') }}>保存</button>
              <button className="btn" onClick={testConn}><IconRefresh className="size-3.5 inline-block mr-1"/>测试连接</button>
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
                {([['calm', '舒缓'], ['normal', '标准'], ['fast', '疾速']] as const).map(([id, label]) => (
                  <button key={id} className={cn('speed-opt', speed === id && 'sel')} onClick={() => setSpeed(id)}>{label}</button>
                ))}
              </div>
            </div>

            <p className="hint">
              把本工程的 <code>dist/</code> 内容拷到 HA 的 <code>config/www/xiaomi-glass/</code>，用
              <code>/local/xiaomi-glass/xiaomi.html</code> 打开即可同源实控，无需跨域配置。
              仪表盘内嵌可加 <code>?kiosk=1</code>。
            </p>
          </section>
        )}

        {/* LOG (collapsible) */}
        <section className="panel xm-log-panel">
          <button className="more-head" onClick={() => setShowLog(v => !v)}>
            <span className="more-badge">日志</span>
            <span className="more-title">按键记录</span>
            <IconChevronDown className={cn('size-4 more-chev', showLog && 'open')}/>
          </button>
          {showLog && (
            <div className="xm-log-body">
              {logs.length === 0 ? <div className="xm-log-empty">还没有按键</div> : (
                <ul className="log">
                  {logs.map(item => (
                    <li key={item.id}>
                      <span className="t">{item.t}</span>
                      <span className="k">{item.label}</span>
                      <span className="e">{item.entity}</span>
                      <span className={cn('s', item.status === '200' ? 'ok' : item.status === '模拟' ? 'sim' : 'err')}>{item.status}</span>
                    </li>
                  ))}
                </ul>
              )}
              {logs.length > 0 && <button className="btn tiny xm-clear" onClick={() => setLogs([])}>清空</button>}
            </div>
          )}
        </section>

        <footer className="foot">小米电视 S85 · 液态玻璃 · 点击直接向 HA 下发指令</footer>
      </div>

      <div className={cn('toast', toast && 'show')}>{toast}</div>
    </>
  )
}
