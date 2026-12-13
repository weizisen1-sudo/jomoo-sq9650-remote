# JOMOO SQ9650 liquid-glass remote

An Android remote app that needs **no Home Assistant, no internet, and no JOMOO cloud**.
Your phone talks to the JOMOO SQ9650 smart toilet directly over BLE. The UI is a real
WebGL2 liquid-glass system with an animated color-flow background.

> The protocol comes from the open-source HA integration
> [`sxz799/jomoo_sq9650_ble`](https://github.com/sxz799/jomoo_sq9650_ble). This project is
> not affiliated with its author and is not authorized by JOMOO. Controlling a
> water/electricity appliance through unofficial means carries risk — evaluate it
> yourself before use (it may affect warranty).

## Features

- **Direct BLE**: scan → connect → send commands, all locally. The toilet needs no
  internet, no HA, and no JOMOO account.
- **Auto-reconnect**: remembers the last connected toilet and reconnects on next launch.
- **Live state**: subscribes to the toilet's `0x30` status reports; sitting / lid / seat /
  flushing / faults show up in real time.
- **Full command set**: small & big flush, lid & seat open/close, seat temperature,
  magic bubble, foot sensor, night light, smart night light, auto flush, close-lid flush,
  pre-wet, sit-and-foam, standby, and state query.
- **Liquid glass**: real WebGL2 refraction + color-flow animation; switch to frosted
  glass or turn off motion to save battery on older devices.
- **One UI, two modes**: HA REST in the browser, BLE inside the app — same interface.
- **Privacy-friendly**: no server address or token in the repo; HA settings stay on
  your own device.

## Download

Grab the latest APK from [Releases](../../releases) (Android 8.0 / API 26+).

## Screenshots

(Drop `verify_liquid.png` / `verify_frost.png` into `docs/` and uncomment below.)

<!--
| Liquid glass | Frosted |
| --- | --- |
| ![Liquid](docs/screenshot-liquid.png) | ![Frost](docs/screenshot-frost.png) |
-->

## Protocol

| Item | Value |
| --- | --- |
| GATT Service | `FFE0` |
| GATT Characteristic | `FFE1` (Write-No-Response + Notify) |
| Frame | `FC SUM 01 00 00 00 CMD [SUB VAL] FC` |
| Checksum | `SUM = sum(frame[2..len-2]) & 0xFF` |
| Status frame | `CMD=0x30`, parsed in `src/lib/jomooBle.ts` |

All protocol logic lives in `src/lib/jomooBle.ts` (pure JS, platform-independent); the
native layer only passes bytes through. To support other brands/models, add another
protocol file.

## Project layout

```
glass-remote/
├── src/
│   ├── App.tsx                  # Remote UI (dual mode: HA REST / BLE)
│   ├── XiaomiApp.tsx            # Xiaomi TV remote (experimental, no BLE yet)
│   ├── lib/
│   │   ├── jomooBle.ts          # ★ JOMOO protocol: framing / parsing / commands
│   │   ├── bleTransport.ts      # BLE transport abstraction + native detection
│   │   └── haConfig.ts          # Runtime HA URL/token config (never in the repo)
│   └── components/liquid-glass/ # Real WebGL2 liquid-glass component library
├── ble-plugin/                  # Capacitor native BLE plugin (Android)
│   └── android/src/main/java/com/jomoo/ble/JomooBlePlugin.java
├── android/                     # Capacitor-generated Android project
└── dist/                        # Web build output (for HA deploy, not committed)
```

## Build the APK yourself

Requires JDK 21 + Android SDK (compileSdk 36 / build-tools 36.1.0).

```bash
npm install
npm run build                                    # build web assets into dist/
cp -r dist/. android/app/src/main/assets/public/ # sync web assets (keeps cordova.js)
cd android && ./gradlew assembleDebug
# output: android/app/build/outputs/apk/debug/app-debug.apk
```

> We don't use `cap sync` here because it wipes the Cordova runtime files. The BLE
> plugin source is wired in by `capacitor.settings.gradle` pointing to `ble-plugin/android`.

## Deploy the web version to Home Assistant

Copy everything in `dist/` to `config/www/jomoo-glass/` on HA, then open
`/local/jomoo-glass/index.html` with a Webpage dashboard.

- **Same-origin** (page served by HA): leave the token empty — the app reuses HA's
  frontend login session automatically.
- **Standalone**: open "More → HA connection settings", enter your HA URL and long-lived
  access token, then "Save & connect". The token stays in your browser only — never
  uploaded, never written into code.

> HA's REST API sends no CORS headers, so the page must be same-origin with HA and
> cannot be opened via `file://`.

## Support

If this saved you the trouble of setting up HA, feel free to support the project —
it keeps me maintaining it and adding more models:

- **Afdian**: [support here](https://afdian.com/a/vanvansa) — one-time donation, buy me
  a coffee (¥9.9). No subscription, no pressure.

> Entirely voluntary, affects no functionality. All code stays open source (MIT).

## Disclaimer

This is an independent personal project, not an official JOMOO product, and is not
endorsed or authorized by JOMOO. Controlling bathroom appliances over BLE carries risk;
use at your own discretion and responsibility.

## License

MIT — see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
