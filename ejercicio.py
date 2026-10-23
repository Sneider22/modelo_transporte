#!/usr/bin/env python3
"""
ejercicio.py
Heurística CVRP multi-depósito (misma lógica que la web en main.js).

1. Asignación con capacidad: los clientes, del más cercano a su almacén al más lejano, van al
   almacén más cercano que todavía tenga capacidad. Si ninguno la tiene, quedan sin atender.
2. Por cada almacén, un vehículo construye su ruta con el vecino más cercano.
3. Cada ruta se mejora con 2-opt.

Uso:
- Sin argumentos usa la instancia de ejemplo (la misma que trae la web).
- Si existe `data.json` (botón "Descargar data.json" en la web), lo carga, recalcula las rutas
  desde cero y las compara con las que calculó la web.
- Escribe el resultado en `resultado_rutas.txt`.
"""
import json
import math
from pathlib import Path

VEHICLE_CAPACITY = 22000  # kg por vehículo
MIN_DEMAND = 200          # kg mínimos por cliente (regla del negocio)

# Instancia de ejemplo: 3 almacenes y 6 clientes en Chacao, Caracas (igual que en main.js)
DEFAULT_NODES = {
    "1": {"name": "Almacén Norte", "demand": 0, "lat": 10.497589, "lon": -66.854268, "depot": True, "vehicles": 1},
    "2": {"name": "Almacén Sur", "demand": 0, "lat": 10.493485, "lon": -66.852718, "depot": True, "vehicles": 1},
    "3": {"name": "Almacén Este", "demand": 0, "lat": 10.495806, "lon": -66.851714, "depot": True, "vehicles": 1},
    "10": {"name": "Cliente 10", "demand": 200, "lat": 10.500895, "lon": -66.851329},
    "11": {"name": "Cliente 11", "demand": 220, "lat": 10.501630, "lon": -66.856064},
    "12": {"name": "Cliente 12", "demand": 250, "lat": 10.499671, "lon": -66.853574},
    "13": {"name": "Cliente 13", "demand": 200, "lat": 10.492441, "lon": -66.856390},
    "14": {"name": "Cliente 14", "demand": 210, "lat": 10.494455, "lon": -66.855316},
    "15": {"name": "Cliente 15", "demand": 200, "lat": 10.497969, "lon": -66.849791},
}


def haversine_km(a, b):
    # a, b: (lat, lon) en grados
    lat1, lon1 = math.radians(a[0]), math.radians(a[1])
    lat2, lon2 = math.radians(b[0]), math.radians(b[1])
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    hav = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(hav))


def route_length(seq, coords):
    return sum(haversine_km(coords[seq[i]], coords[seq[i + 1]]) for i in range(len(seq) - 1))


def two_opt(seq, coords):
    """Invierte tramos de la ruta mientras eso la acorte. El almacén queda fijo al inicio y al final."""
    route = list(seq)

    def d(a, b):
        return haversine_km(coords[route[a]], coords[route[b]])

    improved = True
    while improved:
        improved = False
        for i in range(1, len(route) - 2):
            for k in range(i + 1, len(route) - 1):
                # Cambiar los arcos (i-1, i) y (k, k+1) por (i-1, k) y (i, k+1)
                delta = d(i - 1, k) + d(i, k + 1) - d(i - 1, i) - d(k, k + 1)
                if delta < -1e-12:
                    route[i:k + 1] = reversed(route[i:k + 1])
                    improved = True
    return route


def greedy_multidepot(nodes, vehicle_capacity=VEHICLE_CAPACITY):
    depot_ids = [k for k, v in nodes.items() if v.get("depot")]
    customer_ids = [k for k, v in nodes.items() if not v.get("depot")]
    coords = {k: (v["lat"], v["lon"]) for k, v in nodes.items()}

    adjusted = []
    for c in customer_ids:
        if (nodes[c].get("demand") or 0) < MIN_DEMAND:
            nodes[c]["demand"] = MIN_DEMAND
            adjusted.append(c)
    demands = {c: nodes[c]["demand"] for c in customer_ids}

    # 1) Asignación con capacidad
    capacity_left = {d: (nodes[d].get("vehicles") or 1) * vehicle_capacity for d in depot_ids}

    def nearest_distance(c):
        return min(haversine_km(coords[c], coords[d]) for d in depot_ids)

    order = sorted(customer_ids, key=lambda c: (nearest_distance(c), int(c)))
    customers_by_depot = {d: [] for d in depot_ids}
    unserved = []
    for c in order:
        candidates = sorted(
            (d for d in depot_ids if capacity_left[d] >= demands[c]),
            key=lambda d: (haversine_km(coords[c], coords[d]), int(d)),
        )
        if not candidates:
            unserved.append(c)
            continue
        customers_by_depot[candidates[0]].append(c)
        capacity_left[candidates[0]] -= demands[c]

    # 2) y 3) Rutas: vecino más cercano + 2-opt (1 vehículo por almacén)
    routes = []
    for d in depot_ids:
        pending = set(customers_by_depot[d])
        cur, load, seq = d, 0, [d]
        while pending:
            best = min(pending, key=lambda c: (haversine_km(coords[cur], coords[c]), int(c)))
            seq.append(best)
            load += demands[best]
            pending.remove(best)
            cur = best
        seq.append(d)
        greedy_distance = route_length(seq, coords)
        improved = two_opt(seq, coords)
        routes.append({
            "depot": int(d),
            "sequence": [int(n) for n in improved],
            "demand": load,
            "distance": route_length(improved, coords),
            "greedy_distance": greedy_distance,
            "capacity": vehicle_capacity,
        })
    return routes, [int(c) for c in unserved], [int(c) for c in adjusted]


def format_results(routes, unserved, nodes):
    total = sum(r["distance"] for r in routes)
    greedy = sum(r["greedy_distance"] for r in routes)
    lines = [f"Status: Heuristic | Dist(total): {total:.3f} km | Greedy sin 2-opt: {greedy:.3f} km"]
    for idx, r in enumerate(routes, start=1):
        depot = nodes[str(r["depot"])]
        lines.append(f"\nAlmacén {r['depot']} - {depot['name']} | Salida: {r['demand']}kg / Cap: {r['capacity']}kg")
        parts = [f"D{n}" if nodes[str(n)].get("depot") else f"N{n}(d={nodes[str(n)]['demand']})" for n in r["sequence"]]
        lines.append(f"  Vehículo 1: {' -> '.join(parts)} | Carga: {r['demand']} / Cap:{r['capacity']} | Dist: {r['distance']:.3f} km")
    if unserved:
        lines.append("\nClientes sin atender (no caben en ningún almacén con capacidad disponible):")
        for c in unserved:
            n = nodes[str(c)]
            lines.append(f"  N{c} - {n['name']} ({n['demand']} kg)")
    return "\n".join(lines)


def compare_with_web(routes, web_routes):
    """Compara las rutas calculadas aquí con las que trae data.json desde la web."""
    web = {int(r["depot"]): r for r in web_routes.values()}
    differences = []
    for r in routes:
        w = web.get(r["depot"])
        if w is None:
            differences.append(f"La web no trae ruta para el almacén {r['depot']}")
        elif list(w["sequence"]) != r["sequence"]:
            differences.append(f"Almacén {r['depot']}: Python {r['sequence']} / web {w['sequence']}")
        elif abs(w["distance"] - r["distance"]) > 1e-6:
            differences.append(f"Almacén {r['depot']}: distancia {r['distance']:.6f} km / web {w['distance']:.6f} km")
    return differences


def main():
    data_file = Path("data.json")
    data = None
    if data_file.exists():
        try:
            data = json.loads(data_file.read_text(encoding="utf-8"))
            print("Instancia cargada desde data.json")
        except (OSError, ValueError) as e:
            print("No se pudo leer data.json, se usa la instancia de ejemplo:", e)
    if data is None:
        data = {"nodes": json.loads(json.dumps(DEFAULT_NODES))}

    nodes = data["nodes"]
    capacity = VEHICLE_CAPACITY
    if data.get("routes"):
        capacity = next(iter(data["routes"].values())).get("capacity", VEHICLE_CAPACITY)

    routes, unserved, adjusted = greedy_multidepot(nodes, capacity)
    if adjusted:
        print(f"Se subió a {MIN_DEMAND} kg la demanda de: {', '.join('N' + str(c) for c in adjusted)}")

    out = format_results(routes, unserved, nodes)
    print(out)

    if data.get("routes"):
        differences = compare_with_web(routes, data["routes"])
        print("\nComparación con la web:", "las rutas coinciden." if not differences else "hay diferencias.")
        for line in differences:
            print("  " + line)

    out_path = Path("resultado_rutas.txt")
    out_path.write_text(out + "\n", encoding="utf-8")
    print("\nResultado guardado en:", out_path.resolve())


if __name__ == "__main__":
    main()
