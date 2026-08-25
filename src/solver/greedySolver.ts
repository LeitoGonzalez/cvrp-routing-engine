import { haversine } from "../geo/haversine.js";
import type { Location, Route, Solution, Stop, Vehicle } from "../models/types.js";
import { validateRoute } from "./validator.js";

function lastLocation(routeStops: Stop[], depot: Location): Location {
  const last = routeStops[routeStops.length - 1];
  return last ? last.location : depot;
}

function roundKm(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function toRoute(vehicle: Vehicle, stops: Stop[], depot: Location): Route | undefined {
  const result = validateRoute(vehicle, stops, depot);
  if (!result.isValid) {
    return undefined;
  }

  return {
    vehicleId: vehicle.id,
    stops: [...stops],
    totalDistanceKm: result.metrics.totalDistanceKm,
    totalTimeMin: result.metrics.totalTimeMin,
    totalDemandKg: result.metrics.totalDemandKg,
  };
}

/**
 * Elige la parada no asignada más cercana al final actual de la ruta
 * (depósito si está vacía) que, al insertarse, siga siendo factible.
 * Prueba todas las posiciones y se queda con la de menor km extra.
 */
function findCheapestValidInsertion(
  vehicle: Vehicle,
  routeStops: Stop[],
  unassigned: Stop[],
  depot: Location
): { stopIndex: number; insertAt: number; extraKm: number } | undefined {
  const origin = lastLocation(routeStops, depot);
  let best:
    | { stopIndex: number; insertAt: number; extraKm: number; nearestKm: number }
    | undefined;

  for (let stopIndex = 0; stopIndex < unassigned.length; stopIndex++) {
    const stop = unassigned[stopIndex];
    if (!stop) {
      continue;
    }

    const nearestKm = haversine(origin, stop.location);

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

      const prev = insertAt === 0 ? depot : routeStops[insertAt - 1]!.location;
      const next = insertAt === routeStops.length ? depot : routeStops[insertAt]!.location;
      const extraKm =
        haversine(prev, stop.location) +
        haversine(stop.location, next) -
        haversine(prev, next);

      if (
        !best ||
        extraKm < best.extraKm - 1e-9 ||
        (Math.abs(extraKm - best.extraKm) < 1e-9 && nearestKm < best.nearestKm)
      ) {
        best = { stopIndex, insertAt, extraKm, nearestKm };
      }
    }
  }

  return best;
}

/**
 * Construcción voraz CVRP-TW: nearest neighbor + inserción de menor costo.
 * Recorre la flota; si no hay ninguna parada factible para el vehículo actual, lo cierra.
 */
export function greedySolve(
  unassignedStops: Stop[],
  fleet: Vehicle[],
  depot: Location
): Solution {
  const remaining = [...unassignedStops];
  const routes: Route[] = [];

  for (const vehicle of fleet) {
    if (remaining.length === 0) {
      break;
    }

    const routeStops: Stop[] = [];

    while (remaining.length > 0) {
      const insertion = findCheapestValidInsertion(vehicle, routeStops, remaining, depot);
      if (!insertion) {
        break;
      }

      const [stop] = remaining.splice(insertion.stopIndex, 1);
      if (!stop) {
        break;
      }
      routeStops.splice(insertion.insertAt, 0, stop);
    }

    if (routeStops.length === 0) {
      continue;
    }

    const route = toRoute(vehicle, routeStops, depot);
    if (route) {
      routes.push(route);
    }
  }

  return {
    routes,
    unassignedStops: remaining,
    totalDistanceKm: roundKm(routes.reduce((sum, route) => sum + route.totalDistanceKm, 0)),
  };
}
