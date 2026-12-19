/* ==========================================================
   MANAJEMEN TAMPILAN UI, NAVIGASI, PAIRING RIWAYAT & PENGATURAN
   ========================================================== */

let lastAlertTimeMs = 0;

function showToast(message, type = "info") {
    const container = document.getElementById("toast-container");
    if (!container) return;

    const palette = {
        info: "bg-slate-800 text-white",
        success: "bg-emerald-700 text-white",
        warning: "bg-amber-600 text-white",
        error: "bg-red-700 text-white"
    };

    const el = document.createElement("div");
    el.className = "pointer-events-auto px-3.5 py-2.5 rounded-lg shadow-lg text-xs font-medium transition-opacity duration-300 " + (palette[type] || palette.info);
    el.innerText = message;
    container.appendChild(el);

    setTimeout(() => {
        el.style.opacity = "0";
        setTimeout(() => el.remove(), 300);
    }, 3200);
}

function toggleMobileSidebar() {
    const sidebar = document.getElementById("app-sidebar");
    const backdrop = document.getElementById("sidebar-backdrop");
    if (!sidebar || !backdrop) return;
    const isClosed = sidebar.classList.contains("-translate-x-full");
    sidebar.classList.toggle("-translate-x-full", !isClosed);
    backdrop.classList.toggle("hidden", !isClosed);
}

function navigateTo(viewName) {
    activeView = viewName;
    document.querySelectorAll(".app-view").forEach((v) => v.classList.add("hidden"));
    const target = document.getElementById("view-" + viewName);
    if (target) target.classList.remove("hidden");

    document.querySelectorAll(".nav-btn").forEach((btn) => {
        const isCurrent = btn.getAttribute("data-nav") === viewName;
        btn.className = isCurrent ?
            "nav-btn w-full flex items-center justify-start gap-2.5 text-left px-3 py-2.5 rounded-lg bg-blue-50 text-blue-700 font-semibold transition" :
            "nav-btn w-full flex items-center justify-start gap-2.5 text-left px-3 py-2.5 rounded-lg text-slate-600 hover:bg-slate-200/60 transition";
    });

    const titles = {
        dashboard: ["Dashboard Monitoring Real-Time", "Komparasi Parameter Termal, Optik & Geometri Surya: Bilik Kaca 1 vs. Bilik Kaca 2"],
        history: ["Riwayat Data Pengukuran", "Log Sinkronisasi Termal, Transmitansi Suhu (τₜ), Buffer RTC & Sudut Datang Matahari (θ)"],
        analytics: ["Analisis Komparatif Performa Kaca", "Evaluasi Efektivitas Reduksi Panas Kaca Low-E vs. Kaca Konvensional"],
        alerts: ["Log Peringatan & Catatan Lapangan", "Rekaman Kondisi Cuaca dan Ambang Batas Suhu Bilik Uji"],
        settings: ["Pengaturan Sistem & Kalibrasi", "Konfigurasi Spesimen, Koordinat Lokasi, Arah Bilik & Offset DS18B20"]
    };

    const pair = titles[viewName] || titles.dashboard;
    const titleEl = document.getElementById("page-title");
    const subEl = document.getElementById("page-subtitle");
    if (titleEl) titleEl.innerText = pair[0];
    if (subEl) subEl.innerText = pair[1];

    if (viewName === "history") renderHistoryTable();
    if (viewName === "analytics") renderAnalyticsView();
    if (viewName === "alerts") renderAlertsView();
    if (viewName === "settings") populateSettingsForm();

    const sidebar = document.getElementById("app-sidebar");
    if (sidebar && !sidebar.classList.contains("-translate-x-full") && window.innerWidth < 1024) {
        toggleMobileSidebar();
    }
}

function updateCountersUI() {
    const count = historyRecords.length;
    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.innerText = v; };
    setTxt("csv-count-badge", count);
    setTxt("nav-record-badge", count);
    setTxt("hist-total-count", count);
    setTxt("marker-count-badge", eventMarkers.length);
    setTxt("nav-alert-badge", alertLogs.length);
}

function applySpecimenNamesUI() {
    const b1 = document.getElementById("disp-spec-b1");
    const b2 = document.getElementById("disp-spec-b2");
    if (b1) b1.innerText = APP_SETTINGS.specimen1;
    if (b2) b2.innerText = APP_SETTINGS.specimen2;
    updateSubBab212Panel();
}

function updateSyncStatusEachSecond(nowMs = Date.now()) {
    [
        ["kaca1", "k1"],
        ["kaca2", "k2"]
    ].forEach(([key, prefix]) => {
        const node = state[key];
        const ageEl = document.getElementById(prefix + "-sync-age");

        if (isValidNum(node.lastUpdatedMs) && node.lastUpdatedMs > 0) {
            const ageSec = Math.max(0, Math.floor((nowMs - node.lastUpdatedMs) / 1000));
            if (ageEl) ageEl.innerText = ageSec + " dtk lalu";

            if (!simulationEnabled && (nowMs - node.lastUpdatedMs) > NODE_OFFLINE_TIMEOUT_MS) {
                node.online = false;
                node.source = "Offline";
            }
        } else {
            if (ageEl) ageEl.innerText = node.statusText === "online" ? "Menunggu paket" : "Belum ada";
        }

        if (!simulationEnabled && node.statusText === "offline") {
            node.online = false;
            node.source = "Offline";
        }

        const badge = document.getElementById(prefix + "-source-badge");
        if (!badge) return;
        badge.innerText = node.source;
        if (node.source === "Live MQTT") {
            badge.className = "text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/80 font-medium";
        } else if (node.source === "Online (Menunggu)") {
            badge.className = "text-[10px] px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200/80 font-medium";
        } else if (node.source === "Offline") {
            badge.className = "text-[10px] px-1.5 py-0.5 rounded bg-red-50 text-red-700 border border-red-200/80 font-medium";
        } else if (node.source === "Simulasi") {
            badge.className = "text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200/80 font-medium";
        } else {
            badge.className = "text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 font-medium";
        }
    });
}

function updateSensorHealthLEDs() {
    const groups = [
        { id: "led-ds", name: "DS18B20", keys: ["ds_out", "ds_in"] },
        { id: "led-bh", name: "BH1750", keys: ["bh_out", "bh_in"] },
        { id: "led-tsl", name: "TSL2591", keys: ["tsl_out", "tsl_in"] }
    ];

    groups.forEach(({ id, name, keys }) => {
        const el = document.getElementById(id);
        if (!el) return;

        if (simulationEnabled) {
            el.className = "w-2 h-2 rounded-full bg-emerald-500";
            el.title = name + ": Mode simulasi";
            return;
        }

        const flags = [];
        const details = [];
        let hasSat = false;

        [
            ["kaca1", "B1"],
            ["kaca2", "B2"]
        ].forEach(([chamberKey, label]) => {
            const node = state[chamberKey];
            const sok = node.sensor_ok || {};
            const outOk = sok[keys[0]];
            const inOk = sok[keys[1]];
            if (typeof outOk === "boolean") flags.push(outOk);
            if (typeof inOk === "boolean") flags.push(inOk);

            const fmtBool = (v) => (v === true ? "OK" : v === false ? "GAGAL" : "-");
            let note = label + " (Luar: " + fmtBool(outOk) + ", Dalam: " + fmtBool(inOk);
            if (id === "led-tsl") {
                const satOut = isValidNum(node.ir_out) && node.ir_out >= TSL2591_SAT_100MS;
                const satIn = isValidNum(node.ir_in) && node.ir_in >= TSL2591_SAT_100MS;
                if (satOut || satIn) {
                    hasSat = true;
                    note += " | SAT: " + (satOut && satIn ? "Luar+Dalam" : satOut ? "Luar" : "Dalam");
                }
            }
            details.push(note + ")");
        });

        el.title = name + " — " + details.join(" | ");
        if (flags.length === 0) {
            el.className = "w-2 h-2 rounded-full bg-slate-300";
        } else if (flags.every(Boolean)) {
            el.className = hasSat ? "w-2 h-2 rounded-full bg-amber-500" : "w-2 h-2 rounded-full bg-emerald-500";
        } else if (flags.some(Boolean)) {
            el.className = "w-2 h-2 rounded-full bg-amber-500";
        } else {
            el.className = "w-2 h-2 rounded-full bg-red-500";
        }
    });
}

function updateSubBab212Panel(nowObj = new Date()) {
    const th1 = calculateThermalMetrics(state.kaca1.t_out, state.kaca1.t_in, APP_SETTINGS.offsetTOut, APP_SETTINGS.offsetTB1);
    const th2 = calculateThermalMetrics(state.kaca2.t_out, state.kaca2.t_in, APP_SETTINGS.offsetTOut, APP_SETTINGS.offsetTB2);
    const sol = calculateSolarGeometry(nowObj);

    const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.innerText = txt; };

    setTxt("k1-tau-t-val", th1.tauT !== null ? th1.tauT.toFixed(1) + "%" : "--.-%");
    setTxt("k2-tau-t-val", th2.tauT !== null ? th2.tauT.toFixed(1) + "%" : "--.-%");

    const diffTau = th1.tauT !== null && th2.tauT !== null ? +(th2.tauT - th1.tauT).toFixed(1) : null;
    setTxt("k2-tau-t-diff", diffTau !== null ? fmtSigned(diffTau, 1) + "% vs B1" : "--.-% vs B1");

    setTxt("sol-decl", sol.declination + "°");
    setTxt("sol-day-n", "n = " + sol.dayOfYear + " | E = " + sol.eotMinutes + "m");
    setTxt("sol-omega", "ω = " + sol.hourAngle + "°");
    setTxt("sol-time", "ST: " + sol.solarTimeStr + " WIB");
    setTxt("sol-elev", "αs: " + sol.elevation + "°");
    setTxt("sol-zenith", "θz: " + sol.zenith + "°");
    setTxt("sol-az-db", "γs: " + sol.solarAzimuthDB + "°");
    setTxt("sol-az-comp", "Kompas: " + sol.solarCompassAz + "°");
    setTxt("sol-incidence", sol.incidenceAngle + "°");
    setTxt("sol-chamber-ori", "Bilik: " + formatOrientationText(APP_SETTINGS.azimuthDeg));

    const bedaSuhuBilik = th1.tDalam !== null && th2.tDalam !== null ? +(th2.tDalam - th1.tDalam).toFixed(2) : null;
    setTxt("thermal-reduksi-val", bedaSuhuBilik !== null ? fmtSigned(bedaSuhuBilik, 2) + " °C" : "--.-- °C");
    setTxt("thermal-tau-comp", diffTau !== null ? "Δτₜ: " + fmtSigned(diffTau, 1) + "% (B2-B1)" : "Δτₜ: --.-% (B2-B1)");

    const badge = document.getElementById("solar-ray-badge");
    if (badge) {
        if (!sol.isDaylight) {
            badge.className = "text-[11px] px-2.5 py-0.5 rounded bg-slate-200 text-slate-700 font-medium";
            badge.innerText = "Malam Hari (αs ≤ 0°)";
        } else if (!sol.isDirectSun) {
            badge.className = "text-[11px] px-2.5 py-0.5 rounded bg-orange-100 text-orange-800 font-medium";
            badge.innerText = "Sinar di Belakang Kaca (θ ≥ 90°)";
        } else {
            badge.className = "text-[11px] px-2.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-medium";
            badge.innerText = "Penyinaran Langsung pada Kaca";
        }
    }
}

function renderChamberCard(prefix, k, th) {
    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.innerText = v; };

    setTxt(prefix + "-time", formatClockWIB(k.lastSampleMs > 0 ? k.lastSampleMs : k.lastUpdatedMs));
    setTxt(prefix + "-seq-badge", isValidNum(k.seq) ? "#" + k.seq : "#--");

    const rssiEl = document.getElementById(prefix + "-rssi-badge");
    if (rssiEl) {
        const info = formatRssiInfo(k.rssi);
        rssiEl.innerText = info.text;
        rssiEl.className = info.cls;
    }

    const bufEl = document.getElementById(prefix + "-buf-badge");
    if (bufEl) bufEl.classList.toggle("hidden", !k.buffered);

    setTxt(prefix + "-t-in-big", th.tDalam !== null ? th.tDalam.toFixed(1) + " °C" : "--.- °C");
    setTxt(prefix + "-delta-t", th.deltaT !== null ? fmtSigned(th.deltaT, 1) + " °C" : "--.- °C");
    setTxt(prefix + "-t-out", th.tLuar !== null ? th.tLuar.toFixed(1) + "°" : "--.-°");
    setTxt(prefix + "-t-in", th.tDalam !== null ? th.tDalam.toFixed(1) + "°" : "--.-°");
    setTxt(prefix + "-t-diff", th.deltaT !== null ? fmtSigned(th.deltaT, 1) + " °C" : "--.- °C");

    setTxt(prefix + "-lux-out", fmtIntLocale(k.lux_out, "-----"));
    setTxt(prefix + "-lux-in", fmtIntLocale(k.lux_in, "-----"));
    const luxTr = isValidNum(k.lux_out) && isValidNum(k.lux_in) && k.lux_out > 0 ?
        (k.lux_in / k.lux_out) * 100 :
        null;
    setTxt(prefix + "-lux-tr", luxTr !== null ? luxTr.toFixed(1) + "% tr." : "--.-% tr.");

    setTxt(prefix + "-ir-out", fmtIntLocale(k.ir_out, "-----"));
    setTxt(prefix + "-ir-in", fmtIntLocale(k.ir_in, "-----"));

    const satOut = isValidNum(k.ir_out) && k.ir_out >= TSL2591_SAT_100MS;
    const satIn = isValidNum(k.ir_in) && k.ir_in >= TSL2591_SAT_100MS;
    const satEl = document.getElementById(prefix + "-ir-sat-badge");
    if (satEl) {
        satEl.classList.toggle("hidden", !(satOut || satIn));
        if (satOut || satIn) {
            satEl.title = "Saturasi TSL2591 (≥ " + TSL2591_SAT_100MS + " counts): " + (satOut && satIn ? "Luar & Dalam" : satOut ? "Sensor Luar" : "Sensor Dalam");
        }
    }

    const irTr = isValidNum(k.ir_out) && isValidNum(k.ir_in) && k.ir_out > 0 ?
        (k.ir_in / k.ir_out) * 100 :
        null;
    const irBlock = irTr !== null ? Math.max(0, Math.min(100, Math.round(100 - irTr))) : null;
    setTxt(prefix + "-ir-tr", irTr !== null ? irTr.toFixed(1) + "% tr." : "--.-% tr.");
    setTxt(prefix + "-donut-pct", irBlock !== null ? irBlock + "%" : "--%");

    return irBlock;
}

function renderDashboardCards() {
    const nowMs = Date.now();
    const th1 = calculateThermalMetrics(state.kaca1.t_out, state.kaca1.t_in, APP_SETTINGS.offsetTOut, APP_SETTINGS.offsetTB1);
    const th2 = calculateThermalMetrics(state.kaca2.t_out, state.kaca2.t_in, APP_SETTINGS.offsetTOut, APP_SETTINGS.offsetTB2);

    const k1IrBlock = renderChamberCard("k1", state.kaca1, th1);
    const k2IrBlock = renderChamberCard("k2", state.kaca2, th2);

    updateDonutBlockIR(k1IrBlock, k2IrBlock);
    updateSyncStatusEachSecond(nowMs);
    updateSensorHealthLEDs();
    updateSubBab212Panel(new Date(nowMs));
    evaluateThermalAlarms(th1.tDalam, th2.tDalam);
}

function evaluateThermalAlarms(tB1, tB2) {
    const card = document.getElementById("dash-alert-card");
    const lvl = document.getElementById("dash-alert-level");
    const msg = document.getElementById("dash-alert-msg");
    if (!card || !lvl || !msg) return;

    const validTemps = [tB1, tB2].filter(isValidNum);
    if (validTemps.length === 0) {
        card.className = "inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-slate-100 border border-slate-200 text-left transition";
        lvl.className = "text-[11px] font-semibold uppercase tracking-wide text-slate-600";
        lvl.innerText = "MENUNGGU";
        msg.innerText = "Belum ada pembacaan suhu dalam bilik yang valid";
        return;
    }

    const maxT = Math.max(...validTemps);
    if (maxT >= APP_SETTINGS.tempCrit) {
        card.className = "inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-red-50 border border-red-200 text-left transition";
        lvl.className = "text-[11px] font-semibold uppercase tracking-wide text-red-700";
        lvl.innerText = "KRITIS";
        msg.innerText = "Suhu dalam bilik mencapai " + maxT.toFixed(1) + " °C (≥ " + APP_SETTINGS.tempCrit + " °C)";
        logSystemAlert("KRITIS", msg.innerText);
    } else if (maxT >= APP_SETTINGS.tempWarn) {
        card.className = "inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-amber-50 border border-amber-200 text-left transition";
        lvl.className = "text-[11px] font-semibold uppercase tracking-wide text-amber-700";
        lvl.innerText = "WASPADA";
        msg.innerText = "Suhu dalam bilik " + maxT.toFixed(1) + " °C melewati ambang waspada";
        logSystemAlert("WASPADA", msg.innerText);
    } else {
        card.className = "inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-emerald-50 border border-emerald-200/80 text-left transition";
        lvl.className = "text-[11px] font-semibold uppercase tracking-wide text-emerald-700";
        lvl.innerText = "NORMAL";
        msg.innerText = "Seluruh parameter termal & sensor aman";
    }
}

function logSystemAlert(level, text) {
    const nowMs = Date.now();
    if (nowMs - lastAlertTimeMs < 30000) return;
    lastAlertTimeMs = nowMs;

    alertLogs.unshift({
        time: toLocalDateISO() + " " + formatClockWIB(nowMs),
        level: level,
        text: text
    });
    if (alertLogs.length > 200) alertLogs.pop();
    updateCountersUI();
    persistAllData();
}

// Cek apakah paket dengan (seq, epoch) yang sama sudah pernah direkam (mencegah duplikat)
function isDuplicatePacket(chamberKey, pkt) {
    const slot = chamberKey === "kaca1" ? "k1" : "k2";
    if (!isValidNum(pkt.seq)) return false;

    for (let i = historyRecords.length - 1; i >= 0; i--) {
        const r = historyRecords[i];
        if (Math.abs((r.tsMs || 0) - pkt.tsMs) > 600000) break;
        const existing = r[slot];
        if (!existing || !isValidNum(existing.seq)) continue;
        if (existing.seq !== pkt.seq) continue;

        if (pkt.epoch > 0 && existing.epoch > 0) {
            if (Math.abs(existing.epoch - pkt.epoch) < 5) return true;
        } else if (isValidNum(existing.receivedMs) && Math.abs(pkt.receivedMs - existing.receivedMs) < 10000) {
            return true;
        }
    }
    return false;
}

// Masukkan paket secara kronologis dan pasangkan Bilik 1 & 2 bila berselisih <= PAIR_WINDOW_MS
function recordOrMergeSample(chamberKey, pkt) {
    const slot = chamberKey === "kaca1" ? "k1" : "k2";
    const thSlot = chamberKey === "kaca1" ? "th1" : "th2";
    const offIn = chamberKey === "kaca1" ? APP_SETTINGS.offsetTB1 : APP_SETTINGS.offsetTB2;
    const th = calculateThermalMetrics(pkt.t_out, pkt.t_in, APP_SETTINGS.offsetTOut, offIn);

    // Cari kandidat baris terdekat yang belum memiliki slot bilik ini dalam jendela 30 detik
    let bestIdx = -1;
    let bestDiff = PAIR_WINDOW_MS + 1;
    for (let i = historyRecords.length - 1; i >= 0; i--) {
        const r = historyRecords[i];
        const diff = Math.abs((r.tsMs || 0) - pkt.tsMs);
        if ((r.tsMs || 0) < pkt.tsMs - PAIR_WINDOW_MS) break;
        if (diff <= PAIR_WINDOW_MS && !r[slot] && diff < bestDiff) {
            bestDiff = diff;
            bestIdx = i;
        }
    }

    if (bestIdx >= 0) {
        const rec = historyRecords[bestIdx];
        rec[slot] = pkt;
        rec[thSlot] = th;
        rec.buffered = Boolean(rec.buffered || pkt.buffered);
    } else {
        const sampleDate = new Date(pkt.tsMs);
        const newRec = {
            tsMs: pkt.tsMs,
            dateISO: toLocalDateISO(sampleDate),
            time: formatClockWIB(pkt.tsMs),
            elapsed: formatDuration(pkt.tsMs - sessionStartMs),
            buffered: Boolean(pkt.buffered),
            solar: calculateSolarGeometry(sampleDate),
            k1: null,
            th1: null,
            k2: null,
            th2: null
        };
        newRec[slot] = pkt;
        newRec[thSlot] = th;

        // Sisipkan terurut kronologis berdasarkan tsMs
        if (historyRecords.length === 0 || pkt.tsMs >= (historyRecords[historyRecords.length - 1].tsMs || 0)) {
            historyRecords.push(newRec);
        } else {
            let insertAt = historyRecords.length;
            while (insertAt > 0 && (historyRecords[insertAt - 1].tsMs || 0) > pkt.tsMs) {
                insertAt--;
            }
            historyRecords.splice(insertAt, 0, newRec);
        }
    }

    while (historyRecords.length > MAX_STORED_RECORDS) {
        historyRecords.shift();
    }

    updateCountersUI();
    persistAllData();

    if (!chartsPaused) refreshDashboardCharts();
    if (activeView === "history") renderHistoryTable();
    if (activeView === "analytics") renderAnalyticsView();
}

function recordSimulationSample() {
    const nowObj = new Date();
    const nowMs = nowObj.getTime();
    const copyChamber = (k) => Object.assign({}, k, { sensor_ok: Object.assign({}, k.sensor_ok) });

    const newRec = {
        tsMs: nowMs,
        dateISO: toLocalDateISO(nowObj),
        time: formatClockWIB(nowMs),
        elapsed: formatDuration(nowMs - sessionStartMs),
        buffered: false,
        solar: calculateSolarGeometry(nowObj),
        k1: copyChamber(state.kaca1),
        th1: calculateThermalMetrics(state.kaca1.t_out, state.kaca1.t_in, APP_SETTINGS.offsetTOut, APP_SETTINGS.offsetTB1),
        k2: copyChamber(state.kaca2),
        th2: calculateThermalMetrics(state.kaca2.t_out, state.kaca2.t_in, APP_SETTINGS.offsetTOut, APP_SETTINGS.offsetTB2)
    };

    historyRecords.push(newRec);
    while (historyRecords.length > MAX_STORED_RECORDS) {
        historyRecords.shift();
    }

    updateCountersUI();
    persistAllData();
    if (!chartsPaused) refreshDashboardCharts();
    if (activeView === "history") renderHistoryTable();
    if (activeView === "analytics") renderAnalyticsView();
}

function renderHistoryTable() {
    const tbody = document.getElementById("history-tbody");
    if (!tbody) return;

    const searchEl = document.getElementById("history-search-input");
    const q = searchEl ? searchEl.value.trim().toLowerCase() : "";
    const filtered = q ?
        historyRecords.filter((r) => {
            const sol = r.solar || calculateSolarGeometry(new Date(r.tsMs));
            const th1 = r.th1 || (r.k1 ? calculateThermalMetrics(r.k1.t_out, r.k1.t_in) : {});
            const th2 = r.th2 || (r.k2 ? calculateThermalMetrics(r.k2.t_out, r.k2.t_in) : {});
            const hay = [
                r.dateISO, r.time,
                th1.tDalam, th2.tDalam,
                th1.tauT, th2.tauT,
                sol.incidenceAngle,
                r.buffered ? "buf buffer" : ""
            ].map((v) => (v === null || v === undefined ? "" : String(v))).join(" ").toLowerCase();
            return hay.includes(q);
        }) :
        historyRecords;

    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="12" class="py-8 text-center text-slate-400 font-sans">Tidak ada rekaman data yang sesuai.</td></tr>';
        return;
    }

    const latestSlice = filtered.slice(-100).reverse();
    tbody.innerHTML = latestSlice.map((r) => {
        const k1 = r.k1 || {};
        const k2 = r.k2 || {};
        const sol = r.solar || calculateSolarGeometry(new Date(r.tsMs));
        const th1 = r.th1 || calculateThermalMetrics(k1.t_out, k1.t_in);
        const th2 = r.th2 || calculateThermalMetrics(k2.t_out, k2.t_in);
        const tOutDisp = th1.tLuar !== null ? th1.tLuar : th2.tLuar;

        const rssi1 = isValidNum(k1.rssi) ? (k1.rssi <= -120 ? "X" : k1.rssi) : "--";
        const rssi2 = isValidNum(k2.rssi) ? (k2.rssi <= -120 ? "X" : k2.rssi) : "--";
        const isSat = (isValidNum(k1.ir_out) && k1.ir_out >= TSL2591_SAT_100MS) ||
            (isValidNum(k1.ir_in) && k1.ir_in >= TSL2591_SAT_100MS) ||
            (isValidNum(k2.ir_out) && k2.ir_out >= TSL2591_SAT_100MS) ||
            (isValidNum(k2.ir_in) && k2.ir_in >= TSL2591_SAT_100MS);

        const tags = [];
        if (r.buffered) tags.push('<span class="px-1 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[9px] font-bold">BUF</span>');
        if (isSat) tags.push('<span class="px-1 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[9px] font-bold">SAT</span>');

        return '<tr class="hover:bg-slate-50">' +
            '<td class="py-2.5 px-3 text-slate-600">' + escapeHtml(r.dateISO) + '</td>' +
            '<td class="py-2.5 px-3 font-semibold text-slate-800">' + escapeHtml(r.time) + (tags.length ? ' ' + tags.join(' ') : '') + '</td>' +
            '<td class="py-2.5 px-3 text-slate-500">' + escapeHtml(r.elapsed) + '</td>' +
            '<td class="py-2.5 px-3 font-semibold text-blue-700">' + (th1.tauT !== null ? th1.tauT.toFixed(1) + '%' : '--') + ' / ' + (th2.tauT !== null ? th2.tauT.toFixed(1) + '%' : '--') + '</td>' +
            '<td class="py-2.5 px-3 font-semibold text-amber-800">' + sol.incidenceAngle + '° <span class="text-[10px] font-normal text-slate-400">(αs ' + sol.elevation + '°)</span></td>' +
            '<td class="py-2.5 px-3 text-slate-600">' + (tOutDisp !== null ? tOutDisp.toFixed(1) + '°' : '--') + '</td>' +
            '<td class="py-2.5 px-3 font-semibold text-red-700">' + (th1.tDalam !== null ? th1.tDalam.toFixed(1) + '°' : '--') + '</td>' +
            '<td class="py-2.5 px-3 font-semibold text-blue-700">' + (th2.tDalam !== null ? th2.tDalam.toFixed(1) + '°' : '--') + '</td>' +
            '<td class="py-2.5 px-3 text-slate-600">' + fmtSigned(th1.deltaT, 1) + ' / ' + fmtSigned(th2.deltaT, 1) + '°</td>' +
            '<td class="py-2.5 px-3 text-slate-600">' + fmtIntLocale(k1.lux_in) + ' / ' + fmtIntLocale(k2.lux_in) + '</td>' +
            '<td class="py-2.5 px-3 text-slate-600">' + fmtIntLocale(k1.ir_in) + ' / ' + fmtIntLocale(k2.ir_in) + '</td>' +
            '<td class="py-2.5 px-3 text-slate-500">' + rssi1 + ' / ' + rssi2 + '</td>' +
            '</tr>';
    }).join("");
}

function renderAnalyticsView() {
    const grid = document.getElementById("analytics-summary-grid");
    const detail = document.getElementById("analytics-detail-table");
    if (!grid || !detail) return;

    if (historyRecords.length === 0) {
        grid.innerHTML = '<div class="col-span-full text-xs text-slate-400 py-6 text-center border border-slate-200 rounded-xl">Belum ada data sampel untuk dianalisis.</div>';
        detail.innerHTML = "";
        return;
    }

    const tOutAvg = avgValid(historyRecords.map(getRecordOutdoorTemp));
    const tB1Avg = avgValid(historyRecords.map((r) => (r.th1 ? r.th1.tDalam : null)));
    const tB2Avg = avgValid(historyRecords.map((r) => (r.th2 ? r.th2.tDalam : null)));
    const tauB1Avg = avgValid(historyRecords.map((r) => (r.th1 ? r.th1.tauT : null)));
    const tauB2Avg = avgValid(historyRecords.map((r) => (r.th2 ? r.th2.tauT : null)));
    const deltaTB1Avg = avgValid(historyRecords.map((r) => (r.th1 ? r.th1.deltaT : null)));
    const deltaTB2Avg = avgValid(historyRecords.map((r) => (r.th2 ? r.th2.deltaT : null)));
    const luxB1Avg = avgValid(historyRecords.map((r) => (r.k1 ? r.k1.lux_in : null)));
    const luxB2Avg = avgValid(historyRecords.map((r) => (r.k2 ? r.k2.lux_in : null)));
    const irB1Avg = avgValid(historyRecords.map((r) => (r.k1 ? r.k1.ir_in : null)));
    const irB2Avg = avgValid(historyRecords.map((r) => (r.k2 ? r.k2.ir_in : null)));

    const tempReduction = isValidNum(tB1Avg) && isValidNum(tB2Avg) ? tB1Avg - tB2Avg : null;
    const tauDiff = isValidNum(tauB1Avg) && isValidNum(tauB2Avg) ? tauB2Avg - tauB1Avg : null;
    const reduksiDisplay = tempReduction !== null ?
        (tempReduction >= 0 ? "-" : "+") + Math.abs(tempReduction).toFixed(2) + " °C" :
        "-- °C";

    grid.innerHTML = [
        '<div class="border border-slate-200 rounded-xl p-4 bg-white">',
        '  <div class="text-xs text-slate-500">Rata-Rata Suhu Bilik 1</div>',
        '  <div class="text-2xl font-bold text-red-700 font-mono mt-1">' + fmtFixed(tB1Avg, 2) + ' °C</div>',
        '  <div class="text-[11px] text-slate-400 mt-1">Transmitansi Suhu τₜ: ' + fmtFixed(tauB1Avg, 1) + '%</div>',
        '</div>',
        '<div class="border border-slate-200 rounded-xl p-4 bg-white">',
        '  <div class="text-xs text-slate-500">Rata-Rata Suhu Bilik 2</div>',
        '  <div class="text-2xl font-bold text-blue-700 font-mono mt-1">' + fmtFixed(tB2Avg, 2) + ' °C</div>',
        '  <div class="text-[11px] text-slate-400 mt-1">Transmitansi Suhu τₜ: ' + fmtFixed(tauB2Avg, 1) + '%</div>',
        '</div>',
        '<div class="border border-emerald-200 bg-emerald-50/50 rounded-xl p-4">',
        '  <div class="text-xs text-emerald-900 font-medium">Reduksi Panas Kaca Low-E</div>',
        '  <div class="text-2xl font-bold text-emerald-700 font-mono mt-1">' + reduksiDisplay + '</div>',
        '  <div class="text-[11px] text-emerald-700 mt-1">Selisih τₜ: ' + fmtSigned(tauDiff, 1) + '% (B2 − B1)</div>',
        '</div>',
        '<div class="border border-slate-200 rounded-xl p-4 bg-white">',
        '  <div class="text-xs text-slate-500">Suhu Udara Lingkungan</div>',
        '  <div class="text-2xl font-bold text-slate-800 font-mono mt-1">' + fmtFixed(tOutAvg, 2) + ' °C</div>',
        '  <div class="text-[11px] text-slate-400 mt-1">Total ' + historyRecords.length + ' titik sampel</div>',
        '</div>'
    ].join("\n");

    detail.innerHTML = [
        '<h3 class="text-xs font-bold text-slate-900 mb-3">Perbandingan Rata-Rata Seluruh Parameter (Sub-bab 2.1.2)</h3>',
        '<table class="w-full text-xs">',
        '  <thead class="border-b border-slate-200 text-slate-500">',
        '    <tr>',
        '      <th class="py-2 text-left font-medium">Parameter</th>',
        '      <th class="py-2 text-right font-medium text-red-700">Bilik 1 (' + escapeHtml(APP_SETTINGS.specimen1) + ')</th>',
        '      <th class="py-2 text-right font-medium text-blue-700">Bilik 2 (' + escapeHtml(APP_SETTINGS.specimen2) + ')</th>',
        '    </tr>',
        '  </thead>',
        '  <tbody class="divide-y divide-slate-100 font-mono">',
        '    <tr><td class="py-2 font-sans text-slate-700">Suhu Udara Dalam Rata-Rata (°C)</td><td class="py-2 text-right">' + fmtFixed(tB1Avg, 2) + ' °C</td><td class="py-2 text-right">' + fmtFixed(tB2Avg, 2) + ' °C</td></tr>',
        '    <tr><td class="py-2 font-sans text-slate-700">Selisih Suhu Dalam−Luar (ΔT)</td><td class="py-2 text-right">' + fmtSigned(deltaTB1Avg, 2) + ' °C</td><td class="py-2 text-right">' + fmtSigned(deltaTB2Avg, 2) + ' °C</td></tr>',
        '    <tr><td class="py-2 font-sans text-slate-700">Transmitansi Suhu Rata-Rata (τₜ)</td><td class="py-2 text-right">' + fmtFixed(tauB1Avg, 1) + '%</td><td class="py-2 text-right">' + fmtFixed(tauB2Avg, 1) + '%</td></tr>',
        '    <tr><td class="py-2 font-sans text-slate-700">Cahaya Tampak Dalam Rata-Rata (lx)</td><td class="py-2 text-right">' + fmtIntLocale(luxB1Avg) + ' lx</td><td class="py-2 text-right">' + fmtIntLocale(luxB2Avg) + ' lx</td></tr>',
        '    <tr><td class="py-2 font-sans text-slate-700">Radiasi Inframerah Dalam Rata-Rata (counts)</td><td class="py-2 text-right">' + fmtIntLocale(irB1Avg) + '</td><td class="py-2 text-right">' + fmtIntLocale(irB2Avg) + '</td></tr>',
        '  </tbody>',
        '</table>'
    ].join("\n");
}

function renderAlertsView() {
    const mContainer = document.getElementById("markers-list-container");
    const aContainer = document.getElementById("alerts-list-container");

    if (mContainer) {
        mContainer.innerHTML = eventMarkers.length === 0 ?
            '<div class="text-slate-400 py-4 text-center">Belum ada catatan kondisi lapangan.</div>' :
            eventMarkers.map((m, idx) =>
                '<div class="p-2.5 rounded-lg border border-slate-200 bg-slate-50/60 flex items-start justify-between gap-2">' +
                '  <div>' +
                '    <div class="font-semibold text-slate-800">' + escapeHtml(m.category) + ' <span class="font-mono text-[10px] text-slate-400 ml-1">' + escapeHtml(m.time) + '</span></div>' +
                '    <div class="text-slate-600 mt-0.5">' + escapeHtml(m.note || "-") + '</div>' +
                '  </div>' +
                '  <button onclick="deleteEventMarker(' + idx + ')" class="text-red-500 hover:underline text-[11px] shrink-0">Hapus</button>' +
                '</div>'
            ).join("");
    }

    if (aContainer) {
        aContainer.innerHTML = alertLogs.length === 0 ?
            '<div class="text-slate-400 py-4 text-center">Tidak ada log peringatan suhu.</div>' :
            alertLogs.slice(0, 30).map((a) => {
                const boxCls = a.level === "KRITIS" ? "border-red-200 bg-red-50/60" : "border-amber-200 bg-amber-50/60";
                const txtCls = a.level === "KRITIS" ? "text-red-700" : "text-amber-700";
                return '<div class="p-2.5 rounded-lg border ' + boxCls + '">' +
                    '  <div class="flex items-center justify-between">' +
                    '    <span class="font-bold ' + txtCls + '">' + escapeHtml(a.level) + '</span>' +
                    '    <span class="font-mono text-[10px] text-slate-500">' + escapeHtml(a.time) + '</span>' +
                    '  </div>' +
                    '  <div class="text-slate-700 mt-0.5">' + escapeHtml(a.text) + '</div>' +
                    '</div>';
            }).join("");
    }
}

function openMarkerModal() {
    const modal = document.getElementById("marker-modal");
    if (modal) {
        modal.classList.remove("hidden");
        modal.classList.add("flex");
    }
}

function closeMarkerModal() {
    const modal = document.getElementById("marker-modal");
    if (modal) {
        modal.classList.add("hidden");
        modal.classList.remove("flex");
    }
}

function saveEventMarker() {
    const catEl = document.getElementById("marker-category");
    const noteEl = document.getElementById("marker-note");
    const cat = catEl ? catEl.value : "Catatan Lapangan";
    const note = noteEl ? noteEl.value.trim() : "";

    eventMarkers.unshift({
        time: toLocalDateISO() + " " + formatClockWIB(Date.now()),
        category: cat,
        note: note
    });
    if (noteEl) noteEl.value = "";
    closeMarkerModal();
    updateCountersUI();
    persistAllData();
    if (activeView === "alerts") renderAlertsView();
    showToast("Catatan kondisi lapangan tersimpan.", "success");
}

function deleteEventMarker(idx) {
    eventMarkers.splice(idx, 1);
    updateCountersUI();
    persistAllData();
    renderAlertsView();
}

function setAzimuthPreset(deg) {
    const input = document.getElementById("set-azimuth-deg");
    if (input) {
        input.value = deg;
        updateOrientationPreview();
    }
}

function updateOrientationPreview() {
    const input = document.getElementById("set-azimuth-deg");
    const preview = document.getElementById("set-orientation-preview");
    if (!input || !preview) return;
    const val = parseInt(input.value, 10);
    preview.innerText = !isNaN(val) ? formatOrientationText(val) : "-";
}

function useBrowserGPS() {
    if (!navigator.geolocation) {
        showToast("Browser tidak mendukung geolokasi GPS.", "warning");
        return;
    }
    showToast("Mengambil koordinat lokasi GPS...", "info");
    navigator.geolocation.getCurrentPosition(
        (pos) => {
            document.getElementById("set-lat").value = pos.coords.latitude.toFixed(4);
            document.getElementById("set-lon").value = pos.coords.longitude.toFixed(4);
            showToast("Koordinat lokasi GPS berhasil diperoleh.", "success");
        },
        () => showToast("Izin lokasi ditolak oleh browser.", "error")
    );
}

function populateSettingsForm() {
    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    setVal("set-spec-b1", APP_SETTINGS.specimen1);
    setVal("set-spec-b2", APP_SETTINGS.specimen2);
    setVal("set-lat", APP_SETTINGS.latitude);
    setVal("set-lon", APP_SETTINGS.longitude);
    setVal("set-azimuth-deg", APP_SETTINGS.azimuthDeg);
    setVal("set-off-tout", APP_SETTINGS.offsetTOut);
    setVal("set-off-tb1", APP_SETTINGS.offsetTB1);
    setVal("set-off-tb2", APP_SETTINGS.offsetTB2);
    setVal("set-temp-warn", APP_SETTINGS.tempWarn);
    setVal("set-temp-crit", APP_SETTINGS.tempCrit);
    setVal("set-sync-sec", APP_SETTINGS.syncIntervalSec);
    setVal("set-max-points", APP_SETTINGS.maxPoints);
    updateOrientationPreview();
}

function saveAppSettings() {
    const getVal = (id) => { const el = document.getElementById(id); return el ? el.value : ""; };
    const s1 = getVal("set-spec-b1").trim();
    const s2 = getVal("set-spec-b2").trim();
    const latVal = parseFloat(getVal("set-lat"));
    const lonVal = parseFloat(getVal("set-lon"));
    const azVal = parseInt(getVal("set-azimuth-deg"), 10);
    const offOut = parseFloat(getVal("set-off-tout"));
    const offB1 = parseFloat(getVal("set-off-tb1"));
    const offB2 = parseFloat(getVal("set-off-tb2"));
    const warnVal = parseFloat(getVal("set-temp-warn"));
    const critVal = parseFloat(getVal("set-temp-crit"));
    const syncSec = parseInt(getVal("set-sync-sec"), 10);
    const maxPts = parseInt(getVal("set-max-points"), 10);

    if (!isNaN(warnVal) && !isNaN(critVal) && warnVal >= critVal) {
        showToast("Ambang waspada harus lebih kecil dari ambang kritis.", "warning");
        return;
    }

    if (s1) { APP_SETTINGS.specimen1 = s1;
        localStorage.setItem("unand_spec_b1", s1); }
    if (s2) { APP_SETTINGS.specimen2 = s2;
        localStorage.setItem("unand_spec_b2", s2); }
    if (!isNaN(latVal) && latVal >= -90 && latVal <= 90) { APP_SETTINGS.latitude = latVal;
        localStorage.setItem("unand_lat", latVal); }
    if (!isNaN(lonVal) && lonVal >= -180 && lonVal <= 180) { APP_SETTINGS.longitude = lonVal;
        localStorage.setItem("unand_lon", lonVal); }
    if (!isNaN(azVal) && azVal >= 0 && azVal <= 360) { APP_SETTINGS.azimuthDeg = azVal % 360;
        localStorage.setItem("unand_azimuth_deg", APP_SETTINGS.azimuthDeg); }
    if (!isNaN(offOut)) { APP_SETTINGS.offsetTOut = offOut;
        localStorage.setItem("unand_offset_tout", offOut); }
    if (!isNaN(offB1)) { APP_SETTINGS.offsetTB1 = offB1;
        localStorage.setItem("unand_offset_tb1", offB1); }
    if (!isNaN(offB2)) { APP_SETTINGS.offsetTB2 = offB2;
        localStorage.setItem("unand_offset_tb2", offB2); }
    if (!isNaN(warnVal)) { APP_SETTINGS.tempWarn = warnVal;
        localStorage.setItem("unand_temp_warn", warnVal); }
    if (!isNaN(critVal)) { APP_SETTINGS.tempCrit = critVal;
        localStorage.setItem("unand_temp_crit", critVal); }
    if (!isNaN(syncSec) && syncSec >= 1 && syncSec <= 600) { APP_SETTINGS.syncIntervalSec = syncSec;
        localStorage.setItem("unand_sync_sec", syncSec); }
    if (!isNaN(maxPts) && maxPts >= 10 && maxPts <= 500) { APP_SETTINGS.maxPoints = maxPts;
        localStorage.setItem("unand_max_points", maxPts); }

    applySpecimenNamesUI();
    renderDashboardCards();
    refreshDashboardCharts();
    showToast("Pengaturan geometri surya, offset, dan sistem berhasil disimpan.", "success");
}

function resetSessionClockOnly() {
    sessionStartMs = Date.now();
    try {
        localStorage.setItem(STORAGE_KEYS.sessionStart, String(sessionStartMs));
    } catch (e) {
        console.warn("Lewati simpan sessionStart:", e);
    }
    showToast("Timer durasi sesi direset ke 00:00:00.", "info");
}