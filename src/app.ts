import cors from "cors";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import path from "node:path";
import { depot } from "./data/mendoza.js";
import {
  getScenario,
  listScenarioSummaries,
  type TestScenario,
} from "./data/scenarios.js";
import type { Location, Solution, Stop, Vehicle } from "./models/types.js";
import { greedySolve } from "./solver/greedySolver.js";
import { simulateBreakdown } from "./solver/reRoute.js";
import { twoOpt } from "./solver/twoOpt.js";
import { validateRoute } from "./solver/validator.js";

const publicDir = path.join(process.cwd(), "public");

function isLocation(value: unknown): value is Location {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const loc = value as Location;
  return typeof loc.lat === "number" && typeof loc.lng === "number";
}

function scenarioPayload(scenario: TestScenario) {
  return {
    id: scenario.id,
    name: scenario.name,
    description: scenario.description,
    depot: scenario.depot,
    depotName: scenario.depotName,
    stops: scenario.stops,
    vehicles: scenario.vehicles,
  };
}

function attachVisits(solution: Solution, vehicles: Vehicle[], depot: Location): Solution {
  const byId = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));
  return {
    ...solution,
    routes: solution.routes.map((route) => {
      const vehicle = byId.get(route.vehicleId);
      if (!vehicle) {
        return { ...route, visits: [] };
      }
      const validated = validateRoute(vehicle, route.stops, depot);
      return {
        ...route,
        visits: validated.metrics.visits.map((visit, index) => {
          const stop = route.stops[index];
          return {
            seq: index + 1,
            stopId: visit.stopId,
            name: visit.name,
            windowStartMin: stop?.timeWindow.startMin ?? 0,
            windowEndMin: stop?.timeWindow.endMin ?? 0,
            arrivalMin: visit.arrivalMin,
            waitMin: visit.waitMin,
            serviceStartMin: visit.serviceStartMin,
            serviceEndMin: visit.serviceEndMin,
            distanceFromPrevKm: visit.distanceFromPrevKm,
          };
        }),
      };
    }),
  };
}

function solutionMetrics(solution: Solution) {
  const totalTimeMin = solution.routes.reduce((sum, route) => sum + route.totalTimeMin, 0);
  return {
    totalDistanceKm: solution.totalDistanceKm,
    totalTimeMin: Math.round(totalTimeMin * 100) / 100,
    vehiclesUsed: solution.routes.filter((route) => route.stops.length > 0).length,
    unassignedCount: solution.unassignedStops.length,
    routes: solution.routes.map((route) => ({
      vehicleId: route.vehicleId,
      stopCount: route.stops.length,
      totalDemandKg: route.totalDemandKg,
      totalDistanceKm: route.totalDistanceKm,
      totalTimeMin: route.totalTimeMin,
      stopIds: route.stops.map((stop) => stop.id),
    })),
  };
}

function resolveSolveInput(body: {
  scenarioId?: string;
  depot?: Location;
  stops?: Stop[];
  vehicles?: Vehicle[];
}): { depot: Location; stops: Stop[]; vehicles: Vehicle[] } | { error: string } {
  if (typeof body.scenarioId === "string" && body.scenarioId.length > 0) {
    const scenario = getScenario(body.scenarioId);
    if (!scenario) {
      return { error: `Escenario desconocido: ${body.scenarioId}` };
    }
    return {
      depot: scenario.depot,
      stops: scenario.stops,
      vehicles: scenario.vehicles,
    };
  }

  const hasCustom =
    Array.isArray(body.stops) &&
    body.stops.length > 0 &&
    Array.isArray(body.vehicles) &&
    body.vehicles.length > 0;

  if (hasCustom) {
    return {
      depot: isLocation(body.depot) ? body.depot : depot,
      stops: body.stops as Stop[],
      vehicles: body.vehicles as Vehicle[],
    };
  }

  const balanced = getScenario("balanced");
  if (!balanced) {
    return { error: "No hay escenario balanceado disponible" };
  }
  return {
    depot: balanced.depot,
    stops: balanced.stops,
    vehicles: balanced.vehicles,
  };
}

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

const api = express.Router();

api.get("/scenarios", (_req: Request, res: Response) => {
  res.json({ scenarios: listScenarioSummaries() });
});

api.get("/scenarios/:id", (req: Request, res: Response) => {
  const scenario = getScenario(String(req.params.id ?? ""));
  if (!scenario) {
    res.status(404).json({ error: `Escenario desconocido: ${req.params.id}` });
    return;
  }
  res.json(scenarioPayload(scenario));
});

api.get("/initial-data", (_req: Request, res: Response) => {
  const balanced = getScenario("balanced");
  if (!balanced) {
    res.status(500).json({ error: "Escenario base no disponible" });
    return;
  }
  res.json(scenarioPayload(balanced));
});

api.post("/solve", (req: Request, res: Response) => {
  const resolved = resolveSolveInput(req.body as {
    scenarioId?: string;
    depot?: Location;
    stops?: Stop[];
    vehicles?: Vehicle[];
  });

  if ("error" in resolved) {
    res.status(400).json({ error: resolved.error });
    return;
  }

  const greedy = attachVisits(
    greedySolve(resolved.stops, resolved.vehicles, resolved.depot),
    resolved.vehicles,
    resolved.depot
  );
  const solution = attachVisits(
    twoOpt(greedy, resolved.vehicles, resolved.depot),
    resolved.vehicles,
    resolved.depot
  );

  res.json({
    greedy,
    solution,
    greedyTotalDistanceKm: greedy.totalDistanceKm,
    greedyMetrics: solutionMetrics(greedy),
    metrics: solutionMetrics(solution),
  });
});

api.post("/simulate-breakdown", (req: Request, res: Response) => {
  const body = req.body as {
    solution?: Solution;
    brokenVehicleId?: string;
    depot?: Location;
    vehicles?: Vehicle[];
    scenarioId?: string;
  };

  if (!body.solution || !body.brokenVehicleId) {
    res.status(400).json({
      error: "Se requieren solution y brokenVehicleId",
    });
    return;
  }

  const fromScenario = body.scenarioId ? getScenario(body.scenarioId) : undefined;
  const sceneDepot = isLocation(body.depot)
    ? body.depot
    : fromScenario?.depot ?? depot;
  const sceneVehicles =
    Array.isArray(body.vehicles) && body.vehicles.length > 0
      ? body.vehicles
      : fromScenario?.vehicles;

  if (!sceneVehicles) {
    res.status(400).json({ error: "Se requiere vehicles o scenarioId" });
    return;
  }

  const result = simulateBreakdown(
    body.solution,
    body.brokenVehicleId,
    sceneVehicles,
    sceneDepot
  );
  const newSolution = attachVisits(result.newSolution, sceneVehicles, sceneDepot);

  res.json({
    newSolution,
    breakdownReport: result.breakdownReport,
    metrics: solutionMetrics(newSolution),
  });
});

api.use((_req: Request, res: Response) => {
  res.status(404).json({ error: "Ruta de API no encontrada" });
});

app.use("/api", api);

app.use(express.static(publicDir));
app.get("/", (_req: Request, res: Response) => {
  res.sendFile(path.join(publicDir, "index.html"));
});
app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.method !== "GET" || req.path.startsWith("/api")) {
    next();
    return;
  }
  res.sendFile(path.join(publicDir, "index.html"));
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const message = err instanceof Error ? err.message : "Error interno";
  console.error(err);
  if (!res.headersSent) {
    res.status(500).json({ error: message });
  }
});

export default app;
