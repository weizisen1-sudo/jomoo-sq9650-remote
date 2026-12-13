# 九牧 SQ9650 液态玻璃遥控器

一个**不依赖 Home Assistant、不联网、不连九牧云端**的安卓遥控器 App：手机通过 BLE 直连九牧 SQ9650 智能马桶。界面是一套真 WebGL2 液态玻璃 + 动态流彩背景。

> 协议来自开源 Home Assistant 集成 [`sxz799/jomoo_sq9650_ble`](https://github.com/sxz799/jomoo_sq9650_ble)，本项目与其作者无隶属关系，也未获九牧官方授权。自用请自行评估风险（涉及水电设备，非官方控制可能导致异常或影响保修）。

## 特性

- **蓝牙直连**：扫描附近马桶 → 连接 → 下发指令，全程本地。马桶不需要联网、不需要 HA、不需要九牧账号。
- **连过就自动连**：记住上次连接的马桶，下次打开 App 自动重连。
- **实时状态**：订阅马桶 `0x30` 状态上报，着座 / 盖板 / 座圈 / 冲水 / 故障实时反映到界面。
- **完整指令**：大小冲、翻盖翻圈、座圈温度、魔力泡、脚感、夜灯、智能夜灯、自动冲刷、关盖冲厕、预润湿、落座发泡、待机、状态读取。
- **液态玻璃**：真 WebGL2 折射 + 流彩动画，可切毛玻璃 / 关闭流动以省电（照顾旧设备）。
- **双模式共用一套代码**：浏览器里是 HA REST 版，App 内自动切 BLE，界面完全复用。
- **隐私友好**：仓库不含任何服务器地址或令牌；HA 配置保存在你自己的设备上。

## 下载

前往 [Releases](../../releases) 下载最新 APK（Android 8.0 / API 26 以上）。

## 截图

（把 `verify_liquid.png` / `verify_frost.png` 放进 `docs/` 目录并取消下面注释即可展示）

<!--
| 液态玻璃 | 毛玻璃 |
| --- | --- |
| ![液态玻璃](docs/screenshot-liquid.png) | ![毛玻璃](docs/screenshot-frost.png) |
-->

## 协议

| 项 | 值 |
| --- | --- |
| GATT Service | `FFE0` |
| GATT Characteristic | `FFE1`（Write-No-Response + Notify） |
| 帧格式 | `FC SUM 01 00 00 00 CMD [SUB VAL] FC` |
| 校验和 | `SUM = sum(frame[2..len-2]) & 0xFF` |
| 状态帧 | `CMD=0x30`，解析见 `src/lib/jomooBle.ts` |

协议逻辑集中在 `src/lib/jomooBle.ts`（纯 JS，无平台依赖），原生层只透传字节。扩展其它品牌 / 型号只需加一份协议文件。

## 项目结构

```
glass-remote/
├── src/
│   ├── App.tsx                 # 遥控器界面（双模式：HA REST / BLE）
│   ├── XiaomiApp.tsx           # 小米电视遥控器（实验性，暂未接入 BLE）
│   ├── lib/
│   │   ├── jomooBle.ts         # ★ 九牧协议：帧构造 / 解析 / 命令表
│   │   ├── bleTransport.ts     # BLE 传输抽象 + 原生环境判断
│   │   └── haConfig.ts         # HA 地址与令牌的运行时配置（不落盘到仓库）
│   └── components/liquid-glass/# 真 WebGL2 液态玻璃组件库
├── ble-plugin/                 # Capacitor 原生 BLE 插件（Android）
│   └── android/src/main/java/com/jomoo/ble/JomooBlePlugin.java
├── android/                    # Capacitor 生成的 Android 工程
└── dist/                       # 网页构建产物（HA 部署用，不入库）
```

## 自己构建 APK

需要 JDK 21 + Android SDK（compileSdk 36 / build-tools 36.1.0）。

```bash
npm install
npm run build                                    # 构建网页到 dist/
cp -r dist/. android/app/src/main/assets/public/ # 同步网页（保留 cordova.js）
cd android && ./gradlew assembleDebug
# 产物：android/app/build/outputs/apk/debug/app-debug.apk
```

> 这里不用 `cap sync`，因为它会清除 Cordova 运行时文件；BLE 插件源码由 `capacitor.settings.gradle` 指向 `ble-plugin/android`。

## 网页版部署到 Home Assistant

把 `dist/` 全部内容拷到 HA 的 `config/www/jomoo-glass/`，用 Webpage 仪表盘打开
`/local/jomoo-glass/index.html`。

- **同源部署**（页面由 HA 提供）：令牌留空即可，App 会自动复用 HA 前端的登录态。
- **独立部署**：在页面「更多 → HA 连接设置」里填你的 HA 地址和长期访问令牌，点「保存并连接」。令牌只保存在当前浏览器，不上传、不写进代码。

> HA 的 REST API 没有 CORS 头，所以页面必须与 HA 同源，不能直接用 `file://` 打开。

## 赞助 / 支持

如果这个项目帮你省掉了部署 HA 的麻烦，欢迎随意发电支持，让我继续维护并适配更多型号：

- **爱发电**：[点这里支持](https://afdian.com/a/vanvansa) — 一次性赞助，喜欢就投个咖啡钱（¥9.9），不强制、不订阅

> 完全自愿，不影响任何功能。所有代码永久开源（MIT）。

## 免责声明

本项目为个人开源项目，非九牧官方产品，未获九牧认可或授权。通过 BLE 控制卫浴设备存在风险，使用者需自行判断并承担后果。

## License

MIT — 详见 [LICENSE](LICENSE) 与 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)（第三方组件许可）。

English version: [README.en.md](README.en.md)
