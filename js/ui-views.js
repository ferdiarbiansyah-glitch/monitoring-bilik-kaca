// ==========================================
// NAVIGASI 7 HALAMAN, PEMBARUAN KARTU, TABEL, ANALITIK & MODAL
// ==========================================
function showToast(message, type = "info") {
    const container = document.getElementById("toast-container");
    const borderColors = {
        success: "border-emerald-500",
        warning: "border-amber-500",
        error: "border-rose-500",
        info: "border-blue-500"
    };
    const el = document.createElement("div");
    el.className = `pointer-events-auto px-4 py-2.5 rounded-md bg-slate-900 text-white border-l-4 ${borderColors[type] || borderColors.info} shadow-lg text-xs font-medium transition-opacity duration-300`;
    el.innerText = message;
    container.appendChild(el);
    setTimeout(() => {
        el.style.opacity = "0";
        setTimeout(() => el.remove(), 300);
    }, 3200);
}

const VIEW_META = {
    dashboard: {
        title: "Dashboard Monitoring Real-Time",
        subtitle: "Komparasi Parameter Termal & Optik: Bilik Kaca 1 vs. Bilik Kaca 2"
    },
    history: {
        title: "Riwayat Data & Catatan Lapangan",
        subtitle: "Log Telemetri Tersimpan, Penanda Kondisi Cuaca & Ekspor CSV"
    },
    analytics: {
        title: "Analisis Statistik & Komparasi Periode",
        subtitle: "Evaluasi Nilai Min, Rata-Rata, Maksimum & Akumulasi Termal"
    },
    alerts: {
        title: "Alarm, Watchdog & Notifikasi Sistem",
        subtitle: "Pemantauan Ambang Batas Suhu, Status Node ESP32 & Kesehatan Sensor"
    },
    devices: {
        title: "Manajemen Perangkat & Kualitas Sinyal",
        subtitle: "Status Koneksi Node ESP32, RSSI Wi-Fi, Multiplexer TCA9548A & Topik MQTT"
    },
    settings: {
        title: "Pengaturan Sistem & Spesimen Uji",
        subtitle: "Konfigurasi Nama Kaca, Ambang Alarm, Interval Log & Broker MQTT"
    },
    about: {
        title: "Informasi Sistem",
        subtitle: "Spesifikasi Arsitektur, Teknologi & Pengembang"
    }
};

function navigateTo(viewId) {
    activeView = viewId;

    document.querySelectorAll(".app-view").forEach(el => el.classList.add("hidden"));
    const target = document.getElementById("view-" + viewId);
    if (target) target.classList.remove("hidden");

    document.querySelectorAll(".nav-item").forEach(btn => {
        btn.removeAttribute("aria-current");
        btn.className = "nav-item w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-[13px] font-normal text-slate-600 hover:bg-slate-200/45 hover:text-slate-900 text-left transition";
        const svg = btn.querySelector("svg");
        if (svg) svg.classList.replace("text-slate-700", "text-slate-400");
    });

    const activeBtn = document.getElementById("nav-" + viewId);
    if (activeBtn) {
        activeBtn.setAttribute("aria-current", "page");
        activeBtn.className = "nav-item w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-[13px] font-medium bg-slate-200/80 text-slate-900 text-left transition";
        const svg = activeBtn.querySelector("svg");
        if (svg) svg.classList.replace("text-slate-400", "text-slate-700");
    }

    if (VIEW_META[viewId]) {
        document.getElementById("page-title").innerText = VIEW_META[viewId].title;
        document.getElementById("page-subtitle").innerText = VIEW_META[viewId].subtitle;
    }

    if (viewId === "dashboard") {
        [chartDonut1, chartDonut2, chartTemp, chartLux, chartIR].forEach(c => c && c.resize());
    } else if (viewId === "history") {
        renderMarkersTable();
        renderHistoryTable();
    } else if (viewId === "analytics") {
        if (chartAnalytics) chartAnalytics.resize();
        renderAnalyticsView();
    } else if (viewId === "alerts") {
        renderAlertsTable();
    } else if (viewId === "devices") {
        updateDevicesView();
    }

    const sidebar = document.getElementById("app-sidebar");
    const backdrop = document.getElementById("sidebar-backdrop");
    if (!sidebar.classList.contains("-translate-x-full") && window.innerWidth < 1024) {
        sidebar.classList.add("-translate-x-full");
        backdrop.classList.add("hidden");
    }
}

function toggleMobileSidebar() {
    document.getElementById("app-sidebar").classList.toggle("-translate-x-full");
    document.getElementById("sidebar-backdrop").classList.toggle("hidden");
}

function applySpecimenNamesUI() {
    document.getElementById("card-spec-k1").innerText = APP_SETTINGS.specimen1;
    document.getElementById("card-spec-k2").innerText = APP_SETTINGS.specimen2;
    document.getElementById("hero-lbl-b1").innerText = `dalam B1 (${APP_SETTINGS.specimen1})`;
    document.getElementById("hero-lbl-b2").innerText = `dalam B2 (${APP_SETTINGS.specimen2})`;
    document.getElementById("leg-t-b1").innerText = `Dalam B1 (${APP_SETTINGS.specimen1})`;
    document.getElementById("leg-t-b2").innerText = `Dalam B2 (${APP_SETTINGS.specimen2})`;

    if (chartTemp) {
        chartTemp.data.datasets[0].label = `Dalam B1 (${APP_SETTINGS.specimen1})`;
        chartTemp.data.datasets[1].label = `Dalam B2 (${APP_SETTINGS.specimen2})`;
        chartTemp.update("none");
    }
    if (chartLux) {
        chartLux.data.datasets[0].label = `Dalam B1 (${APP_SETTINGS.specimen1})`;
        chartLux.data.datasets[1].label = `Dalam B2 (${APP_SETTINGS.specimen2})`;
        chartLux.update("none");
    }
    if (chartIR) {
        chartIR.data.datasets[0].label = `Dalam B1 (${APP_SETTINGS.specimen1})`;
        chartIR.data.datasets[1].label = `Dalam B2 (${APP_SETTINGS.specimen2})`;
        chartIR.update("none");
    }
}

// ==========================================
// MODAL PENANDA KONDISI LAPANGAN & MODAL CETAK
// ==========================================
function openMarkerModal() {
    const modal = document.getElementById("marker-modal");
    modal.classList.remove("hidden");
    modal.classList.add("flex");
    document.getElementById("marker-note-input").value = "";
    document.getElementById("marker-note-input").focus();
}

function closeMarkerModal() {
    const modal = document.getElementById("marker-modal");
    modal.classList.add("hidden");
    modal.classList.remove("flex");
}

function setMarkerPreset(text) {
    document.getElementById("marker-note-input").value = text;
}

function openPrintModal() {
    const modal = document.getElementById("print-modal");
    modal.classList.remove("hidden");
    modal.classList.add("flex");
    setPrintDatePreset("all");
}

function closePrintModal() {
    const modal = document.getElementById("print-modal");
    modal.classList.add("hidden");
    modal.classList.remove("flex");
}

function setPrintDatePreset(mode) {
    const todayISO = toLocalDateISO(new Date());
    const startInput = document.getElementById("print-date-start");
    const endInput = document.getElementById("print-date-end");
    const timeStart = document.getElementById("print-time-start");
    const timeEnd = document.getElementById("print-time-end");

    if (mode === "today" || historyRecords.length === 0) {
        startInput.value = todayISO;
        endInput.value = todayISO;
    } else {
        startInput.value = historyRecords[0].dateISO;
        endInput.value = historyRecords[historyRecords.length - 1].dateISO;
    }
    timeStart.value = "00:00";
    timeEnd.value = "23:59";
    updatePrintSamplePreview();
}

function getFilteredPrintRecords() {
    const startDate = document.getElementById("print-date-start").value;
    const endDate = document.getElementById("print-date-end").value;
    const startTime = document.getElementById("print-time-start").value || "00:00";
    const endTime = document.getElementById("print-time-end").value || "23:59";

    if (!startDate || !endDate) {
        return { error: "Silakan pilih tanggal mulai dan tanggal selesai.", records: [], markers: [] };
    }
    if (startDate > endDate) {
        return { error: "Tanggal mulai tidak boleh melebihi tanggal selesai.", records: [], markers: [] };
    }

    const [sy, sm, sd] = startDate.split("-").map(Number);
    const [sh, smin] = startTime.split(":").map(Number);
    const startMs = new Date(sy, sm - 1, sd, sh || 0, smin || 0, 0, 0).getTime();

    const [ey, em, ed] = endDate.split("-").map(Number);
    const [eh, emin] = endTime.split(":").map(Number);
    const endMs = new Date(ey, em - 1, ed, eh || 23, emin || 59, 59, 999).getTime();

    const records = historyRecords.filter(r => r.tsMs >= startMs && r.tsMs <= endMs);
    const markers = eventMarkers.filter(m => m.tsMs >= startMs && m.tsMs <= endMs);
    return { error: null, records, markers, startDate, endDate, startTime, endTime };
}

function updatePrintSamplePreview() {
    const { error, records } = getFilteredPrintRecords();
    const infoBox = document.getElementById("print-sample-info");
    const countEl = document.getElementById("print-sample-count");

    if (error) {
        infoBox.className = "px-3.5 py-2.5 rounded-md bg-rose-50 border border-rose-200 text-rose-800 flex items-center justify-between";
        countEl.innerText = error;
        return;
    }
    if (records.length === 0) {
        infoBox.className = "px-3.5 py-2.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 flex items-center justify-between";
        countEl.innerText = "0 sampel (kosong)";
    } else {
        infoBox.className = "px-3.5 py-2.5 rounded-md bg-blue-50/70 border border-blue-200/80 text-blue-900 flex items-center justify-between";
        countEl.innerText = `${records.length} sampel`;
    }
}

// ==========================================
// EVALUASI ALARM & PEMBARUAN KARTU REAL-TIME
// ==========================================
function recordSystemAlert(timeStr, level, source, message) {
    alertLogs.unshift({ time: timeStr, level, source, message });
    if (alertLogs.length > 100) alertLogs.pop();
    persistAllData();
    updateCountersUI();
    if (activeView === "alerts") renderAlertsTable();
}

function evaluateSystemAlerts(nowStr) {
    const { kaca1: k1, kaca2: k2, status: st } = state;

    let level = "NORMAL";
    let source = "Sistem";
    let message = "Seluruh parameter termal & sensor aman";

    if (!st.ds18b20 || !st.bh1750 || !st.tsl2591) {
        level = "CRITICAL";
        source = "Bus Sensor";
        const failed = [];
        if (!st.ds18b20) failed.push("DS18B20");
        if (!st.bh1750) failed.push("BH1750");
        if (!st.tsl2591) failed.push("TSL2591");
        message = `Sensor tidak merespons: ${failed.join(", ")}`;
    } else if (!isDemo && (!nodeStats.k1.online || !nodeStats.k2.online)) {
        level = "CRITICAL";
        source = !nodeStats.k1.online && !nodeStats.k2.online ? "ESP32 #1 & #2" : (!nodeStats.k1.online ? "Node ESP32 #1" : "Node ESP32 #2");
        message = `${source} offline (timeout > 25 detik)`;
    } else if (k1.t_in >= APP_SETTINGS.tempCrit || k2.t_in >= APP_SETTINGS.tempCrit) {
        level = "CRITICAL";
        source = k1.t_in >= k2.t_in ? "Bilik Kaca 1" : "Bilik Kaca 2";
        const maxT = Math.max(k1.t_in, k2.t_in).toFixed(1);
        message = `Suhu dalam ${maxT} °C (> batas kritis ${APP_SETTINGS.tempCrit} °C)`;
    } else if (k1.t_in >= APP_SETTINGS.tempWarn || k2.t_in >= APP_SETTINGS.tempWarn) {
        level = "WARNING";
        source = k1.t_in >= k2.t_in ? "Bilik Kaca 1" : "Bilik Kaca 2";
        const maxT = Math.max(k1.t_in, k2.t_in).toFixed(1);
        message = `Suhu dalam ${maxT} °C (> batas warning ${APP_SETTINGS.tempWarn} °C)`;
    }

    const stateKey = `${level}|${source}`;
    if (level !== "NORMAL" && stateKey !== lastAlertStateKey) {
        recordSystemAlert(nowStr, level, source, message);
    }
    lastAlertStateKey = stateKey;

    const dashCard = document.getElementById("dash-alert-card");
    const dashLvl = document.getElementById("dash-alert-level");
    const dashMsg = document.getElementById("dash-alert-msg");
    const sideBadge = document.getElementById("sidebar-alert-count");

    if (level === "CRITICAL") {
        dashCard.className = "inline-flex items-center gap-2 px-3 py-1 rounded-md bg-rose-50 border border-rose-200 text-left transition hover:brightness-95";
        dashLvl.className = "text-[11px] font-semibold uppercase tracking-wide text-rose-700";
        dashLvl.innerText = "CRITICAL";
        sideBadge.className = "px-1.5 py-0.5 text-[10px] font-mono font-medium rounded-full bg-rose-100 text-rose-700 tabular-nums";
    } else if (level === "WARNING") {
        dashCard.className = "inline-flex items-center gap-2 px-3 py-1 rounded-md bg-amber-50 border border-amber-200 text-left transition hover:brightness-95";
        dashLvl.className = "text-[11px] font-semibold uppercase tracking-wide text-amber-800";
        dashLvl.innerText = "WARNING";
        sideBadge.className = "px-1.5 py-0.5 text-[10px] font-mono font-medium rounded-full bg-amber-100 text-amber-800 tabular-nums";
    } else {
        dashCard.className = "inline-flex items-center gap-2 px-3 py-1 rounded-md bg-emerald-50 border border-emerald-200/80 text-left transition hover:brightness-95";
        dashLvl.className = "text-[11px] font-semibold uppercase tracking-wide text-emerald-700";
        dashLvl.innerText = "NORMAL";
        sideBadge.className = alertLogs.length > 0 ?
            "px-1.5 py-0.5 text-[10px] font-mono font-medium rounded-full bg-amber-100 text-amber-800 tabular-nums" :
            "px-1.5 py-0.5 text-[10px] font-mono font-medium rounded-full bg-slate-200/80 text-slate-600 tabular-nums";
    }
    dashMsg.innerText = message;

    const alertBox = document.getElementById("alert-summary-box");
    const alertBadge = document.getElementById("alert-current-badge");
    const alertDesc = document.getElementById("alert-current-desc");

    if (level === "CRITICAL") {
        alertBox.className = "p-4 bg-rose-50/50";
        alertBadge.className = "text-xl font-semibold text-rose-700 mt-1";
    } else if (level === "WARNING") {
        alertBox.className = "p-4 bg-amber-50/50";
        alertBadge.className = "text-xl font-semibold text-amber-700 mt-1";
    } else {
        alertBox.className = "p-4";
        alertBadge.className = "text-xl font-semibold text-emerald-700 mt-1";
    }
    alertBadge.innerText = level;
    alertDesc.innerText = message;
}

function updateLiveCardsUI() {
    const now = new Date().toLocaleTimeString("id-ID", { hour12: false });
    const { kaca1: k1, kaca2: k2, status: st } = state;

    const k1LuxPct = calcRatio(k1.lux_in, k1.lux_out);
    const k1IrPct = calcRatio(k1.ir_in, k1.ir_out);
    const k2LuxPct = calcRatio(k2.lux_in, k2.lux_out);
    const k2IrPct = calcRatio(k2.ir_in, k2.ir_out);

    const irRejectB1 = Math.max(0, +(100 - k1IrPct).toFixed(1));
    const irRejectB2 = Math.max(0, +(100 - k2IrPct).toFixed(1));

    // Bilik 1
    const delta1Str = calcDelta(k1.t_out, k1.t_in);
    document.getElementById("k1-tin-hero").innerText = `${Number(k1.t_in).toFixed(1)} °C`;
    document.getElementById("k1-tdelta").innerText = delta1Str;
    document.getElementById("k1-tout").innerText = Number(k1.t_out).toFixed(1);
    document.getElementById("k1-tin").innerText = Number(k1.t_in).toFixed(1);
    document.getElementById("k1-temp-row-delta").innerText = delta1Str;
    document.getElementById("k1-lux-out").innerText = Math.round(k1.lux_out).toLocaleString("id-ID");
    document.getElementById("k1-lux-in").innerText = Math.round(k1.lux_in).toLocaleString("id-ID");
    document.getElementById("k1-lux-pct").innerText = k1LuxPct + "%";
    document.getElementById("k1-ir-out").innerText = Math.round(k1.ir_out).toLocaleString("id-ID");
    document.getElementById("k1-ir-in").innerText = Math.round(k1.ir_in).toLocaleString("id-ID");
    document.getElementById("k1-ir-pct").innerText = k1IrPct + "%";

    document.getElementById("donut1-center-val").innerText = `${Math.round(irRejectB1)}%`;
    document.getElementById("k1-bar-ir").style.width = `${Math.min(100, irRejectB1)}%`;
    document.getElementById("k1-bar-lux").style.width = `${Math.min(100 - irRejectB1, k1LuxPct * 0.6)}%`;
    if (chartDonut1) {
        chartDonut1.data.datasets[0].data = [irRejectB1, k1IrPct];
        chartDonut1.update("none");
    }

    // Bilik 2
    const delta2Str = calcDelta(k2.t_out, k2.t_in);
    document.getElementById("k2-tin-hero").innerText = `${Number(k2.t_in).toFixed(1)} °C`;
    document.getElementById("k2-tdelta").innerText = delta2Str;
    document.getElementById("k2-tout").innerText = Number(k2.t_out).toFixed(1);
    document.getElementById("k2-tin").innerText = Number(k2.t_in).toFixed(1);
    document.getElementById("k2-temp-row-delta").innerText = delta2Str;
    document.getElementById("k2-lux-out").innerText = Math.round(k2.lux_out).toLocaleString("id-ID");
    document.getElementById("k2-lux-in").innerText = Math.round(k2.lux_in).toLocaleString("id-ID");
    document.getElementById("k2-lux-pct").innerText = k2LuxPct + "%";
    document.getElementById("k2-ir-out").innerText = Math.round(k2.ir_out).toLocaleString("id-ID");
    document.getElementById("k2-ir-in").innerText = Math.round(k2.ir_in).toLocaleString("id-ID");
    document.getElementById("k2-ir-pct").innerText = k2IrPct + "%";

    document.getElementById("donut2-center-val").innerText = `${Math.round(irRejectB2)}%`;
    document.getElementById("k2-bar-ir").style.width = `${Math.min(100, irRejectB2)}%`;
    document.getElementById("k2-bar-lux").style.width = `${Math.min(100 - irRejectB2, k2LuxPct * 0.6)}%`;
    if (chartDonut2) {
        chartDonut2.data.datasets[0].data = [irRejectB2, k2IrPct];
        chartDonut2.update("none");
    }

    // Angka Hero di Atas Grafik
    document.getElementById("hero-t-b1").innerText = `${Number(k1.t_in).toFixed(1)} °C`;
    document.getElementById("hero-t-b2").innerText = `${Number(k2.t_in).toFixed(1)} °C`;
    document.getElementById("hero-t-diff").innerText = `${Math.abs(k1.t_in - k2.t_in).toFixed(1)} °C`;

    const badgeTempEl = document.getElementById("badge-temp-diff");
    if (k1.t_in >= k2.t_in) {
        const pct = k1.t_in > 0 ? (((k1.t_in - k2.t_in) / k1.t_in) * 100).toFixed(1) : "0.0";
        badgeTempEl.innerText = `Bilik 2: ${pct}% lebih sejuk`;
        badgeTempEl.className = "text-[11px] font-medium px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200/80";
        document.getElementById("tier3-cool-pct").innerText = `${pct}%`;
    } else {
        const pct = k2.t_in > 0 ? (((k2.t_in - k1.t_in) / k2.t_in) * 100).toFixed(1) : "0.0";
        badgeTempEl.innerText = `Bilik 1: ${pct}% lebih sejuk`;
        badgeTempEl.className = "text-[11px] font-medium px-2.5 py-1 rounded-md bg-amber-50 text-amber-800 border border-amber-200/80";
        document.getElementById("tier3-cool-pct").innerText = `-${pct}%`;
    }

    document.getElementById("hero-lux-b1").innerText = `${Math.round(k1.lux_in).toLocaleString("id-ID")} lx`;
    document.getElementById("hero-lux-b2").innerText = `${Math.round(k2.lux_in).toLocaleString("id-ID")} lx`;
    document.getElementById("badge-lux-diff").innerText = `B1 ${k1LuxPct}% • B2 ${k2LuxPct}%`;

    document.getElementById("hero-ir-b1").innerText = Math.round(k1.ir_in).toLocaleString("id-ID");
    document.getElementById("hero-ir-b2").innerText = Math.round(k2.ir_in).toLocaleString("id-ID");
    document.getElementById("badge-ir-diff").innerText = `Blokir IR: B1 ${irRejectB1}% • B2 ${irRejectB2}%`;

    // KPI Bawah
    document.getElementById("kpi-ir-rej-b2").innerText = `${irRejectB2}%`;
    document.getElementById("kpi-ir-rej-b1").innerText = `${irRejectB1}%`;
    document.getElementById("kpi-lux-tr-b2").innerText = `${k2LuxPct}%`;
    document.getElementById("kpi-lux-tr-b1").innerText = `${k1LuxPct}%`;

    const setLed = (id, ok) => {
        document.getElementById(id).className = `w-2 h-2 rounded-full ${ok ? "bg-emerald-500" : "bg-rose-500"}`;
    };
    setLed("led-ds", st.ds18b20);
    setLed("led-bh", st.bh1750);
    setLed("led-tsl", st.tsl2591);

    evaluateSystemAlerts(now);
    if (activeView === "devices") updateDevicesView();
}

function recordSynchronizedSample() {
    const nowObj = new Date();
    const dateISO = toLocalDateISO(nowObj);
    const now = nowObj.toLocaleTimeString("id-ID", { hour12: false });
    const elapsedStr = formatDuration(nowObj.getTime() - sessionStartMs);
    const { kaca1: k1, kaca2: k2 } = state;

    csvLogs.push([
        dateISO, now, elapsedStr,
        k1.t_out, k1.t_in, k1.lux_out, k1.lux_in, k1.ir_out, k1.ir_in,
        k2.t_out, k2.t_in, k2.lux_out, k2.lux_in, k2.ir_out, k2.ir_in
    ]);
    historyRecords.push({
        tsMs: nowObj.getTime(),
        dateISO,
        time: now,
        elapsed: elapsedStr,
        k1: {...k1 },
        k2: {...k2 }
    });

    if (csvLogs.length > MAX_STORED_RECORDS) csvLogs.shift();
    if (historyRecords.length > MAX_STORED_RECORDS) historyRecords.shift();

    updateCountersUI();
    persistAllData();

    if (!chartsPaused) {
        refreshDashboardCharts();
    }
    if (activeView === "history") renderHistoryTable();
    if (activeView === "analytics") renderAnalyticsView();
}

// ==========================================
// RENDER TABEL RIWAYAT, ANALITIK, ALARM, PERANGKAT & PENGATURAN
// ==========================================
function renderHistoryTable() {
    const winVal = document.getElementById("history-window").value;
    const query = document.getElementById("history-search").value.trim().toLowerCase();
    const nowMs = Date.now();

    let filtered = historyRecords;
    if (winVal !== "all") {
        const maxAgeMs = parseInt(winVal, 10) * 60 * 1000;
        filtered = filtered.filter(r => (nowMs - r.tsMs) <= maxAgeMs);
    }
    if (query) {
        filtered = filtered.filter(r =>
            r.dateISO.includes(query) ||
            r.time.toLowerCase().includes(query) ||
            String(r.k1.t_in).includes(query) ||
            String(r.k2.t_in).includes(query) ||
            String(r.k1.lux_in).includes(query) ||
            String(r.k2.lux_in).includes(query)
        );
    }

    document.getElementById("history-total-count").innerText = historyRecords.length;
    const latestSlice = filtered.slice(-100).reverse();
    document.getElementById("history-shown-count").innerText = latestSlice.length;

    const tbody = document.getElementById("history-tbody");
    if (latestSlice.length === 0) {
        tbody.innerHTML = `<tr><td colspan="10" class="py-8 text-center text-slate-400 font-sans">Tidak ada data yang cocok dengan filter.</td></tr>`;
        return;
    }

    tbody.innerHTML = latestSlice.map((r, idx) => `
        <tr class="hover:bg-slate-50/90">
            <td class="py-2.5 px-3 text-slate-400">${filtered.length - idx}</td>
            <td class="py-2.5 px-3 text-slate-600">${r.dateISO}</td>
            <td class="py-2.5 px-3 font-medium text-slate-800">${r.time}</td>
            <td class="py-2.5 px-3 text-slate-500">${r.elapsed}</td>
            <td class="py-2.5 px-3"><span class="text-slate-500">${Number(r.k1.t_out).toFixed(1)}°</span> / <span class="font-semibold text-rose-700">${Number(r.k1.t_in).toFixed(1)}°</span></td>
            <td class="py-2.5 px-3"><span class="text-slate-500">${Math.round(r.k1.lux_out)}</span> / <span class="font-semibold text-amber-700">${Math.round(r.k1.lux_in)}</span></td>
            <td class="py-2.5 px-3"><span class="text-slate-500">${Math.round(r.k1.ir_out)}</span> / <span class="font-semibold text-orange-700">${Math.round(r.k1.ir_in)}</span></td>
            <td class="py-2.5 px-3"><span class="text-slate-500">${Number(r.k2.t_out).toFixed(1)}°</span> / <span class="font-semibold text-emerald-700">${Number(r.k2.t_in).toFixed(1)}°</span></td>
            <td class="py-2.5 px-3"><span class="text-slate-500">${Math.round(r.k2.lux_out)}</span> / <span class="font-semibold text-sky-700">${Math.round(r.k2.lux_in)}</span></td>
            <td class="py-2.5 px-3"><span class="text-slate-500">${Math.round(r.k2.ir_out)}</span> / <span class="font-semibold text-cyan-700">${Math.round(r.k2.ir_in)}</span></td>
        </tr>
    `).join("");
}

function renderAnalyticsView() {
    const n = historyRecords.length;
    document.getElementById("analytics-sample-size").innerText = n;
    if (n === 0) return;

    const k1Tout = calcStats(historyRecords.map(r => Number(r.k1.t_out)));
    const k1Tin = calcStats(historyRecords.map(r => Number(r.k1.t_in)));
    const k2Tout = calcStats(historyRecords.map(r => Number(r.k2.t_out)));
    const k2Tin = calcStats(historyRecords.map(r => Number(r.k2.t_in)));

    document.getElementById("stat-b1-tin-avg").innerText = `${k1Tin.avg.toFixed(2)} °C`;
    document.getElementById("stat-b1-tin-range").innerText = `Min: ${k1Tin.min.toFixed(1)} °C • Max: ${k1Tin.max.toFixed(1)} °C`;

    document.getElementById("stat-b2-tin-avg").innerText = `${k2Tin.avg.toFixed(2)} °C`;
    document.getElementById("stat-b2-tin-range").innerText = `Min: ${k2Tin.min.toFixed(1)} °C • Max: ${k2Tin.max.toFixed(1)} °C`;

    const deltaAvg = k1Tin.avg - k2Tin.avg;
    const relPct = k1Tin.avg > 0 ? ((deltaAvg / k1Tin.avg) * 100).toFixed(1) : "0.0";
    document.getElementById("stat-temp-delta-avg").innerText = `${deltaAvg >= 0 ? "+" : ""}${deltaAvg.toFixed(2)} °C`;
    document.getElementById("stat-temp-delta-pct").innerText = `Selisih relatif rata-rata: ${relPct}%`;

    const b1IrRej = calcStats(historyRecords.map(r => Math.max(0, 100 - calcRatio(r.k1.ir_in, r.k1.ir_out))));
    const b2IrRej = calcStats(historyRecords.map(r => Math.max(0, 100 - calcRatio(r.k2.ir_in, r.k2.ir_out))));
    const b1LuxTr = calcStats(historyRecords.map(r => calcRatio(r.k1.lux_in, r.k1.lux_out)));
    const b2LuxTr = calcStats(historyRecords.map(r => calcRatio(r.k2.lux_in, r.k2.lux_out)));

    document.getElementById("stat-ir-reject-avg").innerText = `B1 ${b1IrRej.avg.toFixed(1)}% vs B2 ${b2IrRej.avg.toFixed(1)}%`;
    document.getElementById("stat-lux-trans-avg").innerText = `Transmitansi Lux: B1 ${b1LuxTr.avg.toFixed(1)}% vs B2 ${b2LuxTr.avg.toFixed(1)}%`;

    if (chartAnalytics) {
        chartAnalytics.data.datasets[0].data = [+k1Tout.min.toFixed(1), +k1Tin.min.toFixed(1), +k2Tout.min.toFixed(1), +k2Tin.min.toFixed(1)];
        chartAnalytics.data.datasets[1].data = [+k1Tout.avg.toFixed(1), +k1Tin.avg.toFixed(1), +k2Tout.avg.toFixed(1), +k2Tin.avg.toFixed(1)];
        chartAnalytics.data.datasets[2].data = [+k1Tout.max.toFixed(1), +k1Tin.max.toFixed(1), +k2Tout.max.toFixed(1), +k2Tin.max.toFixed(1)];
        chartAnalytics.update("none");
    }

    const periodTbody = document.getElementById("period-comparison-tbody");
    if (n < 2) {
        periodTbody.innerHTML = `<tr><td colspan="4" class="py-6 text-center text-slate-400 font-sans">Membutuhkan minimal 2 sampel data.</td></tr>`;
        return;
    }
    const mid = Math.floor(n / 2);
    const firstHalf = historyRecords.slice(0, mid);
    const secondHalf = historyRecords.slice(mid);

    const rowsData = [
        { label: `Suhu Dalam B1 (${APP_SETTINGS.specimen1})`, p1: calcStats(firstHalf.map(r => Number(r.k1.t_in))).avg, p2: calcStats(secondHalf.map(r => Number(r.k1.t_in))).avg, unit: "°C" },
        { label: `Suhu Dalam B2 (${APP_SETTINGS.specimen2})`, p1: calcStats(firstHalf.map(r => Number(r.k2.t_in))).avg, p2: calcStats(secondHalf.map(r => Number(r.k2.t_in))).avg, unit: "°C" },
        { label: "Iluminasi Dalam Bilik 1 (lx)", p1: calcStats(firstHalf.map(r => Number(r.k1.lux_in))).avg, p2: calcStats(secondHalf.map(r => Number(r.k1.lux_in))).avg, unit: "lx" },
        { label: "Iluminasi Dalam Bilik 2 (lx)", p1: calcStats(firstHalf.map(r => Number(r.k2.lux_in))).avg, p2: calcStats(secondHalf.map(r => Number(r.k2.lux_in))).avg, unit: "lx" }
    ];

    periodTbody.innerHTML = rowsData.map(item => {
        const diff = item.p2 - item.p1;
        const dec = item.unit === "°C" ? 2 : 0;
        const sign = diff >= 0 ? "+" : "";
        return `
            <tr>
                <td class="py-2.5 px-3 font-sans font-medium text-slate-700">${item.label}</td>
                <td class="py-2.5 px-3 text-slate-500">${item.p1.toFixed(dec)} ${item.unit}</td>
                <td class="py-2.5 px-3 font-medium text-slate-800">${item.p2.toFixed(dec)} ${item.unit}</td>
                <td class="py-2.5 px-3 font-semibold ${diff > 0 ? 'text-amber-600' : 'text-emerald-600'}">${sign}${diff.toFixed(dec)} ${item.unit}</td>
            </tr>
        `;
    }).join("");
}

function renderAlertsTable() {
    const tbody = document.getElementById("alerts-tbody");
    if (alertLogs.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" class="py-8 text-center text-slate-400">Belum ada alarm aktif atau riwayat pelanggaran ambang batas.</td></tr>`;
        return;
    }
    tbody.innerHTML = alertLogs.map(a => {
        const badgeCls = a.level === "CRITICAL" ?
            "bg-rose-50 text-rose-700 border-rose-200" :
            "bg-amber-50 text-amber-800 border-amber-200";
        return `
            <tr class="hover:bg-slate-50">
                <td class="py-2.5 px-4 font-mono text-slate-700 tabular-nums">${a.time}</td>
                <td class="py-2.5 px-4"><span class="px-2 py-0.5 rounded-full text-[10px] font-semibold border ${badgeCls}">${a.level}</span></td>
                <td class="py-2.5 px-4 font-medium text-slate-800">${a.source}</td>
                <td class="py-2.5 px-4 text-slate-600">${a.message}</td>
            </tr>
        `;
    }).join("");
}

function clearAlertLogs() {
    alertLogs.length = 0;
    lastAlertStateKey = "NORMAL";
    persistAllData();
    updateCountersUI();
    renderAlertsTable();
    showToast("Riwayat alarm dibersihkan.", "info");
}

function formatRssiText(rssi) {
    if (rssi === null || rssi === undefined || !Number.isFinite(Number(rssi))) {
        return "Tidak dikirim firmware (opsional)";
    }
    const val = Number(rssi);
    let quality = "Sangat Baik";
    if (val < -80) quality = "Lemah";
    else if (val < -67) quality = "Cukup Baik";
    return `${val} dBm (${quality})`;
}

function updateNodeBadgesUI() {
    const b1 = document.getElementById("badge-node-k1");
    const b2 = document.getElementById("badge-node-k2");
    const w1 = document.getElementById("wifi-node-k1");
    const w2 = document.getElementById("wifi-node-k2");
    if (!b1 || !b2) return;

    const k1WifiOk = isDemo ? (navigator.onLine && mqttConnected) : (navigator.onLine && mqttConnected && nodeStats.k1.online);
    const k2WifiOk = isDemo ? (navigator.onLine && mqttConnected) : (navigator.onLine && mqttConnected && nodeStats.k2.online);

    if (w1) {
        w1.innerHTML = getWifiSvg(k1WifiOk, "w-3.5 h-3.5");
        w1.title = k1WifiOk ? "Wi-Fi Bilik 1 Terhubung" : "Wi-Fi Bilik 1 Belum Terhubung";
    }
    if (w2) {
        w2.innerHTML = getWifiSvg(k2WifiOk, "w-3.5 h-3.5");
        w2.title = k2WifiOk ? "Wi-Fi Bilik 2 Terhubung" : "Wi-Fi Bilik 2 Belum Terhubung";
    }

    if (isDemo) {
        b1.className = "px-1.5 py-0.2 rounded text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200";
        b1.innerText = "Simulasi";
        b2.className = "px-1.5 py-0.2 rounded text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200";
        b2.innerText = "Simulasi";
    } else {
        b1.className = nodeStats.k1.online ?
            "px-1.5 py-0.2 rounded text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200" :
            "px-1.5 py-0.2 rounded text-[10px] font-medium bg-rose-50 text-rose-700 border border-rose-200";
        b1.innerText = nodeStats.k1.online ? "Online" : "Offline";

        b2.className = nodeStats.k2.online ?
            "px-1.5 py-0.2 rounded text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200" :
            "px-1.5 py-0.2 rounded text-[10px] font-medium bg-rose-50 text-rose-700 border border-rose-200";
        b2.innerText = nodeStats.k2.online ? "Online" : "Offline";
    }
}

function updateDevicesView() {
    document.getElementById("dev-topic-k1").innerText = MQTT_CONFIG.topicBilik1;
    document.getElementById("dev-topic-k2").innerText = MQTT_CONFIG.topicBilik2;
    document.getElementById("dev-last-k1").innerText = document.getElementById("time-k1").innerText;
    document.getElementById("dev-last-k2").innerText = document.getElementById("time-k2").innerText;
    document.getElementById("dev-pkt-k1").innerText = `${nodeStats.k1.packets.toLocaleString("id-ID")} paket`;
    document.getElementById("dev-pkt-k2").innerText = `${nodeStats.k2.packets.toLocaleString("id-ID")} paket`;
    document.getElementById("dev-rssi-k1").innerText = formatRssiText(nodeStats.k1.rssi);
    document.getElementById("dev-rssi-k2").innerText = formatRssiText(nodeStats.k2.rssi);

    const k1WifiOk = isDemo ? (navigator.onLine && mqttConnected) : (navigator.onLine && mqttConnected && nodeStats.k1.online);
    const k2WifiOk = isDemo ? (navigator.onLine && mqttConnected) : (navigator.onLine && mqttConnected && nodeStats.k2.online);
    const devW1 = document.getElementById("dev-wifi-icon-k1");
    const devW2 = document.getElementById("dev-wifi-icon-k2");
    if (devW1) devW1.innerHTML = getWifiSvg(k1WifiOk, "w-3.5 h-3.5");
    if (devW2) devW2.innerHTML = getWifiSvg(k2WifiOk, "w-3.5 h-3.5");

    const stK1 = document.getElementById("dev-status-k1");
    const stK2 = document.getElementById("dev-status-k2");
    if (isDemo) {
        stK1.className = "text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200";
        stK1.innerText = "Mode Simulasi";
        stK2.className = "text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200";
        stK2.innerText = "Mode Simulasi";
    } else if (mqttConnected) {
        stK1.className = nodeStats.k1.online ?
            "text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200" :
            "text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200";
        stK1.innerText = nodeStats.k1.online ? "Online (MQTT Live)" : "Offline (Timeout)";

        stK2.className = nodeStats.k2.online ?
            "text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200" :
            "text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200";
        stK2.innerText = nodeStats.k2.online ? "Online (MQTT Live)" : "Offline (Timeout)";
    } else {
        stK1.className = "text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200";
        stK1.innerText = "Broker Terputus";
        stK2.className = "text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200";
        stK2.innerText = "Broker Terputus";
    }

    const setSensorBadge = (id, ok) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.className = ok ?
            "px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200" :
            "px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-rose-50 text-rose-700 border border-rose-200";
        el.innerText = ok ? "Aktif (OK)" : "Gangguan / Offline";
    };
    setSensorBadge("dev-badge-ds", state.status.ds18b20);
    setSensorBadge("dev-badge-bh", state.status.bh1750);
    setSensorBadge("dev-badge-tsl", state.status.tsl2591);
}

function populateSettingsForm() {
    document.getElementById("set-spec-b1").value = APP_SETTINGS.specimen1;
    document.getElementById("set-spec-b2").value = APP_SETTINGS.specimen2;
    document.getElementById("set-temp-warn").value = APP_SETTINGS.tempWarn;
    document.getElementById("set-temp-crit").value = APP_SETTINGS.tempCrit;
    document.getElementById("set-max-points").value = APP_SETTINGS.maxPoints;
    document.getElementById("set-sync-sec").value = APP_SETTINGS.syncIntervalSec;
    document.getElementById("disp-thresh-warn").innerText = APP_SETTINGS.tempWarn.toFixed(1);
    document.getElementById("disp-thresh-crit").innerText = APP_SETTINGS.tempCrit.toFixed(1);

    document.getElementById("set-mqtt-url").value = MQTT_CONFIG.brokerUrl;
    document.getElementById("set-topic-b1").value = MQTT_CONFIG.topicBilik1;
    document.getElementById("set-topic-b2").value = MQTT_CONFIG.topicBilik2;
    document.getElementById("set-topic-status").value = MQTT_CONFIG.topicStatus;
}

function saveAppSettings() {
    const spec1 = document.getElementById("set-spec-b1").value.trim();
    const spec2 = document.getElementById("set-spec-b2").value.trim();
    const warnVal = parseFloat(document.getElementById("set-temp-warn").value);
    const critVal = parseFloat(document.getElementById("set-temp-crit").value);
    const maxPts = parseInt(document.getElementById("set-max-points").value, 10);
    const syncSec = parseInt(document.getElementById("set-sync-sec").value, 10);

    if (spec1) APP_SETTINGS.specimen1 = spec1;
    if (spec2) APP_SETTINGS.specimen2 = spec2;
    if (!isNaN(warnVal)) APP_SETTINGS.tempWarn = warnVal;
    if (!isNaN(critVal)) APP_SETTINGS.tempCrit = critVal;
    if (!isNaN(maxPts) && maxPts >= 10 && maxPts <= 200) APP_SETTINGS.maxPoints = maxPts;
    if (!isNaN(syncSec) && syncSec >= 1 && syncSec <= 60) APP_SETTINGS.syncIntervalSec = syncSec;

    localStorage.setItem("unand_spec_b1", APP_SETTINGS.specimen1);
    localStorage.setItem("unand_spec_b2", APP_SETTINGS.specimen2);
    localStorage.setItem("unand_temp_warn", APP_SETTINGS.tempWarn);
    localStorage.setItem("unand_temp_crit", APP_SETTINGS.tempCrit);
    localStorage.setItem("unand_max_points", APP_SETTINGS.maxPoints);
    localStorage.setItem("unand_sync_sec", APP_SETTINGS.syncIntervalSec);

    document.getElementById("disp-thresh-warn").innerText = APP_SETTINGS.tempWarn.toFixed(1);
    document.getElementById("disp-thresh-crit").innerText = APP_SETTINGS.tempCrit.toFixed(1);

    applySpecimenNamesUI();
    startLiveSyncScheduler();
    if (!chartsPaused) refreshDashboardCharts();

    const msg = document.getElementById("settings-saved-msg");
    msg.classList.remove("hidden");
    setTimeout(() => msg.classList.add("hidden"), 2500);
    showToast("Pengaturan spesimen dan sistem berhasil disimpan.", "success");
}

function applyMqttSettings() {
    const url = document.getElementById("set-mqtt-url").value.trim();
    const b1 = document.getElementById("set-topic-b1").value.trim();
    const b2 = document.getElementById("set-topic-b2").value.trim();
    const st = document.getElementById("set-topic-status").value.trim();

    if (url) {
        MQTT_CONFIG.brokerUrl = url;
        localStorage.setItem("unand_mqtt_url", url);
    }
    if (b1) {
        MQTT_CONFIG.topicBilik1 = b1;
        localStorage.setItem("unand_topic_b1", b1);
    }
    if (b2) {
        MQTT_CONFIG.topicBilik2 = b2;
        localStorage.setItem("unand_topic_b2", b2);
    }
    if (st) {
        MQTT_CONFIG.topicStatus = st;
        localStorage.setItem("unand_topic_status", st);
    }

    if (mqttClient) {
        try { mqttClient.end(true); } catch (e) {}
    }
    mqttConnected = false;
    updateStatusUI();
    initMQTT();
    showToast("Menghubungkan ulang ke Broker MQTT...", "info");
}

function handleWipeStorageClick() {
    const btn = document.getElementById("btn-wipe-storage");
    if (!wipeConfirmArmed) {
        wipeConfirmArmed = true;
        btn.innerText = "Klik Sekali Lagi untuk Konfirmasi Hapus!";
        btn.className = "px-3.5 py-2 rounded-md bg-rose-600 text-white font-semibold transition";
        setTimeout(() => {
            wipeConfirmArmed = false;
            btn.innerText = "Hapus Semua Riwayat Tersimpan";
            btn.className = "px-3.5 py-2 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-medium transition";
        }, 4000);
        return;
    }

    wipeConfirmArmed = false;
    btn.innerText = "Hapus Semua Riwayat Tersimpan";
    btn.className = "px-3.5 py-2 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-medium transition";

    sessionStartMs = Date.now();
    csvLogs.length = 0;
    historyRecords.length = 0;
    alertLogs.length = 0;
    eventMarkers.length = 0;
    persistAllData();
    updateCountersUI();
    refreshDashboardCharts();
    if (activeView === "history") {
        renderMarkersTable();
        renderHistoryTable();
    }
    if (activeView === "analytics") renderAnalyticsView();
    if (activeView === "alerts") renderAlertsTable();
    showToast("Seluruh riwayat tersimpan berhasil dihapus.", "success");
}