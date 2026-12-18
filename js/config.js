/* ==========================================================
   KONFIGURASI SISTEM, STATE GLOBAL & ALGORITMA SUB-BAB 2.1.2
   ========================================================== */

const savedAzimuth = localStorage.getItem("unand_azimuth_deg");

const APP_SETTINGS = {
    specimen1: localStorage.getItem("unand_spec_b1") || "Kaca Bening 5 mm (Kontrol)",
    specimen2: localStorage.getItem("unand_spec_b2") || "Kaca Low-E / Film Riben",
    // Konstanta Lokasi Pengujian & Orientasi Bilik (Sub-bab 2.1.2.c)
    latitude: parseFloat(localStorage.getItem("unand_lat")) || -0.9145, // Lintang (phi), default Kampus UNAND Limau Manis
    longitude: parseFloat(localStorage.getItem("unand_lon")) || 100.4582, // Bujur lokasi (L_loc)
    stdMeridian: 105.0, // Bujur standar WIB (L_st = 105° BT)
    azimuthDeg: savedAzimuth !== null && !isNaN(parseInt(savedAzimuth, 10)) ? parseInt(savedAzimuth, 10) : 90, // Kompas 0-360° (90° = Timur)
    // Koreksi Offset Kalibrasi Suhu DS18B20 (Sub-bab 2.1.2.a)
    offsetTOut: parseFloat(localStorage.getItem("unand_offset_tout")) || 0.0,
    offsetTB1: parseFloat(localStorage.getItem("unand_offset_tb1")) || 0.0,
    offsetTB2: parseFloat(localStorage.getItem("unand_offset_tb2")) || 0.0,
    // Ambang Alarm & Sampling
    tempWarn: parseFloat(localStorage.getItem("unand_temp_warn")) || 37.0,
    tempCrit: parseFloat(localStorage.getItem("unand_temp_crit")) || 40.0,
    maxPoints: parseInt(localStorage.getItem("unand_max_points"), 10) || 25,
    syncIntervalSec: parseInt(localStorage.getItem("unand_sync_sec"), 10) || 3
};

const MQTT_CONFIG = {
    brokerUrl: "wss://broker.hivemq.com:8884/mqtt",
    topics: {
        bilik1: "unand/te/kaca/bilik1",
        bilik2: "unand/te/kaca/bilik2",
        status: "unand/te/kaca/status",
        solar: "unand/te/kaca/solar"
    }
};

const STORAGE_KEYS = {
    history: "unand_kaca_history_v2",
    markers: "unand_kaca_markers_v2",
    alerts: "unand_kaca_alerts_v2",
    sessionStart: "unand_kaca_session_start_v2"
};

const MAX_STORED_RECORDS = 1500;

// State Data Sensor Terkini
const state = {
    kaca1: {
        t_out: 33.2,
        t_in: 37.0,
        lux_out: 64954,
        lux_in: 54006,
        ir_out: 18305,
        ir_in: 14442,
        lastUpdatedMs: Date.now(),
        source: "Simulasi"
    },
    kaca2: {
        t_out: 33.6,
        t_in: 31.3,
        lux_out: 65120,
        lux_in: 24850,
        ir_out: 18410,
        ir_in: 3865,
        lastUpdatedMs: Date.now(),
        source: "Simulasi"
    }
};

let csvLogs = [];
let historyRecords = [];
let eventMarkers = [];
let alertLogs = [];
let sessionStartMs = parseInt(localStorage.getItem(STORAGE_KEYS.sessionStart), 10) || Date.now();
let activeView = "dashboard";
let chartsPaused = false;
let simulationEnabled = true;

// ==========================================
// FUNGSI FORMAT WAKTU & ORIENTASI KOMPAS
// ==========================================
function formatDuration(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const h = String(Math.floor(totalSec / 3600)).padStart(2, "0");
    const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, "0");
    const s = String(totalSec % 60).padStart(2, "0");
    return `${h}:${m}:${s}`;
}

function toLocalDateISO(dateObj = new Date()) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, "0");
    const d = String(dateObj.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

function formatOrientationText(compassDeg) {
    const d = ((Number(compassDeg) % 360) + 360) % 360;
    const dirs = ["Utara", "Timur Laut", "Timur", "Tenggara", "Selatan", "Barat Daya", "Barat", "Barat Laut"];
    const idx = Math.round(d / 45) % 8;
    return `${dirs[idx]} (${d}°)`;
}

// Konversi Kompas (0°=Utara, 90°=Timur, 180°=Selatan, 270°=Barat) ke Azimut Duffie & Beckman (0°=Selatan, -90°=Timur, +90°=Barat)
function compassToDuffieAzimuth(compassDeg) {
    const d = ((Number(compassDeg) % 360) + 360) % 360;
    return ((d - 180 + 540) % 360) - 180;
}

// ==========================================
// SUB-BAB 2.1.2.a & 2.1.2.b: KALIBRASI OFFSET, ΔT & TRANSMITANSI SUHU (τ_T)
// ==========================================
function calculateThermalMetrics(rawTOut, rawTIn, offsetOut = 0, offsetIn = 0) {
    const tLuar = +(Number(rawTOut) + Number(offsetOut)).toFixed(2);
    const tDalam = +(Number(rawTIn) + Number(offsetIn)).toFixed(2);
    const deltaT = +(tDalam - tLuar).toFixed(2); // ΔT = T_dalam - T_luar
    const tauT = tLuar !== 0 ? +((tDalam / tLuar) * 100).toFixed(1) : 0; // τ_T = (T_dalam / T_luar) x 100%
    return { tLuar, tDalam, deltaT, tauT };
}

// ==========================================
// SUB-BAB 2.1.2.c: GEOMETRI SURYA (DUFFIE & BECKMAN)
// ==========================================
function calculateSolarGeometry(
    dateObj = new Date(),
    latDeg = APP_SETTINGS.latitude,
    lonDeg = APP_SETTINGS.longitude,
    compassAzDeg = APP_SETTINGS.azimuthDeg
) {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const toDeg = (rad) => (rad * 180) / Math.PI;
    const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

    // Hari ke-n dalam setahun (n = 1..365)
    const startOfYear = new Date(dateObj.getFullYear(), 0, 0);
    const n = Math.min(365, Math.max(1, Math.floor((dateObj - startOfYear) / 86400000)));

    // 1. Sudut Deklinasi Matahari (delta): δ = 23.45° * sin(360° * (284 + n) / 365)
    const declDeg = 23.45 * Math.sin(toRad(360 * ((284 + n) / 365)));
    const declRad = toRad(declDeg);

    // 2. Waktu Surya (Solar Time) dan Sudut Jam (omega)
    const stdTimeMin = dateObj.getHours() * 60 + dateObj.getMinutes() + dateObj.getSeconds() / 60;
    const B = toRad(((n - 1) * 360) / 365);
    const eotMin = 229.2 * (
        0.000075 +
        0.001868 * Math.cos(B) -
        0.032077 * Math.sin(B) -
        0.014615 * Math.cos(2 * B) -
        0.04089 * Math.sin(2 * B)
    );
    const Lst = APP_SETTINGS.stdMeridian; // 105° BT untuk WIB
    const solarTimeMin = stdTimeMin + 4 * (Lst - lonDeg) + eotMin;
    const solarTimeHours = solarTimeMin / 60;
    const omegaDeg = 15 * (solarTimeHours - 12); // Negatif pagi, 0° tengah hari surya, positif sore
    const omegaRad = toRad(omegaDeg);

    const normSolarMin = ((solarTimeMin % 1440) + 1440) % 1440;
    const solH = String(Math.floor(normSolarMin / 60)).padStart(2, "0");
    const solM = String(Math.floor(normSolarMin % 60)).padStart(2, "0");
    const solarTimeStr = `${solH}:${solM}`;

    // 3. Sudut Zenit (theta_z) dan Ketinggian Matahari (alpha_s)
    const phiRad = toRad(latDeg);
    const cosThetaZ = clamp(
        Math.cos(phiRad) * Math.cos(declRad) * Math.cos(omegaRad) + Math.sin(phiRad) * Math.sin(declRad), -1,
        1
    );
    const thetaZRad = Math.acos(cosThetaZ);
    const zenithDeg = toDeg(thetaZRad);
    const elevationDeg = 90 - zenithDeg; // αs = 90° - θz

    // 4. Sudut Azimut Matahari (gamma_s) — konvensi Duffie & Beckman (0° = Selatan, - = Timur, + = Barat)
    const sinThetaZ = Math.sin(thetaZRad);
    const cosPhi = Math.cos(phiRad);
    let gammaSDeg = 0;
    if (Math.abs(sinThetaZ * cosPhi) > 1e-7) {
        const cosGammaArg = clamp(
            (cosThetaZ * Math.sin(phiRad) - Math.sin(declRad)) / (sinThetaZ * cosPhi), -1,
            1
        );
        const absGammaDeg = Math.abs(toDeg(Math.acos(cosGammaArg)));
        const signOmega = omegaDeg < 0 ? -1 : 1;
        gammaSDeg = signOmega * absGammaDeg;
    }
    const solarCompassAzDeg = (gammaSDeg + 180 + 360) % 360;

    // 5. Sudut Datang Sinar Matahari (theta) pada Kaca Vertikal (beta = 90°)
    // cos(theta) = sin(theta_z) * cos(gamma_s - gamma)
    const gammaSurfaceDB = compassToDuffieAzimuth(compassAzDeg);
    const cosTheta = clamp(sinThetaZ * Math.cos(toRad(gammaSDeg - gammaSurfaceDB)), -1, 1);
    const incidenceDeg = toDeg(Math.acos(cosTheta));

    const isDaylight = elevationDeg > 0;
    const isDirectSun = isDaylight && incidenceDeg < 90;

    return {
        dayOfYear: n,
        declination: +declDeg.toFixed(2),
        eotMinutes: +eotMin.toFixed(2),
        solarTimeStr,
        hourAngle: +omegaDeg.toFixed(2),
        zenith: +zenithDeg.toFixed(2),
        elevation: +elevationDeg.toFixed(2),
        solarAzimuthDB: +gammaSDeg.toFixed(2),
        solarCompassAz: +solarCompassAzDeg.toFixed(1),
        surfaceAzimuthDB: +gammaSurfaceDB.toFixed(1),
        incidenceAngle: +incidenceDeg.toFixed(2),
        isDaylight,
        isDirectSun
    };
}