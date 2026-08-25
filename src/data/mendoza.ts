import type { Location, Stop, Vehicle } from "../models/types.js";

/**
 * Dataset de prueba — Gran Mendoza, Argentina.
 * Los tiempos están en minutos desde las 08:00 (inicio de jornada).
 * Ej.: 0 = 08:00, 120 = 10:00, 240 = 12:00.
 */
export const depot: Location = {
  lat: -32.933,
  lng: -68.848,
};

export const depotName = "CD Godoy Cruz";

export const vehicles: Vehicle[] = [
  {
    id: "V1",
    name: "Camión 01",
    capacityKg: 1200,
    maxShiftMin: 480,
  },
  {
    id: "V2",
    name: "Camión 02",
    capacityKg: 800,
    maxShiftMin: 420,
  },
];

export const stops: Stop[] = [
  {
    id: "S01",
    name: "Plaza Independencia",
    location: { lat: -32.8897, lng: -68.8448 },
    demandKg: 80,
    timeWindow: { startMin: 0, endMin: 240 },
    serviceTimeMin: 15,
  },
  {
    id: "S02",
    name: "Parque San Martín",
    location: { lat: -32.8894, lng: -68.872 },
    demandKg: 45,
    timeWindow: { startMin: 30, endMin: 210 },
    serviceTimeMin: 12,
  },
  {
    id: "S03",
    name: "Universidad Nacional de Cuyo",
    location: { lat: -32.8786, lng: -68.8797 },
    demandKg: 110,
    timeWindow: { startMin: 60, endMin: 300 },
    serviceTimeMin: 20,
  },
  {
    id: "S04",
    name: "Terminal del Sol",
    location: { lat: -32.8928, lng: -68.8375 },
    demandKg: 95,
    timeWindow: { startMin: 0, endMin: 180 },
    serviceTimeMin: 18,
  },
  {
    id: "S05",
    name: "Palmares Open Mall",
    location: { lat: -32.9615, lng: -68.879 },
    demandKg: 140,
    timeWindow: { startMin: 90, endMin: 330 },
    serviceTimeMin: 25,
  },
  {
    id: "S06",
    name: "Mendoza Plaza Shopping",
    location: { lat: -32.9608, lng: -68.8594 },
    demandKg: 125,
    timeWindow: { startMin: 120, endMin: 360 },
    serviceTimeMin: 22,
  },
  {
    id: "S07",
    name: "Aeropuerto El Plumerillo",
    location: { lat: -32.8278, lng: -68.7928 },
    demandKg: 70,
    timeWindow: { startMin: 0, endMin: 150 },
    serviceTimeMin: 15,
  },
  {
    id: "S08",
    name: "Hospital Central",
    location: { lat: -32.8908, lng: -68.8389 },
    demandKg: 55,
    timeWindow: { startMin: 0, endMin: 270 },
    serviceTimeMin: 12,
  },
  {
    id: "S09",
    name: "Municipalidad de Maipú",
    location: { lat: -32.9842, lng: -68.7881 },
    demandKg: 85,
    timeWindow: { startMin: 60, endMin: 300 },
    serviceTimeMin: 16,
  },
  {
    id: "S10",
    name: "Luján de Cuyo centro",
    location: { lat: -33.0478, lng: -68.8764 },
    demandKg: 100,
    timeWindow: { startMin: 90, endMin: 360 },
    serviceTimeMin: 18,
  },
  {
    id: "S11",
    name: "Godoy Cruz centro",
    location: { lat: -32.9253, lng: -68.8447 },
    demandKg: 60,
    timeWindow: { startMin: 0, endMin: 240 },
    serviceTimeMin: 10,
  },
  {
    id: "S12",
    name: "Las Heras centro",
    location: { lat: -32.8503, lng: -68.8264 },
    demandKg: 75,
    timeWindow: { startMin: 30, endMin: 210 },
    serviceTimeMin: 14,
  },
  {
    id: "S13",
    name: "Guaymallén / Villa Nueva",
    location: { lat: -32.8947, lng: -68.8067 },
    demandKg: 90,
    timeWindow: { startMin: 45, endMin: 255 },
    serviceTimeMin: 15,
  },
  {
    id: "S14",
    name: "Chacras de Coria",
    location: { lat: -32.9847, lng: -68.8903 },
    demandKg: 50,
    timeWindow: { startMin: 120, endMin: 360 },
    serviceTimeMin: 12,
  },
  {
    id: "S15",
    name: "Mercado Central",
    location: { lat: -32.8794, lng: -68.8314 },
    demandKg: 160,
    timeWindow: { startMin: 0, endMin: 150 },
    serviceTimeMin: 25,
  },
  {
    id: "S16",
    name: "Peatonal Sarmiento",
    location: { lat: -32.8905, lng: -68.8432 },
    demandKg: 40,
    timeWindow: { startMin: 0, endMin: 240 },
    serviceTimeMin: 10,
  },
  {
    id: "S17",
    name: "Cerro de la Gloria",
    location: { lat: -32.8899, lng: -68.8906 },
    demandKg: 35,
    timeWindow: { startMin: 60, endMin: 300 },
    serviceTimeMin: 10,
  },
  {
    id: "S18",
    name: "Palacio de Tribunales",
    location: { lat: -32.8872, lng: -68.8386 },
    demandKg: 65,
    timeWindow: { startMin: 30, endMin: 210 },
    serviceTimeMin: 14,
  },
  {
    id: "S19",
    name: "Parque O'Higgins",
    location: { lat: -32.9056, lng: -68.8472 },
    demandKg: 48,
    timeWindow: { startMin: 0, endMin: 180 },
    serviceTimeMin: 10,
  },
  {
    id: "S20",
    name: "Estación Mendoza",
    location: { lat: -32.8836, lng: -68.8339 },
    demandKg: 88,
    timeWindow: { startMin: 45, endMin: 270 },
    serviceTimeMin: 16,
  },
];

export const dataset = {
  depot,
  depotName,
  vehicles,
  stops,
};

export const DEMO_FLEET_SIZE = 4;
export const DEMO_CAPACITY_KG = 500;
export const DEMO_MAX_SHIFT_MIN = 480;

/** Flota del escenario demo (4 × 500 kg), usada por la API y el CLI. */
export function buildDemoFleet(): Vehicle[] {
  return Array.from({ length: DEMO_FLEET_SIZE }, (_, index) => {
    const n = index + 1;
    return {
      id: `V${n}`,
      name: `Camión 0${n}`,
      capacityKg: DEMO_CAPACITY_KG,
      maxShiftMin: DEMO_MAX_SHIFT_MIN,
    };
  });
}
