import { haversine } from "../geo/haversine.js";
import type { Location, Route, Solution, Stop, Vehicle } from "../models/types.js";
import { twoOpt } from "./twoOpt.js";
import { validateRoute } from "./validator.js";

export const CAPACITY_EXCEEDED = "Capacidad excedida";
export const OUT_OF_TIME_WINDOW = "Fuera de ventana horaria";

export type RejectionReason = typeof CAPACITY_EXCEEDED | typeof OUT_OF_TIME_WINDOW;

export interface ReassignedStopReport {
  stopId: string;
  name: string;
  demandKg: number;
  fromVehicleId: string;
  toVehicleId: string;
  insertAt: number;
  extraKm: number;
}

export interface InfeasibleStopReport {
  stopId: string;
  name: string;
  demandKg: number;
  reason: RejectionReason;
}

export interface BreakdownReport {
  brokenVehicleId: string;
  orphanStops: Stop[];
  affectedKg: number;
  reassigned: ReassignedStopReport[];
  infeasible: InfeasibleStopReport[];
  kmBefore: number;
  kmAfter: number;
  vehiclesUsedAfter: number;
}

export interface BreakdownResult {
  newSolution: Solution;
  breakdownReport: BreakdownReport;
}

function roundKm(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function cloneRoute(route: Route): Route {
  return {
    vehicleId: route.vehicleId,
    stops: [...route.stops],
    totalDistanceKm: route.totalDistanceKm,
    totalTimeMin: route.totalTimeMin,
    totalDemandKg: route.totalDemandKg,
  };
}

function insertionExtraKm(
  routeStops: Stop[],
  insertAt: number,
  stop: Stop,
  depot: Location
): number {
  const prev = insertAt === 0 ? depot : routeStops[insertAt - 1]!.location;
  const next = insertAt === routeStops.length ? depot : routeStops[insertAt]!.location;
  return (
    haversine(prev, stop.location) +
    haversine(stop.location, next) -
    haversine(prev, next)
  );
}

function toRoute(vehicle: Vehicle, stops: Stop[], depot: Location): Route {
  const result = validateRoute(vehicle, stops, depot);
  return {
    vehicleId: vehicle.id,
    stops: [...stops],
    totalDistanceKm: result.metrics.totalDistanceKm,
    totalTimeMin: result.metrics.totalTimeMin,
    totalDemandKg: result.metrics.totalDemandKg,
  };
}

function loadKg(stops: Stop[]): number {
  return stops.reduce((sum, stop) => sum + stop.demandKg, 0);
}

function findCheapestInsertionForStop(
  stop: Stop,
  remainingVehicles: Vehicle[],
  routesByVehicle: Map<string, Stop[]>,
  depot: Location
): { vehicleId: string; insertAt: number; extraKm: number } | undefined {
  let best: { vehicleId: string; insertAt: number; extraKm: number } | undefined;

  for (const vehicle of remainingVehicles) {
    const routeStops = routesByVehicle.get(vehicle.id) ?? [];

    for (let insertAt = 0; insertAt <= routeStops.length; insertAt++) {
      const trial = [
        ...routeStops.slice(0, insertAt),
        stop,
        ...routeStops.slice(insertAt),
      ];
      const result = validateRoute(vehicle, trial, depot);
      if (!result.isValid) {
        continue;
      }

      const extraKm = insertionExtraKm(routeStops, insertAt, stop, depot);
      if (!best || extraKm < best.extraKm - 1e-9) {
        best = { vehicleId: vehicle.id, insertAt, extraKm };
      }
    }
  }

  return best;
}

function classifyRejection(
  stop: Stop,
  remainingVehicles: Vehicle[],
  routesByVehicle: Map<string, Stop[]>
): RejectionReason {
  const hasCapacity = remainingVehicles.some((vehicle) => {
    const routeStops = routesByVehicle.get(vehicle.id) ?? [];
    return loadKg(routeStops) + stop.demandKg <= vehicle.capacityKg;
  });

  return hasCapacity ? OUT_OF_TIME_WINDOW : CAPACITY_EXCEEDED;
}

function emptySolution(current: Solution): Solution {
  return {
    routes: current.routes.map(cloneRoute),
    unassignedStops: [...current.unassignedStops],
    totalDistanceKm: current.totalDistanceKm,
  };
}

/**
 * Simula la avería de un vehículo y reinserta sus paradas en la flota operativa.
 * Las que no entran (capacidad o ventana horaria) quedan explícitamente infactibles.
 */
export function simulateBreakdown(
  currentSolution: Solution,
  brokenVehicleId: string,
  availableVehicles: Vehicle[],
  depot: Location
): BreakdownResult {
  const remainingVehicles = availableVehicles.filter(
    (vehicle) => vehicle.id !== brokenVehicleId
  );
  const brokenRoute = currentSolution.routes.find(
    (route) => route.vehicleId === brokenVehicleId
  );

  if (!brokenRoute) {
    const unchanged = emptySolution(currentSolution);
    return {
      newSolution: unchanged,
      breakdownReport: {
        brokenVehicleId,
        orphanStops: [],
        affectedKg: 0,
        reassigned: [],
        infeasible: [],
        kmBefore: currentSolution.totalDistanceKm,
        kmAfter: currentSolution.totalDistanceKm,
        vehiclesUsedAfter: currentSolution.routes.length,
      },
    };
  }

  const orphans = [...brokenRoute.stops];
  const routesByVehicle = new Map<string, Stop[]>();

  for (const route of currentSolution.routes) {
    if (route.vehicleId === brokenVehicleId) {
      continue;
    }
    if (!remainingVehicles.some((vehicle) => vehicle.id === route.vehicleId)) {
      continue;
    }
    routesByVehicle.set(route.vehicleId, [...route.stops]);
  }

  for (const vehicle of remainingVehicles) {
    if (!routesByVehicle.has(vehicle.id)) {
      routesByVehicle.set(vehicle.id, []);
    }
  }

  const reassigned: ReassignedStopReport[] = [];
  const infeasible: InfeasibleStopReport[] = [];

  for (const stop of orphans) {
    const insertion = findCheapestInsertionForStop(
      stop,
      remainingVehicles,
      routesByVehicle,
      depot
    );

    if (!insertion) {
      infeasible.push({
        stopId: stop.id,
        name: stop.name,
        demandKg: stop.demandKg,
        reason: classifyRejection(stop, remainingVehicles, routesByVehicle),
      });
      continue;
    }

    const targetStops = routesByVehicle.get(insertion.vehicleId) ?? [];
    targetStops.splice(insertion.insertAt, 0, stop);
    routesByVehicle.set(insertion.vehicleId, targetStops);

    reassigned.push({
      stopId: stop.id,
      name: stop.name,
      demandKg: stop.demandKg,
      fromVehicleId: brokenVehicleId,
      toVehicleId: insertion.vehicleId,
      insertAt: insertion.insertAt,
      extraKm: roundKm(insertion.extraKm),
    });
  }

  const rebuiltRoutes: Route[] = [];
  for (const vehicle of remainingVehicles) {
    const routeStops = routesByVehicle.get(vehicle.id) ?? [];
    if (routeStops.length === 0) {
      continue;
    }
    rebuiltRoutes.push(toRoute(vehicle, routeStops, depot));
  }

  const infeasibleStops = orphans.filter((stop) =>
    infeasible.some((item) => item.stopId === stop.id)
  );

  const preOpt: Solution = {
    routes: rebuiltRoutes,
    unassignedStops: [...currentSolution.unassignedStops, ...infeasibleStops],
    totalDistanceKm: roundKm(
      rebuiltRoutes.reduce((sum, route) => sum + route.totalDistanceKm, 0)
    ),
  };

  const newSolution = twoOpt(preOpt, remainingVehicles, depot);

  return {
    newSolution,
    breakdownReport: {
      brokenVehicleId,
      orphanStops: orphans,
      affectedKg: loadKg(orphans),
      reassigned,
      infeasible,
      kmBefore: currentSolution.totalDistanceKm,
      kmAfter: newSolution.totalDistanceKm,
      vehiclesUsedAfter: newSolution.routes.filter((route) => route.stops.length > 0)
        .length,
    },
  };
}
