/* ==========================================================
   GRAFIK REAL-TIME (CHART.JS) & LAPORAN CETAK A4
   ========================================================== */

let donutChart1 = null;
let donutChart2 = null;
let tempChart = null;
let luxChart = null;
let irChart = null;

function createDonutChart(canvasId, colorHex) {
    const canvas = document.getElementById(canvasId);
    const ctx = canvas ? canvas.getContext("2d") : null;
    if (!ctx) return null;
    return new Chart(ctx, {
        type: "doughnut",
        data: {
            datasets: [{
                data: [0, 100],
                backgroundColor: [colorHex, "#f1f5f9"],
                borderWidth: 0
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            cutout: "74%",
            animation: { duration: 250 },
            plugins: { legend: { display: false }, tooltip: { enabled: false } }
        }
    });
}

function initCharts() {
    donutChart1 = createDonutChart("donut-k1", "#dc2626");
    donutChart2 = createDonutChart("donut-k2", "#2563eb");

    const commonLineOptions = {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        animation: false,
        plugins: {
            legend: {
                position: "bottom",
                labels: { boxWidth: 10, font: { size: 10, family: "Inter" }, usePointStyle: true }
            }
        },
        scales: {
            x: {
                grid: { display: false },
                ticks: { maxTicksLimit: 6, font: { size: 10, family: "JetBrains Mono" }, color: "#64748b" }
            },
            y: {
                grid: { color: "#f1f5f9" },
                ticks: { font: { size: 10, family: "JetBrains Mono" }, color: "#64748b" }
            }
        }
    };

    const tempCanvas = document.getElementById("chart-temp");
    const tempCtx = tempCanvas ? tempCanvas.getContext("2d") : null;
    if (tempCtx) {
        tempChart = new Chart(tempCtx, {
            type: "line",
            data: {
                labels: [],
                datasets: [
                    { label: "T Luar (°C)", data: [], borderColor: "#64748b", borderDash: [4, 3], borderWidth: 1.5, pointRadius: 0, tension: 0.25, yAxisID: "y" },
                    { label: "T Bilik 1 (°C)", data: [], borderColor: "#dc2626", borderWidth: 2, pointRadius: 0, tension: 0.25, yAxisID: "y" },
                    { label: "T Bilik 2 (°C)", data: [], borderColor: "#2563eb", borderWidth: 2, pointRadius: 0, tension: 0.25, yAxisID: "y" },
                    { label: "Sudut Datang θ (°)", data: [], borderColor: "#d97706", borderDash: [2, 2], borderWidth: 1.5, pointRadius: 0, tension: 0.25, yAxisID: "y1" }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: "index", intersect: false },
                animation: false,
                plugins: commonLineOptions.plugins,
                scales: {
                    x: commonLineOptions.scales.x,
                    y: commonLineOptions.scales.y,
                    y1: {
                        type: "linear",
                        display: true,
                        position: "right",
                        min: 0,
                        max: 180,
                        grid: { drawOnChartArea: false },
                        ticks: { font: { size: 9, family: "JetBrains Mono" }, color: "#d97706" }
                    }
                }
            }
        });
    }

    const luxCanvas = document.getElementById("chart-lux");
    const luxCtx = luxCanvas ? luxCanvas.getContext("2d") : null;
    if (luxCtx) {
        luxChart = new Chart(luxCtx, {
            type: "line",
            data: {
                labels: [],
                datasets: [
                    { label: "Lux Luar", data: [], borderColor: "#94a3b8", borderDash: [4, 3], borderWidth: 1.5, pointRadius: 0, tension: 0.25 },
                    { label: "Lux Bilik 1", data: [], borderColor: "#ea580c", borderWidth: 2, pointRadius: 0, tension: 0.25 },
                    { label: "Lux Bilik 2", data: [], borderColor: "#0891b2", borderWidth: 2, pointRadius: 0, tension: 0.25 }
                ]
            },
            options: commonLineOptions
        });
    }

    const irCanvas = document.getElementById("chart-ir");
    const irCtx = irCanvas ? irCanvas.getContext("2d") : null;
    if (irCtx) {
        irChart = new Chart(irCtx, {
            type: "line",
            data: {
                labels: [],
                datasets: [
                    { label: "IR Luar", data: [], borderColor: "#94a3b8", borderDash: [4, 3], borderWidth: 1.5, pointRadius: 0, tension: 0.25 },
                    { label: "IR Bilik 1", data: [], borderColor: "#e11d48", borderWidth: 2, pointRadius: 0, tension: 0.25 },
                    { label: "IR Bilik 2", data: [], borderColor: "#4f46e5", borderWidth: 2, pointRadius: 0, tension: 0.25 }
                ]
            },
            options: commonLineOptions
        });
    }

    refreshDashboardCharts();
}

function updateDonutBlockIR(irBlockPct1, irBlockPct2) {
    if (donutChart1) {
        donutChart1.data.datasets[0].data = [irBlockPct1, Math.max(0, 100 - irBlockPct1)];
        donutChart1.update("none");
    }
    if (donutChart2) {
        donutChart2.data.datasets[0].data = [irBlockPct2, Math.max(0, 100 - irBlockPct2)];
        donutChart2.update("none");
    }
}

function refreshDashboardCharts() {
    const slice = historyRecords.slice(-APP_SETTINGS.maxPoints);
    const labels = slice.map((r) => r.time);

    if (tempChart) {
        tempChart.data.labels = labels;
        tempChart.data.datasets[0].data = slice.map((r) => (r.th1 ? r.th1.tLuar : r.k1.t_out));
        tempChart.data.datasets[1].data = slice.map((r) => (r.th1 ? r.th1.tDalam : r.k1.t_in));
        tempChart.data.datasets[2].data = slice.map((r) => (r.th2 ? r.th2.tDalam : r.k2.t_in));
        tempChart.data.datasets[3].data = slice.map((r) => (r.solar ? r.solar.incidenceAngle : 0));
        tempChart.update("none");
    }

    if (luxChart) {
        luxChart.data.labels = labels;
        luxChart.data.datasets[0].data = slice.map((r) => r.k1.lux_out);
        luxChart.data.datasets[1].data = slice.map((r) => r.k1.lux_in);
        luxChart.data.datasets[2].data = slice.map((r) => r.k2.lux_in);
        luxChart.update("none");
    }

    if (irChart) {
        irChart.data.labels = labels;
        irChart.data.datasets[0].data = slice.map((r) => r.k1.ir_out);
        irChart.data.datasets[1].data = slice.map((r) => r.k1.ir_in);
        irChart.data.datasets[2].data = slice.map((r) => r.k2.ir_in);
        irChart.update("none");
    }
}

function toggleChartsPause() {
    chartsPaused = !chartsPaused;
    const btn = document.getElementById("btn-pause-charts");
    if (btn) {
        btn.innerText = chartsPaused ? "Lanjutkan Grafik" : "Jeda Grafik";
        btn.classList.toggle("bg-amber-50", chartsPaused);
        btn.classList.toggle("text-amber-800", chartsPaused);
    }
    if (!chartsPaused) refreshDashboardCharts();
}

function openPrintModal() {
    const today = toLocalDateISO();
    const startEl = document.getElementById("print-date-start");
    const endEl = document.getElementById("print-date-end");
    if (startEl) startEl.value = historyRecords.length > 0 ? historyRecords[0].dateISO : today;
    if (endEl) endEl.value = today;

    const modal = document.getElementById("print-modal");
    if (modal) {
        modal.classList.remove("hidden");
        modal.classList.add("flex");
    }
}

function closePrintModal() {
    const modal = document.getElementById("print-modal");
    if (modal) {
        modal.classList.add("hidden");
        modal.classList.remove("flex");
    }
}

function executePrintCharts() {
    const startEl = document.getElementById("print-date-start");
    const endEl = document.getElementById("print-date-end");
    const startDate = startEl ? startEl.value : "0000-01-01";
    const endDate = endEl ? endEl.value : "9999-12-31";
    const subset = historyRecords.filter((r) => r.dateISO >= startDate && r.dateISO <= endDate);

    if (subset.length === 0) {
        showToast("Tidak ada data pada rentang tanggal yang dipilih.", "warning");
        return;
    }

    const avg = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
    const tOutAvg = avg(subset.map((r) => (r.th1 ? r.th1.tLuar : r.k1.t_out))).toFixed(2);
    const tB1Avg = avg(subset.map((r) => (r.th1 ? r.th1.tDalam : r.k1.t_in))).toFixed(2);
    const tB2Avg = avg(subset.map((r) => (r.th2 ? r.th2.tDalam : r.k2.t_in))).toFixed(2);
    const tauB1Avg = avg(subset.map((r) => (r.th1 ? r.th1.tauT : 100))).toFixed(1);
    const tauB2Avg = avg(subset.map((r) => (r.th2 ? r.th2.tauT : 100))).toFixed(1);
    const incAvg = avg(subset.map((r) => (r.solar ? r.solar.incidenceAngle : 0))).toFixed(1);

    const imgTemp = tempChart ? tempChart.toBase64Image() : "";
    const imgLux = luxChart ? luxChart.toBase64Image() : "";
    const imgIr = irChart ? irChart.toBase64Image() : "";

    const container = document.getElementById("print-report-container");
    if (container) {
        container.innerHTML = [
            '<div class="space-y-4 font-sans">',
            '  <div class="flex items-center justify-between border-b-2 border-slate-800 pb-3">',
            '    <div class="flex items-center gap-3">',
            '      <img src="assets/Logo Unand PTNBH.png" class="w-12 h-12 object-contain" />',
            '      <div>',
            '        <div class="text-sm font-bold uppercase tracking-wide">Departemen Teknik Elektro — Universitas Andalas</div>',
            '        <div class="text-xs text-slate-600">Laporan Hasil Pengujian Komparatif Termal, Optik &amp; Geometri Surya</div>',
            '      </div>',
            '    </div>',
            '    <img src="assets/logo-kampus-merdeka.png" class="h-9 object-contain" />',
            '  </div>',
            '  <div class="text-[11px] text-slate-700 bg-slate-50 border border-slate-200 rounded p-2.5 flex flex-wrap gap-x-6 gap-y-1">',
            '    <span><strong>Bilik Kaca 1:</strong> ' + APP_SETTINGS.specimen1 + '</span>',
            '    <span><strong>Bilik Kaca 2:</strong> ' + APP_SETTINGS.specimen2 + '</span>',
            '    <span><strong>Lokasi:</strong> ' + APP_SETTINGS.latitude + '°, ' + APP_SETTINGS.longitude + '°</span>',
            '    <span><strong>Orientasi Bilik:</strong> ' + formatOrientationText(APP_SETTINGS.azimuthDeg) + ' (β = 90°)</span>',
            '    <span><strong>Periode:</strong> ' + startDate + ' s.d. ' + endDate + ' (' + subset.length + ' sampel)</span>',
            '  </div>',
            '  <table class="w-full text-[11px] border border-slate-300 border-collapse">',
            '    <thead class="bg-slate-100">',
            '      <tr>',
            '        <th class="border border-slate-300 p-1.5 text-left">Parameter Evaluasi (Sub-bab 2.1.2)</th>',
            '        <th class="border border-slate-300 p-1.5 text-right">Nilai Rata-Rata</th>',
            '      </tr>',
            '    </thead>',
            '    <tbody>',
            '      <tr><td class="border border-slate-300 p-1.5">Suhu Udara Lingkungan Luar (T_luar)</td><td class="border border-slate-300 p-1.5 text-right font-mono">' + tOutAvg + ' °C</td></tr>',
            '      <tr><td class="border border-slate-300 p-1.5">Suhu Udara Bilik Kaca 1 (T_dalam B1) &amp; Transmitansi (τₜ)</td><td class="border border-slate-300 p-1.5 text-right font-mono">' + tB1Avg + ' °C (τₜ = ' + tauB1Avg + '%)</td></tr>',
            '      <tr><td class="border border-slate-300 p-1.5">Suhu Udara Bilik Kaca 2 (T_dalam B2) &amp; Transmitansi (τₜ)</td><td class="border border-slate-300 p-1.5 text-right font-mono">' + tB2Avg + ' °C (τₜ = ' + tauB2Avg + '%)</td></tr>',
            '      <tr><td class="border border-slate-300 p-1.5">Rata-Rata Sudut Datang Matahari pada Kaca (θ)</td><td class="border border-slate-300 p-1.5 text-right font-mono">' + incAvg + '°</td></tr>',
            '    </tbody>',
            '  </table>',
            '  <div class="space-y-3">',
            '    <div><div class="text-xs font-bold mb-1">1. Grafik Tren Suhu Udara &amp; Sudut Datang Matahari (θ)</div><img src="' + imgTemp + '" class="w-full max-h-56 object-contain border border-slate-200 p-1" /></div>',
            '    <div class="grid grid-cols-2 gap-3">',
            '      <div><div class="text-xs font-bold mb-1">2. Grafik Intensitas Cahaya Tampak (lx)</div><img src="' + imgLux + '" class="w-full max-h-48 object-contain border border-slate-200 p-1" /></div>',
            '      <div><div class="text-xs font-bold mb-1">3. Grafik Radiasi Inframerah (Counts)</div><img src="' + imgIr + '" class="w-full max-h-48 object-contain border border-slate-200 p-1" /></div>',
            '    </div>',
            '  </div>',
            '</div>'
        ].join("\n");
    }

    closePrintModal();
    setTimeout(() => window.print(), 200);
}