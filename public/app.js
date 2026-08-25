/* global L */

const MENDOZA_CENTER = [-32.9, -68.84];
const VEHICLE_COLORS = {
  V1: "#3b82f6",
  V2: "#10b981",
  V3: "#f59e0b",
  V4: "#a855f7",
};

const OSRM_URL = "https://router.project-osrm.org/route/v1/driving";
const OSRM_TIMEOUT_MS = 8000;

const state = {
  catalog: [],
  scenarioId: "balanced",
  scenario: null,
  greedySolution: null,
  solution: null,
  breakdown: null,
  drawGeneration: 0,
  routeDraws: [],
  focusedVehicleId: null,
};

const map = L.map("map", { zoomControl: false }).setView(MENDOZA_CENTER, 11);
L.control.zoom({ position: "topright" }).addTo(map);
L.tileLayer("https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", {
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
  subdomains: "abcd",
  maxZoom: 19,
}).addTo(map);

const overlay = L.layerGroup().addTo(map);
const routeLayer = L.layerGroup().addTo(map);

const VEHICLE_DASH = {
  V1: null,
  V2: "12 8",
  V3: "3 7",
  V4: "16 6 3 6",
};

const els = {
  select: document.getElementById("scenario-select"),
  card: document.getElementById("scenario-card"),
  cardTitle: document.getElementById("scenario-card-title"),
  cardDesc: document.getElementById("scenario-card-desc"),
  cardStats: document.getElementById("scenario-card-stats"),
  solve: document.getElementById("btn-solve"),
  brk: document.getElementById("btn-break"),
  status: document.getElementById("status"),
  km: document.getElementById("metric-km"),
  vehicles: document.getElementById("metric-vehicles"),
  orphans: document.getElementById("metric-orphans"),
  routes: document.getElementById("route-list"),
  orphanList: document.getElementById("orphan-list"),
  legend: document.getElementById("legend"),
  comparePanel: document.getElementById("compare-panel"),
  compareGreedy: document.getElementById("compare-greedy"),
  compareOpt: document.getElementById("compare-opt"),
  compareDelta: document.getElementById("compare-delta"),
  mapCompare: document.getElementById("map-compare"),
  mapCompareDelta: document.getElementById("map-compare-delta"),
  mapCompareKm: document.getElementById("map-compare-km"),
};

function setStatus(text, isResult = false) {
  els.status.textContent = text;
  els.status.classList.toggle("is-result", isResult);
}

function vehicleColor(id) {
  return VEHICLE_COLORS[id] || "#64748b";
}

function clock(minFromEight) {
  const total = 8 * 60 + minFromEight;
  const h = Math.floor(total / 60) % 24;
  const m = Math.round(total % 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

async function api(path, options) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const raw = await res.text();
  let data = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    throw new Error(
      "El servidor no devolvió JSON. Reiniciá con npm run dev:server y recargá http://localhost:3000."
    );
  }
  if (!res.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return data;
}

function depotIcon() {
  return L.divIcon({
    className: "",
    html: '<div class="depot-mark">CD</div>',
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    popupAnchor: [0, -16],
  });
}

function stopIcon(color, label, infeasible) {
  return L.divIcon({
    className: "",
    html: `<div class="stop-dot${infeasible ? " pulse" : ""}" style="background:${color}">${label}</div>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -14],
  });
}

function visitForStop(stopId) {
  if (!state.solution) {
    return null;
  }
  for (const route of state.solution.routes) {
    const fromVisits = route.visits?.find((visit) => visit.stopId === stopId);
    if (fromVisits) {
      return { vehicleId: route.vehicleId, ...fromVisits };
    }
    const index = route.stops.findIndex((stop) => stop.id === stopId);
    if (index >= 0) {
      const stop = route.stops[index];
      return {
        vehicleId: route.vehicleId,
        seq: index + 1,
        stopId: stop.id,
        name: stop.name,
        windowStartMin: stop.timeWindow.startMin,
        windowEndMin: stop.timeWindow.endMin,
        arrivalMin: null,
        waitMin: 0,
      };
    }
  }
  return null;
}

function itineraryRows(route) {
  const visits =
    route.visits ||
    route.stops.map((stop, index) => ({
      seq: index + 1,
      stopId: stop.id,
      name: stop.name,
      windowStartMin: stop.timeWindow.startMin,
      windowEndMin: stop.timeWindow.endMin,
      arrivalMin: null,
      waitMin: 0,
    }));

  return visits
    .map((visit) => {
      const wait = visit.waitMin > 0.4
        ? `<p class="itinerary-wait">Espera ${Math.round(visit.waitMin)} min · abre ${clock(visit.windowStartMin)}</p>`
        : "";
      const arrival =
        visit.arrivalMin == null
          ? "—"
          : clock(visit.arrivalMin);
      const tight =
        visit.arrivalMin != null && visit.windowEndMin - visit.arrivalMin <= 5 && visit.waitMin < 0.4;
      return `
        <li class="itinerary-item${tight ? " is-tight" : ""}">
          <span class="itinerary-seq">${visit.seq}</span>
          <div>
            <p class="itinerary-stop">${visit.stopId} · ${visit.name}</p>
            <p class="itinerary-times">Llega ${arrival} · ventana ${clock(visit.windowStartMin)}–${clock(visit.windowEndMin)}</p>
            ${wait}
          </div>
        </li>`;
    })
    .join("");
}

function stopAssignment(stopId) {
  if (!state.solution) {
    return null;
  }
  for (const route of state.solution.routes) {
    if (route.stops.some((stop) => stop.id === stopId)) {
      return route.vehicleId;
    }
  }
  return null;
}

function infeasibleInfo(stopId) {
  return state.breakdown?.infeasible?.find((item) => item.stopId === stopId) || null;
}

function routeSequence(route) {
  return route.stops.map((stop) => stop.id).join(">");
}

function routeWasImproved(greedyRoute, optRoutes) {
  const opt = optRoutes.find((route) => route.vehicleId === greedyRoute.vehicleId);
  if (!opt) {
    return true;
  }
  return routeSequence(greedyRoute) !== routeSequence(opt);
}

function isVehicleDimmed(vehicleId) {
  return Boolean(state.focusedVehicleId) && state.focusedVehicleId !== vehicleId;
}

function polylineStyle(vehicleId, kind) {
  const dimmed = isVehicleDimmed(vehicleId);
  if (kind === "greedy") {
    return {
      color: vehicleColor(vehicleId),
      weight: 3,
      opacity: dimmed ? 0.12 : 0.5,
      dashArray: "8 9",
      lineJoin: "round",
      lineCap: "round",
    };
  }
  const dash = VEHICLE_DASH[vehicleId];
  return {
    color: vehicleColor(vehicleId),
    weight: dimmed ? 4 : 6,
    opacity: dimmed ? 0.2 : 0.92,
    dashArray: dash || undefined,
    lineJoin: "round",
    lineCap: "round",
  };
}

function applyRouteFocus() {
  routeLayer.eachLayer((layer) => {
    const { vehicleId, kind } = layer.options;
    if (!vehicleId || !kind) {
      return;
    }
    if (kind === "casing") {
      layer.setStyle({
        opacity: isVehicleDimmed(vehicleId) ? 0.08 : 0.32,
      });
      return;
    }
    layer.setStyle(polylineStyle(vehicleId, kind));
  });

  els.routes.querySelectorAll("[data-vehicle-id]").forEach((card) => {
    const dimmed = isVehicleDimmed(card.dataset.vehicleId);
    card.classList.toggle("is-dimmed", dimmed);
    card.classList.toggle("is-focused", state.focusedVehicleId === card.dataset.vehicleId);
  });
}

function setFocusedVehicle(vehicleId) {
  state.focusedVehicleId = vehicleId;
  applyRouteFocus();
}

function paintRouteOverlays() {
  routeLayer.clearLayers();
  for (const draw of state.routeDraws) {
    if (draw.kind === "opt") {
      L.polyline(draw.latlngs, {
        color: "#0b1220",
        weight: 9,
        opacity: isVehicleDimmed(draw.vehicleId) ? 0.08 : 0.32,
        lineJoin: "round",
        lineCap: "round",
        interactive: false,
        vehicleId: draw.vehicleId,
        kind: "casing",
      }).addTo(routeLayer);
    }

    const line = L.polyline(draw.latlngs, {
      ...polylineStyle(draw.vehicleId, draw.kind),
      vehicleId: draw.vehicleId,
      kind: draw.kind,
    }).addTo(routeLayer);

    if (draw.kind === "opt") {
      line.on("mouseover", () => setFocusedVehicle(draw.vehicleId));
      line.on("mouseout", () => setFocusedVehicle(null));
    }
  }
}

function routeWaypoints(depot, route) {
  return [depot, ...route.stops.map((stop) => stop.location), depot];
}

function straightLatLngs(points) {
  return points.map((point) => [point.lat, point.lng]);
}

function osrmUrl(points) {
  const coordinates = points.map((point) => `${point.lng},${point.lat}`).join(";");
  return `${OSRM_URL}/${coordinates}?overview=full&geometries=geojson`;
}

async function fetchOsrmLatLngs(points) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OSRM_TIMEOUT_MS);
  try {
    const res = await fetch(osrmUrl(points), { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`OSRM HTTP ${res.status}`);
    }
    const data = await res.json();
    const coords = data.routes?.[0]?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length === 0) {
      throw new Error("OSRM sin geometría");
    }
    return coords.map(([lng, lat]) => [lat, lng]);
  } finally {
    clearTimeout(timer);
  }
}

async function latLngsForRoute(depot, route) {
  const points = routeWaypoints(depot, route);
  try {
    return await fetchOsrmLatLngs(points);
  } catch {
    return straightLatLngs(points);
  }
}

async function drawScenario() {
  const drawId = ++state.drawGeneration;
  overlay.clearLayers();
  routeLayer.clearLayers();
  state.routeDraws = [];
  state.focusedVehicleId = null;
  if (!state.scenario) {
    return;
  }

  const { depot, depotName, stops } = state.scenario;
  const bounds = [];

  const depotMarker = L.marker([depot.lat, depot.lng], { icon: depotIcon(), zIndexOffset: 400 });
  depotMarker.bindPopup(`<strong>${depotName}</strong><br/>Depósito`);
  depotMarker.addTo(overlay);
  bounds.push([depot.lat, depot.lng]);

  for (const stop of stops) {
    const fail = infeasibleInfo(stop.id);
    const visit = visitForStop(stop.id);
    const assigned = visit?.vehicleId || stopAssignment(stop.id);
    const infeasible = Boolean(fail);
    const color = infeasible ? "#dc2626" : assigned ? vehicleColor(assigned) : "#94a3b8";
    const label = visit ? String(visit.seq) : stop.id.replace(/^S0?/, "");

    let popup = `<strong>${stop.id} · ${stop.name}</strong>`;
    if (visit) {
      popup += `<br/>Visita ${visit.seq} · ${assigned}`;
      if (visit.arrivalMin != null) {
        popup += `<br/>Llega ${clock(visit.arrivalMin)}`;
      }
      popup += `<br/>Ventana ${clock(visit.windowStartMin)}–${clock(visit.windowEndMin)}`;
      if (visit.waitMin > 0.4) {
        popup += `<br/><span style="color:#fbbf24">Espera ${Math.round(visit.waitMin)} min (abre ${clock(visit.windowStartMin)})</span>`;
      }
    } else {
      popup += `<br/>${stop.demandKg} kg<br/>Ventana ${clock(stop.timeWindow.startMin)}–${clock(stop.timeWindow.endMin)}`;
    }
    if (infeasible) {
      popup += `<br/><span style="color:#fca5a5">${fail.reason === "Capacidad excedida" ? "Capacidad Excedida" : fail.reason}</span>`;
    }

    const marker = L.marker([stop.location.lat, stop.location.lng], {
      icon: stopIcon(color, label, infeasible),
      zIndexOffset: infeasible ? 500 : 200,
    });
    marker.bindPopup(popup);
    marker.addTo(overlay);
    bounds.push([stop.location.lat, stop.location.lng]);
  }

  if (bounds.length) {
    map.fitBounds(bounds, { padding: [36, 36], maxZoom: 13 });
  }

  if (!state.solution) {
    return;
  }

  const showGreedyOverlay = Boolean(state.greedySolution) && !state.breakdown;
  const activeRoutes = state.solution.routes.filter((route) => route.stops.length > 0);
  const greedyRoutes = showGreedyOverlay
    ? state.greedySolution.routes.filter(
        (route) => route.stops.length > 0 && routeWasImproved(route, activeRoutes)
      )
    : [];

  const [greedyGeometries, geometries] = await Promise.all([
    Promise.all(greedyRoutes.map((route) => latLngsForRoute(depot, route))),
    Promise.all(activeRoutes.map((route) => latLngsForRoute(depot, route))),
  ]);

  if (drawId !== state.drawGeneration) {
    return;
  }

  const routeDraws = [];
  for (let i = 0; i < greedyRoutes.length; i++) {
    const route = greedyRoutes[i];
    const latlngs = greedyGeometries[i];
    if (!route || !latlngs) {
      continue;
    }
    routeDraws.push({ vehicleId: route.vehicleId, kind: "greedy", latlngs });
  }
  for (let i = 0; i < activeRoutes.length; i++) {
    const route = activeRoutes[i];
    const latlngs = geometries[i];
    if (!route || !latlngs) {
      continue;
    }
    routeDraws.push({ vehicleId: route.vehicleId, kind: "opt", latlngs });
  }
  state.routeDraws = routeDraws;
  paintRouteOverlays();
}

function renderLegend() {
  const vehicles = state.scenario?.vehicles || [];
  const rows = [
    `<li><span style="color:#f59e0b">■</span> Depósito</li>`,
    `<li><span style="color:#94a3b8">●</span> Parada sin ruta</li>`,
  ];
  if (state.solution) {
    rows.push(`<li><span style="color:#e2e8f0">1</span> Orden de visita</li>`);
  }
  for (const vehicle of vehicles) {
    rows.push(
      `<li><span style="color:${vehicleColor(vehicle.id)}">●</span> ${vehicle.id} ${vehicle.name}</li>`
    );
  }
  rows.push(`<li><span style="color:#dc2626">●</span> Infactible</li>`);
  if (state.greedySolution && !state.breakdown) {
    rows.push(`<li><span class="legend-line legend-line-dashed"></span> Greedy (inicial)</li>`);
    rows.push(`<li><span class="legend-line legend-line-solid"></span> 2-opt (optimizado)</li>`);
  }
  els.legend.innerHTML = rows.join("");
}

function renderCompare() {
  const greedyKm = state.greedySolution?.totalDistanceKm;
  const optKm = state.solution?.totalDistanceKm;
  const show = greedyKm != null && optKm != null && !state.breakdown;

  els.comparePanel.hidden = !show;
  els.mapCompare.hidden = !show;

  if (!show) {
    return;
  }

  const saved = greedyKm - optKm;
  const pct = greedyKm > 0 ? (saved / greedyKm) * 100 : 0;

  els.compareGreedy.textContent = greedyKm.toFixed(1);
  els.compareOpt.textContent = optKm.toFixed(1);
  els.mapCompareKm.textContent = `${greedyKm.toFixed(1)} → ${optKm.toFixed(1)} km`;

  if (saved > 0.05) {
    els.compareDelta.textContent = `−${saved.toFixed(1)} km  (−${pct.toFixed(1)}%)`;
    els.compareDelta.classList.remove("is-flat");
    els.mapCompareDelta.textContent = `−${saved.toFixed(1)} km`;
  } else {
    els.compareDelta.textContent = "Sin recorte medible (misma distancia)";
    els.compareDelta.classList.add("is-flat");
    els.mapCompareDelta.textContent = "≈ 0 km";
  }
}

function renderMetrics() {
  const solution = state.solution;
  const infeasible = state.breakdown?.infeasible || [];
  const unassigned = solution?.unassignedStops || [];
  renderCompare();

  els.km.textContent = solution ? solution.totalDistanceKm.toFixed(1) : "—";
  els.vehicles.textContent = solution
    ? String(solution.routes.filter((route) => route.stops.length > 0).length)
    : "—";
  els.orphans.textContent = solution ? String(Math.max(unassigned.length, infeasible.length)) : "—";

  if (!solution) {
    els.routes.innerHTML =
      '<p class="empty-hint">Elegí un escenario y ejecutá la optimización.</p>';
  } else if (!solution.routes.length) {
    els.routes.innerHTML = '<p class="empty-hint">Sin rutas activas.</p>';
  } else {
    els.routes.innerHTML = solution.routes
      .map((route) => {
        const vehicle = state.scenario?.vehicles?.find((item) => item.id === route.vehicleId);
        const name = vehicle ? vehicle.name : route.vehicleId;
        const greedyRoute = state.greedySolution?.routes.find(
          (item) => item.vehicleId === route.vehicleId
        );
        const showDelta =
          !state.breakdown && greedyRoute && greedyRoute.totalDistanceKm - route.totalDistanceKm > 0.05;
        const kmLabel = showDelta
          ? `<span class="font-mono text-[11px] text-emerald-300">${greedyRoute.totalDistanceKm.toFixed(1)} → ${route.totalDistanceKm.toFixed(1)} km</span>`
          : `<span class="font-mono text-[11px] text-slate-400">${route.totalDistanceKm.toFixed(1)} km</span>`;
        return `
          <div class="route-card rounded-lg border ${showDelta ? "border-emerald-500/30" : "border-white/10"} bg-ink-800 px-3 py-2" data-vehicle-id="${route.vehicleId}">
            <div class="flex items-center justify-between gap-2">
              <span class="flex items-center gap-2 text-sm font-medium">
                <span class="inline-block h-2.5 w-2.5 rounded-full" style="background:${vehicleColor(route.vehicleId)}"></span>
                ${route.vehicleId} ${name}
              </span>
              ${kmLabel}
            </div>
            <p class="mt-1 font-mono text-[11px] text-slate-400">
              ${route.stops.length} paradas · ${route.totalDemandKg} kg · ${route.totalTimeMin.toFixed(0)} min
            </p>
            <ol class="itinerary">${itineraryRows(route)}</ol>
          </div>`;
      })
      .join("");
    els.routes.querySelectorAll("[data-vehicle-id]").forEach((card) => {
      card.addEventListener("mouseenter", () => setFocusedVehicle(card.dataset.vehicleId));
      card.addEventListener("mouseleave", () => setFocusedVehicle(null));
    });
  }

  const orphanRows = infeasible.length
    ? infeasible
    : unassigned.map((stop) => ({
        stopId: stop.id,
        name: stop.name,
        demandKg: stop.demandKg,
        reason: "Sin asignar",
      }));

  if (!orphanRows.length) {
    els.orphanList.innerHTML = '<p class="empty-hint">Sin infactibles.</p>';
    return;
  }

  els.orphanList.innerHTML = orphanRows
    .map(
      (item) => `
        <div class="mt-2 rounded-lg border border-red-500/30 bg-red-950/40 px-3 py-2">
          <p class="text-sm font-medium text-red-200">${item.stopId} · ${item.name}</p>
          <p class="font-mono text-[11px] text-red-300/90">${item.demandKg} kg · ${item.reason}</p>
        </div>`
    )
    .join("");
}

function catalogEntry(id) {
  return state.catalog.find((item) => item.id === id) || null;
}

function renderScenarioCard() {
  const meta = catalogEntry(state.scenarioId);
  const scene = state.scenario;
  els.card.dataset.kind = state.scenarioId || "";
  if (!meta && !scene) {
    els.cardTitle.textContent = "Elegí un escenario";
    els.cardDesc.textContent = "El mapa se limpia y carga las paradas del caso elegido.";
    els.cardStats.textContent = "";
    return;
  }
  els.cardTitle.textContent = scene?.name || meta?.name || "Elegí un escenario";
  els.cardDesc.textContent =
    scene?.description || meta?.description || "El mapa se limpia y carga las paradas del caso elegido.";
  const stopCount = scene?.stops.length ?? meta?.stopCount;
  const fleetSize = scene?.vehicles.length ?? meta?.fleetSize;
  const demand =
    scene?.stops.reduce((sum, stop) => sum + stop.demandKg, 0) ?? meta?.totalDemandKg;
  const capacity =
    scene?.vehicles.reduce((sum, vehicle) => sum + vehicle.capacityKg, 0) ??
    meta?.totalCapacityKg;
  if (stopCount == null) {
    els.cardStats.textContent = "";
    return;
  }
  els.cardStats.textContent = `${stopCount} paradas · ${Number(demand).toLocaleString("es-AR")} kg demanda · ${fleetSize} camiones · ${Number(capacity).toLocaleString("es-AR")} kg capacidad`;
}

function fillScenarioSelect() {
  els.select.innerHTML = state.catalog
    .map(
      (item) =>
        `<option value="${item.id}">${item.name} · ${item.stopCount} paradas · ${item.fleetSize} camiones</option>`
    )
    .join("");
  els.select.value = state.scenarioId;
}

async function loadScenario(id) {
  setStatus("Cargando escenario…");
  const data = await api(`/api/scenarios/${id}`);
  state.scenarioId = data.id;
  state.scenario = data;
  state.greedySolution = null;
  state.solution = null;
  state.breakdown = null;
  els.solve.disabled = false;
  els.brk.disabled = true;
  els.select.value = data.id;
  renderScenarioCard();
  renderLegend();
  renderMetrics();
  await drawScenario();
  setStatus(
    `${data.name} · ${data.stops.length} paradas · ${data.vehicles.length} vehículos`
  );
}

async function loadCatalog() {
  const data = await api("/api/scenarios");
  state.catalog = data.scenarios || [];
  fillScenarioSelect();
  renderScenarioCard();
}

async function runSolve() {
  if (!state.scenario) {
    return;
  }
  els.solve.disabled = true;
  setStatus("Optimizando (greedy + 2-opt)…");
  try {
    const data = await api("/api/solve", {
      method: "POST",
      body: JSON.stringify({
        scenarioId: state.scenarioId,
        depot: state.scenario.depot,
        stops: state.scenario.stops,
        vehicles: state.scenario.vehicles,
      }),
    });
    state.greedySolution = data.greedy || null;
    state.solution = data.solution;
    state.breakdown = null;
    els.brk.disabled = !state.scenario.vehicles.some((vehicle) => vehicle.id === "V2");
    renderLegend();
    renderMetrics();
    setStatus("Trazando greedy y 2-opt sobre calles…");
    await drawScenario();
    const greedyKm = (data.greedy?.totalDistanceKm ?? data.greedyTotalDistanceKm)?.toFixed(1) ?? "—";
    const optKm = data.solution.totalDistanceKm.toFixed(1);
    setStatus(`Optimizado: greedy ${greedyKm} km → 2-opt ${optKm} km`, true);
  } catch (error) {
    setStatus(`Error al optimizar: ${error.message}`);
  } finally {
    els.solve.disabled = false;
  }
}

async function runBreakdown() {
  if (!state.scenario || !state.solution) {
    return;
  }
  els.brk.disabled = true;
  setStatus("Simulando avería de V2…");
  try {
    const data = await api("/api/simulate-breakdown", {
      method: "POST",
      body: JSON.stringify({
        solution: state.solution,
        brokenVehicleId: "V2",
        scenarioId: state.scenarioId,
        depot: state.scenario.depot,
        vehicles: state.scenario.vehicles,
      }),
    });
    state.greedySolution = null;
    state.solution = data.newSolution;
    state.breakdown = data.breakdownReport;
    renderLegend();
    renderMetrics();
    setStatus("Re-trazando flota operativa sobre calles…");
    await drawScenario();
    const failed = data.breakdownReport.infeasible.length;
    setStatus(
      `V2 caído · ${data.breakdownReport.reassigned.length} reasignadas · ${failed} infactibles`
    );
  } catch (error) {
    setStatus(`Error en incidente: ${error.message}`);
    els.brk.disabled = false;
  }
}

els.select.addEventListener("change", () => {
  const id = els.select.value;
  if (!id) {
    return;
  }
  loadScenario(id).catch((error) => setStatus(error.message));
});
els.solve.addEventListener("click", () => {
  runSolve();
});
els.brk.addEventListener("click", () => {
  runBreakdown();
});

renderLegend();
setStatus("Cargando catálogo de escenarios…");
loadCatalog()
  .then(() => loadScenario(state.scenarioId))
  .catch((error) => setStatus(error.message));
