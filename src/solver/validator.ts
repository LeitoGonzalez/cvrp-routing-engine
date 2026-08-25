import { haversine } from "../geo/haversine.js";
import type { Location, Stop, Vehicle } from "../models/types.js";

export const SPEED_KMH = 30;

export interface StopVisitMetrics {
  stopId: string;
  name: string;
  distanceFromPrevKm: number;
  travelMin: number;
  arrivalMin: number;
  waitMin: number;
  serviceStartMin: number;
  serviceEndMin: number;
}

export interface RouteMetrics {
  totalDemandKg: number;
  remainingCapacityKg: number;
  totalDistanceKm: number;
  totalTravelMin: number;
  totalWaitMin: number;
  totalServiceMin: number;
  totalTimeMin: number;
  returnToDepotKm: number;
  returnToDepotMin: number;
  visits: StopVisitMetrics[];
}

export interface ValidationResult {
  isValid: boolean;
  reason?: string;
  metrics: RouteMetrics;
}

function travelMinutes(from: Location, to: Location): { km: number; min: number } {
  const km = haversine(from, to);
  return { km, min: (km / SPEED_KMH) * 60 };
}

function emptyMetrics(vehicle: Vehicle): RouteMetrics {
  return {
    totalDemandKg: 0,
    remainingCapacityKg: vehicle.capacityKg,
    totalDistanceKm: 0,
    totalTravelMin: 0,
    totalWaitMin: 0,
    totalServiceMin: 0,
    totalTimeMin: 0,
    returnToDepotKm: 0,
    returnToDepotMin: 0,
    visits: [],
  };
}

function round(value: number, decimals = 3): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function finalizeMetrics(metrics: RouteMetrics): RouteMetrics {
  return {
    ...metrics,
    totalDistanceKm: round(metrics.totalDistanceKm),
    totalTravelMin: round(metrics.totalTravelMin, 2),
    totalWaitMin: round(metrics.totalWaitMin, 2),
    totalTimeMin: round(metrics.totalTimeMin, 2),
    returnToDepotKm: round(metrics.returnToDepotKm),
    returnToDepotMin: round(metrics.returnToDepotMin, 2),
    visits: metrics.visits.map((visit) => ({
      ...visit,
      distanceFromPrevKm: round(visit.distanceFromPrevKm),
      travelMin: round(visit.travelMin, 2),
      arrivalMin: round(visit.arrivalMin, 2),
      waitMin: round(visit.waitMin, 2),
      serviceStartMin: round(visit.serviceStartMin, 2),
      serviceEndMin: round(visit.serviceEndMin, 2),
    })),
  };
}

/**
 * Valida capacidad y ventanas horarias de una ruta.
 * El reloj empieza en 0 al salir del depósito (inicio de jornada).
 * Velocidad constante: 30 km/h. Si llega antes de startMin, espera.
 */
export function validateRoute(
  vehicle: Vehicle,
  stops: Stop[],
  depot: Location
): ValidationResult {
  const totalDemandKg = stops.reduce((sum, stop) => sum + stop.demandKg, 0);
  const metrics = emptyMetrics(vehicle);
  metrics.totalDemandKg = totalDemandKg;
  metrics.remainingCapacityKg = vehicle.capacityKg - totalDemandKg;
  metrics.totalServiceMin = stops.reduce((sum, stop) => sum + stop.serviceTimeMin, 0);

  if (totalDemandKg > vehicle.capacityKg) {
    return {
      isValid: false,
      reason: `Capacidad excedida: demanda ${totalDemandKg} kg > capacidad ${vehicle.capacityKg} kg`,
      metrics: finalizeMetrics(metrics),
    };
  }

  let currentLocation = depot;
  let currentTimeMin = 0;
  let totalDistanceKm = 0;
  let totalTravelMin = 0;
  let totalWaitMin = 0;

  for (const stop of stops) {
    const { km, min } = travelMinutes(currentLocation, stop.location);
    const arrivalMin = currentTimeMin + min;

    if (arrivalMin > stop.timeWindow.endMin) {
      metrics.totalDistanceKm = totalDistanceKm + km;
      metrics.totalTravelMin = totalTravelMin + min;
      metrics.totalWaitMin = totalWaitMin;
      metrics.totalTimeMin = arrivalMin;
      metrics.visits.push({
        stopId: stop.id,
        name: stop.name,
        distanceFromPrevKm: km,
        travelMin: min,
        arrivalMin,
        waitMin: 0,
        serviceStartMin: arrivalMin,
        serviceEndMin: arrivalMin,
      });

      return {
        isValid: false,
        reason: `Llegada tardía a "${stop.name}" (${stop.id}): t=${arrivalMin.toFixed(1)} min > fin de ventana ${stop.timeWindow.endMin} min`,
        metrics: finalizeMetrics(metrics),
      };
    }

    const waitMin = Math.max(0, stop.timeWindow.startMin - arrivalMin);
    const serviceStartMin = arrivalMin + waitMin;
    const serviceEndMin = serviceStartMin + stop.serviceTimeMin;

    metrics.visits.push({
      stopId: stop.id,
      name: stop.name,
      distanceFromPrevKm: km,
      travelMin: min,
      arrivalMin,
      waitMin,
      serviceStartMin,
      serviceEndMin,
    });

    totalDistanceKm += km;
    totalTravelMin += min;
    totalWaitMin += waitMin;
    currentTimeMin = serviceEndMin;
    currentLocation = stop.location;
  }

  const home = travelMinutes(currentLocation, depot);
  const totalTimeMin = currentTimeMin + home.min;

  metrics.totalDistanceKm = totalDistanceKm + home.km;
  metrics.totalTravelMin = totalTravelMin + home.min;
  metrics.totalWaitMin = totalWaitMin;
  metrics.totalTimeMin = totalTimeMin;
  metrics.returnToDepotKm = home.km;
  metrics.returnToDepotMin = home.min;

  const rounded = finalizeMetrics(metrics);

  if (totalTimeMin > vehicle.maxShiftMin) {
    return {
      isValid: false,
      reason: `Jornada excedida: ${totalTimeMin.toFixed(1)} min > máximo ${vehicle.maxShiftMin} min`,
      metrics: rounded,
    };
  }

  return { isValid: true, metrics: rounded };
}
