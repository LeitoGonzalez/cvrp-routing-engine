import type { Location, Stop, Vehicle } from "../models/types.js";
import { buildDemoFleet, depot, depotName, stops as mendozaStops } from "./mendoza.js";

export type ScenarioId = "balanced" | "overload" | "tightWindows";

export interface TestScenario {
  id: ScenarioId;
  name: string;
  description: string;
  depot: Location;
  depotName: string;
  stops: Stop[];
  vehicles: Vehicle[];
}

export interface ScenarioSummary {
  id: ScenarioId;
  name: string;
  description: string;
  stopCount: number;
  fleetSize: number;
  fleetCapacityKg: number;
  totalDemandKg: number;
  totalCapacityKg: number;
}

function cloneStop(stop: Stop, patch: Partial<Stop> = {}): Stop {
  return {
    ...stop,
    location: { ...stop.location },
    timeWindow: { ...stop.timeWindow, ...patch.timeWindow },
    ...patch,
  };
}

function stopById(id: string): Stop {
  const found = mendozaStops.find((stop) => stop.id === id);
  if (!found) {
    throw new Error(`Parada ${id} no existe en el dataset de Mendoza.`);
  }
  return found;
}

function fleet(count: number, capacityKg: number, maxShiftMin = 480): Vehicle[] {
  return Array.from({ length: count }, (_, index) => {
    const n = index + 1;
    return {
      id: `V${n}`,
      name: `Camión 0${n}`,
      capacityKg,
      maxShiftMin,
    };
  });
}

function totalDemandKg(stops: Stop[]): number {
  return stops.reduce((sum, stop) => sum + stop.demandKg, 0);
}

const OVERLOAD_SPECS: { id: string; demandKg: number }[] = [
  { id: "S15", demandKg: 350 },
  { id: "S05", demandKg: 280 },
  { id: "S06", demandKg: 240 },
  { id: "S10", demandKg: 210 },
  { id: "S03", demandKg: 200 },
  { id: "S09", demandKg: 180 },
  { id: "S07", demandKg: 170 },
  { id: "S13", demandKg: 160 },
  { id: "S01", demandKg: 155 },
  { id: "S04", demandKg: 155 },
  { id: "S12", demandKg: 150 },
  { id: "S20", demandKg: 150 },
];

const TIGHT_WINDOW_SPECS: { id: string; startMin: number; endMin: number; serviceTimeMin: number }[] =
  [
    { id: "S07", startMin: 0, endMin: 30, serviceTimeMin: 12 },
    { id: "S10", startMin: 0, endMin: 32, serviceTimeMin: 14 },
    { id: "S05", startMin: 0, endMin: 35, serviceTimeMin: 14 },
    { id: "S09", startMin: 0, endMin: 35, serviceTimeMin: 12 },
    { id: "S12", startMin: 0, endMin: 32, serviceTimeMin: 12 },
    { id: "S01", startMin: 0, endMin: 30, serviceTimeMin: 10 },
    { id: "S04", startMin: 0, endMin: 30, serviceTimeMin: 10 },
    { id: "S15", startMin: 0, endMin: 35, serviceTimeMin: 14 },
    { id: "S08", startMin: 40, endMin: 80, serviceTimeMin: 10 },
    { id: "S16", startMin: 45, endMin: 85, serviceTimeMin: 10 },
    { id: "S11", startMin: 50, endMin: 90, serviceTimeMin: 10 },
    { id: "S02", startMin: 55, endMin: 95, serviceTimeMin: 10 },
    { id: "S13", startMin: 70, endMin: 110, serviceTimeMin: 12 },
    { id: "S18", startMin: 80, endMin: 120, serviceTimeMin: 10 },
    { id: "S14", startMin: 100, endMin: 145, serviceTimeMin: 10 },
  ];

const balanced: TestScenario = {
  id: "balanced",
  name: "Balanceado (Mendoza)",
  description:
    "Caso base: 20 paradas en el Gran Mendoza y flota de 4 camiones de 500 kg. Debe cubrir todas las paradas respetando ventanas 08:00–12:00.",
  depot,
  depotName,
  stops: mendozaStops.map((stop) => cloneStop(stop)),
  vehicles: buildDemoFleet(),
};

const overload: TestScenario = {
  id: "overload",
  name: "Sobrecarga de peso",
  description:
    "Caso de estrés por peso: flota de 2 vehículos de 400 kg frente a 2.400 kg de demanda total. Debe dejar paradas infactibles por capacidad excedida.",
  depot,
  depotName,
  stops: OVERLOAD_SPECS.map((spec) =>
    cloneStop(stopById(spec.id), {
      demandKg: spec.demandKg,
      timeWindow: { startMin: 0, endMin: 360 },
      serviceTimeMin: 15,
    })
  ),
  vehicles: fleet(2, 400),
};

const tightWindows: TestScenario = {
  id: "tightWindows",
  name: "Ventanas horarias estrechas",
  description:
    "Caso de estrés temporal: 15 paradas con ventanas de 30–45 min y 3 camiones. Debe evaluar esperas y rechazos por llegada fuera de ventana.",
  depot,
  depotName,
  stops: TIGHT_WINDOW_SPECS.map((spec) =>
    cloneStop(stopById(spec.id), {
      timeWindow: { startMin: spec.startMin, endMin: spec.endMin },
      serviceTimeMin: spec.serviceTimeMin,
    })
  ),
  vehicles: fleet(3, 500),
};

export const scenarios: Record<ScenarioId, TestScenario> = {
  balanced,
  overload,
  tightWindows,
};

export const SCENARIO_IDS: ScenarioId[] = ["balanced", "overload", "tightWindows"];

export function isScenarioId(value: string): value is ScenarioId {
  return SCENARIO_IDS.includes(value as ScenarioId);
}

export function getScenario(id: string): TestScenario | undefined {
  if (!isScenarioId(id)) {
    return undefined;
  }
  return scenarios[id];
}

export function summarizeScenario(scenario: TestScenario): ScenarioSummary {
  const capacity = scenario.vehicles.reduce((sum, vehicle) => sum + vehicle.capacityKg, 0);
  return {
    id: scenario.id,
    name: scenario.name,
    description: scenario.description,
    stopCount: scenario.stops.length,
    fleetSize: scenario.vehicles.length,
    fleetCapacityKg: scenario.vehicles[0]?.capacityKg ?? 0,
    totalDemandKg: totalDemandKg(scenario.stops),
    totalCapacityKg: capacity,
  };
}

export function listScenarioSummaries(): ScenarioSummary[] {
  return SCENARIO_IDS.map((id) => summarizeScenario(scenarios[id]));
}
