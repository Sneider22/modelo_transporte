<div align="center">

# Planificador de Rutas CVRP (Farmatodo · Simulación)

Herramienta para planificar rutas de reparto con **varios almacenes y vehículos de capacidad limitada** (CVRP, *Capacitated Vehicle Routing Problem*).

[![Ver sitio](https://img.shields.io/badge/Ver_sitio-modelo--transporte-3D5CE0?style=for-the-badge&logo=vercel&logoColor=white)](https://modelo-transporte.vercel.app)

![HTML5](https://img.shields.io/badge/HTML5-0D233A?style=for-the-badge&logo=html5&logoColor=E34F26)
![CSS3](https://img.shields.io/badge/CSS3-0D233A?style=for-the-badge&logo=css3&logoColor=1572B6)
![JavaScript](https://img.shields.io/badge/JavaScript-0D233A?style=for-the-badge&logo=javascript&logoColor=F7DF1E)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-0D233A?style=for-the-badge&logo=tailwindcss&logoColor=38BDF8)
![Python](https://img.shields.io/badge/Python_3-0D233A?style=for-the-badge&logo=python&logoColor=FFD43B)

</div>

El proyecto tiene dos partes que usan exactamente la misma heurística:

- **Web** (`index.html`, `main.js`, `styles.css`, `tailwind.css`): mapa interactivo para agregar, editar y mover almacenes y clientes, calcular las rutas y verlas dibujadas.
- **Python** (`ejercicio.py`): recalcula las rutas por su cuenta y comprueba que coincidan con las de la web.

![Planificador](assets/captura.png)

---

## Reglas del negocio

- Cada almacén tiene **1 vehículo**, con la misma capacidad para todos (22 000 kg por defecto, ajustable en la web).
- Cada cliente pide al menos **200 kg**. Si se escribe menos, se ajusta a 200 kg y se avisa.
- La instancia de ejemplo tiene 3 almacenes y 6 clientes en Chacao, Caracas.

---

## Heurística

### 1. Asignación con capacidad
Los clientes se ordenan del más cercano a su almacén al más lejano. Cada uno se asigna al **almacén más cercano que todavía tenga capacidad** para su demanda. Si ningún almacén tiene espacio, el cliente queda **sin atender** y la web lo muestra en un aviso.

### 2. Vecino más cercano
Por cada almacén, el vehículo sale del almacén, va siempre al cliente pendiente más cercano y, al terminar, vuelve al almacén.

### 3. Mejora 2-opt
Cada ruta se mejora con búsqueda local 2-opt: se prueba reemplazar los arcos (a, b) y (c, d) por (a, c) y (b, d), invirtiendo el tramo intermedio, y se acepta el cambio si la ruta se acorta:

$$\Delta = d(a,c) + d(b,d) - d(a,b) - d(c,d) < 0$$

Se repite hasta que ningún cambio mejore. Esto elimina los cruces que deja el vecino más cercano. La web muestra la distancia antes y después del 2-opt; por ejemplo, con 31 clientes la ruta total baja de 9.547 km a 8.675 km (−9.1%).

### Distancia (Haversine)
Con latitud $\phi$ y longitud $\lambda$ en radianes y $R = 6371$ km:

$$a = \sin^2\left(\frac{\Delta\phi}{2}\right) + \cos\phi_i \cos\phi_j \sin^2\left(\frac{\Delta\lambda}{2}\right), \qquad d_{ij} = 2R \arcsin\sqrt{a}$$

---

## Formulación matemática de referencia

La heurística busca buenas soluciones rápido, pero no garantiza el óptimo. Como referencia, este es el modelo exacto (MIP) del CVRP con eliminación de subtours MTZ. **El proyecto no lo resuelve**; serviría para comparar contra un solver como PuLP/CBC en instancias chicas.

- $N$: nodos, $D \subseteq N$: almacenes, $C \subseteq N$: clientes
- $d_{ij}$: distancia, $q_i$: demanda, $Q$: capacidad del vehículo, $V_d$: vehículos del almacén $d$
- $x_{ij} \in \{0,1\}$: 1 si se recorre el arco $i \to j$; $u_i$: carga acumulada al llegar a $i$

$$\min \sum_{i \in N}\sum_{j \in N} d_{ij}\,x_{ij}$$

$$\sum_{i \in N} x_{ij} = \sum_{k \in N} x_{jk} = 1 \quad \forall j \in C$$

$$\sum_{j \in N} x_{dj} = \sum_{i \in N} x_{id} \le V_d \quad \forall d \in D$$

$$u_i - u_j + Q\,x_{ij} \le Q - q_j \quad \forall i \in N,\ j \in C,\ i \ne j$$

$$q_i \le u_i \le Q \quad \forall i \in C$$

Con varios almacenes también hace falta asegurar que cada ruta vuelva al mismo almacén del que salió, lo que suele modelarse con variables por vehículo $x_{ijk}$.

---

## Uso

**Web:** abre `index.html` en el navegador. Las rutas se calculan al abrir y se recalculan solas cada vez que agregas, mueves o eliminas un almacén o un cliente, o cambias la capacidad. En el mapa, cada cliente toma el color de la ruta que lo atiende y los que no caben aparecen en gris con borde rojo.

**Python** (requiere Python 3, sin librerías externas):

```bash
python ejercicio.py
```

- Sin `data.json`, usa la instancia de ejemplo.
- Con `data.json` (botón **Descargar data.json** en la web) recalcula las rutas desde cero y las compara con las de la web: indica si coinciden o en qué difieren.
- Guarda el resultado en `resultado_rutas.txt`.

---

## Estructura

```
modelo_transporte/
├── index.html          # Interfaz
├── main.js             # Heurística, mapa y edición de nodos
├── styles.css          # Estilos propios
├── tailwind.css        # Tailwind compilado
├── ejercicio.py        # Misma heurística en Python + comparación con la web
├── resultado_rutas.txt # Salida de ejercicio.py con la instancia de ejemplo
└── assets/             # Captura del README
```

---

## Autor

Desarrollado por **Sneider Araque** · 9no semestre (Optimización de Sistemas y Funciones).

[![GitHub](https://img.shields.io/badge/GitHub-Sneider22-0D233A?style=for-the-badge&logo=github&logoColor=white)](https://github.com/Sneider22)
