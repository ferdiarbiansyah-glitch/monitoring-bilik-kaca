/* ==========================================================
   PENYIMPANAN LOKAL (LOCALSTORAGE) & EKSPOR CSV (UTF-8 BOM)
   ========================================================== */

function loadPersistedData() {
    try {
        const rawHist = localStorage.getItem(STORAGE_KEYS.history);
        historyRecords = rawHist ? JSON.parse(rawHist) : [];
        if (!Array.isArray(historyRecords)) historyRecords = [];
        historyRecords.sort((a, b) => (a.tsMs || 0) - (b.tsMs || 0));
    } catch (e) {
        console.warn("Gagal memuat riwayat lokal:", e);
        historyRecords = [];
    }

    try {
        const rawMarkers = localStorage.getItem(STORAGE_KEYS.markers);
        eventMarkers = rawMarkers ? JSON.parse(rawMarkers) : [];
        if (!Array.isArray(eventMarkers)) eventMarkers = [];
    } catch (e) {
        eventMarkers = [];
    }

    try {
        const rawAlerts = localStorage.getItem(STORAGE_KEYS.alerts);
        alertLogs = rawAlerts ? JSON.parse(rawAlerts) : [];
        if (!Array.isArray(alertLogs)) alertLogs = [];
    } catch (e) {
        alertLogs = [];
    }

    const savedStart = Number(localStorage.getItem(STORAGE_KEYS.sessionStart));
    if (Number.isFinite(savedStart) && savedStart > 0) {
        sessionStartMs = savedStart;
    } else {
        sessionStartMs = Date.now();
        try {
            localStorage.setItem(STORAGE_KEYS.sessionStart, String(sessionStartMs));
        } catch (e) {
            console.warn("Lewati simpan sessionStart:", e);
        }
    }
}

function persistAllData() {
    try {
        localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(historyRecords));
        localStorage.setItem(STORAGE_KEYS.markers, JSON.stringify(eventMarkers));
        localStorage.setItem(STORAGE_KEYS.alerts, JSON.stringify(alertLogs));
    } catch (e) {
        if (e && (e.name === "QuotaExceededError" || e.code === 22)) {
            const dropCount = Math.min(100, Math.floor(historyRecords.length / 4));
            if (dropCount > 0) {
                historyRecords.splice(0, dropCount);
                try {
                    localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(historyRecords));
                    if (typeof showToast === "function") {
                        showToast("Memori browser penuh: " + dropCount + " rekaman tertua diringkas otomatis.", "warning");
                    }
                } catch (retryErr) {
                    console.warn("Tetap gagal menyimpan ke localStorage:", retryErr);
                }
            }
        } else {
            console.warn("Gagal menyimpan data ke localStorage:", e);
        }
    }
}

function escapeCsvCell(val) {
    if (val === null || val === undefined) return "";
    const str = String(val);
    if (/[",\r\n]/.test(str)) {
        return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
}

function exportCSV() {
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
        "Lux_Luar_B2", "Lux_Dalam_B2", "IR_Luar_B2", "IR_Dalam_B2"
    ];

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
            k2.lux_out, k2.lux_in, k2.ir_out, k2.ir_in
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
        showToast("Berhasil mengekspor " + historyRecords.length + " sampel ke CSV.", "success");
    }
}

function clearAllHistoryData() {
    if (historyRecords.length === 0) {
        if (typeof showToast === "function") showToast("Riwayat data sudah kosong.", "info");
        return;
    }
    if (!confirm("Hapus seluruh " + historyRecords.length + " sampel riwayat pengukuran? Ekspor CSV terlebih dahulu jika diperlukan.")) {
        return;
    }

    historyRecords = [];
    persistAllData();

    if (typeof updateCountersUI === "function") updateCountersUI();
    if (typeof refreshDashboardCharts === "function") refreshDashboardCharts();
    if (typeof renderHistoryTable === "function") renderHistoryTable();
    if (typeof renderAnalyticsView === "function") renderAnalyticsView();
    if (typeof showToast === "function") showToast("Riwayat data berhasil dikosongkan.", "success");
}