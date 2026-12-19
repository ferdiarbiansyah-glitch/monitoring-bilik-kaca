/* ==========================================================
   INISIALISASI APLIKASI, TRANSPARANSI LOGO & SIKLUS TIMER
   ========================================================== */

function makeLogoTransparent(imgId) {
    const img = document.getElementById(imgId);
    if (!img) return;

    const process = () => {
        try {
            const w = img.naturalWidth;
            const h = img.naturalHeight;
            if (!w || !h) return;

            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0);

            const imgData = ctx.getImageData(0, 0, w, h);
            const d = imgData.data;
            const visited = new Uint8Array(w * h);
            const queue = [];

            const isBlack = (idx) => d[idx] < 35 && d[idx + 1] < 35 && d[idx + 2] < 35;
            const pushIfBlack = (x, y) => {
                const pos = y * w + x;
                if (!visited[pos] && isBlack(pos * 4)) {
                    visited[pos] = 1;
                    queue.push(pos);
                }
            };

            for (let x = 0; x < w; x++) {
                pushIfBlack(x, 0);
                pushIfBlack(x, h - 1);
            }
            for (let y = 0; y < h; y++) {
                pushIfBlack(0, y);
                pushIfBlack(w - 1, y);
            }

            while (queue.length > 0) {
                const pos = queue.pop();
                d[pos * 4 + 3] = 0;
                const x = pos % w;
                const y = (pos - x) / w;
                if (x > 0) pushIfBlack(x - 1, y);
                if (x < w - 1) pushIfBlack(x + 1, y);
                if (y > 0) pushIfBlack(x, y - 1);
                if (y < h - 1) pushIfBlack(x, y + 1);
            }

            ctx.putImageData(imgData, 0, 0);
            img.src = canvas.toDataURL("image/png");
        } catch (e) {
            console.warn("Lewati pemrosesan transparansi logo:", e);
        }
    };

    if (img.complete) process();
    else img.addEventListener("load", process, { once: true });
}

function updateLiveClock() {
    const now = new Date();
    const clockEl = document.getElementById("sidebar-clock");
    if (clockEl) {
        clockEl.innerText = formatClockWIB(now.getTime());
    }

    const timerEl = document.getElementById("elapsed-timer");
    if (timerEl) {
        timerEl.innerText = formatDuration(now.getTime() - sessionStartMs);
    }

    updateSyncStatusEachSecond(now.getTime());
    updateSubBab212Panel(now);
}

document.addEventListener("DOMContentLoaded", () => {
    makeLogoTransparent("logo-unand");
    makeLogoTransparent("logo-mbkm");

    loadPersistedData();
    updateCountersUI();
    applySpecimenNamesUI();
    initCharts();
    renderDashboardCards();
    initMqttConnection();
    updateLiveClock();

    // Siklus jam WIB, umur sinkronisasi & kalkulasi geometri surya setiap 1 detik
    setInterval(updateLiveClock, 1000);

    // Siklus simulasi sensor & pencatatan sampel berkala (hanya saat mode simulasi aktif)
    let tickCounter = 0;
    setInterval(() => {
        if (!simulationEnabled) return;
        stepSimulationData();
        tickCounter++;
        if (tickCounter >= APP_SETTINGS.syncIntervalSec) {
            tickCounter = 0;
            recordSimulationSample();
        }
    }, 1000);
});