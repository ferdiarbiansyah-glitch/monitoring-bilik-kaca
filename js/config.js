/* ==========================================================
   KONFIGURASI MQTT, STATE GLOBAL, UTILITAS & SUB-BAB 2.1.2
   ========================================================== */

const MQTT_CONFIG = {
    brokerUrl: "wss://broker.hivemq.com:8884/mqtt",
    topics: {
        bilik1: "unand/te/kaca/bilik1",
        bilik2: "unand/te/kaca/bilik2",
        status1: "unand/te/kaca/bilik1/status",
        status2: "unand/te/kaca/bilik2/status",
        solar: "unand/te/kaca/solar"
    }
};

const STORAGE_KEYS = {
    history: "unand_kaca_history_v2",
    markers: "unand_kaca_markers_v2",
    alerts: "unand_kaca_alerts_v2",
    sessionStart: "unand_kaca_session_start_v2"
};

// Sesuai SAMPLE_INTERVAL_MS = 60000UL di ESP32
const NODE_OFFLINE_TIMEOUT_MS = 150000; // 2,5 menit tanpa paket = Offline
const PAIR_WINDOW_MS = 30000; // Jendela pairing Bilik 1 & 2 (maks 30 dtk)
const BUFFER_AGE_THRESHOLD_MS = 90000; // Selisih > 90 dtk dari jam sekarang = buffer RTC
const TSL2591_SAT_100MS = 36863; // Ambang saturasi TSL2591 (100 ms) di ESP32
const MAX_STORED_RECORDS = 1440; // 24 jam penuh @ 1 sampel/menit

function readNumSetting(key, fallback) {
    const raw = localStorage.getItem(key);
    if (raw === null || raw === "") return fallback;
    const val = Number(raw);
    return Number.isFinite(val) ? val : fallback;
}

const APP_SETTINGS = {
    specimen1: localStorage.getItem("unand_spec_b1") || "Kaca Konvensional (Clear 5 mm)",
    specimen2: localStorage.getItem("unand_spec_b2") || "Kaca Low-E (Uji)",
    latitude: readNumSetting("unand_lat", -0.9145), // Kampus Unand Limau Manis, Padang
    longitude: readNumSetting("unand_lon", 100.4606),
    azimuthDeg: readNumSetting("unand_azimuth_deg", 0), // 0° Utara, 90° Timur, 180° Selatan, 270° Barat
    offsetTOut: readNumSetting("unand_offset_tout", 0),
    offsetTB1: readNumSetting("unand_offset_tb1", 0),
    offsetTB2: readNumSetting("unand_offset_tb2", 0),
    tempWarn: readNumSetting("unand_temp_warn", 40),
    tempCrit: readNumSetting("unand_temp_crit", 45),
    syncIntervalSec: readNumSetting("unand_sync_sec", 3), // Hanya untuk mode simulasi
    maxPoints: readNumSetting("unand_max_points", 60)
};

function createEmptyChamberState() {
    return {
        t_out: null,
        t_in: null,
        lux_out: null,
        lux_in: null,
        ir_out: null,
        ir_in: null,
        rssi: null,
        seq: null,
        epoch: 0,
        tsIso: "",
        buffered: false,
        lastSampleMs: 0, // Timestamp pengukuran asli (NTP/epoch) yang ditampilkan
        lastUpdatedMs: 0, // Timestamp penerimaan paket telemetri terakhir di browser
        lastPacketRecvMs: 0, // Timestamp penerimaan paket (termasuk burst flush buffer)
        lastStatusMs: 0, // Timestamp pesan topik status terakhir
        statusText: "unknown", // "online" | "offline" | "unknown"
        online: false,
        source: "Menunggu Data",
        sensor_ok: {
            ds_out: null,
            ds_in: null,
            bh_out: null,
            bh_in: null,
            tsl_out: null,
            tsl_in: null
        }
    };
}

const state = {
    kaca1: createEmptyChamberState(),
    kaca2: createEmptyChamberState()
};

let historyRecords = [];
let eventMarkers = [];
let alertLogs = [];
let sessionStartMs = Date.now();
let activeView = "dashboard";
let chartsPaused = false;
let simulationEnabled = false;

function isValidNum(val) {
    return typeof val === "number" && Number.isFinite(val);
}

function escapeHtml(str) {
    return String(str === null || str === undefined ? "" : str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function fmtFixed(val, digits = 2, fallback = "--") {
    return isValidNum(val) ? val.toFixed(digits) : fallback;
}

function fmtSigned(val, digits = 1, fallback = "--") {
    if (!isValidNum(val)) return fallback;
    return (val >= 0 ? "+" : "") + val.toFixed(digits);
}

function fmtIntLocale(val, fallback = "--") {
    return isValidNum(val) ? Math.round(val).toLocaleString("id-ID") : fallback;
}

function avgValid(arr) {
    const valid = arr.filter(isValidNum);
    if (valid.length === 0) return null;
    return valid.reduce((sum, v) => sum + v, 0) / valid.length;
}

function formatDuration(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const h = String(Math.floor(totalSec / 3600)).padStart(2, "0");
    const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, "0");
    const s = String(totalSec % 60).padStart(2, "0");
    return h + ":" + m + ":" + s;
}

function formatClockWIB(ms) {
    if (!isValidNum(ms) || ms <= 0) return "--:--:--";
    return new Date(ms).toLocaleTimeString("id-ID", {
        timeZone: "Asia/Jakarta",
        hour12: false
    });
}

function toLocalDateISO(dateObj = new Date()) {
    // Format tanggal kalender WIB (UTC+7)
    const wib = new Date(dateObj.getTime() + 7 * 3600 * 1000);
    const y = wib.getUTCFullYear();
    const m = String(wib.getUTCMonth() + 1).padStart(2, "0");
    const d = String(wib.getUTCDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
}

function resolvePacketTimestampMs(data, fallbackMs) {
    if (isValidNum(data.epoch) && data.epoch > 1700000000) {
        return data.epoch * 1000;
    }
    if (typeof data.ts === "string" && data.ts.length >= 19 && !data.ts.startsWith("1970-")) {
        const parsed = Date.parse(data.ts);
        if (Number.isFinite(parsed) && parsed > 1700000000000) {
            return parsed;
        }
    }
    return fallbackMs;
}

function formatOrientationText(deg) {
    const norm = ((Number(deg) % 360) + 360) % 360;
    const dirs = [
        "Utara", "Timur Laut", "Timur", "Tenggara",
        "Selatan", "Barat Daya", "Barat", "Barat Laut"
    ];
    const idx = Math.round(norm / 45) % 8;
    return dirs[idx] + " (" + norm + "°)";
}

function formatRssiInfo(rssi) {
    if (!isValidNum(rssi)) {
        return { text: "-- dBm", cls: "px-1.5 py-0.5 rounded bg-slate-100 text-slate-500" };
    }
    if (rssi <= -120) {
        return { text: "No Wi-Fi", cls: "px-1.5 py-0.5 rounded bg-red-50 text-red-700 border border-red-200" };
    }
    if (rssi >= -65) {
        return { text: rssi + " dBm", cls: "px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200" };
    }
    if (rssi >= -80) {
        return { text: rssi + " dBm", cls: "px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200" };
    }
    return { text: rssi + " dBm", cls: "px-1.5 py-0.5 rounded bg-red-50 text-red-700 border border-red-200" };
}

function calculateThermalMetrics(rawTOut, rawTIn, offOut = 0, offIn = 0) {
    const tLuar = isValidNum(rawTOut) ? +(rawTOut + offOut).toFixed(2) : null;
    const tDalam = isValidNum(rawTIn) ? +(rawTIn + offIn).toFixed(2) : null;
    const deltaT = tLuar !== null && tDalam !== null ? +(tDalam - tLuar).toFixed(2) : null;
    const tauT = tLuar !== null && tDalam !== null && tLuar > 0 ? +((tDalam / tLuar) * 100).toFixed(1) : null;
    return { tLuar, tDalam, deltaT, tauT };
}

// Perhitungan Geometri Surya (Duffie & Beckman) untuk dinding kaca vertikal (β = 90°)
function calculateSolarGeometry(dateObj = new Date()) {
    const DEG = Math.PI / 180;
    const RAD = 180 / Math.PI;
    const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

    const wibMs = dateObj.getTime() + 7 * 3600 * 1000;
    const wib = new Date(wibMs);
    const startOfYearUtc = Date.UTC(wib.getUTCFullYear(), 0, 0);
    const todayUtc = Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate());
    const n = Math.floor((todayUtc - startOfYearUtc) / 86400000);

    // Deklinasi surya (persamaan Cooper)
    const declDeg = 23.45 * Math.sin(((360 / 365) * (284 + n)) * DEG);

    // Equation of Time (Spencer / Duffie & Beckman Eq. 1.5.3)
    const B = ((n - 1) * 360 / 365) * DEG;
    const eotMin = 229.2 * (
        0.000075 +
        0.001868 * Math.cos(B) -
        0.032077 * Math.sin(B) -
        0.014615 * Math.cos(2 * B) -
        0.04089 * Math.sin(2 * B)
    );

    // Waktu Surya (WIB: meridian standar Lst = 105° BT)
    const clockMin = wib.getUTCHours() * 60 + wib.getUTCMinutes() + wib.getUTCSeconds() / 60;
    const solarMin = clockMin + 4 * (APP_SETTINGS.longitude - 105) + eotMin;
    const normSolarMin = ((solarMin % 1440) + 1440) % 1440;
    const stH = String(Math.floor(normSolarMin / 60)).padStart(2, "0");
    const stM = String(Math.floor(normSolarMin % 60)).padStart(2, "0");
    const solarTimeStr = stH + ":" + stM;

    const hourAngleDeg = (solarMin - 720) / 4;
    const latRad = APP_SETTINGS.latitude * DEG;
    const declRad = declDeg * DEG;
    const omegaRad = hourAngleDeg * DEG;

    const cosZenith = clamp(
        Math.cos(latRad) * Math.cos(declRad) * Math.cos(omegaRad) +
        Math.sin(latRad) * Math.sin(declRad), -1,
        1
    );
    const zenithRad = Math.acos(cosZenith);
    const zenithDeg = zenithRad * RAD;
    const elevationDeg = 90 - zenithDeg;

    // Azimuth surya Duffie & Beckman (0° = Selatan, Timur negatif, Barat positif)
    let solarAzDB = 0;
    const denom = Math.sin(zenithRad) * Math.cos(latRad);
    if (Math.abs(denom) > 1e-6) {
        const cosAz = clamp((cosZenith * Math.sin(latRad) - Math.sin(declRad)) / denom, -1, 1);
        const signOmega = hourAngleDeg < 0 ? -1 : 1;
        solarAzDB = signOmega * Math.abs(Math.acos(cosAz) * RAD);
    }
    const solarCompassAz = (180 + solarAzDB + 360) % 360;

    // Konversi orientasi kompas kaca ke konvensi Duffie & Beckman
    const surfAzDB = ((APP_SETTINGS.azimuthDeg - 180 + 540) % 360) - 180;
    const cosInc = clamp(Math.sin(zenithRad) * Math.cos((solarAzDB - surfAzDB) * DEG), -1, 1);
    const incidenceDeg = Math.acos(cosInc) * RAD;

    const isDaylight = elevationDeg > 0;
    const isDirectSun = isDaylight && incidenceDeg < 90;

    return {
        dayOfYear: n,
        declination: +declDeg.toFixed(2),
        eotMinutes: +eotMin.toFixed(1),
        solarTimeStr: solarTimeStr,
        hourAngle: +hourAngleDeg.toFixed(1),
        zenith: +zenithDeg.toFixed(1),
        elevation: +elevationDeg.toFixed(1),
        solarAzimuthDB: +solarAzDB.toFixed(1),
        solarCompassAz: +solarCompassAz.toFixed(1),
        incidenceAngle: +incidenceDeg.toFixed(1),
        isDaylight: isDaylight,
        isDirectSun: isDirectSun
    };
}