/**
 * BLE 传输层：统一 App 与网页两种运行环境。
 *
 * 在 Capacitor App 内：window.JomooBle 由原生插件注入，走 BLE 直连马桶；
 * 在浏览器/HA 部署：没有该对象，调用方回退到原来的 HA REST（见 App.tsx）。
 *
 * 这样"界面不变"——App.tsx 只需把下发/读取改走这里的一个开关。
 */
import { registerPlugin } from '@capacitor/core'

export interface DeviceInfo {
  address: string
  name: string
  rssi?: number
}

export interface BlePlugin {
  requestPermissions(): Promise<{ granted: boolean }>
  scan(): Promise<{ started: boolean }>
  stopScan(): Promise<{ stopped: boolean }>
  connect(options: { address: string }): Promise<{ connecting: boolean }>
  disconnect(): Promise<{ disconnected: boolean }>
  isConnected(): Promise<{ connected: boolean }>
  write(options: { hex: string }): Promise<{ sent: boolean }>
  openUrl(options: { url: string }): Promise<{ opened: boolean }>
  addListener(
    eventName: 'deviceFound' | 'notification' | 'connectionState' | 'scanError' | 'writeResult',
    listenerFunc: (data: any) => void,
  ): Promise<{ remove: () => void }>
}

/** 是否运行在原生 App（Capacitor）内 */
export function isNativeApp(): boolean {
  return typeof window !== 'undefined' && !!(window as any).Capacitor?.isNativePlatform?.()
}

const JomooBle = registerPlugin<BlePlugin>('JomooBle')

/** 打开外部链接：原生用系统浏览器，网页用新标签页 */
export async function openExternal(url: string): Promise<void> {
  if (isNativeApp()) {
    try { await JomooBle.openUrl({ url }) }
    catch { window.open(url, '_system', 'noopener') }
  } else {
    window.open(url, '_blank', 'noopener,noreferrer')
  }
}

export const ble = {
  plugin: JomooBle,
  isNative: isNativeApp,
}
