// ==========================================
// PENYIMPANAN PERMANEN (LOCALSTORAGE), MARKER & EKSPOR CSV
// ==========================================
function persistAllData() {
    try {
        localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(historyRecords));
        localStorage.setItem(STORAGE_KEYS.alerts, JSON.stringify(alertLogs));
        localStorage.setItem(STORAGE_KEYS.markers, JSON.stringify(eventMarkers));
        localStorage.setItem(STORAGE_KEYS.sessionStart, String(sessionStartMs));
    } catch (e) {
        if (historyRecords.length > 600) {
            historyRecords.splice(0, 500);
            csvLogs.splice(0, 500);
            try {
                localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(historyRecords));
            } catch (err2) {}
        }
    }
}

function loadPersistedData() {
    try {
        const rawHist = localStorage.getItem(STORAGE_KEYS.history);
        if (rawHist) {
            const parsed = JSON.parse(rawHist);
            if (Array.isArray(parsed)) {
                historyRecords.push(...parsed.slice(-MAX_STORED_RECORDS));
                for (const r of historyRecords) {
                    csvLogs.push([
                        r.dateISO, r.time, r.elapsed,
                        r.k1.t_out, r.k1.t_in, r.k1.lux_out, r.k1.lux_in, r.k1.ir_out, r.k1.ir_in,
                        r.k2.t_out, r.k2.t_in, r.k2.lux_out, r.k2.lux_in, r.k2.ir_out, r.k2.ir_in
                    ]);
                }
            }
        }
        const rawAlerts = localStorage.getItem(STORAGE_KEYS.alerts);
        if (rawAlerts) {
            const parsedA = JSON.parse(rawAlerts);
            if (Array.isArray(parsedA)) alertLogs.push(...parsedA);
        }
        const rawMarkers = localStorage.getItem(STORAGE_KEYS.markers);
        if (rawMarkers) {
            const parsedM = JSON.parse(rawMarkers);
            if (Array.isArray(parsedM)) eventMarkers.push(...parsedM);
        }
    } catch (e) {
        console.warn("Gagal membaca cache lokal:", e);
    }
    updateCountersUI();
}

function updateCountersUI() {
    document.getElementById("log-count").innerText = csvLogs.length;
    document.getElementById("sidebar-log-count").innerText = csvLogs.length;
    document.getElementById("tier3-samples").innerText = csvLogs.length;
    document.getElementById("marker-count-badge").innerText = eventMarkers.length;
    document.getElementById("sidebar-alert-count").innerText = alertLogs.length;
    document.getElementById("tier3-alerts").innerText = alertLogs.length;
    document.getElementById("total-alerts-num").innerText = alertLogs.length;
}

function saveEventMarker() {
    const note = document.getElementById("marker-note-input").value.trim();
    if (!note) {
        showToast("Tulis keterangan kondisi lapangan terlebih dahulu.", "warning");
        return;
    }
    const nowObj = new Date();
    const marker = {
        tsMs: nowObj.getTime(),
        dateISO: toLocalDateISO(nowObj),
        time: nowObj.toLocaleTimeString("id-ID", { hour12: false }),
        note,
        snapshot: `T1: ${Number(state.kaca1.t_in).toFixed(1)}°C | T2: ${Number(state.kaca2.t_in).toFixed(1)}°C | Lux Luar: ${Math.round(state.kaca1.lux_out).toLocaleString("id-ID")} lx`
    };
    eventMarkers.unshift(marker);
    if (eventMarkers.length > 200) eventMarkers.pop();
    persistAllData();
    updateCountersUI();
    if (activeView === "history") renderMarkersTable();
    closeMarkerModal();
    showToast("Catatan kondisi lapangan berhasil disimpan.", "success");
}

function renderMarkersTable() {
    const tbody = document.getElementById("markers-tbody");
    if (!tbody) return;
    if (eventMarkers.length === 0) {
        tbody.innerHTML = `<tr><td colspan="3" class="py-4 text-center text-slate-400">Belum ada catatan kondisi lapangan.</td></tr>`;
        return;
    }
    tbody.innerHTML = eventMarkers.map(m => `
        <tr class="hover:bg-slate-50">
            <td class="py-2 px-3 font-mono text-slate-700 whitespace-nowrap">${m.dateISO} ${m.time} WIB</td>
            <td class="py-2 px-3 font-medium text-slate-800">${m.note}</td>
            <td class="py-2 px-3 font-mono text-slate-500">${m.snapshot}</td>
        </tr>
    `).join("");
}

function exportCSV() {
    if (csvLogs.length === 0) {
        showToast("Belum ada data telemetri yang terekam.", "warning");
        return;
    }
    const metaLine = `# Spesimen Bilik 1: ${APP_SETTINGS.specimen1} | Spesimen Bilik 2: ${APP_SETTINGS.specimen2}\n`;
    const header = "Tanggal,Waktu_WIB,Durasi_Sesi,K1_T_Out,K1_T_In,K1_Lux_Out,K1_Lux_In,K1_IR_Out,K1_IR_In,K2_T_Out,K2_T_In,K2_Lux_Out,K2_Lux_In,K2_IR_Out,K2_IR_In\n";
    const rows = csvLogs.map(r => r.join(",")).join("\n");
    const blob = new Blob(["\uFEFF" + metaLine + header + rows], {
        type: "text/csv;charset=utf-8;"
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `monitoring_bilik_kaca_UNAND_${toLocalDateISO(new Date())}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`Berhasil mengunduh ${csvLogs.length} baris data CSV.`, "success");
}