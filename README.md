# CVRP-TW Heuristic Solver & Live Dynamic Re-routing Engine

TypeScript/Node.js engine for the **Capacitated Vehicle Routing Problem with Time Windows (CVRP-TW / VRPTW)**.

A single depot must serve a set of stops with known demand (kg). Each stop has a hard time window `[startMin, endMin]` and a service duration. Each vehicle has a payload cap and a maximum shift length. The planner must build feasible routes that minimize total Haversine distance (km) while never violating capacity or windows.

The problem is **NP-hard**: exact methods (branch-and-cut, set partitioning) do not scale past modest instances. This repository implements a polynomial construction heuristic, a local-search improver, and a live incident re-router instead of an exact MIP.

Demo instance: 1 depot + 20 stops in Greater Mendoza, Argentina, 4 vehicles × 500 kg.

## Key features

- **Hard-constraint validator** — payload in kg; time windows with waiting if early and rejection if late; per-stop service time; return-to-depot shift limit (`src/solver/validator.ts`).
- **Greedy construction** — nearest neighbor with cheapest marginal insertion cost. Each unassigned stop is tried in every feasible slot; the extra-km insertion that still passes `validateRoute` wins (`src/solver/greedySolver.ts`).
- **Intra-route 2-opt** — reverse segments `[i…k]` when the reversed route stays feasible and total km drop. At most 100 iterations per route (`src/solver/twoOpt.ts`).
- **Dynamic re-routing / incident simulator** — drop a vehicle, reinsert orphan stops into remaining routes at the cheapest feasible slot, flag leftovers with an explicit reason (`Capacidad excedida` or `Fuera de ventana horaria`), then re-run 2-opt (`src/solver/reRoute.ts`).
- **In-memory Haversine matrix** — great-circle km between WGS84 coordinates. No Google Maps, OSRM, or other third-party routing APIs (`src/geo/haversine.ts`).

## Quick start

Requires Node.js 18+.

```bash
npm install
npm start
```

The executable (`src/index.ts`) prints:

1. Greedy construction metrics on the Mendoza dataset.
2. Post 2-opt comparison (km, time, per-vehicle load).
3. A live incident: vehicle **V2** breaks; remaining fleet absorbs what it can.

Useful scripts:

| Command            | Purpose                          |
| ------------------ | -------------------------------- |
| `npm start`        | Run the full demo with `tsx`     |
| `npm run typecheck`| `tsc --noEmit`                   |
| `npm run build`    | Emit `dist/`                     |

## Layout

```
src/
  models/types.ts          Location, Stop, Vehicle, Route, Solution
  geo/haversine.ts         Great-circle distance (km)
  data/mendoza.ts          Depot + 20 stops (demand, windows, service)
  solver/validator.ts      Hard feasibility + route metrics
  solver/greedySolver.ts   Constructive heuristic
  solver/twoOpt.ts         Intra-route local search
  solver/reRoute.ts        Breakdown simulation + hot reinsert
  index.ts                 Demo driver
```

Times in the dataset are minutes from **08:00** (shift start). Travel uses a constant **30 km/h**.

## Algorithmic complexity

Let `n` be stops, `m` vehicles, `k` the length of a single route, `I ≤ 100` the 2-opt iteration cap.

| Component                         | Bound (this implementation) | Notes |
| --------------------------------- | --------------------------- | ----- |
| `validateRoute`                   | `O(k)`                      | Walks the sequence once |
| Haversine                         | `O(1)` per pair             | Computed on demand, not stored |
| Greedy cheapest insertion         | `O(n³)`–`O(n⁴)` worst case  | Each candidate × each slot × full re-validation |
| 2-opt (per route)                 | `O(I · k³)`                 | All pairs `(i, k)`, each reverse re-validated |
| Incident reinsert of `p` orphans  | `O(p · m · k²)` then 2-opt  | Cheapest feasible slot on remaining fleet |

These are **heuristics**. They do not enumerate the feasible space and do not prove optimality. On the 20-stop demo they finish in well under a second.

## Model limitations

- **Not exact.** No optimality gap, dual bound, or completeness guarantee. Greedy + 2-opt can miss globally better partitions.
- **Geometric distances only.** Haversine is not a road network: no one-way streets, turn costs, or live traffic.
- **Constant speed (30 km/h).** Travel time is `km / 30 × 60`. No congestion, breaks, or time-dependent matrices.
- **Hard windows only.** Early arrival waits; late arrival is infeasible. There are no soft-window penalties.
- **2-opt is intra-route.** It does not swap stops across vehicles except during a simulated breakdown.
- **Single depot, single trip.** No multi-depot, multi-trip, pickups, or split deliveries.
- **Capacity is kg only.** No volume, pallets, or compartments.
- **Re-routing is myopic.** Orphans are inserted one by one into the current remaining routes. Idle extra vehicles in `availableVehicles` may open a new route; there is no lookahead MIP or regret-k insertion.
- **Infeasibility is real.** If remaining payload or windows cannot absorb an orphan, it stays unassigned with an explicit reason. The engine does not relax constraints to force a cover.
- **Demo data is synthetic.** Mendoza coordinates are realistic enough for geometry; they are not live commercial orders.

## License

ISC
