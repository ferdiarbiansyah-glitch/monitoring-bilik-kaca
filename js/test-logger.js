/* ==========================================================
   ADD-ON PENGUJIAN UJI A & UJI B + FILTER HARI/TANGGAL/JAM (v3)
   - Menangkap tombol asli "Ekspor CSV (N)" & "Cetak PDF" / "Cetak Grafik"
   - Prioritas epoch_ms (milidetik) & flag BUFFERED dari ESP32
   - Waktu terima (WIB ISO .mmm + epoch ms), latensi & quality_flag di CSV
   - Cek duplikat penuh + counter duplikat + log sambung/putus MQTT
   - Grafik cetak vektor SVG + kop Unand/Kampus Merdeka + tabel statistik
   - Screen Wake Lock
   ========================================================== */

(function() {
    "use strict";

    const LOGGER_VERSION = "v3";
    const TEST_STORAGE_KEY = "unand_kaca_test_logger_v1";
    const MAX_CONN_LOGS = 2000;
    const MAX_LATENCY_SAMPLES = 5000;
    const VALID_EPOCH_MS_MIN = 1700000000000;
    const WIB_OFFSET_MS = 7 * 3600 * 1000;
    const HARI_ID = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

    // Simpan referensi fungsi asli sebelum dibungkus
    const origResolvePacketTimestampMs = typeof resolvePacketTimestampMs === "function" ? resolvePacketTimestampMs : null;
    const origHandleIncomingMqttPayload = typeof handleIncomingMqttPayload === "function" ? handleIncomingMqttPayload : null;
    const origIsDuplicatePacket = typeof isDuplicatePacket === "function" ? isDuplicatePacket : null;
    const origRecordOrMergeSample = typeof recordOrMergeSample === "function" ? recordOrMergeSample : null;
    const origInitMqttConnection = typeof initMqttConnection === "function" ? initMqttConnection : null;
    const origToggleSimulationMode = typeof toggleSimulationMode === "function" ? toggleSimulationMode : null;

    let pendingMeta = null;
    let wakeLockSentinel = null;
    let wakeLockStateText = "Tidak didukung";
    const lastNodeStatus = { kaca1: null, kaca2: null };

    // State modal filter hari, tanggal & jam
    let modalMode = "csv"; // "csv" | "print"
    let modalRangeMode = "range"; // "all" | "range"

    function createDefaultTestState() {
        return {
            testStartMs: null,
            hasConnectedOnce: false,
            offlineStartMs: null,
            totalOfflineMs: 0,
            outageCount: 0,
            targetSeq: 60,
            targetDurationMin: 180,
            connLogs: [],
            seenSeq: { kaca1: [], kaca2: [] },
            dupRejected: { kaca1: 0, kaca2: 0 },
            bufferedCount: { kaca1: 0, kaca2: 0 },
            liveLatenciesMs: []
        };
    }

    let testState = createDefaultTestState();

    function isNum(v) {
        if (typeof isValidNum === "function") return isValidNum(v);
        return typeof v === "number" && Number.isFinite(v);
    }

    function toFiniteOrNull(v) {
        if (v === null || v === undefined || v === "") return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
    }

    function safeEsc(s) {
        const str = s === null || s === undefined ? "" : String(s);
        if (typeof escapeHtml === "function") return escapeHtml(str);
        return str
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function safeCsvCell(val) {
        if (typeof escapeCsvCell === "function") return escapeCsvCell(val);
        const s = val === null || val === undefined ? "" : String(val);
        if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
        return s;
    }

    function pad2(n) {
        return String(n).padStart(2, "0");
    }

    function safeFormatDuration(ms) {
        if (typeof formatDuration === "function") return formatDuration(ms);
        const totalSec = Math.max(0, Math.floor(ms / 1000));
        const h = Math.floor(totalSec / 3600);
        const m = Math.floor((totalSec % 3600) / 60);
        const s = totalSec % 60;
        return pad2(h) + ":" + pad2(m) + ":" + pad2(s);
    }

    function getRecords() {
        return (typeof historyRecords !== "undefined" && Array.isArray(historyRecords)) ? historyRecords : [];
    }

    function notify(msg, type) {
        if (typeof showToast === "function") {
            showToast(msg, type || "info");
        } else {
            alert(msg);
        }
    }

    function loadTestState() {
        try {
            const raw = localStorage.getItem(TEST_STORAGE_KEY);
            if (!raw) return;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== "object") return;
            testState = Object.assign(createDefaultTestState(), parsed);
            testState.seenSeq = Object.assign({ kaca1: [], kaca2: [] }, parsed.seenSeq || {});
            testState.dupRejected = Object.assign({ kaca1: 0, kaca2: 0 }, parsed.dupRejected || {});
            testState.bufferedCount = Object.assign({ kaca1: 0, kaca2: 0 }, parsed.bufferedCount || {});
            if (!Array.isArray(testState.connLogs)) testState.connLogs = [];
            if (!Array.isArray(testState.liveLatenciesMs)) testState.liveLatenciesMs = [];
        } catch (e) {
            console.warn("[TestLogger] Gagal memuat state pengujian:", e);
            testState = createDefaultTestState();
        }
    }

    function saveTestState() {
        try {
            localStorage.setItem(TEST_STORAGE_KEY, JSON.stringify(testState));
        } catch (e) {
            if (e && (e.name === "QuotaExceededError" || e.code === 22)) {
                testState.connLogs = testState.connLogs.slice(-500);
                try {
                    localStorage.setItem(TEST_STORAGE_KEY, JSON.stringify(testState));
                } catch (err2) {
                    console.warn("[TestLogger] Gagal menyimpan log uji:", err2);
                }
            }
        }
    }

    function normalizeDateToIso(dateStr) {
        if (typeof dateStr !== "string") return "";
        const s = dateStr.trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
        const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        if (m) return m[3] + "-" + m[2] + "-" + m[1];
        return "";
    }

    function formatIsoWibMs(ms) {
        if (!isNum(ms) || ms <= 0) return "";
        const wib = new Date(ms + WIB_OFFSET_MS);
        return (
            wib.getUTCFullYear() + "-" +
            pad2(wib.getUTCMonth() + 1) + "-" +
            pad2(wib.getUTCDate()) + "T" +
            pad2(wib.getUTCHours()) + ":" +
            pad2(wib.getUTCMinutes()) + ":" +
            pad2(wib.getUTCSeconds()) + "." +
            String(wib.getUTCMilliseconds()).padStart(3, "0") + "+07:00"
        );
    }

    function msToWibParts(ms) {
        if (!isNum(ms) || ms <= 0) return { date: "", time: "", dayName: "" };
        const wib = new Date(ms + WIB_OFFSET_MS);
        return {
            date: wib.getUTCFullYear() + "-" + pad2(wib.getUTCMonth() + 1) + "-" + pad2(wib.getUTCDate()),
            time: pad2(wib.getUTCHours()) + ":" + pad2(wib.getUTCMinutes()) + ":" + pad2(wib.getUTCSeconds()),
            dayName: HARI_ID[wib.getUTCDay()]
        };
    }

    function getDayNameFromDateStr(dateStr) {
        const iso = normalizeDateToIso(dateStr);
        if (!iso) return "";
        const [y, m, d] = iso.split("-").map(Number);
        const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
        return HARI_ID[dt.getUTCDay()] || "";
    }

    function formatDateIndo(dateStr) {
        const iso = normalizeDateToIso(dateStr);
        if (!iso) return dateStr || "-";
        const [y, m, d] = iso.split("-");
        return d + "/" + m + "/" + y;
    }

    function formatWibWithDay(ms) {
        if (!isNum(ms) || ms <= 0) return "-";
        const p = msToWibParts(ms);
        return p.dayName + ", " + formatDateIndo(p.date) + " " + p.time + " WIB";
    }

    function formatFileStampWib(ms) {
        if (!isNum(ms) || ms <= 0) return "data";
        const wib = new Date(ms + WIB_OFFSET_MS);
        return (
            wib.getUTCFullYear() +
            pad2(wib.getUTCMonth() + 1) +
            pad2(wib.getUTCDate()) + "_" +
            pad2(wib.getUTCHours()) +
            pad2(wib.getUTCMinutes())
        );
    }

    function parseWibInputToMs(dateStr, timeStr, isEnd) {
        const iso = normalizeDateToIso(dateStr);
        if (!iso) return null;
        const [y, m, d] = iso.split("-").map(Number);
        let hh = isEnd ? 23 : 0;
        let mm = isEnd ? 59 : 0;
        let ss = isEnd ? 59 : 0;
        let ms = isEnd ? 999 : 0;

        if (timeStr && timeStr.trim() !== "") {
            const clean = timeStr.trim().replace(/\./g, ":");
            if (!/^\d{2}:\d{2}(:\d{2})?$/.test(clean)) return null;
            const parts = clean.split(":").map(Number);
            hh = parts[0];
            mm = parts[1];
            if (parts.length === 3) {
                ss = parts[2];
                ms = isEnd ? 999 : 0;
            } else {
                ss = isEnd ? 59 : 0;
                ms = isEnd ? 999 : 0;
            }
        }
        if (hh > 23 || mm > 59 || ss > 59) return null;
        return Date.UTC(y, m - 1, d, hh, mm, ss, ms) - WIB_OFFSET_MS;
    }

    function getRecordTsMs(r) {
        if (!r) return null;
        if (isNum(r.tsMs) && r.tsMs > 0) return r.tsMs;
        if (isNum(r.epoch_ms) && r.epoch_ms > VALID_EPOCH_MS_MIN) return Math.round(r.epoch_ms);
        if (isNum(r.epoch) && r.epoch > 1700000000) return Math.round(r.epoch * 1000);
        const rawDate = r.dateISO || r.date || "";
        const iso = normalizeDateToIso(rawDate);
        if (iso && typeof r.time === "string") {
            const tClean = r.time.replace(/\./g, ":").replace(/[^\d:]/g, "").slice(0, 8);
            const parsed = parseWibInputToMs(iso, tClean, false);
            if (parsed !== null) return parsed;
        }
        const isoFallback = (r.k1 && r.k1.tsIso) || (r.k2 && r.k2.tsIso) || "";
        if (typeof isoFallback === "string" && isoFallback.length >= 19) {
            const parsed = Date.parse(isoFallback);
            if (Number.isFinite(parsed) && parsed > VALID_EPOCH_MS_MIN) return parsed;
        }
        return null;
    }

    function getHistoryBounds() {
        const list = getRecords();
        let minMs = null;
        let maxMs = null;
        for (let i = 0; i < list.length; i++) {
            const ts = getRecordTsMs(list[i]);
            if (ts === null) continue;
            if (minMs === null || ts < minMs) minMs = ts;
            if (maxMs === null || ts > maxMs) maxMs = ts;
        }
        return { minMs, maxMs, total: list.length };
    }

    function getDistinctDays() {
        const list = getRecords();
        const counts = new Map();
        for (let i = 0; i < list.length; i++) {
            const ts = getRecordTsMs(list[i]);
            if (ts === null) continue;
            const dStr = msToWibParts(ts).date;
            counts.set(dStr, (counts.get(dStr) || 0) + 1);
        }
        return Array.from(counts.entries())
            .sort((a, b) => b[0].localeCompare(a[0]))
            .map(([date, count]) => ({
                date,
                dayName: getDayNameFromDateStr(date),
                label: getDayNameFromDateStr(date) + ", " + formatDateIndo(date) + " (" + count + " sampel)",
                count
            }));
    }

    function filterRecordsByRange(startMs, endMs) {
        const list = getRecords();
        if (startMs === null && endMs === null) return list.slice();
        return list.filter((r) => {
            const ts = getRecordTsMs(r);
            if (ts === null) return false;
            if (startMs !== null && ts < startMs) return false;
            if (endMs !== null && ts > endMs) return false;
            return true;
        });
    }

    function formatMsToMinSec(ms) {
        const totalSec = Math.max(0, Math.floor(ms / 1000));
        const m = Math.floor(totalSec / 60);
        const s = totalSec % 60;
        return m + " mnt " + pad2(s) + " dtk";
    }

    function extractReadMs(data) {
        if (data && isNum(data.epoch_ms) && data.epoch_ms > VALID_EPOCH_MS_MIN) {
            return Math.round(data.epoch_ms);
        }
        if (data && typeof data.ts === "string" && data.ts.length >= 19 && !data.ts.startsWith("1970-")) {
            const parsed = Date.parse(data.ts);
            if (Number.isFinite(parsed) && parsed > VALID_EPOCH_MS_MIN) {
                return parsed;
            }
        }
        if (data && isNum(data.epoch) && data.epoch > 1700000000) {
            return Math.round(data.epoch * 1000);
        }
        return null;
    }

    function calcMedian(arr) {
        if (!arr || arr.length === 0) return null;
        const sorted = arr.slice().sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        return sorted.length % 2 !== 0 ?
            sorted[mid] :
            (sorted[mid - 1] + sorted[mid]) / 2;
    }

    function calcMinMax(arr) {
        if (!arr || arr.length === 0) return { min: null, max: null };
        let min = arr[0];
        let max = arr[0];
        for (let i = 1; i < arr.length; i++) {
            if (arr[i] < min) min = arr[i];
            if (arr[i] > max) max = arr[i];
        }
        return { min, max };
    }

    function addConnLog(eventName, note, outageSecStr = "", customMs = null) {
        const nowMs = customMs !== null ? customMs : Date.now();
        testState.connLogs.push({
            waktu_ms: nowMs,
            waktu_iso: formatIsoWibMs(nowMs),
            event: eventName,
            durasi_putus_s: outageSecStr,
            keterangan: note || ""
        });
        if (testState.connLogs.length > MAX_CONN_LOGS) {
            testState.connLogs.splice(0, testState.connLogs.length - MAX_CONN_LOGS);
        }
        saveTestState();
        renderTestPanel();
    }

    function handleMqttConnected() {
        const nowMs = Date.now();
        let outageSecStr = "";
        if (!testState.hasConnectedOnce) {
            testState.hasConnectedOnce = true;
            if (testState.testStartMs === null) {
                testState.testStartMs = nowMs;
                addConnLog("TEST_START", "Sesi uji dimulai otomatis saat koneksi MQTT pertama", "", nowMs);
            }
        }
        if (testState.offlineStartMs !== null) {
            const durMs = Math.max(0, nowMs - testState.offlineStartMs);
            testState.totalOfflineMs += durMs;
            outageSecStr = (durMs / 1000).toFixed(3);
            testState.offlineStartMs = null;
        }
        addConnLog("CONNECT", "Terhubung ke broker MQTT HiveMQ", outageSecStr, nowMs);
    }

    function handleMqttDisconnected(eventName, note) {
        const nowMs = Date.now();
        if (testState.hasConnectedOnce && testState.offlineStartMs === null) {
            testState.offlineStartMs = nowMs;
            testState.outageCount++;
        }
        addConnLog(eventName, note, "", nowMs);
    }

    // 1. Prioritaskan epoch_ms (milidetik) di resolvePacketTimestampMs
    if (origResolvePacketTimestampMs) {
        window.resolvePacketTimestampMs = function(data, fallbackMs) {
            const exactReadMs = extractReadMs(data);
            if (exactReadMs !== null) return exactReadMs;
            return origResolvePacketTimestampMs(data, fallbackMs);
        };
    }

    // 2. Tangkap metadata mentah & status node di handleIncomingMqttPayload
    if (origHandleIncomingMqttPayload) {
        window.handleIncomingMqttPayload = function(topic, data) {
            const recvMs = Date.now();
            const topics = (typeof MQTT_CONFIG !== "undefined" && MQTT_CONFIG && MQTT_CONFIG.topics) ? MQTT_CONFIG.topics : null;

            if (topics && (topic === topics.status1 || topic === topics.status2)) {
                const expectedNode = topic === topics.status1 ? "bilik1" : "bilik2";
                const key = expectedNode === "bilik1" ? "kaca1" : "kaca2";
                if (!data.node || data.node === expectedNode) {
                    if (data.status === "online" || data.status === "offline") {
                        if (lastNodeStatus[key] !== data.status) {
                            lastNodeStatus[key] = data.status;
                            addConnLog(
                                data.status === "online" ? "NODE_ONLINE" : "NODE_OFFLINE",
                                "Status node " + expectedNode + ": " + data.status,
                                "",
                                recvMs
                            );
                        }
                    }
                }
                return origHandleIncomingMqttPayload(topic, data);
            }

            const isDataTopic = topics && (topic === topics.bilik1 || topic === topics.bilik2);
            if (!isDataTopic) {
                return origHandleIncomingMqttPayload(topic, data);
            }

            const expectedNode = topic === topics.bilik1 ? "bilik1" : "bilik2";
            const key = expectedNode === "bilik1" ? "kaca1" : "kaca2";
            const readMs = extractReadMs(data);
            const fwFlag = typeof data.quality_flag === "string" ? data.quality_flag : "";
            const fwBuffered = Boolean(data.buffered === true || fwFlag === "BUFFERED");

            pendingMeta = {
                key,
                recvMs,
                readMs,
                fwBuffered,
                fwFlag
            };

            try {
                return origHandleIncomingMqttPayload(topic, data);
            } finally {
                pendingMeta = null;
            }
        };
    }

    // 3. Perkaya pkt + cek duplikat penuh tanpa batas break 10 menit
    function hasDuplicateAcrossFullHistory(chamberKey, pkt) {
        const list = getRecords();
        const slot = chamberKey === "kaca1" ? "k1" : "k2";
        if (!isNum(pkt.seq)) return false;

        for (let i = list.length - 1; i >= 0; i--) {
            const r = list[i];
            const existing = r && r[slot];
            if (!existing || !isNum(existing.seq) || existing.seq !== pkt.seq) continue;

            if (pkt.epoch > 0 && existing.epoch > 0) {
                if (Math.abs(existing.epoch - pkt.epoch) < 5) return true;
            } else if (isNum(existing.receivedMs) && Math.abs(pkt.receivedMs - existing.receivedMs) < 10000) {
                return true;
            }
        }
        return false;
    }

    if (origIsDuplicatePacket) {
        window.isDuplicatePacket = function(chamberKey, pkt) {
            if (pendingMeta && pendingMeta.key === chamberKey) {
                pkt.epoch_ms = pendingMeta.readMs;
                pkt.receivedMs = pendingMeta.recvMs;
                pkt.receivedIso = formatIsoWibMs(pendingMeta.recvMs);
                pkt.buffered = Boolean(pkt.buffered || pendingMeta.fwBuffered);

                if (pendingMeta.fwFlag) {
                    pkt.quality_flag = (pkt.buffered && pendingMeta.fwFlag === "OK") ? "BUFFERED" : pendingMeta.fwFlag;
                } else {
                    pkt.quality_flag = pkt.buffered ? "BUFFERED" : (pendingMeta.readMs === null ? "TIME_UNSYNC" : "OK");
                }

                if (pendingMeta.readMs !== null) {
                    const diffMs = pendingMeta.recvMs - pendingMeta.readMs;
                    pkt.latency_ms = diffMs;
                    pkt.latency_s = +(diffMs / 1000).toFixed(3);
                } else {
                    pkt.latency_ms = null;
                    pkt.latency_s = null;
                }
            }

            const isDup = origIsDuplicatePacket(chamberKey, pkt) || hasDuplicateAcrossFullHistory(chamberKey, pkt);
            if (isDup) {
                testState.dupRejected[chamberKey] = (testState.dupRejected[chamberKey] || 0) + 1;
                addConnLog(
                    "DUPLICATE",
                    "Duplikat ditolak " + chamberKey + " seq=#" + pkt.seq + (pkt.buffered ? " [BUFFERED]" : ""),
                    "",
                    pkt.receivedMs || Date.now()
                );
            }
            return isDup;
        };
    }

    // 4. Catat metrik Uji A & Uji B untuk setiap paket yang diterima
    if (origRecordOrMergeSample) {
        window.recordOrMergeSample = function(chamberKey, pkt) {
            origRecordOrMergeSample(chamberKey, pkt);

            if (testState.testStartMs === null) {
                testState.testStartMs = Date.now();
            }

            if (isNum(pkt.seq)) {
                const list = testState.seenSeq[chamberKey] || [];
                if (!list.includes(pkt.seq)) {
                    list.push(pkt.seq);
                    testState.seenSeq[chamberKey] = list;
                }
            }

            if (pkt.buffered) {
                testState.bufferedCount[chamberKey] = (testState.bufferedCount[chamberKey] || 0) + 1;
            } else if (isNum(pkt.latency_ms)) {
                testState.liveLatenciesMs.push(pkt.latency_ms);
                if (testState.liveLatenciesMs.length > MAX_LATENCY_SAMPLES) {
                    testState.liveLatenciesMs.shift();
                }
            }

            saveTestState();
            renderTestPanel();
        };
    }

    // 5. Kaitkan logger sambung/putus ke mqttClient
    if (origInitMqttConnection) {
        window.initMqttConnection = function() {
            origInitMqttConnection();
            if (typeof mqttClient !== "undefined" && mqttClient && typeof mqttClient.on === "function") {
                mqttClient.on("connect", handleMqttConnected);
                mqttClient.on("reconnect", () => addConnLog("RECONNECT", "Mencoba sambung ulang ke HiveMQ"));
                mqttClient.on("offline", () => handleMqttDisconnected("OFFLINE", "Koneksi MQTT offline"));
                mqttClient.on("close", () => handleMqttDisconnected("CLOSE", "Socket WebSocket MQTT tertutup"));
                mqttClient.on("error", (err) => addConnLog("ERROR", err && err.message ? err.message : "Error MQTT"));
            }
        };
    }

    if (origToggleSimulationMode) {
        window.toggleSimulationMode = function() {
            origToggleSimulationMode();
            const simOn = typeof simulationEnabled !== "undefined" && simulationEnabled === true;
            addConnLog(
                simOn ? "SIM_ON" : "SIM_OFF",
                simOn ? "PERINGATAN: Mode Simulasi diaktifkan" : "Mode Simulasi dimatikan"
            );
            renderTestPanel();
        };
    }

    // 6. Ekspor CSV 45 kolom dengan filter hari/tanggal & jam
    function executeCsvExport(records, filenameSuffix) {
        if (!records || records.length === 0) {
            notify("Tidak ada data pada rentang hari, tanggal, dan jam yang dipilih.", "warning");
            return false;
        }

        const headers = [
            "Tanggal", "Waktu_WIB", "Durasi",
            "Deklinasi_deg", "Sudut_Jam_deg", "Zenith_deg", "Elevasi_deg", "Azimuth_DB_deg", "Sudut_Datang_deg",
            "Seq_B1", "RSSI_B1_dBm", "TS_ESP_B1", "Buffer_B1",
            "T_Luar_B1_C", "T_Dalam_B1_C", "Delta_T_B1_C", "Tau_T_B1_pct",
            "Lux_Luar_B1", "Lux_Dalam_B1", "IR_Luar_B1", "IR_Dalam_B1",
            "Seq_B2", "RSSI_B2_dBm", "TS_ESP_B2", "Buffer_B2",
            "T_Luar_B2_C", "T_Dalam_B2_C", "Delta_T_B2_C", "Tau_T_B2_pct",
            "Lux_Luar_B2", "Lux_Dalam_B2", "IR_Luar_B2", "IR_Dalam_B2",
            "Epoch_ms_B1", "TS_Terima_B1", "Recv_ms_B1", "Latensi_B1_ms", "Latensi_B1_s", "Quality_Flag_B1",
            "Epoch_ms_B2", "TS_Terima_B2", "Recv_ms_B2", "Latensi_B2_ms", "Latensi_B2_s", "Quality_Flag_B2"
        ];

        const readMeta = (k) => {
            if (!k) return ["", "", "", "", "", ""];
            const epochMs = isNum(k.epoch_ms) ? k.epoch_ms : "";
            const recvMs = isNum(k.receivedMs) ? k.receivedMs : "";
            const tsRecv = k.receivedIso || (isNum(k.receivedMs) ? formatIsoWibMs(k.receivedMs) : "");
            const latMs = isNum(k.latency_ms) ?
                k.latency_ms :
                (epochMs !== "" && recvMs !== "" ? recvMs - epochMs : "");
            const latS = isNum(k.latency_s) ?
                k.latency_s :
                (latMs !== "" ? +(latMs / 1000).toFixed(3) : "");
            const qFlag = k.quality_flag || (k.buffered ? "BUFFERED" : "");
            return [epochMs, tsRecv, recvMs, latMs, latS, qFlag];
        };

        const rows = [headers.join(",")];
        records.forEach((r) => {
            const tsMs = getRecordTsMs(r);
            const sol = r.solar || (tsMs && typeof calculateSolarGeometry === "function" ? calculateSolarGeometry(new Date(tsMs)) : {});
            const k1 = r.k1 || {};
            const k2 = r.k2 || {};
            const th1 = r.th1 || (typeof calculateThermalMetrics === "function" ? calculateThermalMetrics(k1.t_out, k1.t_in) : {});
            const th2 = r.th2 || (typeof calculateThermalMetrics === "function" ? calculateThermalMetrics(k2.t_out, k2.t_in) : {});

            const row = [
                r.dateISO, r.time, r.elapsed,
                sol.declination, sol.hourAngle, sol.zenith, sol.elevation, sol.solarAzimuthDB, sol.incidenceAngle,
                k1.seq, k1.rssi, k1.tsIso, r.k1 ? (k1.buffered ? "YA" : "TIDAK") : "",
                th1.tLuar, th1.tDalam, th1.deltaT, th1.tauT,
                k1.lux_out, k1.lux_in, k1.ir_out, k1.ir_in,
                k2.seq, k2.rssi, k2.tsIso, r.k2 ? (k2.buffered ? "YA" : "TIDAK") : "",
                th2.tLuar, th2.tDalam, th2.deltaT, th2.tauT,
                k2.lux_out, k2.lux_in, k2.ir_out, k2.ir_in,
                ...readMeta(r.k1),
                ...readMeta(r.k2)
            ];
            rows.push(row.map(safeCsvCell).join(","));
        });

        const dateTag = typeof toLocalDateISO === "function" ? toLocalDateISO() : msToWibParts(Date.now()).date;
        const suffix = filenameSuffix || dateTag;
        const blob = new Blob(["\uFEFF" + rows.join("\r\n")], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "Monitoring_Kaca_Unand_" + suffix + ".csv";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        notify("Berhasil mengekspor " + records.length + " sampel + metadata uji ke CSV.", "success");
        return true;
    }

    function exportCsvFiltered(startMs, endMs) {
        const recs = filterRecordsByRange(startMs, endMs);
        const suffix = (startMs !== null || endMs !== null) ?
            formatFileStampWib(startMs !== null ? startMs : getRecordTsMs(recs[0])) + "_sd_" + formatFileStampWib(endMs !== null ? endMs : getRecordTsMs(recs[recs.length - 1])) :
            ((typeof toLocalDateISO === "function" ? toLocalDateISO() : msToWibParts(Date.now()).date) + "_SEMUA");
        return executeCsvExport(recs, suffix);
    }

    // 7. Generator Grafik Vektor SVG & Pratinjau Cetak PDF/Grafik
    function getThermalPair(r, slot) {
        const k = r && r[slot];
        if (!k) return {};
        const pre = slot === "k1" ? r.th1 : r.th2;
        if (pre) return pre;
        if (typeof calculateThermalMetrics === "function") {
            return calculateThermalMetrics(k.t_out, k.t_in) || {};
        }
        return {};
    }

    function calcStats(vals) {
        const valid = vals.filter((v) => v !== null && Number.isFinite(v));
        if (valid.length === 0) return { n: 0, min: null, max: null, avg: null };
        let sum = 0;
        let min = valid[0];
        let max = valid[0];
        for (let i = 0; i < valid.length; i++) {
            const v = valid[i];
            sum += v;
            if (v < min) min = v;
            if (v > max) max = v;
        }
        return { n: valid.length, min, max, avg: sum / valid.length };
    }

    function fmtNum(v, dec) {
        if (v === null || !Number.isFinite(v)) return "-";
        return v.toFixed(dec);
    }

    function buildSvgChartCard(cfg) {
        const W = 760;
        const H = 215;
        const mL = 56;
        const mR = 18;
        const mT = 14;
        const mB = 42;
        const pW = W - mL - mR;
        const pH = H - mT - mB;

        const allTs = [];
        const allVals = [];
        const prepared = cfg.series.map((s) => {
            const pts = cfg.records.map((r) => {
                const t = getRecordTsMs(r);
                const v = s.getValue(r);
                if (t !== null && v !== null && Number.isFinite(v)) {
                    allTs.push(t);
                    allVals.push(v);
                    return { t, v };
                }
                return { t, v: null };
            });
            return Object.assign({}, s, { pts });
        });

        const legendHtml = prepared.map((s) => {
            const lineStyle = s.dashed ?
                "border-top:2px dashed " + s.color + ";" :
                "border-top:2.5px solid " + s.color + ";";
            return '<span style="display:inline-flex;align-items:center;gap:5px;font-size:10px;color:#334155;">' +
                '<span style="display:inline-block;width:16px;height:0;' + lineStyle + '"></span>' +
                safeEsc(s.label) + "</span>";
        }).join("");

        let svgBody = "";
        if (allVals.length === 0) {
            svgBody = '<text x="' + (W / 2) + '" y="' + (H / 2) + '" text-anchor="middle" fill="#64748b" font-size="11">Tidak ada data valid pada rentang waktu ini.</text>';
        } else {
            const tBounds = calcMinMax(allTs);
            const vBounds = calcMinMax(allVals);
            let tMin = tBounds.min;
            let tMax = tBounds.max;
            if (tMax <= tMin) {
                tMin -= 30000;
                tMax += 30000;
            }

            let vMin = vBounds.min;
            let vMax = vBounds.max;
            const rawMin = vMin;
            if (vMax === vMin) {
                const pad = Math.abs(vMin) * 0.1 || 1;
                vMin -= pad;
                vMax += pad;
            } else {
                const pad = (vMax - vMin) * 0.08;
                vMin -= pad;
                vMax += pad;
            }
            if (cfg.clampZero && rawMin >= 0 && vMin < 0) vMin = 0;

            const spanY = vMax - vMin;
            const spanX = tMax - tMin;
            const mapX = (t) => mL + ((t - tMin) / spanX) * pW;
            const mapY = (v) => mT + pH - ((v - vMin) / spanY) * pH;
            const fmtY = (val) => spanY >= 100 ? val.toFixed(0) : (spanY >= 10 ? val.toFixed(1) : val.toFixed(2));

            const dStart = msToWibParts(tMin).date;
            const dEnd = msToWibParts(tMax).date;
            const multiDay = dStart !== dEnd;
            const showSec = spanX <= 10 * 60 * 1000;

            const parts = [];

            for (let i = 0; i <= 4; i++) {
                const val = vMin + (spanY * i) / 4;
                const y = mapY(val);
                parts.push('<line x1="' + mL + '" y1="' + y.toFixed(1) + '" x2="' + (W - mR) + '" y2="' + y.toFixed(1) + '" stroke="#e2e8f0" stroke-width="1"/>');
                parts.push('<text x="' + (mL - 7) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end" fill="#475569" font-size="9.5" font-family="monospace">' + fmtY(val) + "</text>");
            }

            const xTicks = 5;
            for (let i = 0; i <= xTicks; i++) {
                const t = tMin + (spanX * i) / xTicks;
                const x = mapX(t);
                const p = msToWibParts(t);
                const tLbl = showSec ? p.time : p.time.slice(0, 5);
                const lbl = multiDay ? (p.date.slice(8, 10) + "/" + p.date.slice(5, 7) + " " + tLbl) : tLbl;
                parts.push('<line x1="' + x.toFixed(1) + '" y1="' + mT + '" x2="' + x.toFixed(1) + '" y2="' + (mT + pH) + '" stroke="#f1f5f9" stroke-width="1"/>');
                parts.push('<text x="' + x.toFixed(1) + '" y="' + (mT + pH + 15) + '" text-anchor="middle" fill="#475569" font-size="9" font-family="monospace">' + lbl + "</text>");
            }

            parts.push('<line x1="' + mL + '" y1="' + mT + '" x2="' + mL + '" y2="' + (mT + pH) + '" stroke="#64748b" stroke-width="1.2"/>');
            parts.push('<line x1="' + mL + '" y1="' + (mT + pH) + '" x2="' + (W - mR) + '" y2="' + (mT + pH) + '" stroke="#64748b" stroke-width="1.2"/>');
            parts.push('<text x="' + (mL + pW / 2) + '" y="' + (H - 8) + '" text-anchor="middle" fill="#475569" font-size="9.5">Waktu (WIB)</text>');
            parts.push('<text x="14" y="' + (mT + pH / 2) + '" text-anchor="middle" fill="#475569" font-size="9.5" transform="rotate(-90 14 ' + (mT + pH / 2) + ')">' + safeEsc(cfg.unit) + "</text>");

            prepared.forEach((s) => {
                let dPath = "";
                let openSeg = false;
                let validCount = 0;
                const circles = [];

                s.pts.forEach((pt) => {
                    if (pt.t === null || pt.v === null) {
                        openSeg = false;
                        return;
                    }
                    validCount++;
                    const x = mapX(pt.t).toFixed(1);
                    const y = mapY(pt.v).toFixed(1);
                    if (!openSeg) {
                        dPath += "M" + x + "," + y;
                        openSeg = true;
                    } else {
                        dPath += " L" + x + "," + y;
                    }
                    circles.push({ x, y });
                });

                if (dPath) {
                    const dashAttr = s.dashed ? ' stroke-dasharray="5,3"' : "";
                    parts.push('<path d="' + dPath + '" fill="none" stroke="' + s.color + '" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"' + dashAttr + "/>");
                }
                if (validCount <= 70) {
                    circles.forEach((c) => {
                        parts.push('<circle cx="' + c.x + '" cy="' + c.y + '" r="2.1" fill="' + s.color + '"/>');
                    });
                }
            });

            svgBody = parts.join("");
        }

        return (
            '<div class="chart-card">' +
            '  <div class="chart-head">' +
            '    <div class="chart-title">' + safeEsc(cfg.title) + "</div>" +
            '    <div class="chart-legend">' + legendHtml + "</div>" +
            "  </div>" +
            '  <svg viewBox="0 0 ' + W + " " + H + '" width="100%" style="display:block;height:auto;">' +
            svgBody +
            "  </svg>" +
            "</div>"
        );
    }

    function openPrintPreviewWindow(records, rangeLabel, opts, targetWin) {
        const spec1 = (typeof APP_SETTINGS !== "undefined" && APP_SETTINGS && APP_SETTINGS.specimen1) ? APP_SETTINGS.specimen1 : "Bilik 1";
        const spec2 = (typeof APP_SETTINGS !== "undefined" && APP_SETTINGS && APP_SETTINGS.specimen2) ? APP_SETTINGS.specimen2 : "Bilik 2";

        const logoUnandUrl = new URL("assets/Logo Unand PTNBH.png", window.location.href).href;
        const logoKmUrl = new URL("assets/logo-kampus-merdeka.png", window.location.href).href;

        const nB1 = records.filter((r) => Boolean(r && r.k1)).length;
        const nB2 = records.filter((r) => Boolean(r && r.k2)).length;
        const printedAt = formatWibWithDay(Date.now());
        const customNote = (opts && opts.titleNote) ? opts.titleNote.trim() : "";

        const sections = [];

        if (opts.incTemp) {
            sections.push(buildSvgChartCard({
                title: "Profil Suhu Luar & Dalam Bilik (°C)",
                unit: "Suhu (°C)",
                clampZero: false,
                records,
                series: [
                    { label: "B1 Luar", color: "#dc2626", dashed: true, getValue: (r) => toFiniteOrNull(r.k1 && r.k1.t_out) },
                    { label: "B1 Dalam (" + spec1 + ")", color: "#991b1b", dashed: false, getValue: (r) => toFiniteOrNull(r.k1 && r.k1.t_in) },
                    { label: "B2 Luar", color: "#3b82f6", dashed: true, getValue: (r) => toFiniteOrNull(r.k2 && r.k2.t_out) },
                    { label: "B2 Dalam (" + spec2 + ")", color: "#1e3a8a", dashed: false, getValue: (r) => toFiniteOrNull(r.k2 && r.k2.t_in) }
                ]
            }));
        }

        if (opts.incThermal) {
            sections.push(buildSvgChartCard({
                title: "Selisih Suhu ΔT (°C) — Bilik 1 vs Bilik 2",
                unit: "ΔT (°C)",
                clampZero: false,
                records,
                series: [
                    { label: "ΔT B1 (" + spec1 + ")", color: "#dc2626", dashed: false, getValue: (r) => toFiniteOrNull(getThermalPair(r, "k1").deltaT) },
                    { label: "ΔT B2 (" + spec2 + ")", color: "#2563eb", dashed: false, getValue: (r) => toFiniteOrNull(getThermalPair(r, "k2").deltaT) }
                ]
            }));
            sections.push(buildSvgChartCard({
                title: "Transmisi Termal τ_T (%) — Bilik 1 vs Bilik 2",
                unit: "τ_T (%)",
                clampZero: true,
                records,
                series: [
                    { label: "τ_T B1 (" + spec1 + ")", color: "#dc2626", dashed: false, getValue: (r) => toFiniteOrNull(getThermalPair(r, "k1").tauT) },
                    { label: "τ_T B2 (" + spec2 + ")", color: "#2563eb", dashed: false, getValue: (r) => toFiniteOrNull(getThermalPair(r, "k2").tauT) }
                ]
            }));
        }

        if (opts.incLux) {
            sections.push(buildSvgChartCard({
                title: "Intensitas Cahaya Tampak / Lux (Luar & Dalam)",
                unit: "Lux",
                clampZero: true,
                records,
                series: [
                    { label: "Lux Luar B1", color: "#ef4444", dashed: true, getValue: (r) => toFiniteOrNull(r.k1 && r.k1.lux_out) },
                    { label: "Lux Dalam B1", color: "#991b1b", dashed: false, getValue: (r) => toFiniteOrNull(r.k1 && r.k1.lux_in) },
                    { label: "Lux Luar B2", color: "#60a5fa", dashed: true, getValue: (r) => toFiniteOrNull(r.k2 && r.k2.lux_out) },
                    { label: "Lux Dalam B2", color: "#1e40af", dashed: false, getValue: (r) => toFiniteOrNull(r.k2 && r.k2.lux_in) }
                ]
            }));
        }

        if (opts.incIr) {
            sections.push(buildSvgChartCard({
                title: "Radiasi Inframerah / IR Raw (Luar & Dalam)",
                unit: "IR",
                clampZero: true,
                records,
                series: [
                    { label: "IR Luar B1", color: "#f97316", dashed: true, getValue: (r) => toFiniteOrNull(r.k1 && r.k1.ir_out) },
                    { label: "IR Dalam B1", color: "#9a3412", dashed: false, getValue: (r) => toFiniteOrNull(r.k1 && r.k1.ir_in) },
                    { label: "IR Luar B2", color: "#38bdf8", dashed: true, getValue: (r) => toFiniteOrNull(r.k2 && r.k2.ir_out) },
                    { label: "IR Dalam B2", color: "#0369a1", dashed: false, getValue: (r) => toFiniteOrNull(r.k2 && r.k2.ir_in) }
                ]
            }));
        }

        let statsHtml = "";
        if (opts.incStats) {
            const metrics = [
                { name: "T_Luar (°C)", dec: 2, b1: (r) => toFiniteOrNull(r.k1 && r.k1.t_out), b2: (r) => toFiniteOrNull(r.k2 && r.k2.t_out) },
                { name: "T_Dalam (°C)", dec: 2, b1: (r) => toFiniteOrNull(r.k1 && r.k1.t_in), b2: (r) => toFiniteOrNull(r.k2 && r.k2.t_in) },
                { name: "ΔT (°C)", dec: 2, b1: (r) => toFiniteOrNull(getThermalPair(r, "k1").deltaT), b2: (r) => toFiniteOrNull(getThermalPair(r, "k2").deltaT) },
                { name: "τ_T (%)", dec: 2, b1: (r) => toFiniteOrNull(getThermalPair(r, "k1").tauT), b2: (r) => toFiniteOrNull(getThermalPair(r, "k2").tauT) },
                { name: "Lux Luar", dec: 1, b1: (r) => toFiniteOrNull(r.k1 && r.k1.lux_out), b2: (r) => toFiniteOrNull(r.k2 && r.k2.lux_out) },
                { name: "Lux Dalam", dec: 1, b1: (r) => toFiniteOrNull(r.k1 && r.k1.lux_in), b2: (r) => toFiniteOrNull(r.k2 && r.k2.lux_in) },
                { name: "IR Luar", dec: 1, b1: (r) => toFiniteOrNull(r.k1 && r.k1.ir_out), b2: (r) => toFiniteOrNull(r.k2 && r.k2.ir_out) },
                { name: "IR Dalam", dec: 1, b1: (r) => toFiniteOrNull(r.k1 && r.k1.ir_in), b2: (r) => toFiniteOrNull(r.k2 && r.k2.ir_in) }
            ];
            const bodyRows = metrics.map((m) => {
                const s1 = calcStats(records.map(m.b1));
                const s2 = calcStats(records.map(m.b2));
                return (
                    "<tr>" +
                    '<td class="lbl">' + safeEsc(m.name) + "</td>" +
                    "<td>" + s1.n + "</td><td>" + fmtNum(s1.min, m.dec) + "</td><td>" + fmtNum(s1.max, m.dec) + "</td><td>" + fmtNum(s1.avg, m.dec) + "</td>" +
                    "<td>" + s2.n + "</td><td>" + fmtNum(s2.min, m.dec) + "</td><td>" + fmtNum(s2.max, m.dec) + "</td><td>" + fmtNum(s2.avg, m.dec) + "</td>" +
                    "</tr>"
                );
            }).join("");

            statsHtml =
                '<div class="chart-card">' +
                '  <div class="chart-title" style="margin-bottom:6px;">Ringkasan Statistik Data Terpilih</div>' +
                '  <table class="stat-table">' +
                '    <thead>' +
                '      <tr><th rowspan="2">Parameter</th><th colspan="4">Bilik 1 — ' + safeEsc(spec1) + '</th><th colspan="4">Bilik 2 — ' + safeEsc(spec2) + "</th></tr>" +
                '      <tr><th>n</th><th>Min</th><th>Maks</th><th>Rata-rata</th><th>n</th><th>Min</th><th>Maks</th><th>Rata-rata</th></tr>' +
                "    </thead>" +
                "    <tbody>" + bodyRows + "</tbody>" +
                "  </table>" +
                "</div>";
        }

        const html =
            '<!DOCTYPE html><html lang="id"><head><meta charset="utf-8">' +
            "<title>Cetak Laporan Grafik (A4 PDF) — " + safeEsc(rangeLabel) + "</title>" +
            "<style>" +
            "  * { box-sizing: border-box; }" +
            "  body { margin: 0; font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; background: #ffffff; }" +
            "  .toolbar { position: sticky; top: 0; z-index: 10; display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 20px; background: #0f172a; color: #f8fafc; }" +
            "  .toolbar button { padding: 7px 14px; border-radius: 6px; border: none; font-size: 12px; font-weight: 600; cursor: pointer; }" +
            "  .btn-print { background: #2563eb; color: #fff; }" +
            "  .btn-close { background: #334155; color: #f8fafc; margin-left: 6px; }" +
            "  .page { max-width: 920px; margin: 0 auto; padding: 18px 22px 30px; }" +
            "  .header { display: flex; align-items: center; justify-content: space-between; gap: 14px; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 12px; }" +
            "  .header img { height: 50px; width: auto; object-fit: contain; }" +
            "  .header-mid { text-align: center; flex: 1; }" +
            "  .header-mid h1 { margin: 0; font-size: 15px; font-weight: 700; }" +
            "  .header-mid p { margin: 2px 0 0; font-size: 11px; color: #334155; }" +
            "  .meta { display: grid; grid-template-columns: repeat(2, 1fr); gap: 4px 16px; font-size: 11px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; margin-bottom: 14px; }" +
            "  .chart-card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; margin-bottom: 12px; background: #fff; break-inside: avoid; page-break-inside: avoid; }" +
            "  .chart-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 6px 12px; margin-bottom: 4px; }" +
            "  .chart-title { font-size: 12px; font-weight: 700; color: #0f172a; }" +
            "  .chart-legend { display: flex; flex-wrap: wrap; gap: 10px; }" +
            "  .stat-table { width: 100%; border-collapse: collapse; font-size: 10px; font-family: monospace; }" +
            "  .stat-table th, .stat-table td { border: 1px solid #cbd5e1; padding: 4px 6px; text-align: right; }" +
            "  .stat-table thead th { background: #f1f5f9; text-align: center; font-family: 'Segoe UI', Arial, sans-serif; font-weight: 700; }" +
            "  .stat-table td.lbl { text-align: left; font-family: 'Segoe UI', Arial, sans-serif; font-weight: 600; }" +
            "  @page { size: A4 portrait; margin: 10mm; }" +
            "  @media print { .no-print { display: none !important; } .page { padding: 0; max-width: none; } body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }" +
            "</style></head><body>" +
            '<div class="toolbar no-print">' +
            '  <div style="font-size:12px;">Pratinjau Cetak Grafik &bull; <strong>' + records.length + " sampel</strong> (" + safeEsc(rangeLabel) + ")</div>" +
            '  <div><button class="btn-print" onclick="window.print()">Cetak / Simpan PDF</button><button class="btn-close" onclick="window.close()">Tutup</button></div>' +
            "</div>" +
            '<div class="page">' +
            '  <div class="header">' +
            '    <img src="' + safeEsc(logoUnandUrl) + '" alt="Logo Unand" onerror="this.style.display=\'none\'">' +
            '    <div class="header-mid">' +
            "      <h1>Laporan Grafik Monitoring Transmitansi &amp; Termal Kaca</h1>" +
            "      <p>Universitas Andalas &mdash; Teknik Elektro &bull; Monitoring Termal &amp; Optik Kaca" + (customNote ? " &bull; " + safeEsc(customNote) : "") + "</p>" +
            "    </div>" +
            '    <img src="' + safeEsc(logoKmUrl) + '" alt="Logo Kampus Merdeka" onerror="this.style.display=\'none\'">' +
            "  </div>" +
            '  <div class="meta">' +
            "    <div><strong>Rentang Data:</strong> " + safeEsc(rangeLabel) + "</div>" +
            "    <div><strong>Waktu Cetak:</strong> " + safeEsc(printedAt) + "</div>" +
            "    <div><strong>Bilik 1:</strong> " + safeEsc(spec1) + " (" + nB1 + " sampel)</div>" +
            "    <div><strong>Bilik 2:</strong> " + safeEsc(spec2) + " (" + nB2 + " sampel)</div>" +
            "  </div>" +
            sections.join("") +
            statsHtml +
            "</div></body></html>";

        targetWin.document.open();
        targetWin.document.write(html);
        targetWin.document.close();
    }

    function printChartsFiltered(startMs, endMs, opts) {
        const recs = filterRecordsByRange(startMs, endMs);
        if (recs.length === 0) {
            notify("Tidak ada data pada rentang hari, tanggal, dan jam yang dipilih.", "warning");
            return false;
        }
        const win = window.open("", "_blank");
        if (!win) {
            notify("Popup pratinjau cetak diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.", "warning");
            return false;
        }
        const label = (startMs !== null || endMs !== null) ?
            formatWibWithDay(startMs !== null ? startMs : getRecordTsMs(recs[0])) + " s.d. " + formatWibWithDay(endMs !== null ? endMs : getRecordTsMs(recs[recs.length - 1])) :
            "Semua Data (" + formatWibWithDay(getRecordTsMs(recs[0])) + " s.d. " + formatWibWithDay(getRecordTsMs(recs[recs.length - 1])) + ")";

        const safeOpts = Object.assign({
            incTemp: true,
            incThermal: true,
            incLux: true,
            incIr: true,
            incStats: true,
            titleNote: ""
        }, opts || {});

        openPrintPreviewWindow(recs, label, safeOpts, win);
        return true;
    }

    // 8. Modal Pilihan Hari, Tanggal & Jam (dipakai tombol asli Ekspor CSV & Cetak PDF)
    function mountRangeModal() {
        if (document.getElementById("tl-range-modal")) return;

        const wrap = document.createElement("div");
        wrap.id = "tl-range-modal";
        wrap.style.cssText = "position:fixed;inset:0;z-index:99999;display:none;align-items:center;justify-content:center;background:rgba(15,23,42,0.55);padding:16px;";
        wrap.innerHTML = [
            '<div style="width:100%;max-width:510px;background:#ffffff;border-radius:12px;border:1px solid #cbd5e1;box-shadow:0 20px 45px rgba(15,23,42,0.28);overflow:hidden;font-family:\'Segoe UI\',Arial,sans-serif;font-size:12px;color:#0f172a;">',
            '  <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid #e2e8f0;background:#f8fafc;">',
            '    <div id="tl-modal-title" style="font-size:13px;font-weight:700;">Pilih Hari, Tanggal &amp; Jam (WIB)</div>',
            '    <button id="tl-modal-x" type="button" style="border:none;background:transparent;font-size:18px;line-height:1;color:#64748b;cursor:pointer;">&times;</button>',
            '  </div>',
            '  <div style="padding:14px 16px;display:flex;flex-direction:column;gap:11px;">',
            '    <div style="display:flex;flex-wrap:wrap;gap:6px;">',
            '      <button type="button" data-tl-preset="all" style="padding:5px 10px;border-radius:6px;border:1px solid #cbd5e1;background:#fff;cursor:pointer;font-size:11px;font-weight:600;">Semua Data</button>',
            '      <button type="button" data-tl-preset="today" style="padding:5px 10px;border-radius:6px;border:1px solid #cbd5e1;background:#fff;cursor:pointer;font-size:11px;font-weight:600;">Hari Ini</button>',
            '      <button type="button" data-tl-preset="1h" style="padding:5px 10px;border-radius:6px;border:1px solid #cbd5e1;background:#fff;cursor:pointer;font-size:11px;font-weight:600;">1 Jam Terakhir</button>',
            '      <button type="button" data-tl-preset="3h" style="padding:5px 10px;border-radius:6px;border:1px solid #cbd5e1;background:#fff;cursor:pointer;font-size:11px;font-weight:600;">3 Jam Terakhir</button>',
            '    </div>',
            '    <div>',
            '      <label for="tl-day-select" style="display:block;font-size:10px;font-weight:700;color:#475569;margin-bottom:3px;">Pilih Cepat Per Hari (data tersimpan)</label>',
            '      <select id="tl-day-select" style="width:100%;padding:6px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:11px;background:#fff;color:#0f172a;">',
            '        <option value="">-- Pilih hari tertentu --</option>',
            '      </select>',
            '    </div>',
            '    <div style="display:flex;gap:14px;font-size:12px;">',
            '      <label style="display:flex;align-items:center;gap:5px;cursor:pointer;"><input type="radio" name="tl-rmode" value="all"> Semua Data</label>',
            '      <label style="display:flex;align-items:center;gap:5px;cursor:pointer;"><input type="radio" name="tl-rmode" value="range" checked> Filter Hari/Tanggal &amp; Jam</label>',
            '    </div>',
            '    <div id="tl-modal-inputs" style="display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:10px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc;">',
            '      <div>',
            '        <label for="tl-start-date" style="display:block;font-size:10px;font-weight:700;color:#334155;margin-bottom:3px;">Tanggal Mulai</label>',
            '        <input id="tl-start-date" type="date" style="width:100%;padding:6px;border:1px solid #94a3b8;border-radius:6px;font-size:12px;font-family:monospace;background:#fff;">',
            '        <div id="tl-start-day" style="font-size:10px;color:#475569;margin-top:2px;">Hari: -</div>',
            '      </div>',
            '      <div>',
            '        <label for="tl-start-time" style="display:block;font-size:10px;font-weight:700;color:#334155;margin-bottom:3px;">Jam Mulai (WIB)</label>',
            '        <input id="tl-start-time" type="time" step="1" style="width:100%;padding:6px;border:1px solid #94a3b8;border-radius:6px;font-size:12px;font-family:monospace;background:#fff;">',
            '      </div>',
            '      <div>',
            '        <label for="tl-end-date" style="display:block;font-size:10px;font-weight:700;color:#334155;margin-bottom:3px;">Tanggal Akhir</label>',
            '        <input id="tl-end-date" type="date" style="width:100%;padding:6px;border:1px solid #94a3b8;border-radius:6px;font-size:12px;font-family:monospace;background:#fff;">',
            '        <div id="tl-end-day" style="font-size:10px;color:#475569;margin-top:2px;">Hari: -</div>',
            '      </div>',
            '      <div>',
            '        <label for="tl-end-time" style="display:block;font-size:10px;font-weight:700;color:#334155;margin-bottom:3px;">Jam Akhir (WIB)</label>',
            '        <input id="tl-end-time" type="time" step="1" style="width:100%;padding:6px;border:1px solid #94a3b8;border-radius:6px;font-size:12px;font-family:monospace;background:#fff;">',
            '      </div>',
            '    </div>',
            '    <div id="tl-print-opts" style="display:none;flex-direction:column;gap:6px;padding:10px;border:1px solid #e2e8f0;border-radius:8px;background:#fff;">',
            '      <div style="font-size:10px;font-weight:700;color:#475569;text-transform:uppercase;">Grafik &amp; Konten yang Dicetak</div>',
            '      <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px 10px;font-size:11px;">',
            '        <label style="display:flex;align-items:center;gap:5px;cursor:pointer;"><input id="tl-opt-temp" type="checkbox" checked> Suhu Luar &amp; Dalam (°C)</label>',
            '        <label style="display:flex;align-items:center;gap:5px;cursor:pointer;"><input id="tl-opt-thermal" type="checkbox" checked> &Delta;T &amp; &tau;_T (%)</label>',
            '        <label style="display:flex;align-items:center;gap:5px;cursor:pointer;"><input id="tl-opt-lux" type="checkbox" checked> Cahaya Tampak (Lux)</label>',
            '        <label style="display:flex;align-items:center;gap:5px;cursor:pointer;"><input id="tl-opt-ir" type="checkbox" checked> Inframerah (IR)</label>',
            '        <label style="display:flex;align-items:center;gap:5px;cursor:pointer;grid-column:1/-1;"><input id="tl-opt-stats" type="checkbox" checked> Tabel Statistik (Min / Maks / Rata-rata)</label>',
            '      </div>',
            '      <input id="tl-opt-note" type="text" placeholder="Catatan judul cetak (opsional, mis. Uji B 3 Jam)" style="width:100%;margin-top:2px;padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:11px;">',
            '    </div>',
            '    <div id="tl-modal-summary" style="padding:8px 10px;border-radius:6px;background:#eff6ff;border:1px solid #bfdbfe;color:#1e3a8a;font-size:11px;font-family:monospace;">--</div>',
            '  </div>',
            '  <div style="display:flex;justify-content:flex-end;gap:8px;padding:10px 16px;border-top:1px solid #e2e8f0;background:#f8fafc;">',
            '    <button id="tl-modal-cancel" type="button" style="padding:7px 14px;border-radius:6px;border:1px solid #cbd5e1;background:#fff;color:#334155;font-size:12px;font-weight:600;cursor:pointer;">Batal</button>',
            '    <button id="tl-modal-confirm" type="button" style="padding:7px 14px;border-radius:6px;border:none;background:#1d4ed8;color:#fff;font-size:12px;font-weight:600;cursor:pointer;">Lanjutkan</button>',
            '  </div>',
            '</div>'
        ].join("\n");

        document.body.appendChild(wrap);

        wrap.addEventListener("click", (e) => {
            if (e.target === wrap) closeRangeModal();
        });
        document.getElementById("tl-modal-x").addEventListener("click", closeRangeModal);
        document.getElementById("tl-modal-cancel").addEventListener("click", closeRangeModal);
        document.getElementById("tl-modal-confirm").addEventListener("click", confirmRangeModal);

        document.getElementById("tl-day-select").addEventListener("change", (e) => {
            const val = e.target.value;
            if (!val) return;
            modalRangeMode = "range";
            document.getElementById("tl-start-date").value = val;
            document.getElementById("tl-start-time").value = "00:00:00";
            document.getElementById("tl-end-date").value = val;
            document.getElementById("tl-end-time").value = "23:59:59";
            const radio = wrap.querySelector('input[name="tl-rmode"][value="range"]');
            if (radio) radio.checked = true;
            updateModalPreview();
        });

        wrap.querySelectorAll('input[name="tl-rmode"]').forEach((r) => {
            r.addEventListener("change", () => {
                modalRangeMode = r.value;
                updateModalPreview();
            });
        });

        ["tl-start-date", "tl-start-time", "tl-end-date", "tl-end-time"].forEach((id) => {
            const el = document.getElementById(id);
            const onEdit = () => {
                modalRangeMode = "range";
                const radio = wrap.querySelector('input[name="tl-rmode"][value="range"]');
                if (radio) radio.checked = true;
                document.getElementById("tl-day-select").value = "";
                updateModalPreview();
            };
            el.addEventListener("input", onEdit);
            el.addEventListener("change", onEdit);
        });

        ["tl-opt-temp", "tl-opt-thermal", "tl-opt-lux", "tl-opt-ir", "tl-opt-stats"].forEach((id) => {
            document.getElementById(id).addEventListener("change", updateModalPreview);
        });

        wrap.querySelectorAll("[data-tl-preset]").forEach((btn) => {
            btn.addEventListener("click", () => applyPreset(btn.getAttribute("data-tl-preset")));
        });
    }

    function populateDaySelector() {
        const sel = document.getElementById("tl-day-select");
        if (!sel) return;
        const days = getDistinctDays();
        sel.innerHTML = '<option value="">-- Pilih hari tertentu --</option>' +
            days.map((d) => '<option value="' + safeEsc(d.date) + '">' + safeEsc(d.label) + "</option>").join("");
    }

    function setInputParts(startMs, endMs) {
        const s = msToWibParts(startMs);
        const e = msToWibParts(endMs);
        document.getElementById("tl-start-date").value = s.date;
        document.getElementById("tl-start-time").value = s.time;
        document.getElementById("tl-end-date").value = e.date;
        document.getElementById("tl-end-time").value = e.time;
    }

    function applyPreset(name) {
        const wrap = document.getElementById("tl-range-modal");
        const bounds = getHistoryBounds();
        const refEnd = bounds.maxMs !== null ? bounds.maxMs : Date.now();
        const refStart = bounds.minMs !== null ? bounds.minMs : refEnd;
        const sel = document.getElementById("tl-day-select");
        if (sel) sel.value = "";

        if (name === "all") {
            modalRangeMode = "all";
            setInputParts(refStart, refEnd);
        } else if (name === "today") {
            modalRangeMode = "range";
            const dToday = msToWibParts(Date.now()).date;
            document.getElementById("tl-start-date").value = dToday;
            document.getElementById("tl-start-time").value = "00:00:00";
            document.getElementById("tl-end-date").value = dToday;
            document.getElementById("tl-end-time").value = "23:59:59";
        } else if (name === "1h") {
            modalRangeMode = "range";
            setInputParts(refEnd - 3600 * 1000, refEnd);
        } else if (name === "3h") {
            modalRangeMode = "range";
            setInputParts(refEnd - 3 * 3600 * 1000, refEnd);
        }

        const radio = wrap.querySelector('input[name="tl-rmode"][value="' + modalRangeMode + '"]');
        if (radio) radio.checked = true;
        updateModalPreview();
    }

    function getModalRange() {
        if (modalRangeMode === "all") return { valid: true, startMs: null, endMs: null };
        const sd = document.getElementById("tl-start-date").value;
        const st = document.getElementById("tl-start-time").value;
        const ed = document.getElementById("tl-end-date").value;
        const et = document.getElementById("tl-end-time").value;
        const startMs = parseWibInputToMs(sd, st, false);
        const endMs = parseWibInputToMs(ed, et, true);
        if (startMs === null || endMs === null) {
            return { valid: false, error: "Lengkapi tanggal mulai dan tanggal akhir dengan format yang benar." };
        }
        if (startMs > endMs) {
            return { valid: false, error: "Waktu mulai tidak boleh lebih besar dari waktu akhir." };
        }
        return { valid: true, startMs, endMs };
    }

    function updateDayLabels() {
        const sd = document.getElementById("tl-start-date").value;
        const ed = document.getElementById("tl-end-date").value;
        document.getElementById("tl-start-day").innerText = "Hari: " + (getDayNameFromDateStr(sd) || "-");
        document.getElementById("tl-end-day").innerText = "Hari: " + (getDayNameFromDateStr(ed) || "-");
    }

    function updateModalPreview() {
        const inputsBox = document.getElementById("tl-modal-inputs");
        const sumBox = document.getElementById("tl-modal-summary");
        const confirmBtn = document.getElementById("tl-modal-confirm");
        if (!sumBox || !confirmBtn) return;

        updateDayLabels();
        inputsBox.style.opacity = modalRangeMode === "all" ? "0.75" : "1";

        const range = getModalRange();
        const total = getRecords().length;

        if (!range.valid) {
            sumBox.style.cssText = "padding:8px 10px;border-radius:6px;background:#fef2f2;border:1px solid #fecaca;color:#991b1b;font-size:11px;font-family:monospace;";
            sumBox.innerText = range.error;
            confirmBtn.disabled = true;
            confirmBtn.style.opacity = "0.5";
            return;
        }

        if (modalMode === "print") {
            const anyChecked = ["tl-opt-temp", "tl-opt-thermal", "tl-opt-lux", "tl-opt-ir", "tl-opt-stats"]
                .some((id) => document.getElementById(id).checked);
            if (!anyChecked) {
                sumBox.style.cssText = "padding:8px 10px;border-radius:6px;background:#fef2f2;border:1px solid #fecaca;color:#991b1b;font-size:11px;font-family:monospace;";
                sumBox.innerText = "Centang minimal 1 grafik atau tabel statistik untuk dicetak.";
                confirmBtn.disabled = true;
                confirmBtn.style.opacity = "0.5";
                return;
            }
        }

        const matched = filterRecordsByRange(range.startMs, range.endMs).length;
        if (matched === 0) {
            sumBox.style.cssText = "padding:8px 10px;border-radius:6px;background:#fffbeb;border:1px solid #fde68a;color:#92400e;font-size:11px;font-family:monospace;";
            sumBox.innerText = "0 dari " + total + " sampel cocok pada rentang waktu ini.";
            confirmBtn.disabled = true;
            confirmBtn.style.opacity = "0.5";
        } else {
            sumBox.style.cssText = "padding:8px 10px;border-radius:6px;background:#eff6ff;border:1px solid #bfdbfe;color:#1e3a8a;font-size:11px;font-family:monospace;";
            const rangeText = modalRangeMode === "all" ?
                "Semua Data" :
                formatWibWithDay(range.startMs) + " s.d. " + formatWibWithDay(range.endMs);
            sumBox.innerText = matched + " dari " + total + " sampel (" + rangeText + ") akan " + (modalMode === "csv" ? "diekspor ke CSV." : "dicetak ke PDF / grafik.");
            confirmBtn.disabled = false;
            confirmBtn.style.opacity = "1";
        }
    }

    function openRangeModal(mode) {
        if (getRecords().length === 0) {
            notify("Belum ada data tersimpan untuk " + (mode === "csv" ? "diekspor." : "dicetak."), "warning");
            return;
        }
        mountRangeModal();
        populateDaySelector();
        modalMode = mode === "print" ? "print" : "csv";

        const title = document.getElementById("tl-modal-title");
        const printOpts = document.getElementById("tl-print-opts");
        const confirmBtn = document.getElementById("tl-modal-confirm");

        if (modalMode === "csv") {
            title.innerText = "Ekspor CSV — Pilih Hari, Tanggal & Jam (WIB)";
            printOpts.style.display = "none";
            confirmBtn.innerText = "Unduh CSV";
        } else {
            title.innerText = "Cetak Laporan Grafik (A4 PDF) — Pilih Tanggal & Jam";
            printOpts.style.display = "flex";
            confirmBtn.innerText = "Cetak / Simpan PDF";
        }

        const bounds = getHistoryBounds();
        if (bounds.minMs !== null && bounds.maxMs !== null) {
            setInputParts(bounds.minMs, bounds.maxMs);
            modalRangeMode = "range";
        } else {
            modalRangeMode = "all";
        }
        const radio = document.querySelector('#tl-range-modal input[name="tl-rmode"][value="' + modalRangeMode + '"]');
        if (radio) radio.checked = true;

        document.getElementById("tl-range-modal").style.display = "flex";
        updateModalPreview();
    }

    function closeRangeModal() {
        const el = document.getElementById("tl-range-modal");
        if (el) el.style.display = "none";
    }

    function confirmRangeModal() {
        const range = getModalRange();
        if (!range.valid) return;

        if (modalMode === "csv") {
            if (exportCsvFiltered(range.startMs, range.endMs)) {
                closeRangeModal();
            }
        } else {
            const opts = {
                incTemp: document.getElementById("tl-opt-temp").checked,
                incThermal: document.getElementById("tl-opt-thermal").checked,
                incLux: document.getElementById("tl-opt-lux").checked,
                incIr: document.getElementById("tl-opt-ir").checked,
                incStats: document.getElementById("tl-opt-stats").checked,
                titleNote: document.getElementById("tl-opt-note").value || ""
            };
            if (printChartsFiltered(range.startMs, range.endMs, opts)) {
                closeRangeModal();
            }
        }
    }

    // 9. Pencegat otomatis untuk tombol asli "Ekspor CSV (N)" & "Cetak PDF" / "Cetak Grafik"
    function classifyButtonAction(btn) {
        if (!btn || btn.disabled) return null;
        if (btn.closest("#tl-range-modal") || btn.closest("#print-modal")) return null;

        const id = (btn.id || "").toLowerCase();
        const onclickAttr = (btn.getAttribute("onclick") || "").toLowerCase();
        const aria = (btn.getAttribute("aria-label") || "").toLowerCase();
        const titleAttr = (btn.getAttribute("title") || "").toLowerCase();
        const text = (btn.innerText || btn.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();

        // Kecualikan tombol internal panel pengujian & tombol tutup/batal
        if (
            id === "tl-btn-logcsv" ||
            id === "tl-btn-reset" ||
            text.includes("log koneksi") ||
            text.includes("reset log") ||
            text === "batal" ||
            text === "tutup"
        ) {
            return null;
        }

        // Deteksi tombol Ekspor CSV asli (termasuk "Ekspor CSV (257)")
        const isCsvOnclick = /\bexportcsv\s*\(/.test(onclickAttr);
        const isCsvText =
            (text.includes("ekspor") || text.includes("export") || text.includes("unduh") || text.includes("download")) &&
            text.includes("csv");
        const isCsvAttr =
            (id.includes("csv") && (id.includes("export") || id.includes("ekspor") || id.includes("unduh") || id.includes("download"))) ||
            ((aria.includes("csv") || titleAttr.includes("csv")) && (aria.includes("ekspor") || aria.includes("export") || titleAttr.includes("ekspor") || titleAttr.includes("export")));
        const inHistoryView = Boolean(btn.closest("#view-history, #view-riwayat, [id*='history'], [id*='riwayat']"));
        const isShortCsvInHistory = inHistoryView && (text === "csv" || text.startsWith("ekspor csv"));

        if (isCsvOnclick || isCsvText || isCsvAttr || isShortCsvInHistory) return "csv";

        // Deteksi tombol Cetak PDF / Cetak Grafik asli (termasuk "Cetak PDF")
        const isPrintOnclick = /\b(openprintmodal|openpdfmodal|printcharts?|executeprintcharts?|exportchartpdf|exportpdf|cetakpdf|printpdf)\s*\(/.test(onclickAttr);
        const isPrintText =
            (text.includes("cetak") || text.includes("print") || text.includes("ekspor") || text.includes("export")) &&
            (text.includes("pdf") || text.includes("grafik") || text.includes("chart") || text.includes("laporan"));
        const isPrintAttr =
            ((id.includes("print") || id.includes("cetak")) && (id.includes("pdf") || id.includes("chart") || id.includes("grafik"))) ||
            (id.includes("pdf") && (id.includes("export") || id.includes("cetak") || id.includes("print") || id.includes("btn"))) ||
            ((aria.includes("print") || aria.includes("cetak")) && (aria.includes("pdf") || aria.includes("grafik") || aria.includes("chart"))) ||
            ((titleAttr.includes("print") || titleAttr.includes("cetak")) && (titleAttr.includes("pdf") || titleAttr.includes("grafik") || titleAttr.includes("chart")));

        if (isPrintOnclick || isPrintText || isPrintAttr) return "print";

        return null;
    }

    function onGlobalClickIntercept(e) {
        const target = e.target && e.target.closest ? e.target.closest("button, a, [role='button']") : null;
        if (!target) return;
        const action = classifyButtonAction(target);
        if (!action) return;

        e.preventDefault();
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === "function") e.stopImmediatePropagation();
        openRangeModal(action);
    }

    function wrapGlobalActionFunctions() {
        if (!window.exportCSV || !window.exportCSV.__tlWrapped) {
            const wrappedExport = function(skipModal) {
                if (skipModal === true) {
                    exportCsvFiltered(null, null);
                    return;
                }
                openRangeModal("csv");
            };
            wrappedExport.__tlWrapped = true;
            window.exportCSV = wrappedExport;
        }

        ["openPrintModal", "openPdfModal", "printCharts", "printChart", "cetakPDF", "exportPDF"].forEach((fnName) => {
            if (fnName === "openPrintModal" || typeof window[fnName] === "function") {
                if (!window[fnName] || !window[fnName].__tlWrapped) {
                    const wrappedPrint = function() {
                        openRangeModal("print");
                    };
                    wrappedPrint.__tlWrapped = true;
                    window[fnName] = wrappedPrint;
                }
            }
        });
    }

    document.addEventListener("click", onGlobalClickIntercept, true);
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            const modal = document.getElementById("tl-range-modal");
            if (modal && modal.style.display === "flex") closeRangeModal();
        }
    });
    wrapGlobalActionFunctions();

    // 10. Analisis Seq & Deteksi Duplikat CSV untuk Panel Uji A/B
    function analyzeChamberSeq(chamberKey) {
        const list = getRecords();
        const slot = chamberKey === "kaca1" ? "k1" : "k2";
        const uniqSet = new Set((testState.seenSeq[chamberKey] || []).filter(isNum));
        const uniq = Array.from(uniqSet).sort((a, b) => a - b);

        let csvDupCount = 0;
        const csvSeen = new Set();
        list.forEach((r) => {
            const k = r && r[slot];
            if (!k || !isNum(k.seq)) return;
            if (testState.testStartMs !== null && isNum(k.receivedMs) && k.receivedMs < testState.testStartMs) return;
            const key = k.epoch > 0 ? (k.seq + "@" + Math.floor(k.epoch / 5)) : String(k.seq);
            if (csvSeen.has(key)) csvDupCount++;
            else csvSeen.add(key);
        });

        const target = isNum(testState.targetSeq) && testState.targetSeq > 0 ? testState.targetSeq : 60;
        const pct = target > 0 ? (uniq.length / target) * 100 : 0;

        const missing = [];
        if (uniq.length > 0) {
            for (let s = uniq[0]; s <= uniq[uniq.length - 1]; s++) {
                if (!uniqSet.has(s)) missing.push(s);
                if (missing.length >= 40) break;
            }
        }

        return {
            min: uniq.length > 0 ? uniq[0] : null,
            max: uniq.length > 0 ? uniq[uniq.length - 1] : null,
            uniqCount: uniq.length,
            target,
            pct,
            missing,
            csvDupCount,
            dupRejected: testState.dupRejected[chamberKey] || 0,
            bufCount: testState.bufferedCount[chamberKey] || 0
        };
    }

    function downloadConnLogCSV() {
        if (testState.connLogs.length === 0) {
            notify("Belum ada log koneksi untuk diunduh.", "warning");
            return;
        }
        const headers = ["Waktu_ms", "Waktu_WIB_ISO", "Event", "Durasi_Putus_s", "Keterangan"];
        const rows = [headers.join(",")];
        testState.connLogs.forEach((item) => {
            rows.push([
                item.waktu_ms,
                item.waktu_iso,
                item.event,
                item.durasi_putus_s,
                item.keterangan
            ].map(safeCsvCell).join(","));
        });

        const blob = new Blob(["\uFEFF" + rows.join("\r\n")], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        const stamp = formatIsoWibMs(Date.now()).replace(/[:.+]/g, "-");
        a.download = "Log_Koneksi_Unand_" + stamp + ".csv";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        notify("Log koneksi (" + testState.connLogs.length + " kejadian) berhasil diunduh.", "success");
    }

    function startOrResetTest() {
        if (!confirm("Mulai sesi pengujian baru? Log koneksi, counter seq, dan statistik latensi akan direset (riwayat data sensor tidak dihapus).")) {
            return;
        }
        const nowMs = Date.now();
        const prevTargetSeq = testState.targetSeq;
        const prevDurMin = testState.targetDurationMin;
        testState = createDefaultTestState();
        testState.targetSeq = prevTargetSeq;
        testState.targetDurationMin = prevDurMin;
        testState.testStartMs = nowMs;
        testState.hasConnectedOnce = true;
        const connectedNow = typeof mqttConnected !== "undefined" && mqttConnected === true;
        testState.offlineStartMs = connectedNow ? null : nowMs;
        if (!connectedNow) testState.outageCount = 1;
        addConnLog(
            "TEST_START",
            connectedNow ? "Uji dimulai (MQTT terhubung)" : "Uji dimulai (MQTT belum terhubung)",
            "",
            nowMs
        );
        notify("Log pengujian baru dimulai.", "success");
    }

    // 11. Screen Wake Lock
    async function requestWakeLock() {
        if (!("wakeLock" in navigator)) {
            wakeLockStateText = "Atur Sleep OS";
            renderTestPanel();
            return;
        }
        try {
            if (wakeLockSentinel && !wakeLockSentinel.released) return;
            wakeLockSentinel = await navigator.wakeLock.request("screen");
            wakeLockStateText = "Aktif";
            wakeLockSentinel.addEventListener("release", () => {
                wakeLockStateText = "Lepas (klik tab)";
                renderTestPanel();
            });
        } catch (e) {
            wakeLockStateText = "Nonaktif (cek HTTPS/OS)";
        }
        renderTestPanel();
    }

    // 12. Antarmuka Ringkas Panel Uji A & Uji B
    function mountTestPanel() {
        const dash = document.getElementById("view-dashboard");
        if (!dash || document.getElementById("tl-panel")) return;

        const panel = document.createElement("div");
        panel.id = "tl-panel";
        panel.className = "rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-xs";
        panel.innerHTML = [
            '<div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">',
            '  <div>',
            '    <h3 class="text-xs font-bold text-slate-900">Panel Pengujian Uji A &amp; Uji B <span class="ml-1 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-mono">' + LOGGER_VERSION + ' &bull; Filter Waktu Aktif</span></h3>',
            '    <div class="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">',
            '      <span>Mulai Uji: <strong id="tl-start-txt" class="font-mono text-slate-800">--</strong></span>',
            '      <span>Durasi Uji: <strong id="tl-dur-txt" class="font-mono text-blue-700">00:00:00</strong></span>',
            '      <span id="tl-sim-badge" class="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">Simulasi: MATI</span>',
            '      <span id="tl-wake-badge" class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-medium">Wake Lock: --</span>',
            '    </div>',
            '  </div>',
            '  <div class="flex flex-wrap items-center gap-2 text-[11px]">',
            '    <label class="text-slate-600 flex items-center gap-1">Target Seq <input id="tl-target-seq" type="number" min="1" max="10000" class="w-16 px-1.5 py-1 rounded border border-slate-300 font-mono text-slate-900" /></label>',
            '    <label class="text-slate-600 flex items-center gap-1">Durasi B (mnt) <input id="tl-target-min" type="number" min="1" max="1440" class="w-16 px-1.5 py-1 rounded border border-slate-300 font-mono text-slate-900" /></label>',
            '    <button id="tl-btn-reset" type="button" class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium">Mulai / Reset Log Uji</button>',
            '    <button id="tl-btn-logcsv" type="button" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-medium">Unduh Log Koneksi (<span id="tl-log-count" class="font-mono">0</span>)</button>',
            '  </div>',
            '</div>',
            '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">',
            '  <div class="rounded-lg border border-red-200/70 bg-red-50/30 p-2.5 space-y-1">',
            '    <div class="text-[10px] font-semibold text-red-800 uppercase">Uji A — Bilik 1</div>',
            '    <div id="tl-b1-main" class="font-mono font-bold text-slate-900">-- / 60 (0,0%)</div>',
            '    <div id="tl-b1-sub" class="text-[10px] font-mono text-slate-600 leading-relaxed">Hilang: - | Dup CSV: 0 | Ditolak: 0 | BUF: 0</div>',
            '  </div>',
            '  <div class="rounded-lg border border-blue-200/70 bg-blue-50/30 p-2.5 space-y-1">',
            '    <div class="text-[10px] font-semibold text-blue-800 uppercase">Uji A — Bilik 2</div>',
            '    <div id="tl-b2-main" class="font-mono font-bold text-slate-900">-- / 60 (0,0%)</div>',
            '    <div id="tl-b2-sub" class="text-[10px] font-mono text-slate-600 leading-relaxed">Hilang: - | Dup CSV: 0 | Ditolak: 0 | BUF: 0</div>',
            '  </div>',
            '  <div class="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 space-y-1">',
            '    <div class="text-[10px] font-semibold text-slate-600 uppercase">Uji B — Latensi Live</div>',
            '    <div id="tl-lat-main" class="font-mono font-bold text-slate-900">-- dtk (median)</div>',
            '    <div id="tl-lat-sub" class="text-[10px] font-mono text-slate-600 leading-relaxed">Min/Max: - | n = 0 | Non-BUFFERED</div>',
            '  </div>',
            '  <div class="rounded-lg border border-slate-200 bg-slate-50/60 p-2.5 space-y-1">',
            '    <div class="text-[10px] font-semibold text-slate-600 uppercase">Uji B — Ketersediaan</div>',
            '    <div id="tl-avail-main" class="font-mono font-bold text-slate-900">--%</div>',
            '    <div id="tl-avail-sub" class="text-[10px] font-mono text-slate-600 leading-relaxed">Putus: 0 mnt 00 dtk | Kejadian: 0</div>',
            '  </div>',
            '</div>',
            '<div class="rounded-lg border border-slate-200 bg-slate-50/40 p-2">',
            '  <div class="text-[10px] font-semibold text-slate-500 mb-1">Log Sambung / Putus Terbaru (maks. 8 baris)</div>',
            '  <div id="tl-log-preview" class="font-mono text-[10px] text-slate-700 space-y-0.5 max-h-32 overflow-y-auto">Belum ada kejadian.</div>',
            '</div>'
        ].join("\n");

        dash.appendChild(panel);

        const seqInput = document.getElementById("tl-target-seq");
        const minInput = document.getElementById("tl-target-min");
        if (seqInput) {
            seqInput.value = testState.targetSeq;
            seqInput.addEventListener("change", () => {
                const v = parseInt(seqInput.value, 10);
                if (Number.isFinite(v) && v >= 1) {
                    testState.targetSeq = v;
                    saveTestState();
                    renderTestPanel();
                }
            });
        }
        if (minInput) {
            minInput.value = testState.targetDurationMin;
            minInput.addEventListener("change", () => {
                const v = parseInt(minInput.value, 10);
                if (Number.isFinite(v) && v >= 1) {
                    testState.targetDurationMin = v;
                    saveTestState();
                    renderTestPanel();
                }
            });
        }

        document.getElementById("tl-btn-reset").addEventListener("click", startOrResetTest);
        document.getElementById("tl-btn-logcsv").addEventListener("click", downloadConnLogCSV);

        renderTestPanel();
    }

    function renderTestPanel() {
        const setTxt = (id, txt) => {
            const el = document.getElementById(id);
            if (el) el.innerText = txt;
        };
        if (!document.getElementById("tl-panel")) return;

        const nowMs = Date.now();
        setTxt("tl-start-txt", testState.testStartMs ? formatIsoWibMs(testState.testStartMs).replace("T", " ").replace("+07:00", " WIB") : "Menunggu MQTT");
        setTxt("tl-dur-txt", testState.testStartMs ? safeFormatDuration(nowMs - testState.testStartMs) : "00:00:00");
        setTxt("tl-log-count", testState.connLogs.length);

        const simBadge = document.getElementById("tl-sim-badge");
        if (simBadge) {
            const simOn = typeof simulationEnabled !== "undefined" && simulationEnabled === true;
            simBadge.innerText = simOn ? "Simulasi: AKTIF (Matikan!)" : "Simulasi: MATI";
            simBadge.className = simOn ?
                "px-1.5 py-0.5 rounded bg-red-100 text-red-700 border border-red-300 text-[10px] font-bold" :
                "px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold";
        }
        setTxt("tl-wake-badge", "Wake Lock: " + wakeLockStateText);

        [
            ["kaca1", "b1"],
            ["kaca2", "b2"]
        ].forEach(([key, p]) => {
            const st = analyzeChamberSeq(key);
            const passA = st.uniqCount > 0 && st.pct >= 99 && st.csvDupCount === 0;
            const labelA = st.uniqCount === 0 ? "" : (passA ? " • LULUS" : " • BELUM");
            setTxt("tl-" + p + "-main", st.uniqCount + " / " + st.target + " (" + st.pct.toFixed(1) + "%)" + labelA);
            const missingStr = st.missing.length === 0 ? "-" : st.missing.slice(0, 12).join(",") + (st.missing.length > 12 ? "..." : "");
            const rangeStr = st.min !== null ? (" [#" + st.min + "–#" + st.max + "]") : "";
            setTxt(
                "tl-" + p + "-sub",
                "Hilang: " + missingStr + rangeStr +
                " | Dup CSV: " + st.csvDupCount +
                " | Ditolak: " + st.dupRejected +
                " | BUF: " + st.bufCount
            );
        });

        const lats = testState.liveLatenciesMs;
        if (lats.length > 0) {
            const medSec = calcMedian(lats) / 1000;
            const mm = calcMinMax(lats);
            const passLat = medSec <= 10;
            setTxt("tl-lat-main", medSec.toFixed(3) + " dtk • " + (passLat ? "LULUS" : "GAGAL"));
            setTxt("tl-lat-sub", "Min/Max: " + (mm.min / 1000).toFixed(2) + " / " + (mm.max / 1000).toFixed(2) + " dtk | n = " + lats.length + " (live)");
        } else {
            setTxt("tl-lat-main", "-- dtk (median)");
            setTxt("tl-lat-sub", "Min/Max: - | n = 0 | Non-BUFFERED");
        }

        const activeOutageMs = testState.totalOfflineMs + (testState.offlineStartMs !== null ? Math.max(0, nowMs - testState.offlineStartMs) : 0);
        const targetMin = isNum(testState.targetDurationMin) && testState.targetDurationMin > 0 ? testState.targetDurationMin : 180;
        const offlineMin = activeOutageMs / 60000;
        const availPct = Math.max(0, ((targetMin - offlineMin) / targetMin) * 100);
        const passAvail = availPct >= 99;
        setTxt("tl-avail-main", availPct.toFixed(3) + "% • " + (passAvail ? "LULUS" : "GAGAL"));
        setTxt(
            "tl-avail-sub",
            "Putus: " + formatMsToMinSec(activeOutageMs) +
            " (batas 1 mnt 48 dtk @180m) | Kejadian: " + testState.outageCount
        );

        const preview = document.getElementById("tl-log-preview");
        if (preview) {
            const latest = testState.connLogs.slice(-8).reverse();
            if (latest.length === 0) {
                preview.innerHTML = '<span class="text-slate-400">Belum ada kejadian.</span>';
            } else {
                preview.innerHTML = latest.map((l) => {
                    const dur = l.durasi_putus_s ? " [putus " + safeEsc(l.durasi_putus_s) + "s]" : "";
                    return "<div>" + safeEsc(l.waktu_iso.slice(11, 23)) + " <strong>" + safeEsc(l.event) + "</strong>" + dur + " — " + safeEsc(l.keterangan) + "</div>";
                }).join("");
            }
        }
    }

    window.addEventListener("offline", () => addConnLog("BROWSER_OFFLINE", "Koneksi jaringan laptop/browser terputus"));
    window.addEventListener("online", () => addConnLog("BROWSER_ONLINE", "Koneksi jaringan laptop/browser pulih"));
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") requestWakeLock();
    });

    window.TestLogger = {
        version: LOGGER_VERSION,
        getState: () => testState,
        downloadConnLogCSV,
        startOrResetTest,
        analyzeChamberSeq,
        filterRecordsByRange,
        exportCsvFiltered,
        printChartsFiltered,
        openCsvModal: () => openRangeModal("csv"),
        openPrintModal: () => openRangeModal("print")
    };

    console.info("[TestLogger " + LOGGER_VERSION + "] Aktif — tombol Ekspor CSV & Cetak PDF diarahkan ke modal hari/tanggal/jam.");

    document.addEventListener("DOMContentLoaded", () => {
        wrapGlobalActionFunctions();
        loadTestState();
        mountTestPanel();
        mountRangeModal();
        requestWakeLock();
        setInterval(renderTestPanel, 1000);
    });
})();