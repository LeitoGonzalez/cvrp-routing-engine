export interface Location {
  lat: number;
  lng: number;
}

export interface TimeWindow {
  startMin: number;
  endMin: number;
}

export interface Stop {
  id: string;
  name: string;
  location: Location;
  demandKg: number;
  timeWindow: TimeWindow;
  serviceTimeMin: number;
}

export interface Vehicle {
  id: string;
  name: string;
  capacityKg: number;
  maxShiftMin: number;
}

export interface Route {
  vehicleId: string;
  stops: Stop[];
  totalDistanceKm: number;
  totalTimeMin: number;
  totalDemandKg: number;
  visits?: RouteVisit[];
}

export interface RouteVisit {
  seq: number;
  stopId: string;
  name: string;
  windowStartMin: number;
  windowEndMin: number;
  arrivalMin: number;
  waitMin: number;
  serviceStartMin: number;
  serviceEndMin: number;
  distanceFromPrevKm: number;
}

export interface Solution {
  routes: Route[];
  unassignedStops: Stop[];
  totalDistanceKm: number;
}
