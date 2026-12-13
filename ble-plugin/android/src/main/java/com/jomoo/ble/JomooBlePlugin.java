package com.jomoo.ble;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import androidx.core.app.ActivityCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * JomooBle – Capacitor 插件：BLE 直连九牧 SQ9650 智能马桶。
 * Service FFE0 / Characteristic FFE1（Write-No-Response + Notify）。
 * 协议帧的构造/解析在 JS 侧（src/lib/jomooBle.ts），本插件只透传字节。
 */
@CapacitorPlugin(
    name = "JomooBle",
    permissions = {
        @Permission(alias = "bluetooth", strings = {
            Manifest.permission.BLUETOOTH_SCAN,
            Manifest.permission.BLUETOOTH_CONNECT
        })
    }
)
public class JomooBlePlugin extends Plugin {

    private static final String TAG = "JomooBle";
    private static final UUID UUID_SERVICE = UUID.fromString("0000ffe0-0000-1000-8000-00805f9b34fb");
    private static final UUID UUID_CHAR = UUID.fromString("0000ffe1-0000-1000-8000-00805f9b34fb");
    private static final UUID UUID_CCCD = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");

    private BluetoothAdapter adapter;
    private BluetoothGatt gatt;
    private BluetoothGattCharacteristic writeChar;
    private BluetoothLeScanner scanner;
    private ScanCallback scanCallback;
    private volatile boolean connected = false;
    private final Handler main = new Handler(Looper.getMainLooper());

    // 已发现设备：address -> name
    private final Map<String, String> discovered = new HashMap<>();
    // 关键：保存扫描时拿到的原始 BluetoothDevice。扫描结果带有正确的地址类型（random/public），
    // 若连接时用 getRemoteDevice(address) 重建，默认按 public 处理，随机静态地址设备会连不上。
    private final Map<String, BluetoothDevice> scannedDevices = new HashMap<>();
    // 当前连接尝试的序号，用于让过期的超时回调失效（重连/快速切换设备时避免误报）。
    private int connectToken = 0;

    private boolean hasBt() {
        if (Build.VERSION.SDK_INT >= 31) {
            return ActivityCompat.checkSelfPermission(getContext(), Manifest.permission.BLUETOOTH_CONNECT)
                    == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    private BluetoothAdapter adapter() {
        if (adapter == null) {
            BluetoothManager m = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
            if (m != null) adapter = m.getAdapter();
        }
        return adapter;
    }

    private void emit(String name, JSObject data) {
        notifyListeners(name, data);
    }

    /* ---------------- 权限 ---------------- */

    @PluginMethod
    public void requestPermissions(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 31) {
            if (ActivityCompat.checkSelfPermission(getContext(), Manifest.permission.BLUETOOTH_SCAN)
                    != PackageManager.PERMISSION_GRANTED
                    || ActivityCompat.checkSelfPermission(getContext(), Manifest.permission.BLUETOOTH_CONNECT)
                    != PackageManager.PERMISSION_GRANTED) {
                requestPermissionForAlias("bluetooth", call, "onPermissions");
                return;
            }
        }
        JSObject r = new JSObject();
        r.put("granted", true);
        call.resolve(r);
    }

    @PermissionCallback
    private void onPermissions(PluginCall call) {
        boolean ok = Build.VERSION.SDK_INT < 31
                || (ActivityCompat.checkSelfPermission(getContext(), Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED
                    && ActivityCompat.checkSelfPermission(getContext(), Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED);
        JSObject r = new JSObject();
        r.put("granted", ok);
        call.resolve(r);
    }

    /* ---------------- 扫描 ---------------- */

    @PluginMethod
    public void scan(PluginCall call) {
        if (!hasBt()) { call.reject("缺少蓝牙权限"); return; }
        BluetoothAdapter a = adapter();
        if (a == null || !a.isEnabled()) { call.reject("蓝牙未开启"); return; }
        stopScanInternal();
        discovered.clear();
        scannedDevices.clear();

        // 只扫 FFE0 服务，并过滤常见九牧设备名前缀（同时保留全部以便调试）
        List<ScanFilter> filters = new ArrayList<>();
        try {
            filters.add(new ScanFilter.Builder()
                    .setServiceUuid(new android.os.ParcelUuid(UUID_SERVICE)).build());
        } catch (Exception ignore) { /* 某些设备广播不含服务 UUID，改全扫描 */ }

        ScanSettings settings = new ScanSettings.Builder()
                .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
                .build();

        scanCallback = new ScanCallback() {
            @Override
            public void onScanResult(int callbackType, ScanResult result) {
                BluetoothDevice dev = result.getDevice();
                if (dev == null) return;
                String addr = dev.getAddress();
                String name;
                try { name = dev.getName() != null ? dev.getName() : ""; }
                catch (SecurityException e) { name = ""; }
                if (addr == null) return;
                boolean isNew = !discovered.containsKey(addr);
                discovered.put(addr, name);
                scannedDevices.put(addr, dev);   // 保留带地址类型的原始设备对象
                if (isNew) {
                    JSObject d = new JSObject();
                    d.put("address", addr);
                    d.put("name", name);
                    d.put("rssi", result.getRssi());
                    emit("deviceFound", d);
                }
            }

            @Override
            public void onScanFailed(int errorCode) {
                JSObject d = new JSObject();
                d.put("error", "扫描失败：" + errorCode);
                emit("scanError", d);
            }
        };

        try {
            scanner = a.getBluetoothLeScanner();
            if (filters.isEmpty()) scanner.startScan(null, settings, scanCallback);
            else scanner.startScan(filters, settings, scanCallback);
        } catch (SecurityException e) {
            call.reject("扫描需要蓝牙权限");
            return;
        }

        // 8 秒后自动停止扫描
        main.postDelayed(() -> stopScanInternal(), 8000);
        JSObject r = new JSObject();
        r.put("started", true);
        call.resolve(r);
    }

    @PluginMethod
    public void stopScan(PluginCall call) {
        stopScanInternal();
        JSObject r = new JSObject();
        r.put("stopped", true);
        call.resolve(r);
    }

    private void stopScanInternal() {
        if (scanner != null && scanCallback != null) {
            try { scanner.stopScan(scanCallback); } catch (Exception ignore) {}
        }
        scanner = null;
        scanCallback = null;
    }

    /* ---------------- 连接 ---------------- */

    @PluginMethod
    public void connect(PluginCall call) {
        String address = call.getString("address");
        if (address == null || address.isEmpty()) { call.reject("缺少设备地址"); return; }
        if (!hasBt()) { call.reject("缺少蓝牙权限"); return; }
        BluetoothAdapter a = adapter();
        if (a == null || !a.isEnabled()) { call.reject("蓝牙未开启"); return; }

        disconnectInternal();
        stopScanInternal();

        // 优先使用扫描时保存的原始设备对象：它带有正确的地址类型(random/public)。
        // 若用 getRemoteDevice(address) 重建，会按 public 处理，随机静态地址的马桶将连不上。
        BluetoothDevice dev = scannedDevices.get(address);
        if (dev == null) {
            try { dev = a.getRemoteDevice(address); }
            catch (IllegalArgumentException e) { call.reject("设备地址无效"); return; }
        }

        final int token = ++connectToken;
        try {
            // 显式 TRANSPORT_LE，避免双模手机优先走 BR/EDR 经典蓝牙导致连接失败
            gatt = dev.connectGatt(getContext(), false, gattCallback, BluetoothDevice.TRANSPORT_LE);
        } catch (SecurityException e) {
            call.reject("连接需要蓝牙权限");
            return;
        }
        if (gatt == null) { call.reject("发起连接失败，请重试"); return; }

        // 20 秒连接超时；token 校验让过期回调在重连后自动失效
        main.postDelayed(() -> {
            if (token != connectToken) return;
            if (!connected) {
                JSObject d = new JSObject();
                d.put("connected", false);
                d.put("error", "连接超时：设备无响应（请确认马桶未被 HA 或其他手机占用）");
                emit("connectionState", d);
                disconnectInternal();
            }
        }, 20000);

        JSObject r = new JSObject();
        r.put("connecting", true);
        call.resolve(r);
    }

    private final BluetoothGattCallback gattCallback = new BluetoothGattCallback() {
        @Override
        public void onConnectionStateChange(BluetoothGatt g, int status, int newState) {
            if (status != BluetoothGatt.GATT_SUCCESS) {
                // Android 常见：133 = 设备忙/已被其它中心占用（HA 集成仍连着马桶时最常见）
                Log.w(TAG, "onConnectionStateChange status=" + status + " newState=" + newState);
                connected = false;
                JSObject d = new JSObject();
                d.put("connected", false);
                String detail = status == 133
                        ? "失败(133)：马桶可能仍被 HA 集成占用，请在 HA 中关闭蓝牙集成或断开后重试"
                        : "失败：GATT 状态码 " + status + "（请确认设备未被其它设备占用）";
                d.put("error", detail);
                emit("connectionState", d);
                try { g.close(); } catch (Exception ignore) {}
                if (gatt == g) { gatt = null; writeChar = null; }
                return;
            }
            if (newState == BluetoothProfile.STATE_CONNECTED) {
                Log.i(TAG, "GATT connected, discovering services");
                connected = true;
                // 部分手机过早 discoverServices 会失败，稍作延时更稳
                main.postDelayed(() -> {
                    if (connected && hasBt()) {
                        try { g.discoverServices(); }
                        catch (Exception e) { Log.w(TAG, "discoverServices: " + e); }
                    }
                }, 120);
            } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                connected = false;
                JSObject d = new JSObject();
                d.put("connected", false);
                emit("connectionState", d);
                try { g.close(); } catch (Exception ignore) {}
                if (gatt == g) { gatt = null; writeChar = null; }
            }
        }

        @Override
        public void onServicesDiscovered(BluetoothGatt g, int status) {
            if (status != BluetoothGatt.GATT_SUCCESS) {
                JSObject d = new JSObject();
                d.put("connected", false);
                d.put("error", "服务发现失败：" + status);
                emit("connectionState", d);
                return;
            }
            BluetoothGattService svc = g.getService(UUID_SERVICE);
            if (svc == null) {
                JSObject d = new JSObject();
                d.put("connected", false);
                d.put("error", "未找到 FFE0 服务");
                emit("connectionState", d);
                return;
            }
            writeChar = svc.getCharacteristic(UUID_CHAR);
            if (writeChar == null) {
                JSObject d = new JSObject();
                d.put("connected", false);
                d.put("error", "未找到 FFE1 特征");
                emit("connectionState", d);
                return;
            }
            // 打开 Notify（CCCD）
            if (hasBt()) {
                g.setCharacteristicNotification(writeChar, true);
                BluetoothGattDescriptor cccd = writeChar.getDescriptor(UUID_CCCD);
                if (cccd != null) {
                    cccd.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);
                    g.writeDescriptor(cccd);
                }
            }
            // CCCD 订阅需要一点时间生效，稍后再发状态查询帧，否则第一帧会被马桶丢弃。
            main.postDelayed(() -> {
                if (connected && gatt != null && writeChar != null && hasBt()) {
                    try {
                        writeChar.setValue(fromHex("FC12010000001100FC"));   // query_state
                        writeChar.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE);
                        gatt.writeCharacteristic(writeChar);
                        Log.i(TAG, "sent query_state after connect");
                    } catch (Exception e) { Log.w(TAG, "query_state: " + e); }
                }
            }, 350);
            JSObject d = new JSObject();
            d.put("connected", true);
            emit("connectionState", d);
        }

        @Override
        public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c) {
            byte[] data = c.getValue();
            if (data == null) return;
            JSObject d = new JSObject();
            d.put("hex", toHex(data));
            emit("notification", d);
        }

        @Override
        public void onCharacteristicWrite(BluetoothGatt g, BluetoothGattCharacteristic c, int status) {
            JSObject d = new JSObject();
            d.put("ok", status == BluetoothGatt.GATT_SUCCESS);
            if (status != BluetoothGatt.GATT_SUCCESS) d.put("error", "写入失败：" + status);
            emit("writeResult", d);
        }
    };

    /* ---------------- 读写 ---------------- */

    @PluginMethod
    public void write(PluginCall call) {
        String hex = call.getString("hex");
        if (hex == null || hex.isEmpty()) { call.reject("缺少 hex 数据"); return; }
        if (gatt == null || writeChar == null) { call.reject("未连接马桶"); return; }
        byte[] bytes = fromHex(hex);
        if (bytes.length == 0) { call.reject("hex 格式错误"); return; }
        try {
            writeChar.setValue(bytes);
            // SQ9650 用 Write Without Response
            writeChar.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE);
            boolean ok = gatt.writeCharacteristic(writeChar);
            JSObject r = new JSObject();
            r.put("sent", ok);
            call.resolve(r);
        } catch (SecurityException e) {
            call.reject("写入需要蓝牙权限");
        }
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        disconnectInternal();
        JSObject r = new JSObject();
        r.put("disconnected", true);
        call.resolve(r);
    }

    @PluginMethod
    public void isConnected(PluginCall call) {
        JSObject r = new JSObject();
        r.put("connected", connected);
        call.resolve(r);
    }

    private void disconnectInternal() {
        connected = false;
        if (gatt != null) {
            try { gatt.disconnect(); gatt.close(); } catch (Exception ignore) {}
            gatt = null;
            writeChar = null;
        }
    }

    /* ---------------- 外部链接 ---------------- */

    /** 用系统浏览器打开外部 URL（赞助入口用） */
    @PluginMethod
    public void openUrl(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("url 为空");
            return;
        }
        try {
            android.content.Intent intent = new android.content.Intent(android.content.Intent.ACTION_VIEW);
            intent.setData(android.net.Uri.parse(url));
            intent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject r = new JSObject();
            r.put("opened", true);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("无法打开链接: " + e.getMessage());
        }
    }

    /* ---------------- 工具 ---------------- */

    private static String toHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) sb.append(String.format(Locale.US, "%02X", b & 0xFF));
        return sb.toString();
    }

    private static byte[] fromHex(String hex) {
        String s = hex.replace("0x", "").replaceAll("[\\s,_:-]", "");
        if (s.length() % 2 != 0) return new byte[0];
        byte[] out = new byte[s.length() / 2];
        for (int i = 0; i < out.length; i++) {
            try { out[i] = (byte) Integer.parseInt(s.substring(i * 2, i * 2 + 2), 16); }
            catch (NumberFormatException e) { return new byte[0]; }
        }
        return out;
    }
}
