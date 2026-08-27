# Motor heurístico CVRP-TW y re-ruteo dinámico en vivo

Motor en TypeScript/Node.js para el **problema de ruteo de vehículos con capacidad y ventanas horarias** (CVRP-TW / VRPTW).

Un depósito único debe servir un conjunto de paradas con demanda conocida (kg). Cada parada tiene una ventana horaria dura `[startMin, endMin]` y un tiempo de servicio. Cada vehículo tiene tope de carga y jornada máxima. El planificador arma rutas factibles que minimizan la distancia Haversine (km) sin violar capacidad ni ventanas.

El problema es **NP-hard**: los métodos exactos (branch-and-cut, set partitioning) no escalan más allá de instancias chicas. Este repositorio implementa una heurística de construcción polinomial, una mejora por búsqueda local, un re-ruteo ante incidentes, escenarios de estrés predefinidos, una API REST y un mapa interactivo; no es un MIP exacto.

## Características

- **Validador de restricciones duras** — capacidad en kg; ventanas horarias con espera si llega temprano y rechazo si llega tarde; tiempo de servicio por parada; tope de jornada al volver al depósito (`src/solver/validator.ts`).
- **Construcción voraz** — nearest neighbor con menor costo marginal de inserción. Cada parada no asignada se prueba en cada hueco factible; gana la inserción de menor km extra que siga pasando `validateRoute` (`src/solver/greedySolver.ts`).
- **2-opt intra-ruta** — invierte segmentos `[i…k]` si la ruta reversa sigue siendo factible y bajan los km. Máximo 100 iteraciones por ruta (`src/solver/twoOpt.ts`).
- **Re-ruteo dinámico / simulador de incidentes** — cae un vehículo, reinserta las paradas huérfanas en las rutas restantes en el hueco más barato y factible, marca las que no entran con motivo explícito (`Capacidad excedida` o `Fuera de ventana horaria`) y vuelve a correr 2-opt (`src/solver/reRoute.ts`).
- **Escenarios de prueba** — tres casos tipados (`balanced`, `overload`, `tightWindows`) para ver cobertura, saturación de peso y ventanas estrechas (`src/data/scenarios.ts`).
- **Haversine en memoria** — km de círculo máximo entre coordenadas WGS84 para el costo del solver (`src/geo/haversine.ts`). El mapa, aparte, traza calles con OSRM público y cae a línea recta si falla.

## Arquitectura del sistema

Tres capas, mismos modelos (`Location`, `Stop`, `Vehicle`, `Route`, `Solution`).

```
public/ (Leaflet + OSM + OSRM + selector de escenarios)
        │  HTTP
src/server.ts  Express (listen local)
src/app.ts     Express app (export default, Vercel)
        │
src/data/scenarios.ts   balanced | overload | tightWindows
src/solver/             greedy → 2-opt → validateRoute → reRoute
src/geo/                Haversine (km del motor)
```

**Núcleo del solver (TypeScript)** — pipeline heurístico, sin motor de optimización externo:

| Módulo | Rol |
| ------ | --- |
| `src/solver/validator.ts` | Chequeos duros CVRP-TW: tope de kg, ventanas con espera si llega temprano, servicio, jornada máxima |
| `src/solver/greedySolver.ts` | Voraz: nearest neighbor + inserción factible de menor costo |
| `src/solver/twoOpt.ts` | Búsqueda local intra-ruta (reversión de segmentos, ≤ 100 iteraciones) |
| `src/solver/reRoute.ts` | Reinserción en caliente tras la caída de un vehículo |

**API REST (Express)** — router montado en `/api` (`src/app.ts`). Las rutas desconocidas bajo `/api` responden JSON 404, no HTML.

| Método | Ruta | Para qué |
| ------ | ---- | -------- |
| `GET`  | `/api/scenarios` | Catálogo: id, nombre, descripción, paradas, flota, kg |
| `GET`  | `/api/scenarios/:id` | Escenario completo (depósito, paradas, vehículos) |
| `GET`  | `/api/initial-data` | Alias del escenario `balanced` |
| `POST` | `/api/solve` | Greedy + 2-opt. Body: `{ scenarioId }` **o** `{ depot, stops, vehicles }` |
| `POST` | `/api/simulate-breakdown` | Re-ruteo por incidente (`solution`, `brokenVehicleId`, opcional `scenarioId`) |

**Visualización geoespacial** — SPA en `public/` (HTML5, Tailwind por CDN, Leaflet):

- Selector **Seleccionar escenario de prueba** en el panel: al cambiar, limpia el mapa, dibuja depósito y paradas, muestra la tarjeta del caso y resetea métricas.
- Capa base: teselas OpenStreetMap estándar (tile.openstreetmap.org).
- Depósito y paradas como marcadores; un color por vehículo.
- Polilíneas por calle desde `https://router.project-osrm.org/route/v1/driving/{lng,lat;…}?overview=full&geometries=geojson`. Las coordenadas llegan como `[lng, lat]` y se invierten a `[lat, lng]` para Leaflet.
- Si OSRM falla o tarda más de 8 s, esa ruta cae a una polilínea recta Haversine para que la UI no se trabe.

El solver sigue costando el viaje con Haversine a 30 km/h. OSRM es solo visualización.

## Inicio rápido

Requiere Node.js 18+.

CLI (tablas en la terminal, escenario balanceado):

```bash
npm install
npm start
```

UI web + API REST:

```bash
npm run dev:server
```

Abrí [http://localhost:3000](http://localhost:3000). Usá **siempre** este comando (o `tsx watch`) para no quedar con un proceso viejo en el puerto 3000: si el server no tiene `/api/scenarios`, el front recibe HTML y falla al parsear JSON.

| Comando              | Para qué                     |
| -------------------- | ---------------------------- |
| `npm start`          | Demo CLI con `tsx`           |
| `npm run dev:server` | API + mapa en `:3000` (watch)|
| `npm run typecheck`  | `tsc --noEmit`               |
| `npm run build`      | `tsc --noEmit` (CI / Vercel) |

Los tiempos del dataset son minutos desde las **08:00** (inicio de jornada). El viaje del solver usa **30 km/h** constantes.

## Deploy en Vercel

El log que se corta en `tsc` aparece si Vercel trata el proyecto como un build `tsc` a `dist/` (CLI en `src/index.ts`) en vez de una app Express, o si TypeScript 7 no corre bien en el builder.

Este repo ya incluye:

- `api/index.ts` reexporta la app (patrón serverless de Vercel)
- `vercel.json` reescribe `/(.*)` → `/api`
- `src/cli.ts` es el demo de terminal (no `src/index.ts`, para que Vercel no lo tome como entry)
- TypeScript **5.9** y Express **4** (Express 5 es ESM y suele crashear la function)
- Estáticos en `public/` (CDN de Vercel; `express.static` se ignora ahí)

Redeploy desde GitHub. Output Directory **vacío**.

## Escenarios de prueba

Definidos en `src/data/scenarios.ts`. El mapa carga `balanced` al inicio; el desplegable cambia el caso sin recargar la página.

| Id | Nombre | Paradas | Flota | Demanda vs capacidad | Qué demuestra |
| -- | ------ | ------- | ----- | -------------------- | ------------- |
| `balanced` | Balanceado (Mendoza) | 20 | 4 × 500 kg | 1.616 kg / 2.000 kg | Cobertura completa, ventanas típicas 08:00–12:00 |
| `overload` | Sobrecarga de peso | 12 | 2 × 400 kg | 2.400 kg / 800 kg | Paradas infactibles por **capacidad excedida** |
| `tightWindows` | Ventanas horarias estrechas | 15 | 3 × 500 kg | 1.210 kg / 1.500 kg | Esperas y rechazos por **fuera de ventana** (aeropuerto, Luján, Las Heras, etc.) |

En `balanced`, greedy **99.486 km** → post 2-opt **99.060 km**, 20/20 asignadas. En `overload` quedan ~9 sin asignar por peso. En `tightWindows` suelen quedar ~3 rechazadas por tiempo.

## Casos de uso / Demo

Corré `npm run dev:server` y abrí [http://localhost:3000](http://localhost:3000).

### Paso 1 — Elegir escenario

El desplegable **Seleccionar escenario de prueba** llama a `GET /api/scenarios` y, al cambiar, a `GET /api/scenarios/:id`. El mapa se limpia y muestra depósito + paradas en gris. La tarjeta resume demanda, flota y el objetivo del caso.

### Paso 2 — Optimización global

**Ejecutar Optimización (Greedy + 2-Opt)** llama a `POST /api/solve` con `{ scenarioId }`. Dibuja polilíneas de color por camión sobre las calles. En `balanced` cubre las 20 paradas; en los casos de estrés aparecen infactibles en el panel (peso o ventana).

### Paso 3 — Simulación de avería en vivo (sobre `balanced`)

**Simular Avería de V2 (Camión 02)** llama a `POST /api/simulate-breakdown`. Las cinco paradas de V2 (460 kg) quedan huérfanas. V1 y V3 ya están cerca del tope (488 kg / 483 kg), así que las inserciones factibles más baratas caen en **V4**. Se rescatan tres paradas (S03, S17, S05 → 285 kg). **S14** (50 kg) y **S06** (125 kg) quedan infactibles con motivo **Capacidad excedida**; se pintan en rojo. El mapa borra la polilínea de V2 y vuelve a trazar solo la flota operativa sobre calles reales.

## Estructura

```
src/
  models/types.ts          Location, Stop, Vehicle, Route, Solution
  geo/haversine.ts         Distancia de círculo máximo (km) del solver
  data/mendoza.ts          Depósito + 20 paradas + flota demo 4×500 kg
  data/scenarios.ts        balanced | overload | tightWindows
  solver/validator.ts      Factibilidad dura + métricas de ruta
  solver/greedySolver.ts   Heurística constructiva
  solver/twoOpt.ts         Búsqueda local intra-ruta
  solver/reRoute.ts        Simulación de avería + reinserción en caliente
  server.ts                Listen local (`npm run dev:server`)
  app.ts                   Express app (`export default`)
  cli.ts                   Driver CLI (escenario balanceado)
api/
  index.ts                 Entry serverless de Vercel
public/
  index.html               Shell de la SPA
  app.js                   Mapa, OSRM, selector, acciones
  styles.css               Marcadores, leyenda, tarjeta de escenario
```

## Complejidad algorítmica

Sea `n` el número de paradas, `m` el de vehículos, `k` la longitud de una ruta, `I ≤ 100` el tope de iteraciones del 2-opt.

| Componente                          | Cota (esta implementación) | Notas |
| ----------------------------------- | -------------------------- | ----- |
| `validateRoute`                     | `O(k)`                     | Recorre la secuencia una vez |
| Haversine                           | `O(1)` por par             | Se calcula on demand, no se guarda matriz |
| Inserción voraz de menor costo      | `O(n³)`–`O(n⁴)` peor caso  | Cada candidato × cada hueco × revalidación completa |
| 2-opt (por ruta)                    | `O(I · k³)`                | Todos los pares `(i, k)`, cada reversa se revalida |
| Reinserción de `p` huérfanas        | `O(p · m · k²)` y luego 2-opt | Hueco factible más barato en la flota restante |

Son **heurísticas**. No enumeran el espacio factible ni prueban optimalidad. En la demo de 20 paradas terminan en menos de un segundo. Las polilíneas del mapa suman un round-trip de red por ruta al servidor demo público de OSRM (tope 8 s; si no, línea recta).

## Limitaciones del modelo

- **No es exacto.** No hay gap de optimalidad, cota dual ni garantía de completez. Greedy + 2-opt pueden perder particiones globalmente mejores.
- **Las distancias del solver son geométricas.** La función de costo usa Haversine, no una red vial: no hay contramano, costo de giros ni tráfico en vivo. Las trazas OSRM del mapa son solo visualización y pueden no coincidir con los km que reporta el motor.
- **Velocidad constante (30 km/h).** El tiempo de viaje es `km / 30 × 60`. No hay congestión, pausas ni matrices dependientes de la hora.
- **Solo ventanas duras.** Si llega temprano, espera; si llega tarde, es infactible. No hay penalizaciones de ventana blanda.
- **El 2-opt es intra-ruta.** No intercambia paradas entre vehículos salvo en una avería simulada.
- **Un depósito, un viaje.** No hay multi-depósito, multi-viaje, pickups ni entregas partidas.
- **La capacidad es solo kg.** No hay volumen, pallets ni compartimentos.
- **El re-ruteo es miope.** Las huérfanas se insertan de a una en las rutas que quedan. Un vehículo ocioso en `availableVehicles` puede abrir una ruta nueva; no hay MIP con lookahead ni inserción regret-k.
- **La infactibilidad es real.** Si la carga o las ventanas que quedan no pueden absorber una huérfana, queda sin asignar con un motivo explícito. El motor no relaja restricciones para forzar cobertura. Los escenarios `overload` y `tightWindows` están pensados para mostrar eso.
- **Los datos de demo son sintéticos.** Las coordenadas de Mendoza alcanzan para geometría; no son pedidos comerciales en vivo.
- **OSRM público** es un endpoint demo compartido, no un SLA. Timeouts y caídas caen a línea recta.

## Licencia

ISC
