/* ==========================================================
   PENYIMPANAN LOKAL (LOCALSTORAGE) & EKSPOR CSV
   ========================================================== */

function persistAllData() {
    try {
        localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(historyRecords.slice(-MAX_STORED_RECORDS)));
        localStorage.setItem(STORAGE_KEYS.markers, JSON.stringify(eventMarkers.slice(-200)));
        localStorage.setItem(STORAGE_KEYS.alerts, JSON.stringify(alertLogs.slice(-200)));
    } catch (err) {
        console.warn("Gagal menyimpan ke localStorage:", err);
    }
}

function loadPersistedData() {
    try {
        const rawHist = localStorage.getItem(STORAGE_KEYS.history);
        const rawMarkers = localStorage.getItem(STORAGE_KEYS.markers);
        const rawAlerts = localStorage.getItem(STORAGE_KEYS.alerts);

        if (rawHist) {
            const parsed = JSON.parse(rawHist);
            if (Array.isArray(parsed)) {
                historyRecords = parsed;
                csvLogs = [];
                for (const r of historyRecords) {
                    const sol = r.solar || calculateSolarGeometry(new Date(r.tsMs));
                    const th1 = r.th1 || calculateThermalMetrics(r.k1.t_out, r.k1.t_in, APP_SETTINGS.offsetTOut, APP_SETTINGS.offsetTB1);
                    const th2 = r.th2 || calculateThermalMetrics(r.k2.t_out, r.k2.t_in, APP_SETTINGS.offsetTOut, APP_SETTINGS.offsetTB2);
                    r.solar = sol;
                    r.th1 = th1;
                    r.th2 = th2;

                    csvLogs.push([
                        r.dateISO, r.time, r.elapsed,
                        sol.declination, sol.hourAngle, sol.zenith, sol.elevation, sol.solarAzimuthDB, sol.incidenceAngle,
                        th1.tLuar, th1.tDalam, th1.deltaT, th1.tauT, r.k1.lux_out, r.k1.lux_in, r.k1.ir_out, r.k1.ir_in,
                        th2.tLuar, th2.tDalam, th2.deltaT, th2.tauT, r.k2.lux_out, r.k2.lux_in, r.k2.ir_out, r.k2.ir_in
                    ]);
                }
            }
        }
        if (rawMarkers) {
            const parsedM = JSON.parse(rawMarkers);
            if (Array.isArray(parsedM)) eventMarkers = parsedM;
        }
        if (rawAlerts) {
            const parsedA = JSON.parse(rawAlerts);
            if (Array.isArray(parsedA)) alertLogs = parsedA;
        }
    } catch (err) {
        console.warn("Gagal memuat data dari localStorage:", err);
    }
}

function exportCSV() {
    if (csvLogs.length === 0) {
        showToast("Belum ada data rekaman untuk diekspor.", "warning");
        return;
    }

    const metaLine = `# Spesimen B1: ${APP_SETTINGS.specimen1} | Spesimen B2: ${APP_SETTINGS.specimen2} | Lokasi: (${APP_SETTINGS.latitude}, ${APP_SETTINGS.longitude}) | Arah Bilik: ${formatOrientationText(APP_SETTINGS.azimuthDeg)}\n`;
    const header = "Tanggal,Waktu_WIB,Durasi_Sesi,Deklinasi_Deg,Sudut_Jam_Deg,Zenit_Deg,Elevasi_Deg,Azimut_Matahari_DB_Deg,Sudut_Datang_Deg,K1_T_Out,K1_T_In,K1_DeltaT,K1_TauT_Pct,K1_Lux_Out,K1_Lux_In,K1_IR_Out,K1_IR_In,K2_T_Out,K2_T_In,K2_DeltaT,K2_TauT_Pct,K2_Lux_Out,K2_Lux_In,K2_IR_Out,K2_IR_In\n";
    const rows = csvLogs.map((row) => row.join(",")).join("\n");

    const blob = new Blob([metaLine + header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Monitoring_Kaca_UNAND_${toLocalDateISO()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showToast(`Berhasil mengunduh ${csvLogs.length} baris data CSV.`, "success");
}

function clearAllStoredData() {
    if (!confirm("Hapus seluruh riwayat pengukuran, penanda lapangan, dan log peringatan dari browser?")) return;
    historyRecords = [];
    csvLogs = [];
    eventMarkers = [];
    alertLogs = [];
    localStorage.removeItem(STORAGE_KEYS.history);
    localStorage.removeItem(STORAGE_KEYS.markers);
    localStorage.removeItem(STORAGE_KEYS.alerts);

    updateCountersUI();
    refreshDashboardCharts();
    renderHistoryTable();
    renderAnalyticsView();
    renderAlertsView();
    showToast("Seluruh data penyimpanan lokal berhasil dibersihkan.", "info");
}