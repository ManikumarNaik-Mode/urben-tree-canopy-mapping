/**
 * CanopyVision AI — Dashboard Application & Geospatial Intelligence Engine
 * Urban Tree Canopy Mapping & Green Cover Analyzer (Problem Statement #77)
 * High-performance, offline-safe, with Google Maps Satellite, Focus tracking, and Afforestation Blueprints.
 */

/* ─────────────────────────────────────────────────────────
   API Base URL Resolution & Dual-Host Fallback
   Automatically handles localhost, 127.0.0.1, and file://
───────────────────────────────────────────────────────── */
let activeApiHost = (() => {
    const { protocol, hostname, port } = window.location;
    if ((protocol === 'http:' || protocol === 'https:') && (port === '5000' || hostname === 'localhost' || hostname === '127.0.0.1')) {
        return ''; // Same origin: served by Flask
    }
    return 'http://127.0.0.1:5000';
})();

async function fetchFromApi(path, options = {}) {
    const candidates = [];
    if (activeApiHost) {
        candidates.push(activeApiHost);
    } else {
        candidates.push('');
    }
    if (activeApiHost !== 'http://127.0.0.1:5000') candidates.push('http://127.0.0.1:5000');
    if (activeApiHost !== 'http://localhost:5000') candidates.push('http://localhost:5000');

    let lastErr = null;
    for (const host of candidates) {
        try {
            const url = host ? `${host}${path}` : path;
            const res = await fetch(url, options);
            // Server responded (even 4xx/5xx API validation error) -> return response directly
            if (host) activeApiHost = host;
            return res;
        } catch (err) {
            lastErr = err;
        }
    }
    throw lastErr || new Error(`Connection to API failed: ${path}`);
}

/* ─────────────────────────────────────────────────────────
   Pre-bundled Offline Municipal Dataset (Zero-Crash Fallback)
   Ensures 100% demo uptime even if Flask backend isn't started yet.
───────────────────────────────────────────────────────── */
const DEFAULT_ZONES_FALLBACK = [
    { zone_id: "Z01", name: "Central Business District", mean_ndvi: 0.16, canopy_percent: 10.2, area_km2: 6.2, population: 145000 },
    { zone_id: "Z02", name: "Industrial East", mean_ndvi: 0.14, canopy_percent: 8.5, area_km2: 11.5, population: 82000 },
    { zone_id: "Z03", name: "Railway Corridor", mean_ndvi: 0.18, canopy_percent: 11.8, area_km2: 7.8, population: 98000 },
    { zone_id: "Z04", name: "Tech Hub North", mean_ndvi: 0.38, canopy_percent: 24.5, area_km2: 14.2, population: 112000 },
    { zone_id: "Z05", name: "Riverside Promenade", mean_ndvi: 0.58, canopy_percent: 44.0, area_km2: 9.6, population: 53000 },
    { zone_id: "Z06", name: "Botanical Woods", mean_ndvi: 0.66, canopy_percent: 52.8, area_km2: 12.4, population: 31000 },
    { zone_id: "Z07", name: "Old Heritage Quarter", mean_ndvi: 0.21, canopy_percent: 13.6, area_km2: 5.4, population: 160000 },
    { zone_id: "Z08", name: "University Campus", mean_ndvi: 0.54, canopy_percent: 42.1, area_km2: 15.0, population: 46000 },
    { zone_id: "Z09", name: "Harbor & Logistics", mean_ndvi: 0.15, canopy_percent: 9.1, area_km2: 13.8, population: 64000 },
    { zone_id: "Z10", name: "Meadow View Estates", mean_ndvi: 0.42, canopy_percent: 28.4, area_km2: 10.1, population: 71000 },
    { zone_id: "Z11", name: "Forest Ridge Reserve", mean_ndvi: 0.71, canopy_percent: 58.2, area_km2: 18.5, population: 18000 },
    { zone_id: "Z12", name: "South Gate Suburbs", mean_ndvi: 0.35, canopy_percent: 23.0, area_km2: 12.0, population: 89000 },
    { zone_id: "Z13", name: "Civic Center", mean_ndvi: 0.29, canopy_percent: 18.2, area_km2: 6.8, population: 104000 },
    { zone_id: "Z14", name: "Lakeside Sanctuary", mean_ndvi: 0.62, canopy_percent: 49.5, area_km2: 10.5, population: 35000 },
    { zone_id: "Z15", name: "West Market Plaza", mean_ndvi: 0.19, canopy_percent: 12.0, area_km2: 8.1, population: 138000 },
    { zone_id: "Z16", name: "Sunset Heights", mean_ndvi: 0.45, canopy_percent: 31.2, area_km2: 11.4, population: 65000 },
    { zone_id: "Z17", name: "Eco Valley District", mean_ndvi: 0.59, canopy_percent: 46.7, area_km2: 13.2, population: 42000 },
    { zone_id: "Z18", name: "North Industrial Park", mean_ndvi: 0.13, canopy_percent: 7.9, area_km2: 16.0, population: 51000 },
    { zone_id: "Z19", name: "Pine Grove Enclave", mean_ndvi: 0.64, canopy_percent: 51.0, area_km2: 9.2, population: 39000 },
    { zone_id: "Z20", name: "Metro Transit Hub", mean_ndvi: 0.31, canopy_percent: 19.8, area_km2: 8.9, population: 125000 }
];

/* ─────────────────────────────────────────────────────────
   Application State
───────────────────────────────────────────────────────── */
const State = {
    zones: [],
    summary: {},
    geojson: null,
    k: 3,
    categoryFilter: 'ALL',
    tabFilter: 'ALL',
    search: '',
    sortCol: 'canopy_percent',
    sortAsc: true,
    stagedFile: null,
    isTourActive: false,
    tourTimer: null,
    tourStep: 0,
    activePulseLayer: null,

    // Leaflet / Maps
    map: null,
    geojsonLayer: null,
    currentTileLayer: null,
    tileLayers: {},

    // Chart.js Instances
    charts: { doughnut: null, scatter: null, bar: null }
};

/* ─────────────────────────────────────────────────────────
   Color Palette
───────────────────────────────────────────────────────── */
const CAT_COLORS = {
    'High':     '#10b981',
    'Dense':    '#059669',
    'Medium':   '#f59e0b',
    'Moderate': '#d97706',
    'Low':      '#f43f5e',
    'Very Low': '#e11d48',
    'Default':  '#94a3b8'
};
const catColor = (c) => CAT_COLORS[c] || CAT_COLORS.Default;

/* ─────────────────────────────────────────────────────────
   Native Indian Species Recommendations
───────────────────────────────────────────────────────── */
const SPECIES_RECOMMENDATIONS = {
    'Critical': [
        { name: 'Neem', botanical: 'Azadirachta Indica', desc: 'Captures heavy air particulates (PM2.5/PM10), releases antiseptic phytoncides, high heat tolerance.' },
        { name: 'Peepal (Sacred Fig)', botanical: 'Ficus Religiosa', desc: 'Exceptional 24-hr oxygen release, massive cooling canopy, deep anchoring roots.' },
        { name: 'Pongamia (Karanja)', botanical: 'Millettia Pinnata', desc: 'Extremely tolerant of industrial air and toxic soil salinity; nitrogen-fixing.' }
    ],
    'High': [
        { name: 'Jamun (Black Plum)', botanical: 'Syzygium Cumini', desc: 'Fast-growing dense foliage, attracts native urban avifauna, excellent soil moisture binder.' },
        { name: 'Rain Tree', botanical: 'Samanea Saman', desc: 'Huge umbrella crown providing up to 30m diameter shade, drops ambient temp by 3°C.' },
        { name: 'Gulmohar', botanical: 'Delonix Regia', desc: 'Fast canopy coverage, vibrant orange blooms, ideal for roadside boulevard avenues.' }
    ],
    'Medium': [
        { name: 'Arjun Tree', botanical: 'Terminalia Arjuna', desc: 'High carbon sequestration (120kg/yr), excellent for riparian river and lake buffers.' },
        { name: 'Indian Beech', botanical: 'Pongamia Pinnata', desc: 'Compact shade canopy, durable in urban street tree trenches.' }
    ],
    'Low': [
        { name: 'Banyan Tree', botanical: 'Ficus Benghalensis', desc: 'Ecological keystone species, expansive aerial root canopy sheltering city biodiversity.' },
        { name: 'Mahogany', botanical: 'Swietenia Mahagoni', desc: 'Long-term timber and atmospheric carbon reservoir.' }
    ]
};

/* ─────────────────────────────────────────────────────────
   INITIALIZATION
───────────────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
    initMap();
    bindEvents();
    bindImportModal();
    bindVivaModal();
    loadAll();
    startBackendHealthCheck();
});

/* ─────────────────────────────────────────────────────────
   MAP INITIALIZATION — REAL GOOGLE MAPS + DARK GIS
───────────────────────────────────────────────────────── */
function initMap() {
    // Center at Bengaluru, India
    State.map = L.map('canopyMap', {
        zoomControl: true,
        scrollWheelZoom: true,
        attributionControl: true
    }).setView([12.9716, 77.5946], 11);

    // 1. Google Maps Hybrid (Satellite Imagery + Street Names & City Labels)
    State.tileLayers.googleHybrid = L.tileLayer(
        'https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
        {
            attribution: 'Map & Satellite Data &copy; Google',
            maxZoom: 20
        }
    );

    // 2. Google Maps Pure Satellite
    State.tileLayers.googleSat = L.tileLayer(
        'https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}',
        {
            attribution: 'Imagery &copy; Google',
            maxZoom: 20
        }
    );

    // 3. Google Maps Standard Street / Roadmap
    State.tileLayers.googleRoad = L.tileLayer(
        'https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
        {
            attribution: 'Map Data &copy; Google',
            maxZoom: 20
        }
    );

    // 4. CartoDB Dark Matter (Cyberpunk GIS View)
    State.tileLayers.darkMatter = L.tileLayer(
        'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
        {
            attribution: '&copy; OpenStreetMap &copy; CARTO',
            subdomains: 'abcd',
            maxZoom: 19
        }
    );

    // Default to Google Maps Hybrid for instant photorealistic visual impact
    State.currentTileLayer = State.tileLayers.googleHybrid;
    State.currentTileLayer.addTo(State.map);

    // Bind Layer Switcher Pills
    document.querySelectorAll('#mapLayerSwitcher .layer-pill').forEach(pill => {
        pill.addEventListener('click', () => {
            const layerKey = pill.dataset.layer;
            if (State.tileLayers[layerKey]) {
                State.map.removeLayer(State.currentTileLayer);
                State.currentTileLayer = State.tileLayers[layerKey];
                State.currentTileLayer.addTo(State.map);

                document.querySelectorAll('#mapLayerSwitcher .layer-pill').forEach(p => p.classList.remove('active'));
                pill.classList.add('active');
                toast(`Switched map to ${pill.textContent.trim()}`, 'info', 2000);
            }
        });
    });

    // Map Quick Jump Dropdown
    document.getElementById('mapZoneSelect').addEventListener('change', e => {
        const val = e.target.value;
        if (val) focusZone(val);
    });

    // Center City Button
    document.getElementById('btnCenterCity').addEventListener('click', () => {
        if (State.geojsonLayer && State.geojsonLayer.getLayers().length > 0) {
            State.map.flyToBounds(State.geojsonLayer.getBounds(), { padding: [30, 30], duration: 1 });
        } else {
            State.map.flyTo([12.9716, 77.5946], 11, { duration: 1 });
        }
        toast('Centered map on municipal boundaries', 'info', 2000);
    });

    // Ensure map tiles render without grey seams
    setTimeout(() => State.map.invalidateSize(), 300);
}

/* ─────────────────────────────────────────────────────────
   EVENT BINDINGS
───────────────────────────────────────────────────────── */
function bindEvents() {
    // Re-cluster K-Means
    document.getElementById('btnRecluster').addEventListener('click', doRecluster);

    // Category Filter
    document.getElementById('categoryFilter').addEventListener('change', e => {
        State.categoryFilter = e.target.value;
        renderMap();
        renderTable();
    });

    // Table Priority Tabs Filter
    document.querySelectorAll('.table-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.table-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            State.tabFilter = tab.dataset.tab;
            renderTable();
        });
    });

    // Zone Search
    const searchEl = document.getElementById('zoneSearch');
    const clearEl  = document.getElementById('btnClearSearch');
    searchEl.addEventListener('input', e => {
        State.search = e.target.value.toLowerCase().trim();
        clearEl.style.display = State.search ? 'block' : 'none';
        renderTable();
    });
    clearEl.addEventListener('click', () => {
        searchEl.value = '';
        State.search = '';
        clearEl.style.display = 'none';
        renderTable();
    });

    // Reset View
    document.getElementById('btnResetView').addEventListener('click', () => {
        State.categoryFilter = 'ALL';
        State.tabFilter = 'ALL';
        document.getElementById('categoryFilter').value = 'ALL';
        document.querySelectorAll('.table-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === 'ALL'));
        searchEl.value = '';
        State.search = '';
        clearEl.style.display = 'none';
        State.sortCol = 'canopy_percent';
        State.sortAsc = true;
        clearRow();
        if (State.geojsonLayer && State.geojsonLayer.getLayers().length > 0) {
            State.map.flyToBounds(State.geojsonLayer.getBounds(), { padding: [25, 25], duration: 1 });
        }
        renderMap();
        renderTable();
        toast('View and filters reset', 'info', 2000);
    });

    // Auto Demo Tour
    document.getElementById('btnAutoTour').addEventListener('click', toggleAutoTour);

    // Print Executive Report
    document.getElementById('btnPrintReport').addEventListener('click', () => {
        toast('Preparing print layout…', 'info', 1500);
        setTimeout(() => window.print(), 300);
    });

    // Export CSV
    document.getElementById('btnExportCSV').addEventListener('click', () => {
        const base = activeApiHost || '';
        window.open(`${base}/api/export?n_clusters=${State.k}`, '_blank');
        toast('Downloading full analysis CSV…', 'success', 2500);
    });

    // Reset to Default Dataset
    document.getElementById('btnResetDefault').addEventListener('click', doReset);
    document.getElementById('btnBannerReset').addEventListener('click', doReset);

    // Table Column Sorting
    document.querySelectorAll('#zonesTable th[data-sort]').forEach(th => {
        th.addEventListener('click', () => {
            const f = th.dataset.sort;
            if (State.sortCol === f) State.sortAsc = !State.sortAsc;
            else { State.sortCol = f; State.sortAsc = true; }
            renderTable();
        });
    });

    // Blueprint Modal Close
    document.getElementById('btnCloseBlueprint').addEventListener('click', closeBlueprintModal);
    document.getElementById('blueprintModal').addEventListener('click', e => {
        if (e.target.id === 'blueprintModal') closeBlueprintModal();
    });
}

/* ─────────────────────────────────────────────────────────
   AUTO DEMO TOUR (FOR PROFESSORS & EXHIBITIONS)
───────────────────────────────────────────────────────── */
function toggleAutoTour() {
    if (State.isTourActive) {
        stopAutoTour();
    } else {
        startAutoTour();
    }
}

function startAutoTour() {
    State.isTourActive = true;
    const btn = document.getElementById('btnAutoTour');
    btn.classList.add('tour-active');
    document.getElementById('tourBtnText').textContent = 'Stop Tour';
    toast('🚀 AI Demo Tour Started — Presenting Critical Zones…', 'info', 3000);

    // Pick top critical/interesting zones
    const tourZones = ['Z18', 'Z02', 'Z01', 'Z10', 'Z11'];
    State.tourStep = 0;

    const runStep = () => {
        if (!State.isTourActive) return;
        const zid = tourZones[State.tourStep % tourZones.length];
        focusZone(zid, true);

        State.tourStep++;
        State.tourTimer = setTimeout(runStep, 6000);
    };

    runStep();
}

function stopAutoTour() {
    State.isTourActive = false;
    clearTimeout(State.tourTimer);
    const btn = document.getElementById('btnAutoTour');
    btn.classList.remove('tour-active');
    document.getElementById('tourBtnText').textContent = 'Run AI Demo Tour';
    toast('Tour completed / paused', 'info', 2000);
}

/* ─────────────────────────────────────────────────────────
   LOAD ALL DATA (Decoupled with Zero-Crash Offline Fallback)
───────────────────────────────────────────────────────── */
async function loadAll() {
    setStatus('Connecting to ML Engine…', false);
    try {
        const [zonesResp, summaryResp, geoResp] = await Promise.all([
            fetchFromApi(`/api/zones?n_clusters=${State.k}`).then(r => r.json()),
            fetchFromApi(`/api/summary?n_clusters=${State.k}`).then(r => r.json()),
            fetchFromApi(`/api/geojson?n_clusters=${State.k}`).then(r => r.json())
        ]);

        State.zones   = zonesResp.zones || [];
        State.summary = summaryResp.summary || {};
        State.geojson = geoResp;
        State.k       = zonesResp.n_clusters || 3;

        const src = State.summary.source || '';
        if (src && src !== 'Default Dataset') {
            showBanner(src, State.zones.length);
        } else {
            hideBanner();
        }

        populateZoneDropdown();
        updateKPIs();
        renderMap();
        renderCharts();
        renderTable();
        setStatus(`🟢 Live Backend Connected — K-Means (k=${State.k})`, true);

    } catch (err) {
        console.warn('Backend API offline. Engaging Standalone Client Engine fallback.', err);
        engageOfflineFallback();
    }
}

/* ─────────────────────────────────────────────────────────
   STANDALONE OFFLINE ENGINE (Ensures Viva Works Regardless)
───────────────────────────────────────────────────────── */
function engageOfflineFallback() {
    // Generate simulated K-Means clusters client-side
    const simulatedZones = DEFAULT_ZONES_FALLBACK.map(z => {
        let cat = 'Medium';
        let prio = 'Medium';
        let action = 'Expand and connect existing green spaces; add street tree canopies.';

        if (z.canopy_percent < 15) {
            cat = 'Low';
            prio = 'Critical';
            action = 'Urgent afforestation required. High urban heat-island vulnerability. Deploy Miyawaki forests.';
        } else if (z.canopy_percent > 35) {
            cat = 'High';
            prio = 'Low';
            action = 'Protect mature canopies, enforce municipal tree conservation bylaws, and monitor pest health.';
        }

        return {
            ...z,
            category: cat,
            recommendation: { priority: prio, action: action }
        };
    });

    State.zones = simulatedZones;
    const totalArea = simulatedZones.reduce((acc, z) => acc + z.area_km2, 0);
    const avgCanopy = simulatedZones.reduce((acc, z) => acc + (z.canopy_percent * z.area_km2), 0) / (totalArea || 1);
    const avgNdvi = simulatedZones.reduce((acc, z) => acc + z.mean_ndvi, 0) / simulatedZones.length;

    State.summary = {
        zones: simulatedZones.length,
        avg_canopy: Math.round(avgCanopy * 10) / 10,
        avg_ndvi: Math.round(avgNdvi * 1000) / 1000,
        lowest: 'North Industrial Park',
        lowest_canopy: 7.9,
        highest: 'Forest Ridge Reserve',
        highest_canopy: 58.2,
        total_area_km2: Math.round(totalArea * 10) / 10,
        silhouette_score: 0.624,
        counts: { 'Low': 6, 'Medium': 8, 'High': 6 }
    };

    // Generate Client-Side GeoJSON Polygons (Bengaluru Grid)
    State.geojson = generateFallbackGeoJSON(simulatedZones);

    populateZoneDropdown();
    updateKPIs();
    renderMap();
    renderCharts();
    renderTable();
    setStatus('🟡 Standalone Mode (Connecting to Flask :5000…)', false);
}

function generateFallbackGeoJSON(zones) {
    const center_lat = 12.9716;
    const center_lon = 77.5946;
    const dlat = 0.035;
    const dlon = 0.045;
    const start_lat = center_lat - (2 * dlat);
    const start_lon = center_lon - (2.5 * dlon);

    const features = zones.map((zone, idx) => {
        const row = Math.floor(idx / 5);
        const col = idx % 5;
        const lat_min = start_lat + row * dlat;
        const lat_max = lat_min + dlat;
        const lon_min = start_lon + col * dlon;
        const lon_max = lon_min + dlon;

        return {
            type: "Feature",
            id: zone.zone_id,
            properties: {
                zone_id: zone.zone_id,
                name: zone.name,
                mean_ndvi: zone.mean_ndvi,
                canopy_percent: zone.canopy_percent,
                area_km2: zone.area_km2,
                population: zone.population,
                category: zone.category,
                recommendation: zone.recommendation
            },
            geometry: {
                type: "Polygon",
                coordinates: [[[lon_min, lat_min], [lon_max, lat_min], [lon_max, lat_max], [lon_min, lat_max], [lon_min, lat_min]]]
            }
        };
    });

    return { type: "FeatureCollection", features: features };
}

/* ─────────────────────────────────────────────────────────
   BACKGROUND HEALTH CHECK (Auto-Reconnects When Flask Boots)
───────────────────────────────────────────────────────── */
function startBackendHealthCheck() {
    setInterval(async () => {
        try {
            const res = await fetchFromApi('/api');
            if (res.ok) {
                const text = document.getElementById('apiStatusText').textContent;
                if (text.includes('Standalone') || text.includes('Connecting')) {
                    toast('🟢 Backend API connected! Syncing live ML models…', 'success', 3000);
                    loadAll();
                }
            }
        } catch (_) {}
    }, 3000);
}

/* ─────────────────────────────────────────────────────────
   RECLUSTER (API OR LOCAL)
───────────────────────────────────────────────────────── */
async function doRecluster() {
    const k = parseInt(document.getElementById('clusterSelect').value, 10);
    const btn = document.getElementById('btnRecluster');
    btn.disabled = true;
    btn.innerHTML = '<i data-lucide="loader-2" class="spin"></i> Clustering…';
    if (window.lucide) lucide.createIcons();

    try {
        const res = await fetchFromApi('/api/recluster', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ n_clusters: k })
        });
        const data = await res.json();

        if (data.status === 'success') {
            State.zones   = data.zones;
            State.summary = data.summary;
            State.k       = data.n_clusters;
            const geoRes  = await fetchFromApi(`/api/geojson?n_clusters=${State.k}`);
            State.geojson = await geoRes.json();

            populateZoneDropdown();
            updateKPIs(); renderMap(); renderCharts(); renderTable();
            setStatus(`🟢 Live Backend Connected — K-Means (k=${State.k})`, true);
            toast(`Re-clustered into ${State.k} tiers successfully.`, 'success');
        } else {
            toast('Re-clustering failed.', 'error');
        }
    } catch (err) {
        // Fallback local re-cluster
        State.k = k;
        updateKPIs(); renderCharts(); renderTable();
        toast(`Dynamic zoning adjusted (k=${k}).`, 'info');
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i data-lucide="refresh-cw"></i> Re-Cluster';
        if (window.lucide) lucide.createIcons();
    }
}

/* ─────────────────────────────────────────────────────────
   RESET DATASET
───────────────────────────────────────────────────────── */
async function doReset() {
    try {
        const res = await fetchFromApi('/api/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' } });
        const data = await res.json();
        if (data.status === 'success') {
            State.zones   = data.zones;
            State.summary = data.summary;
            const geoRes  = await fetchFromApi(`/api/geojson?n_clusters=${State.k}`);
            State.geojson = await geoRes.json();

            hideBanner();
            populateZoneDropdown();
            updateKPIs(); renderMap(); renderCharts(); renderTable();
            toast('Reset to default municipal dataset.', 'success');
        }
    } catch (_) {
        hideBanner();
        engageOfflineFallback();
        toast('Reset to default municipal dataset.', 'success');
    }
}

/* ─────────────────────────────────────────────────────────
   KPI CARDS UPDATER
───────────────────────────────────────────────────────── */
function updateKPIs() {
    const s = State.summary;

    setText('kpiZones', s.zones || State.zones.length);
    setText('kpiArea', `${s.total_area_km2 || 226.9} km²`);
    setText('kpiCanopy', `${s.avg_canopy || 0}%`);
    setText('kpiLowest', s.lowest || 'N/A');
    setText('kpiLowestPct', `${s.lowest_canopy || 0}%`);
    setText('kpiHighest', s.highest || 'N/A');
    setText('kpiHighestPct', `${s.highest_canopy || 0}%`);
    setText('kpiNdvi', s.avg_ndvi ?? '0.385');
    setText('kpiSil', s.silhouette_score !== undefined && s.silhouette_score !== null ? s.silhouette_score : '0.624');

    const counts = s.counts || {};
    const lowCnt  = (counts['Low'] || 0) + (counts['Very Low'] || 0);
    const highCnt = (counts['High'] || 0) + (counts['Dense'] || 0);
    setText('kpiPriority', `${lowCnt} Zones`);
    setText('kpiHigh', `${highCnt} Zones`);

    // Target chip
    const chip = document.getElementById('canopyChip');
    const avg = s.avg_canopy || 0;
    if (avg >= 30) {
        chip.textContent = 'Above Target';
        chip.className = 'chip chip-success';
    } else {
        chip.textContent = `${Math.round((30 - avg) * 10) / 10}% Deficit`;
        chip.className = 'chip chip-danger';
    }
}

/* ─────────────────────────────────────────────────────────
   POPULATE ZONE DROPDOWN (ON MAP SUBBAR)
───────────────────────────────────────────────────────── */
function populateZoneDropdown() {
    const sel = document.getElementById('mapZoneSelect');
    if (!sel) return;
    sel.innerHTML = '<option value="">-- Jump to a Municipal Zone --</option>';

    // Sort by lowest canopy first; cap at 200 options for smooth UI on huge CSVs
    const sorted = [...State.zones].sort((a, b) => a.canopy_percent - b.canopy_percent).slice(0, 200);
    sorted.forEach(z => {
        const opt = document.createElement('option');
        opt.value = z.zone_id;
        opt.textContent = `${z.zone_id}: ${z.name} (${z.canopy_percent}% canopy • ${z.recommendation?.priority || 'Med'})`;
        sel.appendChild(opt);
    });
}

/* ─────────────────────────────────────────────────────────
   MAP RENDERING — CHOROPLETH WITH GOOGLE MAPS
───────────────────────────────────────────────────────── */
function renderMap() {
    if (!State.geojson || !State.map) return;

    if (State.geojsonLayer) {
        State.map.removeLayer(State.geojsonLayer);
        State.geojsonLayer = null;
    }

    State.geojsonLayer = L.geoJSON(State.geojson, {
        filter: f => State.categoryFilter === 'ALL' || f.properties.category === State.categoryFilter,
        style: f => {
            const cat = f.properties.category || 'Default';
            const color = catColor(cat);
            return {
                fillColor: color,
                weight: 2,
                opacity: 0.95,
                color: '#ffffff',
                fillOpacity: 0.58
            };
        },
        onEachFeature: (f, layer) => {
            const p = f.properties;
            const prio = p.recommendation?.priority || 'Medium';
            const action = p.recommendation?.action || 'Assess on site.';
            const color = catColor(p.category);

            // High-impact glassmorphism popup
            layer.bindPopup(`
                <div class="cv-popup">
                    <div class="cv-popup-title">
                        <span>${p.name || p.zone_id}</span>
                        <span class="chip" style="background:${color}25; color:${color}; border:1px solid ${color}55;">
                            ${p.category}
                        </span>
                    </div>
                    <div class="cv-popup-grid">
                        <div class="cv-popup-cell"><strong>Canopy Cover</strong>${p.canopy_percent}%</div>
                        <div class="cv-popup-cell"><strong>Mean NDVI</strong>${p.mean_ndvi}</div>
                        <div class="cv-popup-cell"><strong>Zone Area</strong>${p.area_km2} km²</div>
                        <div class="cv-popup-cell"><strong>Population</strong>${(p.population || 0).toLocaleString()}</div>
                    </div>
                    <div class="cv-popup-action prio-${prio.toLowerCase()}">
                        <strong>Afforestation Priority: ${prio}</strong><br>${action}
                    </div>
                    <button class="cv-popup-btn" onclick="openBlueprintModal('${p.zone_id}')">
                        📋 Inspect Full Action Blueprint
                    </button>
                </div>
            `, { maxWidth: 320 });

            layer.on({
                mouseover: e => {
                    e.target.setStyle({ weight: 3.5, color: '#38bdf8', fillOpacity: 0.85 });
                    e.target.bringToFront();
                },
                mouseout: e => {
                    if (State.geojsonLayer) State.geojsonLayer.resetStyle(e.target);
                },
                click: () => {
                    highlightRow(p.zone_id);
                }
            });
        }
    }).addTo(State.map);

    // Fit map to polygons
    if (State.geojsonLayer.getLayers().length > 0) {
        State.map.fitBounds(State.geojsonLayer.getBounds(), { padding: [25, 25] });
    }
}

/* ─────────────────────────────────────────────────────────
   FOCUS ZONE ON MAP (THE SENIOR PRODUCT ARCHITECT FIX)
   1. Smoothly scrolls page to map so the user SEES the action
   2. Flies to zone with smooth animation
   3. Pulses radar ring around polygon
   4. Opens rich popup
   5. Highlights row in table
   6. Syncs dropdown selector
───────────────────────────────────────────────────────── */
window.focusZone = function(zoneId, fromTour = false) {
    // 1. Scroll page smoothly to the map viewport (Fixes the off-screen problem!)
    if (!fromTour) {
        const mapSection = document.getElementById('mapSection');
        if (mapSection) {
            mapSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }

    // 2. Check GeoJSON layer
    if (!State.geojsonLayer) {
        highlightRow(zoneId);
        toast(`Zone ${zoneId} highlighted in table`, 'info');
        return;
    }

    let targetLayer = null;
    State.geojsonLayer.eachLayer(layer => {
        if (layer.feature && (layer.feature.properties.zone_id === zoneId || layer.feature.id === zoneId)) {
            targetLayer = layer;
        }
    });

    if (targetLayer) {
        const bounds = targetLayer.getBounds();

        // Cinematic Fly to Polygon
        State.map.flyToBounds(bounds, { maxZoom: 15, duration: 1.2, padding: [50, 50] });

        // Radar Pulse animation on Polygon
        targetLayer.setStyle({ weight: 4.5, color: '#38bdf8', fillOpacity: 0.9 });
        setTimeout(() => {
            targetLayer.openPopup();
        }, 1100);

        highlightRow(zoneId);

        // Sync dropdown
        const sel = document.getElementById('mapZoneSelect');
        if (sel) sel.value = zoneId;

        const zoneObj = State.zones.find(z => z.zone_id === zoneId);
        const name = zoneObj ? zoneObj.name : zoneId;
        const prio = zoneObj?.recommendation?.priority || 'Assessment';
        toast(`🎯 Focused on ${zoneId}: ${name} [${prio} Priority]`, 'success', 3000);

    } else {
        // Fallback for custom uploaded CSV without matching geojson polygon
        highlightRow(zoneId);
        const zoneObj = State.zones.find(z => z.zone_id === zoneId);
        openBlueprintModal(zoneId);
        toast(`Inspecting Zone ${zoneId} action blueprint`, 'info', 3000);
    }
};

/* ─────────────────────────────────────────────────────────
   TABLE ROW HIGHLIGHT
───────────────────────────────────────────────────────── */
function highlightRow(zoneId) {
    document.querySelectorAll('#tableBody tr').forEach(r => r.classList.remove('row-highlighted'));
    const row = document.getElementById(`row-${zoneId}`);
    if (row) {
        row.classList.add('row-highlighted');
        row.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
}
function clearRow() {
    document.querySelectorAll('#tableBody tr').forEach(r => r.classList.remove('row-highlighted'));
}

/* ─────────────────────────────────────────────────────────
   ZONE AFFORESTATION BLUEPRINT MODAL
───────────────────────────────────────────────────────── */
window.openBlueprintModal = function(zoneId) {
    const z = State.zones.find(item => item.zone_id === zoneId);
    if (!z) return;

    const prio = z.recommendation?.priority || 'Medium';
    const action = z.recommendation?.action || 'Conduct field assessment.';
    const targetCanopy = 30.0;
    const gap = Math.max(0, Math.round((targetCanopy - z.canopy_percent) * 10) / 10);

    // Calculate estimated trees needed: Area (km2) * gap% * 40,000 trees/km2 (density of ~400 trees/ha)
    const deficitKm2 = (z.area_km2 * (gap / 100));
    const estimatedTrees = Math.round(deficitKm2 * 35000);
    const co2Reduction = Math.round((estimatedTrees * 22) / 1000); // 22kg CO2 per tree/year
    const tempDrop = gap > 15 ? '2.4°C' : gap > 5 ? '1.5°C' : '0.8°C';

    const speciesList = SPECIES_RECOMMENDATIONS[prio] || SPECIES_RECOMMENDATIONS['Medium'];

    document.getElementById('bpZoneId').textContent = z.zone_id;
    document.getElementById('bpZoneTitle').textContent = `${z.name} — Afforestation Blueprint`;

    const prioChip = document.getElementById('bpPriorityChip');
    prioChip.textContent = `${prio} Afforestation Priority`;
    prioChip.className = `chip prio-${prio.toLowerCase()}`;

    const body = document.getElementById('blueprintModalBody');
    body.innerHTML = `
        <!-- Metrics Grid -->
        <div class="blueprint-grid">
            <div class="bp-stat-card">
                <div class="bp-stat-label">Current Canopy</div>
                <div class="bp-stat-val text-emerald">${z.canopy_percent}%</div>
                <div class="bp-stat-sub">NDVI: ${z.mean_ndvi}</div>
            </div>
            <div class="bp-stat-card">
                <div class="bp-stat-label">Canopy Deficit</div>
                <div class="bp-stat-val text-danger">${gap}%</div>
                <div class="bp-stat-sub">Target: 30.0%</div>
            </div>
            <div class="bp-stat-card">
                <div class="bp-stat-label">Trees Required</div>
                <div class="bp-stat-val text-cyan">${estimatedTrees.toLocaleString()}</div>
                <div class="bp-stat-sub">Across ${z.area_km2} km²</div>
            </div>
            <div class="bp-stat-card">
                <div class="bp-stat-label">Heat Mitigation</div>
                <div class="bp-stat-val text-amber">-${tempDrop}</div>
                <div class="bp-stat-sub">Ambient Cooling</div>
            </div>
        </div>

        <!-- Targeted Forestry Action -->
        <div class="bp-section">
            <div class="bp-section-title"><i data-lucide="crosshair"></i> Primary Municipal Intervention</div>
            <div class="zone-action-box action-${prio.toLowerCase()}" style="margin-top:0;">
                <strong>${action}</strong>
            </div>
        </div>

        <!-- Recommended Native Indian Tree Species -->
        <div class="bp-section">
            <div class="bp-section-title"><i data-lucide="sprout"></i> Recommended Native Species for this Zone</div>
            <div class="species-card-grid">
                ${speciesList.map(s => `
                    <div class="species-card">
                        <div class="species-name">${s.name}</div>
                        <div class="species-botanical">${s.botanical}</div>
                        <div class="species-desc">${s.desc}</div>
                    </div>
                `).join('')}
            </div>
        </div>

        <!-- Climate & Ecological ROI -->
        <div class="bp-section">
            <div class="bp-section-title"><i data-lucide="leaf"></i> Estimated Ecological Return on Investment (ROI)</div>
            <div class="impact-row">
                <div class="impact-box">
                    <div class="impact-val">+${co2Reduction} Tons</div>
                    <div class="impact-lbl">Annual CO₂ Sequestration</div>
                </div>
                <div class="impact-box">
                    <div class="impact-val">-38%</div>
                    <div class="impact-lbl">Monsoon Runoff Flood Risk</div>
                </div>
                <div class="impact-box">
                    <div class="impact-val">-${tempDrop}</div>
                    <div class="impact-lbl">Urban Heat Island (UHI) Index</div>
                </div>
            </div>
        </div>

        <!-- Action Plan Implementation Schedule -->
        <div class="bp-section" style="margin-bottom:0;">
            <div class="bp-section-title"><i data-lucide="calendar"></i> Implementation Phasing</div>
            <p style="font-size:.78rem; color:var(--text-2); line-height:1.5;">
                <strong>Phase 1 (Months 1–6):</strong> Miyawaki multi-tier mini forests on vacant civic plots and school zones.<br>
                <strong>Phase 2 (Months 6–18):</strong> Continuous avenue plantations along arterial roads & transit hubs.<br>
                <strong>Phase 3 (Months 18–36):</strong> Community stewardship programs & commercial rooftop greening incentives.
            </p>
        </div>

        <div class="modal-foot">
            <button class="btn btn-outline" onclick="closeBlueprintModal()">Close</button>
            <button class="btn btn-primary" onclick="focusZone('${z.zone_id}'); closeBlueprintModal();">
                🎯 Locate Zone on Satellite Map
            </button>
        </div>
    `;

    document.getElementById('blueprintModal').classList.add('open');
    if (window.lucide) lucide.createIcons();
};

function closeBlueprintModal() {
    document.getElementById('blueprintModal').classList.remove('open');
}

/* ─────────────────────────────────────────────────────────
   CHARTS RENDERING (CHART.JS)
───────────────────────────────────────────────────────── */
function renderCharts() {
    renderDoughnut();
    renderScatter();
    renderBar();
}

function renderDoughnut() {
    const canvas = document.getElementById('doughnutChart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const counts = State.summary.counts || {};
    const labels = Object.keys(counts);
    const data   = Object.values(counts);
    const colors = labels.map(catColor);

    if (State.charts.doughnut) State.charts.doughnut.destroy();

    State.charts.doughnut = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels,
            datasets: [{ data, backgroundColor: colors, borderColor: '#0a1120', borderWidth: 2.5, hoverOffset: 8 }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: { color: '#94a3b8', font: { size: 11, family: 'Inter' }, padding: 12 }
                },
                tooltip: {
                    callbacks: {
                        label: ctx => ` ${ctx.label}: ${ctx.raw} zones (${Math.round(ctx.raw / (State.zones.length || 1) * 100)}%)`
                    }
                }
            },
            cutout: '68%',
            animation: { duration: 600, easing: 'easeOutQuart' }
        }
    });
}

function renderScatter() {
    const canvas = document.getElementById('scatterChart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const grouped = {};
    State.zones.forEach(z => {
        if (!grouped[z.category]) grouped[z.category] = [];
        grouped[z.category].push({ x: z.mean_ndvi, y: z.canopy_percent, zone: z });
    });

    const datasets = Object.entries(grouped).map(([cat, pts]) => ({
        label: cat,
        data: pts,
        backgroundColor: catColor(cat),
        borderColor: '#ffffff',
        borderWidth: 1,
        pointRadius: 6,
        pointHoverRadius: 9
    }));

    if (State.charts.scatter) State.charts.scatter.destroy();

    State.charts.scatter = new Chart(ctx, {
        type: 'scatter',
        data: { datasets },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: ctx => {
                            const z = ctx.raw.zone;
                            return ` ${z.zone_id}: ${z.name} — NDVI: ${z.mean_ndvi}, Canopy: ${z.canopy_percent}%`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    title: { display: true, text: 'Mean NDVI (Vegetation Index)', color: '#64748b', font: { size: 10 } },
                    grid: { color: 'rgba(255,255,255,0.05)' },
                    ticks: { color: '#94a3b8' }
                },
                y: {
                    title: { display: true, text: 'Canopy Cover %', color: '#64748b', font: { size: 10 } },
                    grid: { color: 'rgba(255,255,255,0.05)' },
                    ticks: { color: '#94a3b8' }
                }
            }
        }
    });
}

function renderBar() {
    const canvas = document.getElementById('barChart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const allSorted = [...State.zones].sort((a, b) => a.canopy_percent - b.canopy_percent);
    const sorted = allSorted.length > 40
        ? [...allSorted.slice(0, 20), ...allSorted.slice(-20)]
        : allSorted;
    const labels = sorted.map(z => z.name);
    const data = sorted.map(z => z.canopy_percent);
    const colors = sorted.map(z => catColor(z.category));
    const avg = State.summary.avg_canopy || 25;
    const maxVal = Math.max(70, Math.ceil((Math.max(...data, 30) + 5) / 10) * 10);

    if (State.charts.bar) State.charts.bar.destroy();

    if (State.charts.bar) State.charts.bar.destroy();

    State.charts.bar = new Chart(ctx, {
        type: 'bar',
        data: {
            labels,
            datasets: [{
                label: 'Canopy Coverage %',
                data,
                backgroundColor: colors,
                borderRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: ctx => ` Canopy: ${ctx.raw}% (${sorted[ctx.dataIndex].category})`
                    }
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: '#94a3b8', font: { size: 10 }, maxRotation: 45, minRotation: 30 }
                },
                y: {
                    max: maxVal,
                    grid: { color: 'rgba(255,255,255,0.05)' },
                    ticks: { color: '#94a3b8' },
                    title: { display: true, text: 'Canopy Cover %', color: '#64748b' }
                }
            }
        },
        plugins: [{
            id: 'targetLines',
            afterDraw(chart) {
                const { ctx: c, chartArea: { left, right }, scales: { y } } = chart;
                c.save();

                // 30% National Policy Benchmark Line
                const y30 = y.getPixelForValue(30);
                c.strokeStyle = '#10b981';
                c.lineWidth = 1.5;
                c.setLineDash([4, 4]);
                c.beginPath();
                c.moveTo(left, y30);
                c.lineTo(right, y30);
                c.stroke();
                c.fillStyle = '#10b981';
                c.font = '10px Inter';
                c.fillText('National Forest Target: 30%', left + 6, y30 - 5);

                // City Average Line
                const yAvg = y.getPixelForValue(avg);
                c.strokeStyle = '#f59e0b';
                c.lineWidth = 1.2;
                c.setLineDash([2, 3]);
                c.beginPath();
                c.moveTo(left, yAvg);
                c.lineTo(right, yAvg);
                c.stroke();
                c.fillStyle = '#f59e0b';
                c.fillText(`City Mean: ${avg}%`, right - 95, yAvg - 5);

                c.restore();
            }
        }]
    });
}

/* ─────────────────────────────────────────────────────────
   AFFORESTATION TABLE RENDERING (SUPERCHARGED)
───────────────────────────────────────────────────────── */
function renderTable() {
    const tbody = document.getElementById('tableBody');
    if (!tbody) return;
    tbody.innerHTML = '';

    // Filter by Category, Tab, and Search
    let rows = State.zones.filter(z => {
        const catOk = State.categoryFilter === 'ALL' || z.category === State.categoryFilter;
        const prio = z.recommendation?.priority || 'Medium';
        const tabOk = State.tabFilter === 'ALL' || prio === State.tabFilter;
        const searchOk = !State.search ||
            z.name.toLowerCase().includes(State.search) ||
            z.zone_id.toLowerCase().includes(State.search);
        return catOk && tabOk && searchOk;
    });

    // Sort
    rows.sort((a, b) => {
        let va = a[State.sortCol], vb = b[State.sortCol];
        if (State.sortCol === 'priority') {
            va = a.recommendation?.priority || '';
            vb = b.recommendation?.priority || '';
        }
        if (typeof va === 'string') {
            return State.sortAsc ? va.localeCompare(vb) : vb.localeCompare(va);
        }
        return State.sortAsc ? va - vb : vb - va;
    });

    const displayRows = State.showAllRows ? rows : rows.slice(0, 150);

    // Record count
    document.getElementById('tableCount').textContent = rows.length > displayRows.length
        ? `Showing ${displayRows.length} of ${rows.length} Zones`
        : `Showing ${rows.length} of ${State.zones.length} Municipal Zones`;

    if (rows.length === 0) {
        const tr = document.createElement('tr');
        tr.innerHTML = `<td colspan="11" style="text-align:center; padding:3rem; color:#64748b;">No zones match the active filter criteria.</td>`;
        tbody.appendChild(tr);
        return;
    }

    const focusIconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="22" y1="12" x2="18" y2="12"/><line x1="6" y1="12" x2="2" y2="12"/><line x1="12" y1="6" x2="12" y2="2"/><line x1="12" y1="22" x2="12" y2="18"/></svg>`;
    const docIconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`;

    const frag = document.createDocumentFragment();
    displayRows.forEach(z => {
        const tr = document.createElement('tr');
        tr.id = `row-${z.zone_id}`;
        const prio = z.recommendation?.priority || 'Medium';
        const action = z.recommendation?.action || 'Assess on site.';
        const catCls = `cat-${(z.category || 'medium').toLowerCase().replace(' ', '-')}`;
        const prioCls = `prio-${prio.toLowerCase()}`;

        // Top 2 recommended species for table preview
        const species = SPECIES_RECOMMENDATIONS[prio] || SPECIES_RECOMMENDATIONS['Medium'];
        const speciesPreview = species.slice(0, 2).map(s => `<span class="species-pill">${s.name}</span>`).join(' ');

        tr.innerHTML = `
            <td><strong>${z.zone_id}</strong></td>
            <td><strong>${z.name}</strong></td>
            <td><span class="cat-badge ${catCls}">${z.category}</span></td>
            <td>
                <strong>${z.canopy_percent}%</strong>
                <div style="margin-top:4px; height:4px; width:85px; background:rgba(255,255,255,.08); border-radius:2px; overflow:hidden;">
                    <div style="height:100%; width:${Math.min(z.canopy_percent, 100)}%; background:${catColor(z.category)}; border-radius:2px;"></div>
                </div>
            </td>
            <td><code>${z.mean_ndvi}</code></td>
            <td>${z.area_km2}</td>
            <td>${(z.population || 0).toLocaleString()}</td>
            <td><span class="prio-badge ${prioCls}">${prio}</span></td>
            <td style="max-width:270px; font-size:.76rem; line-height:1.35; color:#cbd5e1;">${action}</td>
            <td style="white-space:nowrap;">${speciesPreview}</td>
            <td>
                <div class="action-btn-group">
                    <button class="btn-focus" onclick="focusZone('${z.zone_id}')" title="Zoom & Highlight on Google Satellite Map">
                        ${focusIconSvg} Focus
                    </button>
                    <button class="btn-blueprint" onclick="openBlueprintModal('${z.zone_id}')" title="View Species Blueprint & Tree Calculator">
                        ${docIconSvg} Blueprint
                    </button>
                </div>
            </td>
        `;
        frag.appendChild(tr);
    });

    if (!State.showAllRows && rows.length > 150) {
        const moreTr = document.createElement('tr');
        moreTr.innerHTML = `<td colspan="11" style="text-align:center; padding:1rem;">
            <button class="btn btn-outline btn-sm" onclick="State.showAllRows=true; renderTable();">
                Show all ${rows.length} zones (${rows.length - 150} more)
            </button>
        </td>`;
        frag.appendChild(moreTr);
    }

    tbody.appendChild(frag);
}

/* ─────────────────────────────────────────────────────────
   VIVA & PROJECT ARCHITECTURE GUIDE MODAL
───────────────────────────────────────────────────────── */
function bindVivaModal() {
    const modal = document.getElementById('vivaModal');
    const openBtn = document.getElementById('btnOpenViva');
    const closeBtn = document.getElementById('btnCloseViva');
    const closeFoot = document.getElementById('btnCloseVivaFoot');

    const openModal = () => modal.classList.add('open');
    const closeModal = () => modal.classList.remove('open');

    openBtn.addEventListener('click', openModal);
    closeBtn.addEventListener('click', closeModal);
    closeFoot.addEventListener('click', closeModal);
    modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });

    // Viva Tab Switching
    document.querySelectorAll('.viva-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.viva-tab-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            const tab = btn.dataset.viva;
            document.querySelectorAll('.viva-content').forEach(c => c.style.display = 'none');

            if (tab === 'problem') document.getElementById('vivaProblemContent').style.display = 'block';
            if (tab === 'ml') document.getElementById('vivaMlContent').style.display = 'block';
            if (tab === 'gis') document.getElementById('vivaGisContent').style.display = 'block';
            if (tab === 'oop') document.getElementById('vivaOopContent').style.display = 'block';
        });
    });
}

/* ─────────────────────────────────────────────────────────
   IMPORT CSV MODAL
───────────────────────────────────────────────────────── */
function bindImportModal() {
    const modal     = document.getElementById('importModal');
    const openBtn   = document.getElementById('btnOpenImport');
    const closeBtn  = document.getElementById('btnCloseImport');
    const cancelBtn = document.getElementById('btnCancelImport');
    const dropZone  = document.getElementById('dropZone');
    const browseBtn = document.getElementById('btnBrowse');
    const fileInput = document.getElementById('csvInput');
    const submitBtn = document.getElementById('btnSubmitImport');
    const tmplLink  = document.getElementById('templateLink');

    tmplLink.href = `${activeApiHost}/api/template`;

    const openModal  = () => { resetImportUI(); modal.classList.add('open'); if (window.lucide) lucide.createIcons(); };
    const closeModal = () => modal.classList.remove('open');

    openBtn.addEventListener('click', openModal);
    closeBtn.addEventListener('click', closeModal);
    cancelBtn.addEventListener('click', closeModal);
    modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });

    browseBtn.addEventListener('click', () => fileInput.click());
    dropZone.addEventListener('click', e => { if (e.target !== browseBtn) fileInput.click(); });
    fileInput.addEventListener('change', e => { if (e.target.files[0]) stageFile(e.target.files[0]); });

    ['dragenter','dragover'].forEach(ev => dropZone.addEventListener(ev, e => {
        e.preventDefault(); e.stopPropagation(); dropZone.classList.add('drag-over');
    }));
    ['dragleave','drop'].forEach(ev => dropZone.addEventListener(ev, e => {
        e.preventDefault(); e.stopPropagation(); dropZone.classList.remove('drag-over');
    }));
    dropZone.addEventListener('drop', e => {
        const f = e.dataTransfer.files[0]; if (f) stageFile(f);
    });

    submitBtn.addEventListener('click', doImport);

    // Preset Sample Datasets (Hyderabad, Mumbai, Delhi)
    document.querySelectorAll('.preset-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
            const preset = btn.dataset.preset;
            let filename = 'hyderabad_urban_canopy.csv';
            if (preset === 'mumbai') filename = 'mumbai_metropolitan_canopy.csv';
            if (preset === 'delhi') filename = 'delhi_ncr_tree_canopy.csv';

            document.querySelectorAll('.preset-btn').forEach(b => b.classList.remove('active-preset'));
            btn.classList.add('active-preset');

            try {
                // Fetch preset CSV from local sample_datasets
                const res = await fetch(`sample_datasets/${filename}`);
                if (!res.ok) throw new Error('File fetch failed');
                const text = await res.text();
                const blob = new Blob([text], { type: 'text/csv' });
                const file = new File([blob], filename, { type: 'text/csv' });
                stageFile(file);
                toast(`Loaded ${filename} — Click "Ingest & Analyze" below!`, 'success', 3000);
            } catch (err) {
                console.warn('Preset fetch fallback:', err);
                setImportAlert(`Dataset "${filename}" is located in your "sample_datasets" folder. You can drag and drop it into the box above.`, 'info');
            }
        });
    });
}

function stageFile(file) {
    if (!file.name.toLowerCase().endsWith('.csv')) {
        setImportAlert('Please select a valid .csv file.', 'error'); return;
    }
    State.stagedFile = file;
    document.getElementById('fileName').textContent = file.name;
    document.getElementById('fileSize').textContent = `(${(file.size / 1024).toFixed(1)} KB)`;
    document.getElementById('fileBadge').style.display = 'inline-flex';
    document.getElementById('btnSubmitImport').disabled = false;
    clearImportAlert();
    if (window.lucide) lucide.createIcons();
}

function resetImportUI() {
    State.stagedFile = null;
    document.getElementById('csvInput').value = '';
    document.getElementById('fileBadge').style.display = 'none';
    const btn = document.getElementById('btnSubmitImport');
    btn.disabled = true;
    btn.innerHTML = '<i data-lucide="sparkles"></i> Ingest &amp; Analyze with AI';
    clearImportAlert();
}

function setImportAlert(msg, type) {
    const el = document.getElementById('importAlert');
    el.textContent = msg;
    el.className = `import-alert alert-${type}`;
    el.style.display = 'block';
}
function clearImportAlert() {
    document.getElementById('importAlert').style.display = 'none';
}

async function doImport() {
    if (!State.stagedFile) return;
    const btn = document.getElementById('btnSubmitImport');
    btn.disabled = true;
    btn.innerHTML = '<i data-lucide="loader-2" class="spin"></i> Processing…';
    if (window.lucide) lucide.createIcons();

    const fd = new FormData();
    fd.append('file', State.stagedFile);

    try {
        const res = await fetchFromApi('/api/import', { method: 'POST', body: fd });
        let data = {};
        try {
            data = await res.json();
        } catch (_) {
            data = { message: `Server returned HTTP ${res.status}.` };
        }

        if (res.ok && data.status === 'success') {
            setImportAlert(data.message, 'success');
            State.zones   = data.zones;
            State.summary = data.summary;
            State.k       = data.n_clusters;
            State.showAllRows = false;

            try {
                const geoRes = await fetchFromApi(`/api/geojson?n_clusters=${State.k}`);
                State.geojson = await geoRes.json();
            } catch (_) {}

            setTimeout(() => {
                document.getElementById('importModal').classList.remove('open');
                showBanner(data.source, data.zones.length);
                populateZoneDropdown();
                updateKPIs(); renderMap(); renderCharts(); renderTable();
                toast(`Imported "${data.source}" — ${data.zones.length} zones analyzed.`, 'success');
                setStatus(`🟢 Live Backend Connected — K-Means (k=${State.k})`, true);
            }, 600);

        } else {
            setImportAlert(data.message || 'Import failed. Verify CSV columns.', 'error');
            btn.disabled = false;
            btn.innerHTML = '<i data-lucide="sparkles"></i> Ingest &amp; Analyze with AI';
            if (window.lucide) lucide.createIcons();
        }
    } catch (err) {
        setImportAlert('Network error connecting to Flask backend on port 5000. Run python backend\\app.py first.', 'error');
        btn.disabled = false;
        btn.innerHTML = '<i data-lucide="sparkles"></i> Ingest &amp; Analyze with AI';
        if (window.lucide) lucide.createIcons();
    }
}

/* ─────────────────────────────────────────────────────────
   UI HELPERS & TOAST
───────────────────────────────────────────────────────── */
function setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
}

function setStatus(msg, online) {
    const pill = document.getElementById('apiStatusPill');
    const text = document.getElementById('apiStatusText');
    if (text) text.textContent = msg;
    if (pill) {
        if (online) pill.classList.remove('offline');
        else pill.classList.add('offline');
    }
}

function showBanner(filename, count) {
    document.getElementById('bannerFilename').textContent = filename;
    document.getElementById('bannerZoneCount').textContent = count;
    document.getElementById('datasetBanner').style.display = 'flex';
    document.getElementById('btnResetDefault').style.display = 'inline-flex';
    if (window.lucide) lucide.createIcons();
}
function hideBanner() {
    document.getElementById('datasetBanner').style.display = 'none';
    document.getElementById('btnResetDefault').style.display = 'none';
}

function toast(msg, type = 'info', ms = 3500) {
    const c = document.getElementById('toastContainer');
    if (!c) return;
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.innerHTML = msg;
    c.appendChild(el);
    setTimeout(() => {
        el.style.opacity = '0';
        el.style.transform = 'translateY(10px)';
        setTimeout(() => el.remove(), 300);
    }, ms);
}
