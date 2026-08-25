import cors from "cors";
import express from "express";
import type { Request, Response } from "express";
import path from "node:path";
import { buildDemoFleet, depot, depotName, stops } from "./data/mendoza";
import type { Location, Solution, Stop, Vehicle } from "./models/types";
import { greedySolve } from "./solver/greedySolver";
import { simulateBreakdown } from "./solver/reRoute";
import { twoOpt } from "./solver/twoOpt";

const PORT = Number(process.env.PORT) || 3000;
const publicDir = path.join(process.cwd(), "public");

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.use(express.static(publicDir));

function demoPayload() {
  return {
    depot,
    depotName,
    stops,
    vehicles: buildDemoFleet(),
  };
}

function isLocation(value: unknown): value is Location {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const loc = value as Location;
  return typeof loc.lat === "number" && typeof loc.lng === "number";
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

app.get("/api/initial-data", (_req: Request, res: Response) => {
  res.json(demoPayload());
});

app.post("/api/solve", (req: Request, res: Response) => {
  const body = req.body as {
    depot?: Location;
    stops?: Stop[];
    vehicles?: Vehicle[];
  };

  const sceneDepot = isLocation(body.depot) ? body.depot : depot;
  const sceneStops = Array.isArray(body.stops) && body.stops.length > 0 ? body.stops : stops;
  const sceneVehicles =
    Array.isArray(body.vehicles) && body.vehicles.length > 0 ? body.vehicles : buildDemoFleet();

  const greedy = greedySolve(sceneStops, sceneVehicles, sceneDepot);
  const solution = twoOpt(greedy, sceneVehicles, sceneDepot);

  res.json({
    solution,
    greedyTotalDistanceKm: greedy.totalDistanceKm,
    metrics: solutionMetrics(solution),
  });
});

app.post("/api/simulate-breakdown", (req: Request, res: Response) => {
  const body = req.body as {
    solution?: Solution;
    brokenVehicleId?: string;
    depot?: Location;
    vehicles?: Vehicle[];
  };

  if (!body.solution || !body.brokenVehicleId) {
    res.status(400).json({
      error: "Se requieren solution y brokenVehicleId",
    });
    return;
  }

  const sceneDepot = isLocation(body.depot) ? body.depot : depot;
  const sceneVehicles =
    Array.isArray(body.vehicles) && body.vehicles.length > 0 ? body.vehicles : buildDemoFleet();

  const result = simulateBreakdown(
    body.solution,
    body.brokenVehicleId,
    sceneVehicles,
    sceneDepot
  );

  res.json({
    newSolution: result.newSolution,
    breakdownReport: result.breakdownReport,
    metrics: solutionMetrics(result.newSolution),
  });
});

app.get(/^\/(?!api\/).*/, (_req: Request, res: Response) => {
  res.sendFile(path.join(publicDir, "index.html"));
});

app.listen(PORT, () => {
  console.log(`CVRP-TW API + mapa en http://localhost:${PORT}`);
});
