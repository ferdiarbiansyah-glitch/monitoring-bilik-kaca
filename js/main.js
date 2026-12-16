// ==========================================
// ENTRY POINT UTAMA, JAM WIB REAL-TIME, WATCHDOG & LOGO
// ==========================================
function formatDuration(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const h = String(Math.floor(totalSec / 3600)).padStart(2, "0");
    const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, "0");
    const s = String(totalSec % 60).padStart(2, "0");
    return `${h}:${m}:${s}`;
}

function updateLiveClock() {
    const now = new Date();
    const nowMs = now.getTime();
    const nowTimeStr = now.toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false
    });

    document.getElementById("live-clock").innerText = nowTimeStr + " WIB";
    document.getElementById("live-date").innerText = now.toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
    document.getElementById("elapsed-timer").innerText = formatDuration(nowMs - sessionStartMs);

    // Watchdog Bilik 1
    if (lastUpdateK1) {
        const diff1 = Math.floor((nowMs - lastUpdateK1) / 1000);
        const el1 = document.getElementById("ago-k1");
        el1.innerText = `Sinkronisasi terakhir: ${diff1} dtk lalu`;
        el1.className = diff1 > 25 ? "text-[11px] text-rose-600 font-medium mt-0.5 tabular-nums" : "text-[11px] text-emerald-700 mt-0.5 tabular-nums";
        const devAgo1 = document.getElementById("dev-ago-k1");
        if (devAgo1) devAgo1.innerText = `${diff1} detik lalu`;

        if (!isDemo && (nowMs - lastUpdateK1) > WATCHDOG_TIMEOUT_MS && nodeStats.k1.online) {
            nodeStats.k1.online = false;
            recordSystemAlert(nowTimeStr, "CRITICAL", "Node ESP32 #1", `Bilik Kaca 1 terputus (> ${WATCHDOG_TIMEOUT_MS / 1000} detik tanpa paket MQTT)`);
            updateNodeBadgesUI();
        }
    }

    // Watchdog Bilik 2
    if (lastUpdateK2) {
        const diff2 = Math.floor((nowMs - lastUpdateK2) / 1000);
        const el2 = document.getElementById("ago-k2");
        el2.innerText = `Sinkronisasi terakhir: ${diff2} dtk lalu`;
        el2.className = diff2 > 25 ? "text-[11px] text-rose-600 font-medium mt-0.5 tabular-nums" : "text-[11px] text-emerald-700 mt-0.5 tabular-nums";
        const devAgo2 = document.getElementById("dev-ago-k2");
        if (devAgo2) devAgo2.innerText = `${diff2} detik lalu`;

        if (!isDemo && (nowMs - lastUpdateK2) > WATCHDOG_TIMEOUT_MS && nodeStats.k2.online) {
            nodeStats.k2.online = false;
            recordSystemAlert(nowTimeStr, "CRITICAL", "Node ESP32 #2", `Bilik Kaca 2 terputus (> ${WATCHDOG_TIMEOUT_MS / 1000} detik tanpa paket MQTT)`);
            updateNodeBadgesUI();
        }
    }
}

function resetSessionClockOnly() {
    sessionStartMs = Date.now();
    localStorage.setItem(STORAGE_KEYS.sessionStart, String(sessionStartMs));
    updateLiveClock();
    showToast("Penghitung durasi sesi dimulai ulang.", "info");
}

function makeLogoTransparent(imgId) {
    const img = document.getElementById(imgId);
    if (!img) return;
    const process = () => {
        try {
            const w = img.naturalWidth,
                h = img.naturalHeight;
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
                const x = pos % w,
                    y = (pos - x) / w;
                if (x > 0) pushIfBlack(x - 1, y);
                if (x < w - 1) pushIfBlack(x + 1, y);
                if (y > 0) pushIfBlack(x, y - 1);
                if (y < h - 1) pushIfBlack(x, y + 1);
            }

            ctx.putImageData(imgData, 0, 0);
            img.src = canvas.toDataURL("image/png");
        } catch (err) {
            // Fallback aman jika dijalankan tanpa HTTP server
        }
    };
    if (img.complete) process();
    else img.addEventListener("load", process, { once: true });
}

window.addEventListener("online", updateStatusUI);
window.addEventListener("offline", updateStatusUI);

window.addEventListener("DOMContentLoaded", () => {
    makeLogoTransparent("img-logo-unand");
    makeLogoTransparent("img-logo-km");
    loadPersistedData();
    populateSettingsForm();
    updateLiveClock();
    setInterval(updateLiveClock, 1000);

    try {
        initCharts();
        applySpecimenNamesUI();
        refreshDashboardCharts();
    } catch (e) {
        console.error("Chart init error:", e);
    }

    startLiveSyncScheduler();
    startDemo();
    updateStatusUI();
    initMQTT();
});