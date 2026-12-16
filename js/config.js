// ==========================================
// KONFIGURASI BROKER MQTT, STORAGE & STATE GLOBAL
// ==========================================
const STORAGE_KEYS = {
    history: "unand_iot_history_v1",
    alerts: "unand_iot_alerts_v1",
    markers: "unand_iot_markers_v1",
    sessionStart: "unand_iot_session_start_v1"
};

const MQTT_CONFIG = {
    brokerUrl: localStorage.getItem("unand_mqtt_url") || "wss://broker.hivemq.com:8884/mqtt",
    topicBilik1: localStorage.getItem("unand_topic_b1") || "unand/te/kaca/bilik1",
    topicBilik2: localStorage.getItem("unand_topic_b2") || "unand/te/kaca/bilik2",
    topicStatus: localStorage.getItem("unand_topic_status") || "unand/te/kaca/status"
};

const APP_SETTINGS = {
    specimen1: localStorage.getItem("unand_spec_b1") || "Kaca Bening 5 mm (Kontrol)",
    specimen2: localStorage.getItem("unand_spec_b2") || "Kaca Low-E / Film Riben",
    tempWarn: parseFloat(localStorage.getItem("unand_temp_warn")) || 37.0,
    tempCrit: parseFloat(localStorage.getItem("unand_temp_crit")) || 40.0,
    maxPoints: parseInt(localStorage.getItem("unand_max_points"), 10) || 25,
    syncIntervalSec: parseInt(localStorage.getItem("unand_sync_sec"), 10) || 3
};

const MAX_STORED_RECORDS = 5000;
const WATCHDOG_TIMEOUT_MS = 25000;

let mqttClient = null;
let activeView = "dashboard";
let isDemo = true;
let isAutoDemo = true;
let mqttConnected = false;
let chartsPaused = false;
let demoInterval = null;
let liveSyncInterval = null;
let hasPendingLiveData = false;
let wipeConfirmArmed = false;

let sessionStartMs = parseInt(localStorage.getItem(STORAGE_KEYS.sessionStart), 10) || Date.now();
let lastUpdateK1 = null;
let lastUpdateK2 = null;

let chartDonut1 = null,
    chartDonut2 = null,
    chartTemp = null,
    chartLux = null,
    chartIR = null,
    chartAnalytics = null;

const csvLogs = [];
const historyRecords = [];
const alertLogs = [];
const eventMarkers = [];
let lastAlertStateKey = "NORMAL";

const nodeStats = {
    k1: {
        packets: 0,
        rssi: null,
        online: true
    },
    k2: {
        packets: 0,
        rssi: null,
        online: true
    }
};

const state = {
    kaca1: {
        t_out: 33.0,
        t_in: 36.2,
        lux_out: 65000,
        lux_in: 54000,
        ir_out: 18500,
        ir_in: 14200
    },
    kaca2: {
        t_out: 33.4,
        t_in: 31.4,
        lux_out: 65400,
        lux_in: 46800,
        ir_out: 18750,
        ir_in: 3900
    },
    status: {
        ds18b20: 1,
        bh1750: 1,
        tsl2591: 1
    }
};

// ==========================================
// UTILITAS UMUM & IKON STATUS WI-FI
// ==========================================
function getWifiSvg(isConnected, sizeClass = "w-4 h-4") {
    if (isConnected) {
        return `<svg class="${sizeClass} text-emerald-600 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M8.111 16.404a5.5 5.5 0 017.778 0M12 20h.01m-7.08-7.071c3.904-3.905 10.236-3.905 14.141 0M1.394 9.393c5.857-5.857 15.355-5.857 21.213 0" />
        </svg>`;
    }
    return `<svg class="${sizeClass} text-rose-600 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" d="M8.111 16.404a5.5 5.5 0 017.778 0M12 20h.01m-7.08-7.071c3.904-3.905 10.236-3.905 14.141 0M1.394 9.393c5.857-5.857 15.355-5.857 21.213 0M3 3l18 18" />
    </svg>`;
}

function toLocalDateISO(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, "0");
    const d = String(dateObj.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

function formatIndoDateFromISO(isoStr) {
    if (!isoStr) return "-";
    const [y, m, d] = isoStr.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric"
    });
}

const calcRatio = (inside, outside) => outside > 0 ? +((inside / outside) * 100).toFixed(1) : 0;

const calcDelta = (outside, inside) => {
    const diff = outside - inside;
    if (Math.abs(diff) < 0.05) return "0.0 °C";
    return (diff > 0 ? "+" : "") + diff.toFixed(1) + " °C";
};

function calcStats(arr) {
    if (!arr.length) return { min: 0, max: 0, avg: 0 };
    let min = arr[0],
        max = arr[0],
        sum = 0;
    for (const v of arr) {
        if (v < min) min = v;
        if (v > max) max = v;
        sum += v;
    }
    return { min, max, avg: sum / arr.length };
}