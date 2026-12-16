// ==========================================
// INISIALISASI GRAFIK CHART.JS & CETAK LAPORAN PDF
// ==========================================
function buildLineChartOptions(unitLabel, isForPrint = false) {
    return {
        responsive: !isForPrint,
        maintainAspectRatio: false,
        animation: isForPrint ? false : { duration: 180 },
        interaction: {
            mode: "index",
            intersect: false
        },
        plugins: {
            legend: {
                display: isForPrint,
                position: "top",
                align: "start",
                labels: {
                    usePointStyle: true,
                    pointStyle: "line",
                    boxWidth: 20,
                    padding: 14,
                    color: "#1E293B",
                    font: {
                        family: "'Inter', sans-serif",
                        size: 11,
                        weight: "600"
                    }
                }
            },
            tooltip: {
                backgroundColor: "#0F172A",
                titleColor: "#F8FAFC",
                bodyColor: "#E2E8F0",
                padding: 10,
                cornerRadius: 6,
                usePointStyle: true,
                titleFont: {
                    family: "'JetBrains Mono', monospace",
                    size: 11
                },
                bodyFont: {
                    family: "'JetBrains Mono', monospace",
                    size: 11
                },
                callbacks: {
                    label: (ctx) => ` ${ctx.dataset.label}: ${Number(ctx.parsed.y).toLocaleString("id-ID")} ${unitLabel}`
                }
            }
        },
        scales: {
            x: {
                ticks: {
                    color: isForPrint ? "#475569" : "#94A3B8",
                    maxTicksLimit: isForPrint ? 10 : 7,
                    font: {
                        family: "'Inter', sans-serif",
                        size: 10
                    }
                },
                grid: {
                    display: isForPrint,
                    color: "#F1F5F9"
                },
                border: {
                    color: "#CBD5E1"
                }
            },
            y: {
                ticks: {
                    color: isForPrint ? "#475569" : "#94A3B8",
                    font: {
                        family: "'Inter', sans-serif",
                        size: 10
                    }
                },
                grid: {
                    color: "#E2E8F0"
                },
                border: {
                    display: false
                }
            }
        },
        elements: {
            point: {
                radius: 0,
                hoverRadius: 4,
                hitRadius: 10,
                borderWidth: 0
            },
            line: {
                tension: 0.35,
                fill: false
            }
        }
    };
}

function buildMiniDonutOptions() {
    return {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "68%",
        plugins: {
            legend: { display: false },
            tooltip: { enabled: false }
        }
    };
}

function initCharts() {
    if (typeof Chart === "undefined") return;

    chartDonut1 = new Chart(document.getElementById("chartDonut1").getContext("2d"), {
        type: "doughnut",
        data: {
            labels: ["Blokir IR", "IR Lolos"],
            datasets: [{
                data: [23.2, 76.8],
                backgroundColor: ["#BE123C", "#F1F5F9"],
                borderWidth: 0
            }]
        },
        options: buildMiniDonutOptions()
    });

    chartDonut2 = new Chart(document.getElementById("chartDonut2").getContext("2d"), {
        type: "doughnut",
        data: {
            labels: ["Blokir IR", "IR Lolos"],
            datasets: [{
                data: [79.2, 20.8],
                backgroundColor: ["#0F766E", "#F1F5F9"],
                borderWidth: 0
            }]
        },
        options: buildMiniDonutOptions()
    });

    chartTemp = new Chart(document.getElementById("chartTemp").getContext("2d"), {
        type: "line",
        data: {
            labels: [],
            datasets: [{
                label: `Dalam B1 (${APP_SETTINGS.specimen1})`,
                data: [],
                borderColor: "#BE123C",
                borderWidth: 2,
                fill: false
            }, {
                label: `Dalam B2 (${APP_SETTINGS.specimen2})`,
                data: [],
                borderColor: "#0F766E",
                borderWidth: 2,
                fill: false
            }, {
                label: "Luar Bilik 1",
                data: [],
                borderColor: "#64748B",
                borderDash: [5, 4],
                borderWidth: 1.6,
                fill: false
            }, {
                label: "Luar Bilik 2",
                data: [],
                borderColor: "#6366F1",
                borderDash: [2, 3],
                borderWidth: 1.6,
                fill: false
            }]
        },
        options: buildLineChartOptions("°C", false)
    });

    chartLux = new Chart(document.getElementById("chartLux").getContext("2d"), {
        type: "line",
        data: {
            labels: [],
            datasets: [{
                label: `Dalam B1 (${APP_SETTINGS.specimen1})`,
                data: [],
                borderColor: "#D97706",
                borderWidth: 2,
                fill: false
            }, {
                label: `Dalam B2 (${APP_SETTINGS.specimen2})`,
                data: [],
                borderColor: "#0284C7",
                borderWidth: 2,
                fill: false
            }, {
                label: "Luar Bilik 1",
                data: [],
                borderColor: "#64748B",
                borderDash: [5, 4],
                borderWidth: 1.6,
                fill: false
            }, {
                label: "Luar Bilik 2",
                data: [],
                borderColor: "#6366F1",
                borderDash: [2, 3],
                borderWidth: 1.6,
                fill: false
            }]
        },
        options: buildLineChartOptions("lx", false)
    });

    chartIR = new Chart(document.getElementById("chartIR").getContext("2d"), {
        type: "line",
        data: {
            labels: [],
            datasets: [{
                label: `Dalam B1 (${APP_SETTINGS.specimen1})`,
                data: [],
                borderColor: "#EA580C",
                borderWidth: 2,
                fill: false
            }, {
                label: `Dalam B2 (${APP_SETTINGS.specimen2})`,
                data: [],
                borderColor: "#0891B2",
                borderWidth: 2,
                fill: false
            }, {
                label: "Luar Bilik 1",
                data: [],
                borderColor: "#64748B",
                borderDash: [5, 4],
                borderWidth: 1.6,
                fill: false
            }, {
                label: "Luar Bilik 2",
                data: [],
                borderColor: "#6366F1",
                borderDash: [2, 3],
                borderWidth: 1.6,
                fill: false
            }]
        },
        options: buildLineChartOptions("counts", false)
    });

    chartAnalytics = new Chart(document.getElementById("chartAnalytics").getContext("2d"), {
        type: "bar",
        data: {
            labels: ["Luar Bilik 1", "Dalam Bilik 1", "Luar Bilik 2", "Dalam Bilik 2"],
            datasets: [{
                label: "Minimum (°C)",
                data: [0, 0, 0, 0],
                backgroundColor: "#94A3B8",
                borderRadius: 4
            }, {
                label: "Rata-Rata (°C)",
                data: [0, 0, 0, 0],
                backgroundColor: "#1D4ED8",
                borderRadius: 4
            }, {
                label: "Maksimum (°C)",
                data: [0, 0, 0, 0],
                backgroundColor: "#BE123C",
                borderRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: "top",
                    labels: {
                        usePointStyle: true,
                        boxWidth: 8,
                        font: { size: 11, weight: "500" }
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: false,
                    ticks: {
                        callback: (v) => v + " °C",
                        font: { size: 10 }
                    },
                    grid: { color: "#F1F5F9" }
                },
                x: {
                    grid: { display: false },
                    ticks: { font: { size: 11, weight: "500" } }
                }
            }
        }
    });
}

function refreshDashboardCharts() {
    if (!chartTemp || !chartLux || !chartIR) return;
    const mode = document.getElementById("dash-chart-window").value;
    const nowMs = Date.now();
    let subset = historyRecords;

    if (mode === "latest") {
        subset = historyRecords.slice(-APP_SETTINGS.maxPoints);
    } else if (mode === "5") {
        subset = historyRecords.filter(r => (nowMs - r.tsMs) <= 5 * 60 * 1000);
    } else if (mode === "30") {
        subset = historyRecords.filter(r => (nowMs - r.tsMs) <= 30 * 60 * 1000);
    }

    const labels = subset.map(r => r.time);

    chartTemp.data.labels = labels;
    chartTemp.data.datasets[0].data = subset.map(r => r.k1.t_in);
    chartTemp.data.datasets[1].data = subset.map(r => r.k2.t_in);
    chartTemp.data.datasets[2].data = subset.map(r => r.k1.t_out);
    chartTemp.data.datasets[3].data = subset.map(r => r.k2.t_out);
    chartTemp.update("none");

    chartLux.data.labels = labels;
    chartLux.data.datasets[0].data = subset.map(r => r.k1.lux_in);
    chartLux.data.datasets[1].data = subset.map(r => r.k2.lux_in);
    chartLux.data.datasets[2].data = subset.map(r => r.k1.lux_out);
    chartLux.data.datasets[3].data = subset.map(r => r.k2.lux_out);
    chartLux.update("none");

    chartIR.data.labels = labels;
    chartIR.data.datasets[0].data = subset.map(r => r.k1.ir_in);
    chartIR.data.datasets[1].data = subset.map(r => r.k2.ir_in);
    chartIR.data.datasets[2].data = subset.map(r => r.k1.ir_out);
    chartIR.data.datasets[3].data = subset.map(r => r.k2.ir_out);
    chartIR.update("none");
}

function toggleChartPause() {
    chartsPaused = !chartsPaused;
    const btn = document.getElementById("btn-pause-charts");
    if (chartsPaused) {
        btn.className = "inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-md bg-amber-100 text-amber-900 border border-amber-300 transition";
        btn.innerHTML = `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"/><path stroke-linecap="round" stroke-linejoin="round" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg><span>Lanjutkan Grafik</span>`;
        showToast("Grafik dijeda untuk inspeksi titik data (perekaman tetap berjalan).", "info");
    } else {
        btn.className = "inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-md bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 transition";
        btn.innerHTML = `<svg class="w-3.5 h-3.5 text-slate-600" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg><span>Jeda Grafik</span>`;
        refreshDashboardCharts();
        showToast("Pembaruan grafik real-time dilanjutkan.", "info");
    }
}

function renderOffscreenChartPNG(labels, datasets, unitLabel) {
    const canvas = document.createElement("canvas");
    canvas.width = 1100;
    canvas.height = 320;
    const ctx = canvas.getContext("2d");

    const tempChart = new Chart(ctx, {
        type: "line",
        data: { labels, datasets },
        options: buildLineChartOptions(unitLabel, true)
    });

    const dataUrl = canvas.toDataURL("image/png", 1.0);
    tempChart.destroy();
    return dataUrl;
}

function downsampleRecordsForTable(records, intervalOption) {
    if (intervalOption === "all") {
        return records.slice(-120);
    }
    const stepMs = parseInt(intervalOption, 10) * 60 * 1000;
    const sampled = [];
    let lastBucket = -1;
    for (const r of records) {
        const bucket = Math.floor(r.tsMs / stepMs);
        if (bucket !== lastBucket) {
            sampled.push(r);
            lastBucket = bucket;
        }
    }
    return sampled.slice(-120);
}

function executePrintCharts() {
    const includeTemp = document.getElementById("chk-print-temp").checked;
    const includeLux = document.getElementById("chk-print-lux").checked;
    const includeIR = document.getElementById("chk-print-ir").checked;
    const includeTable = document.getElementById("chk-print-table").checked;

    if (!includeTemp && !includeLux && !includeIR && !includeTable) {
        showToast("Pilih minimal satu grafik atau tabel untuk dicetak.", "warning");
        return;
    }

    const {
        error,
        records,
        markers,
        startDate,
        endDate,
        startTime,
        endTime
    } = getFilteredPrintRecords();

    if (error) {
        showToast(error, "warning");
        return;
    }
    if (records.length === 0) {
        showToast("Tidak ada data pada rentang tanggal yang dipilih.", "warning");
        return;
    }

    const multiDay = startDate !== endDate;
    const labels = records.map(r => multiDay ? `${r.dateISO.slice(5)} ${r.time.slice(0, 5)}` : r.time);
    const chartsHtmlBlocks = [];

    if (includeTemp) {
        const tempImg = renderOffscreenChartPNG(labels, [{
            label: `Dalam B1 (${APP_SETTINGS.specimen1})`,
            data: records.map(r => r.k1.t_in),
            borderColor: "#BE123C",
            borderWidth: 2.2,
            fill: false
        }, {
            label: `Dalam B2 (${APP_SETTINGS.specimen2})`,
            data: records.map(r => r.k2.t_in),
            borderColor: "#0F766E",
            borderWidth: 2.2,
            fill: false
        }, {
            label: "Luar Bilik 1",
            data: records.map(r => r.k1.t_out),
            borderColor: "#64748B",
            borderDash: [5, 4],
            borderWidth: 1.8,
            fill: false
        }, {
            label: "Luar Bilik 2",
            data: records.map(r => r.k2.t_out),
            borderColor: "#6366F1",
            borderDash: [2, 3],
            borderWidth: 1.8,
            fill: false
        }], "°C");

        chartsHtmlBlocks.push(`
            <div class="print-chart-block border border-slate-300 rounded-lg p-3.5 mb-4">
                <div class="flex justify-between items-center mb-1.5">
                    <div class="text-xs font-bold text-slate-900">1. Grafik Profil Suhu Ruang Luar &amp; Dalam Bilik (Sensor DS18B20)</div>
                    <div class="text-[10px] font-mono text-slate-500">Satuan: Derajat Celcius (°C)</div>
                </div>
                <img src="${tempImg}" class="print-wait-img w-full h-auto block" alt="Grafik Suhu" />
            </div>
        `);
    }

    if (includeLux) {
        const luxImg = renderOffscreenChartPNG(labels, [{
            label: `Dalam B1 (${APP_SETTINGS.specimen1})`,
            data: records.map(r => r.k1.lux_in),
            borderColor: "#D97706",
            borderWidth: 2.2,
            fill: false
        }, {
            label: `Dalam B2 (${APP_SETTINGS.specimen2})`,
            data: records.map(r => r.k2.lux_in),
            borderColor: "#0284C7",
            borderWidth: 2.2,
            fill: false
        }, {
            label: "Luar Bilik 1",
            data: records.map(r => r.k1.lux_out),
            borderColor: "#64748B",
            borderDash: [5, 4],
            borderWidth: 1.8,
            fill: false
        }, {
            label: "Luar Bilik 2",
            data: records.map(r => r.k2.lux_out),
            borderColor: "#6366F1",
            borderDash: [2, 3],
            borderWidth: 1.8,
            fill: false
        }], "lx");

        chartsHtmlBlocks.push(`
            <div class="print-chart-block border border-slate-300 rounded-lg p-3.5 mb-4">
                <div class="flex justify-between items-center mb-1.5">
                    <div class="text-xs font-bold text-slate-900">2. Grafik Tren Iluminasi Cahaya Tampak (Sensor BH1750)</div>
                    <div class="text-[10px] font-mono text-slate-500">Satuan: Lux (lx)</div>
                </div>
                <img src="${luxImg}" class="print-wait-img w-full h-auto block" alt="Grafik Cahaya Tampak" />
            </div>
        `);
    }

    if (includeIR) {
        const irImg = renderOffscreenChartPNG(labels, [{
            label: `Dalam B1 (${APP_SETTINGS.specimen1})`,
            data: records.map(r => r.k1.ir_in),
            borderColor: "#EA580C",
            borderWidth: 2.2,
            fill: false
        }, {
            label: `Dalam B2 (${APP_SETTINGS.specimen2})`,
            data: records.map(r => r.k2.ir_in),
            borderColor: "#0891B2",
            borderWidth: 2.2,
            fill: false
        }, {
            label: "Luar Bilik 1",
            data: records.map(r => r.k1.ir_out),
            borderColor: "#64748B",
            borderDash: [5, 4],
            borderWidth: 1.8,
            fill: false
        }, {
            label: "Luar Bilik 2",
            data: records.map(r => r.k2.ir_out),
            borderColor: "#6366F1",
            borderDash: [2, 3],
            borderWidth: 1.8,
            fill: false
        }], "counts");

        chartsHtmlBlocks.push(`
            <div class="print-chart-block border border-slate-300 rounded-lg p-3.5 mb-4">
                <div class="flex justify-between items-center mb-1.5">
                    <div class="text-xs font-bold text-slate-900">3. Grafik Tren Radiasi Inframerah (Sensor TSL2591)</div>
                    <div class="text-[10px] font-mono text-slate-500">Satuan: IR Counts</div>
                </div>
                <img src="${irImg}" class="print-wait-img w-full h-auto block" alt="Grafik Inframerah" />
            </div>
        `);
    }

    let dataTableHtml = "";
    if (includeTable) {
        const intervalOpt = document.getElementById("print-table-interval").value;
        const tableRows = downsampleRecordsForTable(records, intervalOpt);
        const intervalDesc = intervalOpt === "all" ? "Semua Sampel (Maks. 120 baris)" : `Interval ${intervalOpt} Menit`;

        dataTableHtml = `
            <div class="${chartsHtmlBlocks.length > 0 ? 'print-page-break' : ''} mt-4 border border-slate-300 rounded-md overflow-hidden">
                <div class="bg-slate-100 border-b border-slate-300 px-3 py-2 flex justify-between items-center">
                    <span class="text-xs font-bold text-slate-900">Lampiran Data Pengukuran (${intervalDesc})</span>
                    <span class="text-[10px] font-mono text-slate-600">${tableRows.length} baris ditampilkan</span>
                </div>
                <table class="w-full text-left border-collapse text-[10px] font-mono">
                    <thead class="bg-slate-50 border-b border-slate-300 text-slate-700">
                        <tr>
                            <th class="py-1.5 px-2">Tanggal &amp; Jam</th>
                            <th class="py-1.5 px-2">B1 Suhu (L/D)</th>
                            <th class="py-1.5 px-2">B1 Lux (L/D)</th>
                            <th class="py-1.5 px-2">B1 IR (L/D)</th>
                            <th class="py-1.5 px-2">B2 Suhu (L/D)</th>
                            <th class="py-1.5 px-2">B2 Lux (L/D)</th>
                            <th class="py-1.5 px-2">B2 IR (L/D)</th>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-200">
                        ${tableRows.map(r => `
                            <tr>
                                <td class="py-1 px-2">${r.dateISO} ${r.time}</td>
                                <td class="py-1 px-2">${Number(r.k1.t_out).toFixed(1)}° / <strong>${Number(r.k1.t_in).toFixed(1)}°</strong></td>
                                <td class="py-1 px-2">${Math.round(r.k1.lux_out)} / <strong>${Math.round(r.k1.lux_in)}</strong></td>
                                <td class="py-1 px-2">${Math.round(r.k1.ir_out)} / <strong>${Math.round(r.k1.ir_in)}</strong></td>
                                <td class="py-1 px-2">${Number(r.k2.t_out).toFixed(1)}° / <strong>${Number(r.k2.t_in).toFixed(1)}°</strong></td>
                                <td class="py-1 px-2">${Math.round(r.k2.lux_out)} / <strong>${Math.round(r.k2.lux_in)}</strong></td>
                                <td class="py-1 px-2">${Math.round(r.k2.ir_out)} / <strong>${Math.round(r.k2.ir_in)}</strong></td>
                            </tr>
                        `).join("")}
                    </tbody>
                </table>
            </div>
        `;
    }

    let markersHtml = "";
    if (markers.length > 0) {
        markersHtml = `
            <div class="mb-4 border border-slate-300 rounded-md overflow-hidden">
                <div class="bg-slate-100 border-b border-slate-300 px-3 py-1.5 text-[11px] font-bold text-slate-800">
                    Catatan Kondisi Lapangan Selama Rentang Pengujian
                </div>
                <table class="w-full text-left border-collapse text-[10.5px]">
                    <tbody class="divide-y divide-slate-200">
                        ${markers.map(m => `
                            <tr>
                                <td class="py-1 px-3 font-mono text-slate-600 w-40">${m.dateISO} ${m.time}</td>
                                <td class="py-1 px-3 font-semibold text-slate-800">${m.note}</td>
                                <td class="py-1 px-3 font-mono text-slate-500">${m.snapshot}</td>
                            </tr>
                        `).join("")}
                    </tbody>
                </table>
            </div>
        `;
    }

    const sT1 = calcStats(records.map(r => Number(r.k1.t_in)));
    const sT2 = calcStats(records.map(r => Number(r.k2.t_in)));
    const sLux1 = calcStats(records.map(r => Number(r.k1.lux_in)));
    const sLux2 = calcStats(records.map(r => Number(r.k2.lux_in)));
    const sIr1 = calcStats(records.map(r => Number(r.k1.ir_in)));
    const sIr2 = calcStats(records.map(r => Number(r.k2.ir_in)));

    const reportTitle = document.getElementById("print-report-title").value.trim() || "Laporan Pengujian Karakteristik Termal & Optik Bilik Kaca";
    const unandLogoSrc = document.getElementById("img-logo-unand").src;
    const kmLogoSrc = document.getElementById("img-logo-km").src;
    const printedAt = new Date().toLocaleString("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
    }) + " WIB";

    const rangeLabel = startDate === endDate
        ? `${formatIndoDateFromISO(startDate)} (${startTime} – ${endTime} WIB)`
        : `${formatIndoDateFromISO(startDate)} ${startTime} WIB s/d ${formatIndoDateFromISO(endDate)} ${endTime} WIB`;

    const container = document.getElementById("print-report-container");
    container.innerHTML = `
        <div class="flex items-center justify-between border-b-2 border-slate-800 pb-3 mb-4">
            <div class="flex items-center gap-3.5">
                <img src="${unandLogoSrc}" alt="Logo Universitas Andalas" class="print-wait-img h-12 w-auto object-contain" />
                <div class="h-8 w-px bg-slate-300"></div>
                <img src="${kmLogoSrc}" alt="Logo Kampus Merdeka" class="print-wait-img h-10 w-auto object-contain" />
                <div class="ml-1">
                    <div class="text-[11px] font-bold uppercase tracking-wider text-slate-600">Departemen Teknik Elektro — Fakultas Teknik</div>
                    <div class="text-sm font-bold text-slate-900">Universitas Andalas (UNAND)</div>
                    <div class="text-[11px] text-slate-500">Sistem Monitoring Karakteristik Termal &amp; Optik Bilik Kaca</div>
                </div>
            </div>
            <div class="text-right text-[10px] text-slate-500 font-mono">
                <div>Dicetak: ${printedAt}</div>
                <div>Total Sampel: ${records.length} titik</div>
            </div>
        </div>

        <div class="mb-4 bg-slate-50 border border-slate-300 rounded-md px-4 py-2.5">
            <div class="text-sm font-bold text-slate-900">${reportTitle}</div>
            <div class="text-xs text-slate-700 mt-0.5">
                <span class="font-semibold">Rentang Tanggal Data:</span> ${rangeLabel}
            </div>
            <div class="text-[11px] text-slate-600 mt-1 flex flex-wrap gap-x-6">
                <span><strong>Bilik Kaca 1:</strong> ${APP_SETTINGS.specimen1}</span>
                <span><strong>Bilik Kaca 2:</strong> ${APP_SETTINGS.specimen2}</span>
            </div>
        </div>

        <div class="mb-4 border border-slate-300 rounded-md overflow-hidden">
            <table class="w-full text-left border-collapse text-[11px]">
                <thead class="bg-slate-100 border-b border-slate-300 text-slate-700">
                    <tr>
                        <th class="py-1.5 px-3 font-semibold">Parameter Dalam Bilik</th>
                        <th class="py-1.5 px-3 font-semibold">Bilik 1: ${APP_SETTINGS.specimen1} (Min / Rata / Maks)</th>
                        <th class="py-1.5 px-3 font-semibold">Bilik 2: ${APP_SETTINGS.specimen2} (Min / Rata / Maks)</th>
                    </tr>
                </thead>
                <tbody class="divide-y divide-slate-200 font-mono">
                    <tr>
                        <td class="py-1.5 px-3 font-sans font-medium text-slate-800">Suhu Udara Dalam (°C)</td>
                        <td class="py-1.5 px-3">${sT1.min.toFixed(1)} / <strong>${sT1.avg.toFixed(2)}</strong> / ${sT1.max.toFixed(1)} °C</td>
                        <td class="py-1.5 px-3">${sT2.min.toFixed(1)} / <strong>${sT2.avg.toFixed(2)}</strong> / ${sT2.max.toFixed(1)} °C</td>
                    </tr>
                    <tr>
                        <td class="py-1.5 px-3 font-sans font-medium text-slate-800">Cahaya Tampak (Lux)</td>
                        <td class="py-1.5 px-3">${Math.round(sLux1.min)} / <strong>${Math.round(sLux1.avg)}</strong> / ${Math.round(sLux1.max)} lx</td>
                        <td class="py-1.5 px-3">${Math.round(sLux2.min)} / <strong>${Math.round(sLux2.avg)}</strong> / ${Math.round(sLux2.max)} lx</td>
                    </tr>
                    <tr>
                        <td class="py-1.5 px-3 font-sans font-medium text-slate-800">Radiasi Inframerah (Counts)</td>
                        <td class="py-1.5 px-3">${Math.round(sIr1.min)} / <strong>${Math.round(sIr1.avg)}</strong> / ${Math.round(sIr1.max)}</td>
                        <td class="py-1.5 px-3">${Math.round(sIr2.min)} / <strong>${Math.round(sIr2.avg)}</strong> / ${Math.round(sIr2.max)}</td>
                    </tr>
                </tbody>
            </table>
        </div>

        ${markersHtml}
        <div>${chartsHtmlBlocks.join("")}</div>
        ${dataTableHtml}

        <div class="mt-4 pt-2 border-t border-slate-300 flex justify-between text-[10px] text-slate-500">
            <span>Tim Pengembang: Ferdi Arbiansyah, Siti Suvira dan Ahmad Fauzi Hamdhani</span>
            <span>Teknik Elektro — Universitas Andalas</span>
        </div>
    `;

    closePrintModal();

    const imgs = Array.from(container.querySelectorAll("img.print-wait-img"));
    const loadPromises = imgs.map(img => {
        if (img.complete) return Promise.resolve();
        return new Promise(resolve => {
            img.onload = resolve;
            img.onerror = resolve;
        });
    });

    Promise.all(loadPromises).then(() => {
        setTimeout(() => {
            window.print();
        }, 120);
    });
}