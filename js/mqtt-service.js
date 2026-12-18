/* ==========================================================
   KONEKSI BROKER MQTT (HIVEMQ WSS) & SIMULATOR DATA REAL-TIME
   ========================================================== */

let mqttClient = null;
let mqttConnected = false;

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

function initMqttConnection() {
    if (typeof mqtt === "undefined") {
        console.warn("Pustaka MQTT.js belum termuat.");
        return;
    }

    const clientId = "unand_te_kaca_web_" + Math.random().toString(16).slice(2, 8);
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
            MQTT_CONFIG.topics.status
        ]);
        updateMqttBadgeUI();
    });

    mqttClient.on("message", (topic, payloadBuf) => {
        try {
            const data = JSON.parse(payloadBuf.toString());
            handleIncomingMqttPayload(topic, data);
        } catch (e) {
            console.warn("Payload MQTT bukan JSON valid:", e);
        }
    });

    mqttClient.on("close", () => {
        mqttConnected = false;
        updateMqttBadgeUI();
    });
}

function handleIncomingMqttPayload(topic, data) {
    // Jika menerima data riil dari ESP32, otomatis nonaktifkan mode simulasi
    if (simulationEnabled) {
        simulationEnabled = false;
        const btn = document.getElementById("btn-toggle-sim");
        if (btn) btn.innerText = "Aktifkan Simulasi";
        updateMqttBadgeUI();
        showToast("Data live ESP32 diterima dari broker MQTT.", "success");
    }

    const nowMs = Date.now();
    if (topic === MQTT_CONFIG.topics.bilik1) {
        if (typeof data.t_out === "number") state.kaca1.t_out = data.t_out;
        if (typeof data.t_in === "number") state.kaca1.t_in = data.t_in;
        if (typeof data.lux_out === "number") state.kaca1.lux_out = data.lux_out;
        if (typeof data.lux_in === "number") state.kaca1.lux_in = data.lux_in;
        if (typeof data.ir_out === "number") state.kaca1.ir_out = data.ir_out;
        if (typeof data.ir_in === "number") state.kaca1.ir_in = data.ir_in;
        state.kaca1.lastUpdatedMs = nowMs;
        state.kaca1.source = "Live MQTT";
    } else if (topic === MQTT_CONFIG.topics.bilik2) {
        if (typeof data.t_out === "number") state.kaca2.t_out = data.t_out;
        if (typeof data.t_in === "number") state.kaca2.t_in = data.t_in;
        if (typeof data.lux_out === "number") state.kaca2.lux_out = data.lux_out;
        if (typeof data.lux_in === "number") state.kaca2.lux_in = data.lux_in;
        if (typeof data.ir_out === "number") state.kaca2.ir_out = data.ir_out;
        if (typeof data.ir_in === "number") state.kaca2.ir_in = data.ir_in;
        state.kaca2.lastUpdatedMs = nowMs;
        state.kaca2.source = "Live MQTT";
    }

    // Publikasikan hasil perhitungan geometri surya (Sub-bab 2.1.2.c) ke topik solar untuk Subsistem 1 & 3
    if (mqttClient && mqttConnected) {
        const sol = calculateSolarGeometry(new Date(nowMs));
        mqttClient.publish(MQTT_CONFIG.topics.solar, JSON.stringify({
            timestamp: new Date(nowMs).toISOString(),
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
}

function toggleSimulationMode() {
    simulationEnabled = !simulationEnabled;
    const btn = document.getElementById("btn-toggle-sim");
    if (btn) btn.innerText = simulationEnabled ? "Matikan Simulasi" : "Aktifkan Simulasi";
    updateMqttBadgeUI();
    showToast(simulationEnabled ? "Mode simulasi diaktifkan." : "Mode simulasi dimatikan (menunggu data MQTT).", "info");
}

function stepSimulationData() {
    if (!simulationEnabled) return;
    const jitter = (range) => (Math.random() - 0.5) * range;
    const nowMs = Date.now();

    const baseTOut = +(33.2 + jitter(0.4)).toFixed(2);
    const baseLuxOut = Math.round(65000 + jitter(2400));
    const baseIrOut = Math.round(18350 + jitter(700));

    state.kaca1 = {
        t_out: baseTOut,
        t_in: +(baseTOut + 3.6 + jitter(0.4)).toFixed(2),
        lux_out: baseLuxOut,
        lux_in: Math.round(baseLuxOut * 0.83 + jitter(600)),
        ir_out: baseIrOut,
        ir_in: Math.round(baseIrOut * 0.79 + jitter(250)),
        lastUpdatedMs: nowMs,
        source: "Simulasi"
    };

    state.kaca2 = {
        t_out: baseTOut,
        t_in: +(baseTOut - 2.1 + jitter(0.35)).toFixed(2),
        lux_out: baseLuxOut,
        lux_in: Math.round(baseLuxOut * 0.38 + jitter(400)),
        ir_out: baseIrOut,
        ir_in: Math.round(baseIrOut * 0.21 + jitter(150)),
        lastUpdatedMs: nowMs,
        source: "Simulasi"
    };

    renderDashboardCards();
}