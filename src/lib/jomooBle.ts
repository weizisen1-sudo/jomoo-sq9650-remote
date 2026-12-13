/**
 * 九牧 SQ9650 私有 BLE 协议（Techramic bleProtocol=1）
 *
 * 从 Home Assistant 集成 sxz799/jomoo_sq9650_ble 逐字移植：
 *   custom_components/jomoo_sq9650_ble/protocol.py
 *
 * 帧格式:  FC <SUM> 01 00 00 00 <CMD> [<SUB> <VAL>] FC
 * 校验和:  SUM = sum(frame[2 .. len-2]) & 0xFF （累加，不是异或）
 *
 * GATT:    Service FFE0 / Characteristic FFE1 (Write-No-Response + Notify)
 *
 * 本模块只构造/解析字节，不依赖任何蓝牙实现。原生层（Android/iOS）通过
 * JomooBridge 透传 hex 字符串；网页预览走演示模式。这样协议逻辑集中在 JS，
 * 便于未来扩展其它品牌/型号（开源项目的核心资产）。
 */

export const SERVICE_UUID = '0000ffe0-0000-1000-8000-00805f9b34fb'
export const CHAR_UUID = '0000ffe1-0000-1000-8000-00805f9b34fb'

/** 构造一帧：FC SUM 01 00 00 00 CMD [args...] FC */
export function buildFrame(cmd: number, ...args: number[]): number[] {
  const frame = [0xfc, 0x00, 0x01, 0x00, 0x00, 0x00, cmd, ...args, 0xfc]
  let sum = 0
  for (let i = 2; i < frame.length - 1; i++) sum += frame[i]
  frame[1] = sum & 0xff
  return frame
}

/** number[] → hex 字符串（大写空格分隔，便于调试与桥接） */
export function toHex(bytes: number[]): string {
  return bytes.map(b => b.toString(16).toUpperCase().padStart(2, '0')).join('')
}

/** hex 字符串 → number[]（容忍空格、0x 前缀、大小写） */
export function fromHex(hex: string): number[] {
  const clean = hex.replace(/0x/gi, '').replace(/[\s,_:-]/g, '')
  const out: number[] = []
  for (let i = 0; i + 1 < clean.length; i += 2) {
    const v = parseInt(clean.slice(i, i + 2), 16)
    if (!Number.isNaN(v)) out.push(v)
  }
  return out
}

/** 语义命令 → 指令帧 hex。与集成 COMMANDS 完全一致。 */
export const COMMANDS: Record<string, string> = {
  // 冲水 / 动作
  flush_large: toHex(buildFrame(53, 2)),       // FC .. 35 02 FC
  flush_small: toHex(buildFrame(53, 1)),       // FC .. 35 01 FC
  magic_bubble: toHex(buildFrame(0x46, 1)),    // 魔力泡：startBubble -> _setSwitch(70, true)
  hibernate: toHex(buildFrame(23, 1)),         // 待机/休眠
  query_state: toHex(buildFrame(17, 0)),       // 状态查询
  // 盖板 / 座圈
  cover_open: toHex(buildFrame(51, 1)),
  cover_close: toHex(buildFrame(51, 0)),
  ring_open: toHex(buildFrame(52, 1)),
  ring_close: toHex(buildFrame(52, 0)),
  // 座温：硬件只认 0=常温 / 3=中温 / 5=高温
  seat_ambient: toHex(buildFrame(60, 0)),
  seat_mid: toHex(buildFrame(60, 3)),
  seat_high: toHex(buildFrame(60, 5)),
  // 0x40H 双值开关
  foot_on: toHex(buildFrame(0x40, 0x0e, 1)),
  foot_off: toHex(buildFrame(0x40, 0x0e, 0)),
  auto_flush_on: toHex(buildFrame(0x40, 0x05, 1)),
  auto_flush_off: toHex(buildFrame(0x40, 0x05, 0)),
  light_sensor_on: toHex(buildFrame(0x40, 0x02, 1)),  // 智能夜灯
  light_sensor_off: toHex(buildFrame(0x40, 0x02, 0)),
  pre_wetting_on: toHex(buildFrame(0x40, 0x12, 1)),
  pre_wetting_off: toHex(buildFrame(0x40, 0x12, 0)),
  close_cover_flush_on: toHex(buildFrame(0x40, 0x14, 1)),
  close_cover_flush_off: toHex(buildFrame(0x40, 0x14, 0)),
  seat_bubble_on: toHex(buildFrame(0x40, 0x0c, 1)),   // 落座发泡
  seat_bubble_off: toHex(buildFrame(0x40, 0x0c, 0)),
  // 0x41H 夜灯
  night_light_on: toHex(buildFrame(0x41, 0x00, 1)),
  night_light_off: toHex(buildFrame(0x41, 0x00, 0)),
}

/** 座温档位 -> 显示文案 */
export const SEAT_TEMP_TEXT: Record<number, string> = { 0: '常温', 3: '中温', 5: '高温' }
export const SEAT_TEMP_VALUE: Record<string, number> = { '常温': 0, '中温': 3, '高温': 5 }

export interface ToiletState {
  valid: boolean
  workState: number
  onSeat: boolean
  coverOpen: boolean
  ringOpen: boolean
  coverRunning: boolean
  ringRunning: boolean
  flushingLarge: boolean
  flushingSmall: boolean
  seatTemp: number
  nightLight: boolean
  lightSensor: boolean
  autoFlush: boolean
  autoCover: boolean
  smartPower: boolean
  footSensor: boolean
  autoTemp: boolean
  regularFlush: boolean
  autoSmallFlush: boolean
  closeCoverFlush: boolean
  preWetting: boolean
  fault: boolean
}

/** 解析 0x30 状态上报帧；非状态帧返回 null。与集成 parse_frame 完全一致。 */
export function parseState(frame: number[]): ToiletState | null {
  if (frame.length < 26 || frame[0] !== 0xfc || frame[6] !== 0x30) return null
  const t = frame.slice(7)
  const bit = (i: number, shift: number) => !!(t[i] & (1 << shift))
  const flushLevel = t[5] & 0x03
  return {
    valid: true,
    workState: t[0] & 0x1f,
    fault: !!(t[1] | t[2] | t[3]),
    footSensor: bit(4, 3),
    coverOpen: bit(4, 4),
    ringOpen: bit(4, 5),
    onSeat: bit(4, 7),
    flushingLarge: flushLevel === 2,
    flushingSmall: flushLevel === 1,
    autoTemp: bit(5, 2),
    ringRunning: bit(6, 0),
    coverRunning: bit(6, 1),
    autoSmallFlush: bit(6, 3),
    closeCoverFlush: bit(6, 4),
    regularFlush: bit(6, 7),
    preWetting: bit(6, 2),
    autoCover: bit(8, 7),
    nightLight: bit(9, 6),
    lightSensor: bit(9, 7),
    autoFlush: bit(10, 7),
    seatTemp: (t[10] >> 3) & 0x07,
    smartPower: bit(10, 6),
  }
}

/** ToiletState → 界面 States（复用现有 App 的字段命名） */
export function stateToUi(s: ToiletState): Record<string, string> {
  return {
    bt: 'on',
    seat: s.onSeat ? 'on' : 'off',
    lid: s.coverOpen ? 'on' : 'off',
    ring: s.ringOpen ? 'on' : 'off',
    flush: s.flushingLarge || s.flushingSmall ? 'on' : 'off',
    fault: s.fault ? 'on' : 'off',
    temp: SEAT_TEMP_TEXT[s.seatTemp] ?? '常温',
    sw01: s.autoFlush ? 'on' : 'off',       // 自动冲刷
    sw02: s.closeCoverFlush ? 'on' : 'off', // 关盖冲厕
    sw03: s.footSensor ? 'on' : 'off',      // 脚感控制
    sw04: s.nightLight ? 'on' : 'off',      // 夜灯
    sw05: s.lightSensor ? 'on' : 'off',     // 智能夜灯
    sw06: s.preWetting ? 'on' : 'off',      // 预润湿
    // 落座发泡（sw07）不在 0x30 状态帧里上报，集成里也是"仅代表最近一次操作结果"，
    // 所以这里不写 sw07，由下发时单独乐观更新。
  }
}

/** 语义动作 → 命令 key（供 App 统一调用） */
export const ACTION_COMMAND: Record<string, string> = {
  connect: 'query_state',   // 连接按钮：连接后先发一帧查询（与小程序 onDeviceReady 一致）
  small: 'flush_small',
  big: 'flush_large',
  lidOpen: 'cover_open',
  lidClose: 'cover_close',
  ringOpen: 'ring_open',
  ringClose: 'ring_close',
  bubble: 'magic_bubble',
  standby: 'hibernate',
  // switch
  sw01: 'auto_flush',       // + _on/_off
  sw02: 'close_cover_flush',
  sw03: 'foot',
  sw04: 'night_light',
  sw05: 'light_sensor',
  sw06: 'pre_wetting',
  sw07: 'seat_bubble',
}

/** 开关 -> 开/关命令 key */
export function switchCommand(key: string, on: boolean): string {
  const base = ACTION_COMMAND[key]
  if (!base) return ''
  if (base === 'night_light') return on ? 'night_light_on' : 'night_light_off'
  return on ? `${base}_on` : `${base}_off`
}
