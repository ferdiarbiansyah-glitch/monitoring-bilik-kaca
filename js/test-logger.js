/* ==========================================================
   ADD-ON PENGUJIAN UJI A & UJI B (NON-DESTRUKTIF)
   - Prioritas epoch_ms (milidetik) & flag BUFFERED dari ESP32
   - Waktu terima (WIB ISO .mmm + epoch ms), latensi & quality_flag di CSV
   - Cek duplikat penuh (tanpa batas break 10 menit) + counter duplikat
   - Log sambung/putus MQTT, status node & jaringan browser (persistent)
   - Ekspor CSV log koneksi, panel ringkasan Uji A/B & Screen Wake Lock
   ========================================================== */

(function() {
    "use strict";

    const TEST_STORAGE_KEY = "unand_kaca_test_logger_v1";
    const MAX_CONN_LOGS = 2000;
    const MAX_LATENCY_SAMPLES = 5000;
    const VALID_EPOCH_MS_MIN = 1700000000000;

    // Simpan referensi fungsi asli sebelum dibungkus (tanpa mengubah file lama)
    const origResolvePacketTimestampMs = typeof resolvePacketTimestampMs === "function" ? resolvePacketTimestampMs : null;
    const origHandleIncomingMqttPayload = typeof handleIncomingMqttPayload === "function" ? handleIncomingMqttPayload : null;
    const origIsDuplicatePacket = typeof isDuplicatePacket === "function" ? isDuplicatePacket : null;
    const origRecordOrMergeSample = typeof recordOrMergeSample === "function" ? recordOrMergeSample : null;
    const origInitMqttConnection = typeof initMqttConnection === "function" ? initMqttConnection : null;
    const origExportCSV = typeof exportCSV === "function" ? exportCSV : null;
    const origToggleSimulationMode = typeof toggleSimulationMode === "function" ? toggleSimulationMode : null;

    let pendingMeta = null;
    let wakeLockSentinel = null;
    let wakeLockStateText = "Tidak didukung";
    const lastNodeStatus = { kaca1: null, kaca2: null };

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
            liveLatenciesMs: [] // Khusus paket live (non-BUFFERED) dengan NTP valid
        };
    }

    let testState = createDefaultTestState();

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

    function formatIsoWibMs(ms) {
        if (!isValidNum(ms) || ms <= 0) return "";
        const wib = new Date(ms + 7 * 3600 * 1000);
        const pad = (n, len = 2) => String(n).padStart(len, "0");
        return (
            wib.getUTCFullYear() + "-" +
            pad(wib.getUTCMonth() + 1) + "-" +
            pad(wib.getUTCDate()) + "T" +
            pad(wib.getUTCHours()) + ":" +
            pad(wib.getUTCMinutes()) + ":" +
            pad(wib.getUTCSeconds()) + "." +
            pad(wib.getUTCMilliseconds(), 3) + "+07:00"
        );
    }

    function formatMsToMinSec(ms) {
        const totalSec = Math.max(0, Math.floor(ms / 1000));
        const m = Math.floor(totalSec / 60);
        const s = totalSec % 60;
        return m + " mnt " + String(s).padStart(2, "0") + " dtk";
    }

    function extractReadMs(data) {
        if (isValidNum(data.epoch_ms) && data.epoch_ms > VALID_EPOCH_MS_MIN) {
            return Math.round(data.epoch_ms);
        }
        if (typeof data.ts === "string" && data.ts.length >= 19 && !data.ts.startsWith("1970-")) {
            const parsed = Date.parse(data.ts);
            if (Number.isFinite(parsed) && parsed > VALID_EPOCH_MS_MIN) {
                return parsed;
            }
        }
        if (isValidNum(data.epoch) && data.epoch > 1700000000) {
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
        // Hindari hitung ganda saat OFFLINE dan CLOSE terpicu berurutan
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

            // Log perubahan status node (terpisah dari ketersediaan broker dasbor)
            if (topic === MQTT_CONFIG.topics.status1 || topic === MQTT_CONFIG.topics.status2) {
                const expectedNode = topic === MQTT_CONFIG.topics.status1 ? "bilik1" : "bilik2";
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

            const isDataTopic = topic === MQTT_CONFIG.topics.bilik1 || topic === MQTT_CONFIG.topics.bilik2;
            if (!isDataTopic) {
                return origHandleIncomingMqttPayload(topic, data);
            }

            const expectedNode = topic === MQTT_CONFIG.topics.bilik1 ? "bilik1" : "bilik2";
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
        const slot = chamberKey === "kaca1" ? "k1" : "k2";
        if (!isValidNum(pkt.seq)) return false;

        for (let i = historyRecords.length - 1; i >= 0; i--) {
            const r = historyRecords[i];
            const existing = r && r[slot];
            if (!existing || !isValidNum(existing.seq) || existing.seq !== pkt.seq) continue;

            if (pkt.epoch > 0 && existing.epoch > 0) {
                if (Math.abs(existing.epoch - pkt.epoch) < 5) return true;
            } else if (isValidNum(existing.receivedMs) && Math.abs(pkt.receivedMs - existing.receivedMs) < 10000) {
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

            if (isValidNum(pkt.seq)) {
                const list = testState.seenSeq[chamberKey] || [];
                if (!list.includes(pkt.seq)) {
                    list.push(pkt.seq);
                    testState.seenSeq[chamberKey] = list;
                }
            }

            if (pkt.buffered) {
                testState.bufferedCount[chamberKey] = (testState.bufferedCount[chamberKey] || 0) + 1;
            } else if (isValidNum(pkt.latency_ms)) {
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

    // 6. Tambahkan 12 kolom pengujian di ujung CSV (33 kolom lama tetap utuh)
    if (origExportCSV) {
        window.exportCSV = function() {
            if (historyRecords.length === 0) {
                if (typeof showToast === "function") {
                    showToast("Belum ada data untuk diekspor ke CSV.", "warning");
                }
                return;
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
                const epochMs = isValidNum(k.epoch_ms) ? k.epoch_ms : "";
                const recvMs = isValidNum(k.receivedMs) ? k.receivedMs : "";
                const tsRecv = k.receivedIso || (isValidNum(k.receivedMs) ? formatIsoWibMs(k.receivedMs) : "");
                const latMs = isValidNum(k.latency_ms) ?
                    k.latency_ms :
                    (epochMs !== "" && recvMs !== "" ? recvMs - epochMs : "");
                const latS = isValidNum(k.latency_s) ?
                    k.latency_s :
                    (latMs !== "" ? +(latMs / 1000).toFixed(3) : "");
                const qFlag = k.quality_flag || (k.buffered ? "BUFFERED" : "");
                return [epochMs, tsRecv, recvMs, latMs, latS, qFlag];
            };

            const rows = [headers.join(",")];
            historyRecords.forEach((r) => {
                const sol = r.solar || calculateSolarGeometry(new Date(r.tsMs));
                const k1 = r.k1 || {};
                const k2 = r.k2 || {};
                const th1 = r.th1 || calculateThermalMetrics(k1.t_out, k1.t_in);
                const th2 = r.th2 || calculateThermalMetrics(k2.t_out, k2.t_in);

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
                rows.push(row.map(escapeCsvCell).join(","));
            });

            const blob = new Blob(["\uFEFF" + rows.join("\r\n")], { type: "text/csv;charset=utf-8;" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "Monitoring_Kaca_Unand_" + toLocalDateISO() + ".csv";
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            if (typeof showToast === "function") {
                showToast("Berhasil mengekspor " + historyRecords.length + " sampel + metadata uji ke CSV.", "success");
            }
        };
    }

    if (origToggleSimulationMode) {
        window.toggleSimulationMode = function() {
            origToggleSimulationMode();
            addConnLog(
                simulationEnabled ? "SIM_ON" : "SIM_OFF",
                simulationEnabled ? "PERINGATAN: Mode Simulasi diaktifkan" : "Mode Simulasi dimatikan"
            );
            renderTestPanel();
        };
    }

    // 7. Analisis Seq & Deteksi Duplikat CSV untuk Panel Uji A/B
    function analyzeChamberSeq(chamberKey) {
        const slot = chamberKey === "kaca1" ? "k1" : "k2";
        const uniqSet = new Set((testState.seenSeq[chamberKey] || []).filter(isValidNum));
        const uniq = Array.from(uniqSet).sort((a, b) => a - b);

        // Audit duplikat yang benar-benar ada di historyRecords sejak testStartMs
        let csvDupCount = 0;
        const csvSeen = new Set();
        historyRecords.forEach((r) => {
            const k = r && r[slot];
            if (!k || !isValidNum(k.seq)) return;
            if (testState.testStartMs !== null && isValidNum(k.receivedMs) && k.receivedMs < testState.testStartMs) return;
            const key = k.epoch > 0 ? (k.seq + "@" + Math.floor(k.epoch / 5)) : String(k.seq);
            if (csvSeen.has(key)) csvDupCount++;
            else csvSeen.add(key);
        });

        const target = isValidNum(testState.targetSeq) && testState.targetSeq > 0 ? testState.targetSeq : 60;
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
            if (typeof showToast === "function") showToast("Belum ada log koneksi untuk diunduh.", "warning");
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
            ].map(escapeCsvCell).join(","));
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

        if (typeof showToast === "function") {
            showToast("Log koneksi (" + testState.connLogs.length + " kejadian) berhasil diunduh.", "success");
        }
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
        if (typeof showToast === "function") showToast("Log pengujian baru dimulai.", "success");
    }

    // 8. Screen Wake Lock (cegah layar sleep pada HTTPS / localhost)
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

    // 9. Antarmuka Ringkas Panel Uji A & Uji B (di bawah grafik dashboard)
    function mountTestPanel() {
        const dash = document.getElementById("view-dashboard");
        if (!dash || document.getElementById("tl-panel")) return;

        const panel = document.createElement("div");
        panel.id = "tl-panel";
        panel.className = "rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-xs";
        panel.innerHTML = [
            '<div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">',
            '  <div>',
            '    <h3 class="text-xs font-bold text-slate-900">Panel Pengujian Uji A &amp; Uji B (Log Sambung/Putus &amp; Latensi)</h3>',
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

        const resetBtn = document.getElementById("tl-btn-reset");
        if (resetBtn) resetBtn.addEventListener("click", startOrResetTest);

        const logCsvBtn = document.getElementById("tl-btn-logcsv");
        if (logCsvBtn) logCsvBtn.addEventListener("click", downloadConnLogCSV);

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
        setTxt("tl-dur-txt", testState.testStartMs ? formatDuration(nowMs - testState.testStartMs) : "00:00:00");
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

        // Uji A per bilik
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

        // Uji B latensi live (median <= 10 detik)
        const lats = testState.liveLatenciesMs;
        if (lats.length > 0) {
            const medSec = calcMedian(lats) / 1000;
            const minSec = Math.min.apply(null, lats) / 1000;
            const maxSec = Math.max.apply(null, lats) / 1000;
            const passLat = medSec <= 10;
            setTxt("tl-lat-main", medSec.toFixed(3) + " dtk • " + (passLat ? "LULUS" : "GAGAL"));
            setTxt("tl-lat-sub", "Min/Max: " + minSec.toFixed(2) + " / " + maxSec.toFixed(2) + " dtk | n = " + lats.length + " (live)");
        } else {
            setTxt("tl-lat-main", "-- dtk (median)");
            setTxt("tl-lat-sub", "Min/Max: - | n = 0 | Non-BUFFERED");
        }

        // Uji B ketersediaan = (targetDurationMin - menit terputus) / targetDurationMin * 100%
        const activeOutageMs = testState.totalOfflineMs + (testState.offlineStartMs !== null ? Math.max(0, nowMs - testState.offlineStartMs) : 0);
        const targetMin = isValidNum(testState.targetDurationMin) && testState.targetDurationMin > 0 ? testState.targetDurationMin : 180;
        const offlineMin = activeOutageMs / 60000;
        const availPct = Math.max(0, ((targetMin - offlineMin) / targetMin) * 100);
        const passAvail = availPct >= 99;
        setTxt("tl-avail-main", availPct.toFixed(3) + "% • " + (passAvail ? "LULUS" : "GAGAL"));
        setTxt(
            "tl-avail-sub",
            "Putus: " + formatMsToMinSec(activeOutageMs) +
            " (batas 1 mnt 48 dtk @180m) | Kejadian: " + testState.outageCount
        );

        // Preview log sambung/putus terbaru
        const preview = document.getElementById("tl-log-preview");
        if (preview) {
            const latest = testState.connLogs.slice(-8).reverse();
            if (latest.length === 0) {
                preview.innerHTML = '<span class="text-slate-400">Belum ada kejadian.</span>';
            } else {
                preview.innerHTML = latest.map((l) => {
                    const dur = l.durasi_putus_s ? " [putus " + escapeHtml(l.durasi_putus_s) + "s]" : "";
                    return "<div>" + escapeHtml(l.waktu_iso.slice(11, 23)) + " <strong>" + escapeHtml(l.event) + "</strong>" + dur + " — " + escapeHtml(l.keterangan) + "</div>";
                }).join("");
            }
        }
    }

    // Event jaringan browser & visibilitas tab
    window.addEventListener("offline", () => addConnLog("BROWSER_OFFLINE", "Koneksi jaringan laptop/browser terputus"));
    window.addEventListener("online", () => addConnLog("BROWSER_ONLINE", "Koneksi jaringan laptop/browser pulih"));
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") requestWakeLock();
    });

    // Ekspos helper di console bila diperlukan
    window.TestLogger = {
        getState: () => testState,
        downloadConnLogCSV,
        startOrResetTest,
        analyzeChamberSeq
    };

    document.addEventListener("DOMContentLoaded", () => {
        loadTestState();
        mountTestPanel();
        requestWakeLock();
        setInterval(renderTestPanel, 1000);
    });
})();