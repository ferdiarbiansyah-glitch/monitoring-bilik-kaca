/* ==========================================================
   KONEKSI BROKER MQTT (HIVEMQ WSS) & SIMULATOR DATA REAL-TIME
   ========================================================== */

let mqttClient = null;
let mqttConnected = false;
let bufferFlushCount = 0;
let bufferBadgeTimer = null;

function updateMqttBadgeUI() {
    const pill = document.getElementById("mqtt-pill");
    const txt = document.getElementById("mqtt-status-text");
    if (!pill || !txt) return;

    if (mqttConnected && !simulationEnabled) {
        pill.className = "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/80 font-medium";
        txt.innerText = "MQTT Terhubung (Live ESP32)";
    } else if (mqttConnected && simulationEnabled) {
        pill.className = "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200/80 font-medium";
        txt.innerText = "MQTT Siap • Mode Simulasi";
    } else {
        pill.className = "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 font-medium";
        txt.innerText = simulationEnabled ? "Offline • Mode Simulasi" : "Menghubungkan MQTT...";
    }
}

function notifyBufferPacketReceived() {
    bufferFlushCount++;
    const badge = document.getElementById("dash-buffer-badge");
    if (badge) {
        badge.innerText = "Buffer RTC diterima: " + bufferFlushCount + " pkt";
        badge.classList.remove("hidden");
    }
    if (bufferBadgeTimer) clearTimeout(bufferBadgeTimer);
    bufferBadgeTimer = setTimeout(() => {
        bufferFlushCount = 0;
        if (badge) badge.classList.add("hidden");
    }, 8000);
}

function clearChamberValues(key, label = "Menunggu Data") {
    state[key] = createEmptyChamberState();
    state[key].source = label;
}

function extractSensorOk(data) {
    const sok = data && data.sensor_ok && typeof data.sensor_ok === "object" ? data.sensor_ok : {};
    return {
        ds_out: typeof sok.ds_out === "boolean" ? sok.ds_out : isValidNum(data.t_out),
        ds_in: typeof sok.ds_in === "boolean" ? sok.ds_in : isValidNum(data.t_in),
        bh_out: typeof sok.bh_out === "boolean" ? sok.bh_out : isValidNum(data.lux_out),
        bh_in: typeof sok.bh_in === "boolean" ? sok.bh_in : isValidNum(data.lux_in),
        tsl_out: typeof sok.tsl_out === "boolean" ? sok.tsl_out : isValidNum(data.ir_out),
        tsl_in: typeof sok.tsl_in === "boolean" ? sok.tsl_in : isValidNum(data.ir_in)
    };
}

function initMqttConnection() {
    if (typeof mqtt === "undefined") {
        console.warn("Pustaka MQTT.js belum termuat.");
        return;
    }

    const clientId = "unand_te_kaca_web_" + Math.random().toString(16).slice(2, 10);
    mqttClient = mqtt.connect(MQTT_CONFIG.brokerUrl, {
        clientId,
        clean: true,
        connectTimeout: 5000,
        reconnectPeriod: 4000
    });

    mqttClient.on("connect", () => {
        mqttConnected = true;
        mqttClient.subscribe([
            MQTT_CONFIG.topics.bilik1,
            MQTT_CONFIG.topics.bilik2,
            MQTT_CONFIG.topics.status1,
            MQTT_CONFIG.topics.status2
        ]);
        updateMqttBadgeUI();
    });

    mqttClient.on("message", (topic, payloadBuf) => {
        try {
            const data = JSON.parse(payloadBuf.toString());
            if (!data || typeof data !== "object") return;
            handleIncomingMqttPayload(topic, data);
        } catch (e) {
            console.warn("Payload MQTT bukan JSON valid:", e);
        }
    });

    mqttClient.on("close", () => {
        mqttConnected = false;
        updateMqttBadgeUI();
    });

    mqttClient.on("error", (err) => {
        console.warn("Error koneksi MQTT:", err ? err.message : err);
    });
}

function handleIncomingMqttPayload(topic, data) {
    const nowMs = Date.now();

    // 1. Topik status terpisah per bilik (tidak menimpa lastUpdatedMs telemetri)
    if (topic === MQTT_CONFIG.topics.status1 || topic === MQTT_CONFIG.topics.status2) {
        const expectedNode = topic === MQTT_CONFIG.topics.status1 ? "bilik1" : "bilik2";
        if (data.node && data.node !== expectedNode) return;
        const key = expectedNode === "bilik1" ? "kaca1" : "kaca2";

        state[key].lastStatusMs = nowMs;
        if (data.status === "online") {
            state[key].statusText = "online";
            state[key].online = true;
            if (!simulationEnabled) {
                state[key].source = state[key].lastUpdatedMs > 0 ? "Live MQTT" : "Online (Menunggu)";
            }
        } else if (data.status === "offline") {
            state[key].statusText = "offline";
            state[key].online = false;
            if (!simulationEnabled) state[key].source = "Offline";
        }
        updateSyncStatusEachSecond(nowMs);
        return;
    }

    // 2. Topik data sensor
    if (topic !== MQTT_CONFIG.topics.bilik1 && topic !== MQTT_CONFIG.topics.bilik2) {
        return;
    }
    const expectedNode = topic === MQTT_CONFIG.topics.bilik1 ? "bilik1" : "bilik2";
    if (data.node && data.node !== expectedNode) return;
    const key = expectedNode === "bilik1" ? "kaca1" : "kaca2";

    // Matikan mode simulasi & bersihkan nilai dummy saat paket live pertama masuk
    if (simulationEnabled) {
        simulationEnabled = false;
        const btn = document.getElementById("btn-toggle-sim");
        if (btn) btn.innerText = "Aktifkan Simulasi";
        clearChamberValues("kaca1");
        clearChamberValues("kaca2");
        updateMqttBadgeUI();
        showToast("Data live ESP32 diterima dari broker MQTT.", "success");
    }

    // 3. Resolusi waktu pengukuran asli (epoch / ISO NTP dari ESP32) & deteksi buffer RTC
    const hasValidNtp = (isValidNum(data.epoch) && data.epoch > 1700000000) ||
        (typeof data.ts === "string" && data.ts.length >= 19 && !data.ts.startsWith("1970-"));
    const sampleMs = resolvePacketTimestampMs(data, nowMs);
    const prevRecvMs = state[key].lastPacketRecvMs || 0;
    const isOldByClock = hasValidNtp && ((nowMs - sampleMs) > BUFFER_AGE_THRESHOLD_MS);
    const isBurstOld = hasValidNtp && prevRecvMs > 0 && (nowMs - prevRecvMs < 5000) && ((nowMs - sampleMs) > 10000);
    const isBuffered = Boolean(isOldByClock || isBurstOld);

    const pkt = {
        t_out: isValidNum(data.t_out) ? data.t_out : null,
        t_in: isValidNum(data.t_in) ? data.t_in : null,
        lux_out: isValidNum(data.lux_out) ? data.lux_out : null,
        lux_in: isValidNum(data.lux_in) ? data.lux_in : null,
        ir_out: isValidNum(data.ir_out) ? data.ir_out : null,
        ir_in: isValidNum(data.ir_in) ? data.ir_in : null,
        rssi: isValidNum(data.rssi) ? data.rssi : null,
        seq: isValidNum(data.seq) ? data.seq : null,
        epoch: isValidNum(data.epoch) ? data.epoch : 0,
        tsIso: typeof data.ts === "string" ? data.ts : "",
        tsMs: sampleMs,
        receivedMs: nowMs,
        buffered: isBuffered,
        sensor_ok: extractSensorOk(data)
    };

    // Perbarui detak penerimaan telemetri node
    state[key].lastPacketRecvMs = nowMs;
    state[key].lastUpdatedMs = nowMs;
    state[key].statusText = "online";
    state[key].online = true;
    state[key].source = "Live MQTT";

    // Cegah duplikat (mis. reconnect / retry) masuk ke riwayat
    if (isDuplicatePacket(key, pkt)) {
        updateSyncStatusEachSecond(nowMs);
        return;
    }

    if (isBuffered) {
        notifyBufferPacketReceived();
    }

    // Perbarui kartu live hanya jika paket lebih baru (atau kartu belum memiliki sampel)
    if (!isBuffered || state[key].lastSampleMs === 0 || sampleMs >= state[key].lastSampleMs) {
        state[key].t_out = pkt.t_out;
        state[key].t_in = pkt.t_in;
        state[key].lux_out = pkt.lux_out;
        state[key].lux_in = pkt.lux_in;
        state[key].ir_out = pkt.ir_out;
        state[key].ir_in = pkt.ir_in;
        state[key].rssi = pkt.rssi;
        state[key].seq = pkt.seq;
        state[key].epoch = pkt.epoch;
        state[key].tsIso = pkt.tsIso;
        state[key].buffered = pkt.buffered;
        state[key].lastSampleMs = pkt.tsMs;
        state[key].sensor_ok = Object.assign({}, pkt.sensor_ok);
    }

    // 4. Publikasikan geometri surya hanya untuk paket live segar (bukan flush buffer lama)
    if (!isBuffered && mqttClient && mqttConnected) {
        const sol = calculateSolarGeometry(new Date(sampleMs));
        mqttClient.publish(MQTT_CONFIG.topics.solar, JSON.stringify({
            timestamp: new Date(sampleMs).toISOString(),
            declination: sol.declination,
            solar_time: sol.solarTimeStr,
            hour_angle: sol.hourAngle,
            zenith: sol.zenith,
            elevation: sol.elevation,
            solar_azimuth: sol.solarAzimuthDB,
            incidence_angle: sol.incidenceAngle
        }));
    }

    renderDashboardCards();
    recordOrMergeSample(key, pkt);
}

function toggleSimulationMode() {
    simulationEnabled = !simulationEnabled;
    const btn = document.getElementById("btn-toggle-sim");
    if (btn) btn.innerText = simulationEnabled ? "Matikan Simulasi" : "Aktifkan Simulasi";

    if (!simulationEnabled) {
        clearChamberValues("kaca1", "Menunggu Data");
        clearChamberValues("kaca2", "Menunggu Data");
        renderDashboardCards();
    }

    updateMqttBadgeUI();
    showToast(simulationEnabled ? "Mode simulasi diaktifkan." : "Mode simulasi dimatikan (menunggu data MQTT).", "info");
}

let simSeq = 0;

function stepSimulationData() {
    if (!simulationEnabled) return;
    simSeq++;
    const jitter = (range) => (Math.random() - 0.5) * range;
    const nowMs = Date.now();

    const baseTOut = +(33.2 + jitter(0.4)).toFixed(2);
    const baseLuxOut = +(78500 + jitter(2400)).toFixed(2); // Rentang outdoor MTreg=32
    const baseIrOut = Math.round(18350 + jitter(700));
    const okAll = { ds_out: true, ds_in: true, bh_out: true, bh_in: true, tsl_out: true, tsl_in: true };

    state.kaca1 = Object.assign(createEmptyChamberState(), {
        t_out: baseTOut,
        t_in: +(baseTOut + 3.6 + jitter(0.4)).toFixed(2),
        lux_out: baseLuxOut,
        lux_in: +(baseLuxOut * 0.83 + jitter(600)).toFixed(2),
        ir_out: baseIrOut,
        ir_in: Math.round(baseIrOut * 0.79 + jitter(250)),
        rssi: -61,
        seq: simSeq,
        epoch: Math.floor(nowMs / 1000),
        tsIso: new Date(nowMs).toISOString(),
        buffered: false,
        lastSampleMs: nowMs,
        lastUpdatedMs: nowMs,
        lastPacketRecvMs: nowMs,
        statusText: "online",
        online: true,
        source: "Simulasi",
        sensor_ok: Object.assign({}, okAll)
    });

    state.kaca2 = Object.assign(createEmptyChamberState(), {
        t_out: baseTOut,
        t_in: +(baseTOut - 2.1 + jitter(0.35)).toFixed(2),
        lux_out: baseLuxOut,
        lux_in: +(baseLuxOut * 0.38 + jitter(400)).toFixed(2),
        ir_out: baseIrOut,
        ir_in: Math.round(baseIrOut * 0.21 + jitter(150)),
        rssi: -66,
        seq: simSeq,
        epoch: Math.floor(nowMs / 1000),
        tsIso: new Date(nowMs).toISOString(),
        buffered: false,
        lastSampleMs: nowMs,
        lastUpdatedMs: nowMs,
        lastPacketRecvMs: nowMs,
        statusText: "online",
        online: true,
        source: "Simulasi",
        sensor_ok: Object.assign({}, okAll)
    });

    renderDashboardCards();
}