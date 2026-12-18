/* ==========================================================
   MANAJEMEN TAMPILAN UI, NAVIGASI, TABEL RIWAYAT & PENGATURAN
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
        history: ["Riwayat Data Pengukuran", "Log Sinkronisasi Termal, Transmitansi Suhu (τₜ), dan Sudut Datang Matahari (θ)"],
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

function updateSubBab212Panel(nowObj = new Date()) {
    const th1 = calculateThermalMetrics(state.kaca1.t_out, state.kaca1.t_in, APP_SETTINGS.offsetTOut, APP_SETTINGS.offsetTB1);
    const th2 = calculateThermalMetrics(state.kaca2.t_out, state.kaca2.t_in, APP_SETTINGS.offsetTOut, APP_SETTINGS.offsetTB2);
    const sol = calculateSolarGeometry(nowObj);

    const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.innerText = txt; };

    setTxt("k1-tau-t-val", th1.tauT.toFixed(1) + "%");
    setTxt("k2-tau-t-val", th2.tauT.toFixed(1) + "%");
    const diffTau = +(th2.tauT - th1.tauT).toFixed(1);
    setTxt("k2-tau-t-diff", (diffTau > 0 ? "+" : "") + diffTau + "% vs B1");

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

    const bedaSuhuBilik = +(th2.tDalam - th1.tDalam).toFixed(2);
    setTxt("thermal-reduksi-val", (bedaSuhuBilik > 0 ? "+" : "") + bedaSuhuBilik + " °C");
    setTxt("thermal-tau-comp", "Δτₜ: " + (diffTau > 0 ? "+" : "") + diffTau + "% (B2-B1)");

    const badge = document.getElementById("solar-ray-badge");
    if (badge) {
        if (!sol.isDaylight) {
            badge.className = "px-2.5 py-0.5 rounded bg-slate-200 text-slate-700 font-medium";
            badge.innerText = "Malam Hari (αs ≤ 0°)";
        } else if (!sol.isDirectSun) {
            badge.className = "px-2.5 py-0.5 rounded bg-orange-100 text-orange-800 font-medium";
            badge.innerText = "Sinar di Belakang Kaca (θ ≥ 90°)";
        } else {
            badge.className = "px-2.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-medium";
            badge.innerText = "Penyinaran Langsung pada Kaca";
        }
    }
}

function renderDashboardCards() {
    const nowMs = Date.now();
    const nowStr = new Date(nowMs).toLocaleTimeString("id-ID", { hour12: false }).replace(/:/g, ".") + " WIB";

    const th1 = calculateThermalMetrics(state.kaca1.t_out, state.kaca1.t_in, APP_SETTINGS.offsetTOut, APP_SETTINGS.offsetTB1);
    const th2 = calculateThermalMetrics(state.kaca2.t_out, state.kaca2.t_in, APP_SETTINGS.offsetTOut, APP_SETTINGS.offsetTB2);

    const k1 = state.kaca1;
    const k2 = state.kaca2;

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.innerText = v; };

    // Bilik Kaca 1
    setTxt("k1-time", nowStr);
    setTxt("k1-sync-age", Math.max(0, Math.floor((nowMs - k1.lastUpdatedMs) / 1000)) + " dtk lalu");
    setTxt("k1-source-badge", k1.source);
    setTxt("k1-t-in-big", th1.tDalam.toFixed(1) + " °C");
    setTxt("k1-delta-t", (th1.deltaT >= 0 ? "+" : "") + th1.deltaT.toFixed(1) + " °C");
    setTxt("k1-t-out", th1.tLuar.toFixed(1) + "°");
    setTxt("k1-t-in", th1.tDalam.toFixed(1) + "°");
    setTxt("k1-t-diff", (th1.deltaT >= 0 ? "+" : "") + th1.deltaT.toFixed(1) + " °C");
    setTxt("k1-lux-out", Math.round(k1.lux_out).toLocaleString("id-ID"));
    setTxt("k1-lux-in", Math.round(k1.lux_in).toLocaleString("id-ID"));
    const k1LuxTr = k1.lux_out > 0 ? ((k1.lux_in / k1.lux_out) * 100).toFixed(1) : "0.0";
    setTxt("k1-lux-tr", k1LuxTr + "% tr.");
    setTxt("k1-ir-out", Math.round(k1.ir_out).toLocaleString("id-ID"));
    setTxt("k1-ir-in", Math.round(k1.ir_in).toLocaleString("id-ID"));
    const k1IrTr = k1.ir_out > 0 ? (k1.ir_in / k1.ir_out) * 100 : 0;
    const k1IrBlock = Math.max(0, Math.min(100, Math.round(100 - k1IrTr)));
    setTxt("k1-ir-tr", k1IrTr.toFixed(1) + "% tr.");
    setTxt("k1-donut-pct", k1IrBlock + "%");

    // Bilik Kaca 2
    setTxt("k2-time", nowStr);
    setTxt("k2-sync-age", Math.max(0, Math.floor((nowMs - k2.lastUpdatedMs) / 1000)) + " dtk lalu");
    setTxt("k2-source-badge", k2.source);
    setTxt("k2-t-in-big", th2.tDalam.toFixed(1) + " °C");
    setTxt("k2-delta-t", (th2.deltaT >= 0 ? "+" : "") + th2.deltaT.toFixed(1) + " °C");
    setTxt("k2-t-out", th2.tLuar.toFixed(1) + "°");
    setTxt("k2-t-in", th2.tDalam.toFixed(1) + "°");
    setTxt("k2-t-diff", (th2.deltaT >= 0 ? "+" : "") + th2.deltaT.toFixed(1) + " °C");
    setTxt("k2-lux-out", Math.round(k2.lux_out).toLocaleString("id-ID"));
    setTxt("k2-lux-in", Math.round(k2.lux_in).toLocaleString("id-ID"));
    const k2LuxTr = k2.lux_out > 0 ? ((k2.lux_in / k2.lux_out) * 100).toFixed(1) : "0.0";
    setTxt("k2-lux-tr", k2LuxTr + "% tr.");
    setTxt("k2-ir-out", Math.round(k2.ir_out).toLocaleString("id-ID"));
    setTxt("k2-ir-in", Math.round(k2.ir_in).toLocaleString("id-ID"));
    const k2IrTr = k2.ir_out > 0 ? (k2.ir_in / k2.ir_out) * 100 : 0;
    const k2IrBlock = Math.max(0, Math.min(100, Math.round(100 - k2IrTr)));
    setTxt("k2-ir-tr", k2IrTr.toFixed(1) + "% tr.");
    setTxt("k2-donut-pct", k2IrBlock + "%");

    updateDonutBlockIR(k1IrBlock, k2IrBlock);
    updateSubBab212Panel(new Date(nowMs));
    evaluateThermalAlarms(th1.tDalam, th2.tDalam);
}

function evaluateThermalAlarms(tB1, tB2) {
    const maxT = Math.max(tB1, tB2);
    const card = document.getElementById("dash-alert-card");
    const lvl = document.getElementById("dash-alert-level");
    const msg = document.getElementById("dash-alert-msg");
    if (!card || !lvl || !msg) return;

    if (maxT >= APP_SETTINGS.tempCrit) {
        card.className = "inline-flex items-center gap-2 px-3 py-1 rounded-md bg-red-50 border border-red-200 text-left transition";
        lvl.className = "text-[11px] font-semibold uppercase tracking-wide text-red-700";
        lvl.innerText = "KRITIS";
        msg.innerText = "Suhu dalam bilik mencapai " + maxT.toFixed(1) + " °C (≥ " + APP_SETTINGS.tempCrit + " °C)";
        logSystemAlert("KRITIS", msg.innerText);
    } else if (maxT >= APP_SETTINGS.tempWarn) {
        card.className = "inline-flex items-center gap-2 px-3 py-1 rounded-md bg-amber-50 border border-amber-200 text-left transition";
        lvl.className = "text-[11px] font-semibold uppercase tracking-wide text-amber-700";
        lvl.innerText = "WASPADA";
        msg.innerText = "Suhu dalam bilik " + maxT.toFixed(1) + " °C melewati ambang waspada";
        logSystemAlert("WASPADA", msg.innerText);
    } else {
        card.className = "inline-flex items-center gap-2 px-3 py-1 rounded-md bg-emerald-50 border border-emerald-200/80 text-left transition";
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
        time: toLocalDateISO() + " " + new Date(nowMs).toLocaleTimeString("id-ID", { hour12: false }),
        level: level,
        text: text
    });
    if (alertLogs.length > 200) alertLogs.pop();
    updateCountersUI();
    persistAllData();
}

function recordSynchronizedSample() {
    const nowObj = new Date();
    const dateISO = toLocalDateISO(nowObj);
    const now = nowObj.toLocaleTimeString("id-ID", { hour12: false });
    const elapsedStr = formatDuration(nowObj.getTime() - sessionStartMs);

    const th1 = calculateThermalMetrics(state.kaca1.t_out, state.kaca1.t_in, APP_SETTINGS.offsetTOut, APP_SETTINGS.offsetTB1);
    const th2 = calculateThermalMetrics(state.kaca2.t_out, state.kaca2.t_in, APP_SETTINGS.offsetTOut, APP_SETTINGS.offsetTB2);
    const solar = calculateSolarGeometry(nowObj);
    const k1 = state.kaca1;
    const k2 = state.kaca2;

    csvLogs.push([
        dateISO, now, elapsedStr,
        solar.declination, solar.hourAngle, solar.zenith, solar.elevation, solar.solarAzimuthDB, solar.incidenceAngle,
        th1.tLuar, th1.tDalam, th1.deltaT, th1.tauT, k1.lux_out, k1.lux_in, k1.ir_out, k1.ir_in,
        th2.tLuar, th2.tDalam, th2.deltaT, th2.tauT, k2.lux_out, k2.lux_in, k2.ir_out, k2.ir_in
    ]);

    historyRecords.push({
        tsMs: nowObj.getTime(),
        dateISO: dateISO,
        time: now,
        elapsed: elapsedStr,
        solar: solar,
        th1: th1,
        th2: th2,
        k1: Object.assign({}, k1),
        k2: Object.assign({}, k2)
    });

    if (csvLogs.length > MAX_STORED_RECORDS) csvLogs.shift();
    if (historyRecords.length > MAX_STORED_RECORDS) historyRecords.shift();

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
            const th1 = r.th1 || calculateThermalMetrics(r.k1.t_out, r.k1.t_in);
            const th2 = r.th2 || calculateThermalMetrics(r.k2.t_out, r.k2.t_in);
            const hay = (r.dateISO + " " + r.time + " " + th1.tDalam + " " + th2.tDalam + " " + th1.tauT + " " + th2.tauT + " " + sol.incidenceAngle).toLowerCase();
            return hay.includes(q);
        }) :
        historyRecords;

    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="11" class="py-8 text-center text-slate-400 font-sans">Tidak ada rekaman data yang sesuai.</td></tr>';
        return;
    }

    const latestSlice = filtered.slice(-100).reverse();
    tbody.innerHTML = latestSlice.map((r) => {
        const sol = r.solar || calculateSolarGeometry(new Date(r.tsMs));
        const th1 = r.th1 || calculateThermalMetrics(r.k1.t_out, r.k1.t_in);
        const th2 = r.th2 || calculateThermalMetrics(r.k2.t_out, r.k2.t_in);

        return '<tr class="hover:bg-slate-50">' +
            '<td class="py-2.5 px-3 text-slate-600">' + r.dateISO + '</td>' +
            '<td class="py-2.5 px-3 font-semibold text-slate-800">' + r.time + '</td>' +
            '<td class="py-2.5 px-3 text-slate-500">' + r.elapsed + '</td>' +
            '<td class="py-2.5 px-3 font-semibold text-blue-700">' + th1.tauT.toFixed(1) + '% / ' + th2.tauT.toFixed(1) + '%</td>' +
            '<td class="py-2.5 px-3 font-semibold text-amber-800">' + sol.incidenceAngle + '° <span class="text-[10px] font-normal text-slate-400">(αs ' + sol.elevation + '°)</span></td>' +
            '<td class="py-2.5 px-3 text-slate-600">' + th1.tLuar.toFixed(1) + '°</td>' +
            '<td class="py-2.5 px-3 font-semibold text-red-700">' + th1.tDalam.toFixed(1) + '°</td>' +
            '<td class="py-2.5 px-3 font-semibold text-blue-700">' + th2.tDalam.toFixed(1) + '°</td>' +
            '<td class="py-2.5 px-3 text-slate-600">' + (th1.deltaT >= 0 ? "+" : "") + th1.deltaT.toFixed(1) + ' / ' + (th2.deltaT >= 0 ? "+" : "") + th2.deltaT.toFixed(1) + '°</td>' +
            '<td class="py-2.5 px-3 text-slate-600">' + Math.round(r.k1.lux_in) + ' / ' + Math.round(r.k2.lux_in) + '</td>' +
            '<td class="py-2.5 px-3 text-slate-600">' + Math.round(r.k1.ir_in) + ' / ' + Math.round(r.k2.ir_in) + '</td>' +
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

    const avg = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
    const tOutAvg = avg(historyRecords.map((r) => (r.th1 ? r.th1.tLuar : r.k1.t_out)));
    const tB1Avg = avg(historyRecords.map((r) => (r.th1 ? r.th1.tDalam : r.k1.t_in)));
    const tB2Avg = avg(historyRecords.map((r) => (r.th2 ? r.th2.tDalam : r.k2.t_in)));
    const tauB1Avg = avg(historyRecords.map((r) => (r.th1 ? r.th1.tauT : 100)));
    const tauB2Avg = avg(historyRecords.map((r) => (r.th2 ? r.th2.tauT : 100)));
    const tempReduction = tB1Avg - tB2Avg;

    grid.innerHTML = [
        '<div class="border border-slate-200 rounded-xl p-4">',
        '  <div class="text-xs text-slate-500">Rata-Rata Suhu Bilik 1</div>',
        '  <div class="text-2xl font-bold text-red-700 font-mono mt-1">' + tB1Avg.toFixed(2) + ' °C</div>',
        '  <div class="text-[11px] text-slate-400 mt-1">Transmitansi Suhu τₜ: ' + tauB1Avg.toFixed(1) + '%</div>',
        '</div>',
        '<div class="border border-slate-200 rounded-xl p-4">',
        '  <div class="text-xs text-slate-500">Rata-Rata Suhu Bilik 2</div>',
        '  <div class="text-2xl font-bold text-blue-700 font-mono mt-1">' + tB2Avg.toFixed(2) + ' °C</div>',
        '  <div class="text-[11px] text-slate-400 mt-1">Transmitansi Suhu τₜ: ' + tauB2Avg.toFixed(1) + '%</div>',
        '</div>',
        '<div class="border border-emerald-200 bg-emerald-50/50 rounded-xl p-4">',
        '  <div class="text-xs text-emerald-900 font-medium">Reduksi Panas Kaca Low-E</div>',
        '  <div class="text-2xl font-bold text-emerald-700 font-mono mt-1">' + (tempReduction >= 0 ? "-" : "+") + Math.abs(tempReduction).toFixed(2) + ' °C</div>',
        '  <div class="text-[11px] text-emerald-700 mt-1">Selisih τₜ: ' + (tauB2Avg - tauB1Avg).toFixed(1) + '% lebih rendah</div>',
        '</div>',
        '<div class="border border-slate-200 rounded-xl p-4">',
        '  <div class="text-xs text-slate-500">Suhu Udara Lingkungan</div>',
        '  <div class="text-2xl font-bold text-slate-800 font-mono mt-1">' + tOutAvg.toFixed(2) + ' °C</div>',
        '  <div class="text-[11px] text-slate-400 mt-1">Total ' + historyRecords.length + ' titik sampel</div>',
        '</div>'
    ].join("\n");

    detail.innerHTML = [
        '<h3 class="text-xs font-bold text-slate-900 mb-3">Perbandingan Rata-Rata Seluruh Parameter (Sub-bab 2.1.2)</h3>',
        '<table class="w-full text-xs">',
        '  <thead class="border-b border-slate-200 text-slate-500">',
        '    <tr>',
        '      <th class="py-2 text-left font-medium">Parameter</th>',
        '      <th class="py-2 text-right font-medium text-red-700">Bilik 1 (' + APP_SETTINGS.specimen1 + ')</th>',
        '      <th class="py-2 text-right font-medium text-blue-700">Bilik 2 (' + APP_SETTINGS.specimen2 + ')</th>',
        '    </tr>',
        '  </thead>',
        '  <tbody class="divide-y divide-slate-100 font-mono">',
        '    <tr><td class="py-2 font-sans text-slate-700">Suhu Udara Dalam Rata-Rata (°C)</td><td class="py-2 text-right">' + tB1Avg.toFixed(2) + ' °C</td><td class="py-2 text-right">' + tB2Avg.toFixed(2) + ' °C</td></tr>',
        '    <tr><td class="py-2 font-sans text-slate-700">Selisih Suhu Dalam-Luar (ΔT)</td><td class="py-2 text-right">' + (tB1Avg - tOutAvg >= 0 ? "+" : "") + (tB1Avg - tOutAvg).toFixed(2) + ' °C</td><td class="py-2 text-right">' + (tB2Avg - tOutAvg >= 0 ? "+" : "") + (tB2Avg - tOutAvg).toFixed(2) + ' °C</td></tr>',
        '    <tr><td class="py-2 font-sans text-slate-700">Transmitansi Suhu Rata-Rata (τₜ)</td><td class="py-2 text-right">' + tauB1Avg.toFixed(1) + '%</td><td class="py-2 text-right">' + tauB2Avg.toFixed(1) + '%</td></tr>',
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
                '    <div class="font-semibold text-slate-800">' + m.category + ' <span class="font-mono text-[10px] text-slate-400 ml-1">' + m.time + '</span></div>' +
                '    <div class="text-slate-600 mt-0.5">' + (m.note || "-") + '</div>' +
                '  </div>' +
                '  <button onclick="deleteEventMarker(' + idx + ')" class="text-red-500 hover:underline text-[11px]">Hapus</button>' +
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
                    '    <span class="font-bold ' + txtCls + '">' + a.level + '</span>' +
                    '    <span class="font-mono text-[10px] text-slate-500">' + a.time + '</span>' +
                    '  </div>' +
                    '  <div class="text-slate-700 mt-0.5">' + a.text + '</div>' +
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
        time: toLocalDateISO() + " " + new Date().toLocaleTimeString("id-ID", { hour12: false }),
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

    if (s1) {
        APP_SETTINGS.specimen1 = s1;
        localStorage.setItem("unand_spec_b1", s1);
    }
    if (s2) {
        APP_SETTINGS.specimen2 = s2;
        localStorage.setItem("unand_spec_b2", s2);
    }
    if (!isNaN(latVal) && latVal >= -90 && latVal <= 90) {
        APP_SETTINGS.latitude = latVal;
        localStorage.setItem("unand_lat", latVal);
    }
    if (!isNaN(lonVal) && lonVal >= -180 && lonVal <= 180) {
        APP_SETTINGS.longitude = lonVal;
        localStorage.setItem("unand_lon", lonVal);
    }
    if (!isNaN(azVal) && azVal >= 0 && azVal <= 360) {
        APP_SETTINGS.azimuthDeg = azVal % 360;
        localStorage.setItem("unand_azimuth_deg", APP_SETTINGS.azimuthDeg);
    }
    if (!isNaN(offOut)) {
        APP_SETTINGS.offsetTOut = offOut;
        localStorage.setItem("unand_offset_tout", offOut);
    }
    if (!isNaN(offB1)) {
        APP_SETTINGS.offsetTB1 = offB1;
        localStorage.setItem("unand_offset_tb1", offB1);
    }
    if (!isNaN(offB2)) {
        APP_SETTINGS.offsetTB2 = offB2;
        localStorage.setItem("unand_offset_tb2", offB2);
    }
    if (!isNaN(warnVal)) {
        APP_SETTINGS.tempWarn = warnVal;
        localStorage.setItem("unand_temp_warn", warnVal);
    }
    if (!isNaN(critVal)) {
        APP_SETTINGS.tempCrit = critVal;
        localStorage.setItem("unand_temp_crit", critVal);
    }
    if (!isNaN(syncSec) && syncSec >= 1) {
        APP_SETTINGS.syncIntervalSec = syncSec;
        localStorage.setItem("unand_sync_sec", syncSec);
    }
    if (!isNaN(maxPts) && maxPts >= 10) {
        APP_SETTINGS.maxPoints = maxPts;
        localStorage.setItem("unand_max_points", maxPts);
    }

    applySpecimenNamesUI();
    renderDashboardCards();
    refreshDashboardCharts();
    showToast("Pengaturan geometri surya, offset, dan sistem berhasil disimpan.", "success");
}

function resetSessionClockOnly() {
    sessionStartMs = Date.now();
    localStorage.setItem(STORAGE_KEYS.sessionStart, String(sessionStartMs));
    showToast("Timer durasi sesi direset ke 00:00:00.", "info");
}