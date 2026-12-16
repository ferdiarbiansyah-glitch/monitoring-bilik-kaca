// ==========================================
// KOMUNIKASI MQTT (HIVEMQ WSS), SANITASI & MODE SIMULASI
// ==========================================
function updateWifiStatusUI() {
    const isWifiConnected = navigator.onLine && mqttConnected;
    const wifiBadge = document.getElementById("wifi-badge");
    const wifiIconWrap = document.getElementById("wifi-icon-wrap");
    const wifiText = document.getElementById("wifi-text");

    if (wifiBadge && wifiIconWrap && wifiText) {
        if (isWifiConnected) {
            wifiBadge.className = "inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/80 font-medium transition-colors";
            wifiIconWrap.innerHTML = getWifiSvg(true, "w-4 h-4");
            wifiText.innerText = "Wi-Fi Terhubung";
        } else {
            wifiBadge.className = "inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200/80 font-medium transition-colors";
            wifiIconWrap.innerHTML = getWifiSvg(false, "w-4 h-4");
            wifiText.innerText = "Wi-Fi Terputus";
        }
    }
}

function updateStatusUI() {
    const badge = document.getElementById("conn-badge");
    const btn = document.getElementById("btn-demo");

    updateWifiStatusUI();

    if (isDemo) {
        badge.className = "inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200/80 font-medium";
        badge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span><span>${mqttConnected ? "MQTT Siap • Mode Simulasi" : "Mode Simulasi"}</span>`;
        btn.innerText = "Matikan Simulasi";
    } else {
        btn.innerText = "Nyalakan Simulasi";
        if (mqttConnected) {
            badge.className = "inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200/80 font-medium";
            badge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span><span>MQTT Live</span>`;
        } else {
            badge.className = "inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-rose-50 text-rose-800 border border-rose-200/80 font-medium";
            badge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-rose-500"></span><span>MQTT Terputus</span>`;
        }
    }
    updateNodeBadgesUI();
    if (activeView === "devices") updateDevicesView();
}

function sanitizeTelemetry(target, incoming) {
    if (!incoming || typeof incoming !== "object") return;
    const tempKeys = ["t_out", "t_in"];
    const optKeys = ["lux_out", "lux_in", "ir_out", "ir_in"];

    for (const key of tempKeys) {
        if (incoming[key] !== undefined && incoming[key] !== null) {
            const num = Number(incoming[key]);
            if (Number.isFinite(num) && num > -50 && num < 125) {
                target[key] = num;
            }
        }
    }
    for (const key of optKeys) {
        if (incoming[key] !== undefined && incoming[key] !== null) {
            const num = Number(incoming[key]);
            if (Number.isFinite(num) && num >= 0) {
                target[key] = num;
            }
        }
    }
}

function startLiveSyncScheduler() {
    clearInterval(liveSyncInterval);
    liveSyncInterval = setInterval(() => {
        if (!isDemo && hasPendingLiveData) {
            hasPendingLiveData = false;
            recordSynchronizedSample();
        }
    }, Math.max(1, APP_SETTINGS.syncIntervalSec) * 1000);
}

function startDemo() {
    clearInterval(demoInterval);
    const tick = () => {
        const jitter = (val, range) => +(val + (Math.random() - 0.5) * range).toFixed(2);
        state.kaca1.t_out = jitter(33.1, 0.4);
        state.kaca1.t_in = jitter(36.8, 0.5);
        state.kaca1.lux_out = Math.round(jitter(64800, 1000));
        state.kaca1.lux_in = Math.round(jitter(54500, 1200));
        state.kaca1.ir_out = Math.round(jitter(18400, 300));
        state.kaca1.ir_in = Math.round(jitter(14300, 400));

        state.kaca2.t_out = jitter(33.5, 0.4);
        state.kaca2.t_in = jitter(31.2, 0.4);
        state.kaca2.lux_out = Math.round(jitter(65300, 1000));
        state.kaca2.lux_in = Math.round(jitter(47200, 1000));
        state.kaca2.ir_out = Math.round(jitter(18750, 300));
        state.kaca2.ir_in = Math.round(jitter(3850, 200));

        nodeStats.k1.packets++;
        nodeStats.k2.packets++;
        nodeStats.k1.rssi = Math.round(-57 + (Math.random() - 0.5) * 4);
        nodeStats.k2.rssi = Math.round(-61 + (Math.random() - 0.5) * 4);

        const nowMs = Date.now();
        const nowStr = new Date(nowMs).toLocaleTimeString("id-ID", { hour12: false }) + " WIB";
        lastUpdateK1 = nowMs;
        lastUpdateK2 = nowMs;
        document.getElementById("time-k1").innerText = nowStr;
        document.getElementById("time-k2").innerText = nowStr;

        updateLiveCardsUI();
        recordSynchronizedSample();
    };
    tick();
    demoInterval = setInterval(tick, 2500);
}

function toggleDemoMode() {
    isDemo = !isDemo;
    isAutoDemo = false;
    updateStatusUI();
    if (isDemo) {
        startDemo();
        showToast("Mode simulasi diaktifkan.", "info");
    } else {
        clearInterval(demoInterval);
        nodeStats.k1.online = false;
        nodeStats.k2.online = false;
        updateNodeBadgesUI();
        showToast("Mode simulasi dimatikan. Menunggu data MQTT dari ESP32...", "info");
    }
}

function initMQTT() {
    if (typeof mqtt === "undefined") {
        console.error("Library MQTT.js gagal dimuat.");
        return;
    }

    mqttClient = mqtt.connect(MQTT_CONFIG.brokerUrl, {
        clientId: "Web-UNAND-" + Math.random().toString(16).slice(2, 8),
        clean: true,
        reconnectPeriod: 3000
    });

    mqttClient.on("connect", () => {
        mqttConnected = true;
        updateStatusUI();
        mqttClient.subscribe([
            MQTT_CONFIG.topicBilik1,
            MQTT_CONFIG.topicBilik2,
            MQTT_CONFIG.topicStatus
        ]);
    });

    mqttClient.on("message", (topic, message) => {
        if (isDemo && isAutoDemo) {
            isDemo = false;
            isAutoDemo = false;
            clearInterval(demoInterval);
            nodeStats.k1.packets = 0;
            nodeStats.k2.packets = 0;
            nodeStats.k1.rssi = null;
            nodeStats.k2.rssi = null;
            updateStatusUI();
            showToast("Data perangkat keras ESP32 diterima (Mode Live).", "success");
        } else if (isDemo && !isAutoDemo) {
            return;
        }

        try {
            const data = JSON.parse(message.toString());
            const nowMs = Date.now();
            const nowStr = new Date(nowMs).toLocaleTimeString("id-ID", { hour12: false }) + " WIB";

            if (topic === MQTT_CONFIG.topicBilik1) {
                sanitizeTelemetry(state.kaca1, data);
                lastUpdateK1 = nowMs;
                nodeStats.k1.packets++;
                nodeStats.k1.online = true;
                if (data.rssi !== undefined) nodeStats.k1.rssi = Number(data.rssi);
                document.getElementById("time-k1").innerText = nowStr;
                hasPendingLiveData = true;
                updateNodeBadgesUI();
                updateLiveCardsUI();
            } else if (topic === MQTT_CONFIG.topicBilik2) {
                sanitizeTelemetry(state.kaca2, data);
                lastUpdateK2 = nowMs;
                nodeStats.k2.packets++;
                nodeStats.k2.online = true;
                if (data.rssi !== undefined) nodeStats.k2.rssi = Number(data.rssi);
                document.getElementById("time-k2").innerText = nowStr;
                hasPendingLiveData = true;
                updateNodeBadgesUI();
                updateLiveCardsUI();
            } else if (topic === MQTT_CONFIG.topicStatus) {
                if (data.ds18b20 !== undefined) state.status.ds18b20 = data.ds18b20 ? 1 : 0;
                if (data.bh1750 !== undefined) state.status.bh1750 = data.bh1750 ? 1 : 0;
                if (data.tsl2591 !== undefined) state.status.tsl2591 = data.tsl2591 ? 1 : 0;
                updateLiveCardsUI();
            }
        } catch (err) {
            console.error("Format JSON MQTT tidak valid:", err);
        }
    });

    mqttClient.on("offline", () => {
        mqttConnected = false;
        updateStatusUI();
    });

    mqttClient.on("close", () => {
        mqttConnected = false;
        updateStatusUI();
    });

    mqttClient.on("error", (err) => {
        console.error("MQTT Error:", err);
        mqttConnected = false;
        updateStatusUI();
    });
}