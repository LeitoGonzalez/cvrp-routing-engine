import { depot, depotName, stops } from "./data/mendoza.js";
import type { Route, Solution, Vehicle } from "./models/types.js";
import { greedySolve } from "./solver/greedySolver.js";
import { simulateBreakdown } from "./solver/reRoute.js";
import { twoOpt } from "./solver/twoOpt.js";

const FLEET_SIZE = 4;
const VEHICLE_CAPACITY_KG = 500;
const MAX_SHIFT_MIN = 480;

function pad(value: string, width: number): string {
  return value.padEnd(width, " ");
}

function printTable(headers: string[], rows: string[][]): void {
  const widths = headers.map((header, index) =>
    Math.max(header.length, ...rows.map((row) => (row[index] ?? "").length))
  );

  const border = (left: string, mid: string, right: string): string =>
    left + widths.map((width) => "─".repeat(width + 2)).join(mid) + right;

  const line = (cells: string[]): string =>
    "│ " +
    cells.map((cell, index) => pad(cell, widths[index] ?? 0)).join(" │ ") +
    " │";

  console.log(border("┌", "┬", "┐"));
  console.log(line(headers));
  console.log(border("├", "┼", "┤"));
  for (const row of rows) {
    console.log(line(row));
  }
  console.log(border("└", "┴", "┘"));
}

function fmt(value: number, decimals = 2): string {
  return value.toFixed(decimals);
}

function totalTimeMin(solution: Solution): number {
  return solution.routes.reduce((sum, route) => sum + route.totalTimeMin, 0);
}

function usedVehicles(solution: Solution): number {
  return solution.routes.filter((route) => route.stops.length > 0).length;
}

function savingsPct(before: number, after: number): string {
  if (before <= 0) {
    return "—";
  }
  const pct = ((before - after) / before) * 100;
  const sign = pct > 0 ? "−" : pct < 0 ? "+" : "";
  return `${sign}${Math.abs(pct).toFixed(1)}%`;
}

function routeByVehicle(solution: Solution, vehicleId: string): Route | undefined {
  return solution.routes.find((route) => route.vehicleId === vehicleId);
}

function buildFleet(): Vehicle[] {
  return Array.from({ length: FLEET_SIZE }, (_, index) => {
    const n = index + 1;
    return {
      id: `V${n}`,
      name: `Camión 0${n}`,
      capacityKg: VEHICLE_CAPACITY_KG,
      maxShiftMin: MAX_SHIFT_MIN,
    };
  });
}

const fleet = buildFleet();
const greedy = greedySolve(stops, fleet, depot);
const optimized = twoOpt(greedy, fleet, depot);

const greedyKm = greedy.totalDistanceKm;
const optKm = optimized.totalDistanceKm;
const greedyTime = totalTimeMin(greedy);
const optTime = totalTimeMin(optimized);

console.log("");
console.log("Motor CVRP-TW — Mendoza (20 paradas)");
console.log(`Depósito: ${depotName}  (${depot.lat}, ${depot.lng})`);
console.log(
  `Flota: ${FLEET_SIZE} vehículos · ${VEHICLE_CAPACITY_KG} kg · jornada ${MAX_SHIFT_MIN} min`
);
console.log("");

console.log("Solución greedy inicial");
printTable(
  ["Métrica", "Valor"],
  [
    ["Km totales", fmt(greedyKm, 3)],
    ["Tiempo total (min)", fmt(greedyTime)],
    ["Vehículos usados", String(usedVehicles(greedy))],
    ["Paradas asignadas", String(stops.length - greedy.unassignedStops.length)],
    ["Paradas no asignadas", String(greedy.unassignedStops.length)],
  ]
);

if (greedy.unassignedStops.length > 0) {
  console.log("");
  console.log("Paradas no asignadas (greedy)");
  printTable(
    ["Id", "Nombre", "Demanda (kg)"],
    greedy.unassignedStops.map((stop) => [stop.id, stop.name, String(stop.demandKg)])
  );
}

console.log("");
console.log("Greedy inicial vs. Post 2-opt");
printTable(
  ["Métrica", "Greedy inicial", "Post 2-opt", "Ahorro"],
  [
    [
      "Km totales",
      fmt(greedyKm, 3),
      fmt(optKm, 3),
      `${fmt(greedyKm - optKm, 3)} km (${savingsPct(greedyKm, optKm)})`,
    ],
    [
      "Tiempo total (min)",
      fmt(greedyTime),
      fmt(optTime),
      `${fmt(greedyTime - optTime)} min (${savingsPct(greedyTime, optTime)})`,
    ],
    [
      "Vehículos usados",
      String(usedVehicles(greedy)),
      String(usedVehicles(optimized)),
      "—",
    ],
    [
      "Paradas no asignadas",
      String(greedy.unassignedStops.length),
      String(optimized.unassignedStops.length),
      "—",
    ],
  ]
);

console.log("");
console.log("Detalle de rutas");
printTable(
  [
    "Vehículo",
    "Paradas greedy",
    "kg greedy",
    "km greedy",
    "Paradas 2-opt",
    "kg 2-opt",
    "km 2-opt",
  ],
  fleet.map((vehicle) => {
    const before = routeByVehicle(greedy, vehicle.id);
    const after = routeByVehicle(optimized, vehicle.id);
    return [
      `${vehicle.id} ${vehicle.name}`,
      before ? String(before.stops.length) : "0",
      before ? String(before.totalDemandKg) : "0",
      before ? fmt(before.totalDistanceKm, 3) : "—",
      after ? String(after.stops.length) : "0",
      after ? String(after.totalDemandKg) : "0",
      after ? fmt(after.totalDistanceKm, 3) : "—",
    ];
  })
);

console.log("");
console.log("Secuencia post 2-opt");
printTable(
  ["Vehículo", "Orden de paradas", "kg", "km", "Tiempo (min)"],
  optimized.routes.map((route) => [
    route.vehicleId,
    route.stops.map((stop) => stop.id).join(" → ") || "—",
    String(route.totalDemandKg),
    fmt(route.totalDistanceKm, 3),
    fmt(route.totalTimeMin),
  ])
);

console.log("");
if (greedyKm > optKm) {
  console.log(
    `2-opt redujo ${fmt(greedyKm - optKm, 3)} km (${savingsPct(greedyKm, optKm)} respecto del greedy).`
  );
} else {
  console.log("2-opt no encontró una inversión intra-ruta que mejore la distancia.");
}

const BROKEN_VEHICLE_ID = "V2";
const brokenVehicle = fleet.find((vehicle) => vehicle.id === BROKEN_VEHICLE_ID);
const { newSolution: afterBreakdown, breakdownReport } = simulateBreakdown(
  optimized,
  BROKEN_VEHICLE_ID,
  fleet,
  depot
);

console.log("");
console.log("=== SIMULACIÓN DE INCIDENTE EN VIVO ===");
console.log("");

console.log("Estado del incidente");
printTable(
  ["Campo", "Valor"],
  [
    [
      "Vehículo caído",
      `${BROKEN_VEHICLE_ID}${brokenVehicle ? ` ${brokenVehicle.name}` : ""}`,
    ],
    ["Paradas a rescatar", String(breakdownReport.orphanStops.length)],
    ["kg afectados", String(breakdownReport.affectedKg)],
    [
      "Paradas huérfanas",
      breakdownReport.orphanStops.map((stop) => stop.id).join(", ") || "—",
    ],
  ]
);

console.log("");
console.log("Paradas reasignadas con éxito");
if (breakdownReport.reassigned.length === 0) {
  printTable(
    ["Id", "Nombre", "kg", "Nuevo camión", "km extra"],
    [["—", "Ninguna parada pudo reasignarse", "—", "—", "—"]]
  );
} else {
  printTable(
    ["Id", "Nombre", "kg", "Nuevo camión", "km extra"],
    breakdownReport.reassigned.map((item) => {
      const target = fleet.find((vehicle) => vehicle.id === item.toVehicleId);
      return [
        item.stopId,
        item.name,
        String(item.demandKg),
        `${item.toVehicleId}${target ? ` ${target.name}` : ""}`,
        fmt(item.extraKm, 3),
      ];
    })
  );
}

console.log("");
console.log("Paradas INFACTIBLES / NO ASIGNADAS");
if (breakdownReport.infeasible.length === 0) {
  printTable(
    ["Id", "Nombre", "kg", "Motivo del rechazo"],
    [["—", "Todas las paradas huérfanas fueron reasignadas", "—", "—"]]
  );
} else {
  printTable(
    ["Id", "Nombre", "kg", "Motivo del rechazo"],
    breakdownReport.infeasible.map((item) => [
      item.stopId,
      item.name,
      String(item.demandKg),
      item.reason,
    ])
  );
}

const operationalFleet = fleet.filter((vehicle) => vehicle.id !== BROKEN_VEHICLE_ID);

console.log("");
console.log("Flota operativa post-incidente");
printTable(
  ["Vehículo", "Paradas", "kg cargados", "km", "Tiempo (min)", "Orden"],
  operationalFleet.map((vehicle) => {
    const route = routeByVehicle(afterBreakdown, vehicle.id);
    return [
      `${vehicle.id} ${vehicle.name}`,
      route ? String(route.stops.length) : "0",
      route ? String(route.totalDemandKg) : "0",
      route ? fmt(route.totalDistanceKm, 3) : "—",
      route ? fmt(route.totalTimeMin) : "—",
      route ? route.stops.map((stop) => stop.id).join(" → ") : "sin ruta",
    ];
  })
);

console.log("");
printTable(
  ["Métrica", "Pre-incidente", "Post-incidente"],
  [
    ["Km totales", fmt(breakdownReport.kmBefore, 3), fmt(breakdownReport.kmAfter, 3)],
    [
      "Vehículos operativos",
      String(usedVehicles(optimized)),
      String(breakdownReport.vehiclesUsedAfter),
    ],
    [
      "Paradas no asignadas",
      String(optimized.unassignedStops.length),
      String(afterBreakdown.unassignedStops.length),
    ],
  ]
);

const rescuedKg = breakdownReport.reassigned.reduce((sum, item) => sum + item.demandKg, 0);
const failedKg = breakdownReport.infeasible.reduce((sum, item) => sum + item.demandKg, 0);
console.log("");
console.log(
  `Incidente ${BROKEN_VEHICLE_ID}: se rescataron ${breakdownReport.reassigned.length}/${breakdownReport.orphanStops.length} paradas (${rescuedKg} kg). ` +
    `${breakdownReport.infeasible.length} infactibles (${failedKg} kg).`
);
console.log("");
