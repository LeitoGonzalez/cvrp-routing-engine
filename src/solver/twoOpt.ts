import type { Location, Route, Solution, Stop, Vehicle } from "../models/types.js";
import { validateRoute } from "./validator.js";

export const MAX_TWO_OPT_ITERATIONS = 100;

function reverseSegment(stops: Stop[], from: number, to: number): Stop[] {
  return [
    ...stops.slice(0, from),
    ...stops.slice(from, to + 1).reverse(),
    ...stops.slice(to + 1),
  ];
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

function improveRoute(
  route: Route,
  vehicle: Vehicle,
  depot: Location,
  maxIterations: number
): Route {
  const improved = cloneRoute(route);
  if (improved.stops.length < 2) {
    return improved;
  }

  for (let iteration = 0; iteration < maxIterations; iteration++) {
    let bestStops: Stop[] | undefined;
    let bestDistance = improved.totalDistanceKm;
    let bestTime = improved.totalTimeMin;

    for (let i = 0; i < improved.stops.length - 1; i++) {
      for (let k = i + 1; k < improved.stops.length; k++) {
        const candidateStops = reverseSegment(improved.stops, i, k);
        const result = validateRoute(vehicle, candidateStops, depot);
        if (!result.isValid) {
          continue;
        }

        if (result.metrics.totalDistanceKm + 1e-9 < bestDistance) {
          bestDistance = result.metrics.totalDistanceKm;
          bestTime = result.metrics.totalTimeMin;
          bestStops = candidateStops;
        }
      }
    }

    if (!bestStops) {
      break;
    }

    improved.stops = bestStops;
    improved.totalDistanceKm = bestDistance;
    improved.totalTimeMin = bestTime;
  }

  return improved;
}

/**
 * 2-opt intra-ruta: invierte segmentos [i...k] si la ruta sigue siendo
 * factible y baja la distancia. Máximo 100 iteraciones por ruta.
 */
export function twoOpt(
  solution: Solution,
  fleet: Vehicle[],
  depot: Location,
  maxIterations = MAX_TWO_OPT_ITERATIONS
): Solution {
  const vehiclesById = new Map(fleet.map((vehicle) => [vehicle.id, vehicle]));
  const routes: Route[] = [];

  for (const route of solution.routes) {
    const vehicle = vehiclesById.get(route.vehicleId);
    if (!vehicle) {
      routes.push(cloneRoute(route));
      continue;
    }
    routes.push(improveRoute(route, vehicle, depot, maxIterations));
  }

  return {
    routes,
    unassignedStops: [...solution.unassignedStops],
    totalDistanceKm:
      Math.round(routes.reduce((sum, route) => sum + route.totalDistanceKm, 0) * 1000) / 1000,
  };
}
