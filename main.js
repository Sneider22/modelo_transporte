// main.js - Interfaz CVRP (cliente-side) - heurística greedy + 2-opt y edición de nodos
(function(){
  // Instancia por defecto: 3 almacenes y 6 clientes en Chacao, Caracas.
  // Las rutas no vienen precalculadas: se calculan al abrir la página con la misma heurística que ejercicio.py.
  const DEFAULT_DEPOTS = {
    "1": { "name": "Almacén Norte", "demand": 0, "lat": 10.497589, "lon": -66.854268, "depot": true, "vehicles": 1 },
    "2": { "name": "Almacén Sur", "demand": 0, "lat": 10.493485, "lon": -66.852718, "depot": true, "vehicles": 1 },
    "3": { "name": "Almacén Este", "demand": 0, "lat": 10.495806, "lon": -66.851714, "depot": true, "vehicles": 1 }
  };
  const DEFAULT_CLIENTS = {
    "10": { "name": "Cliente 10", "demand": 200, "lat": 10.500895, "lon": -66.851329 },
    "11": { "name": "Cliente 11", "demand": 220, "lat": 10.501630, "lon": -66.856064 },
    "12": { "name": "Cliente 12", "demand": 250, "lat": 10.499671, "lon": -66.853574 },
    "13": { "name": "Cliente 13", "demand": 200, "lat": 10.492441, "lon": -66.856390 },
    "14": { "name": "Cliente 14", "demand": 210, "lat": 10.494455, "lon": -66.855316 },
    "15": { "name": "Cliente 15", "demand": 200, "lat": 10.497969, "lon": -66.849791 }
  };
  const DEFAULT_CENTER = { lat: 10.4966, lon: -66.8530 };
  const DEFAULT_CAPACITY = 22000;
  const MIN_DEMAND = 200;

  window.OPTIMIZATION_RESULTS = {
    totalDistance: 0,
    status: 'Heuristic',
    nodes: JSON.parse(JSON.stringify({ ...DEFAULT_DEPOTS, ...DEFAULT_CLIENTS })),
    routes: {}
  };

  // Copia original para reset
  const ORIGINAL_DATA = JSON.parse(JSON.stringify(window.OPTIMIZATION_RESULTS));

  // contenedor de estado
  const state = { data: window.OPTIMIZATION_RESULTS };

  // Colores de las rutas: el mapa, las tarjetas y los clientes usan el mismo color por ruta
  const ROUTE_COLORS = ['#2563eb', '#ea580c', '#0d9488', '#9333ea', '#db2777', '#ca8a04', '#0891b2', '#65a30d', '#dc2626', '#4f46e5'];
  const routeColor = index => ROUTE_COLORS[index % ROUTE_COLORS.length];

  // ID de la ruta destacada en hover
  let hoveredRouteId = null;

  // Utilidades geo — idéntica al Python haversine_km(a, b)
  function haversine(a, b) {
    const toRad = v => v * Math.PI / 180;
    const lat1 = toRad(a[0]), lon1 = toRad(a[1]);
    const lat2 = toRad(b[0]), lon2 = toRad(b[1]);
    const dlat = lat2 - lat1, dlon = lon2 - lon1;
    const R = 6371;
    const hav = Math.sin(dlat/2)**2 + Math.cos(lat1)*Math.cos(lat2)*Math.sin(dlon/2)**2;
    return 2 * R * Math.asin(Math.sqrt(hav));
  }

  function routeLength(seq, coords) {
    let total = 0;
    for (let i = 0; i < seq.length - 1; i++) total += haversine(coords[seq[i]], coords[seq[i + 1]]);
    return total;
  }

  // Mejora 2-opt: invierte tramos de la ruta mientras eso la acorte (elimina cruces).
  // El almacén se queda fijo al inicio y al final.
  function twoOpt(seq, coords) {
    const route = seq.slice();
    const d = (a, b) => haversine(coords[route[a]], coords[route[b]]);
    let improved = true;
    while (improved) {
      improved = false;
      for (let i = 1; i < route.length - 2; i++) {
        for (let k = i + 1; k < route.length - 1; k++) {
          // Cambiar los arcos (i-1, i) y (k, k+1) por (i-1, k) y (i, k+1)
          const delta = d(i - 1, k) + d(i, k + 1) - d(i - 1, i) - d(k, k + 1);
          if (delta < -1e-12) {
            route.splice(i, k - i + 1, ...route.slice(i, k + 1).reverse());
            improved = true;
          }
        }
      }
    }
    return route;
  }

  // Heurística — misma lógica que Python greedy_multidepot():
  // 1) Asignación con capacidad: los clientes, del más cercano a su almacén al más lejano, van al
  //    almacén más cercano que todavía tenga capacidad; si ninguno la tiene, quedan sin atender.
  // 2) Por cada almacén, un vehículo construye la ruta con el vecino más cercano.
  // 3) Cada ruta se mejora con 2-opt.
  function recomputeGreedyFromData(data, vehicleCapacity) {
    const nodes = data.nodes;
    const depotIds = Object.keys(nodes).filter(id => nodes[id].depot);
    const customerIds = Object.keys(nodes).filter(id => !nodes[id].depot);
    if (!depotIds.length) return { error: 'Agrega al menos un almacén para calcular rutas.' };

    const coords = {};
    Object.keys(nodes).forEach(id => { coords[id] = [nodes[id].lat, nodes[id].lon]; });

    // Demanda mínima por cliente (regla del negocio); se informa qué clientes se ajustaron
    const adjusted = [];
    customerIds.forEach(c => {
      if ((nodes[c].demand || 0) < MIN_DEMAND) { nodes[c].demand = MIN_DEMAND; adjusted.push(c); }
    });
    const demands = {};
    customerIds.forEach(c => { demands[c] = nodes[c].demand; });

    // 1) Asignación con capacidad
    const capacityLeft = {};
    depotIds.forEach(d => { capacityLeft[d] = (nodes[d].vehicles || 1) * vehicleCapacity; });
    const nearestDistance = c => Math.min(...depotIds.map(d => haversine(coords[c], coords[d])));
    const order = customerIds.slice().sort((a, b) => nearestDistance(a) - nearestDistance(b) || Number(a) - Number(b));

    const customersByDepot = {};
    depotIds.forEach(d => { customersByDepot[d] = []; });
    const unserved = [];
    for (const c of order) {
      const candidates = depotIds
        .filter(d => capacityLeft[d] >= demands[c])
        .sort((a, b) => haversine(coords[c], coords[a]) - haversine(coords[c], coords[b]) || Number(a) - Number(b));
      if (!candidates.length) { unserved.push(c); continue; }
      customersByDepot[candidates[0]].push(c);
      capacityLeft[candidates[0]] -= demands[c];
    }

    // 2) y 3) Rutas: vecino más cercano + 2-opt (1 vehículo por almacén)
    const routes = {};
    let totalKm = 0, greedyKm = 0, routeCounter = 1;
    for (const depotId of depotIds) {
      const pending = new Set(customersByDepot[depotId]);
      let cur = depotId, load = 0;
      const seq = [depotId];
      while (pending.size) {
        let best = null, bestD = Infinity;
        for (const c of pending) {
          const d = haversine(coords[cur], coords[c]);
          if (d < bestD || (d === bestD && Number(c) < Number(best))) { bestD = d; best = c; }
        }
        seq.push(best);
        load += demands[best];
        pending.delete(best);
        cur = best;
      }
      seq.push(depotId);

      const greedyDistance = routeLength(seq, coords);
      const improved = twoOpt(seq, coords);
      const distance = routeLength(improved, coords);
      routes[String(routeCounter)] = {
        sequence: improved.map(Number), demand: load, distance, greedyDistance,
        depot: Number(depotId), vehicleIdx: 0, capacity: vehicleCapacity
      };
      totalKm += distance;
      greedyKm += greedyDistance;
      routeCounter += 1;
    }
    return { routes, totalKm, greedyKm, unserved: unserved.map(Number), adjusted: adjusted.map(Number) };
  }

  // ── Avisos y confirmaciones con el estilo de la página (en lugar de alert/confirm) ──
  function notify(message, type = 'info') {
    const box = document.getElementById('toast');
    if (!box) return;
    box.textContent = message;
    box.dataset.type = type;
    box.classList.add('visible');
    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => box.classList.remove('visible'), 3500);
  }

  function askConfirm(message, confirmLabel = 'Aceptar') {
    return new Promise(resolve => {
      const dialog = document.getElementById('confirmModal');
      const ok = document.getElementById('confirmOk');
      const cancel = document.getElementById('confirmCancel');
      document.getElementById('confirmMessage').textContent = message;
      ok.textContent = confirmLabel;
      const close = answer => {
        dialog.classList.add('hidden');
        ok.onclick = cancel.onclick = dialog.onclick = null;
        resolve(answer);
      };
      ok.onclick = () => close(true);
      cancel.onclick = () => close(false);
      dialog.onclick = e => { if (e.target === dialog) close(false); };
      dialog.classList.remove('hidden');
      cancel.focus();
    });
  }
  window.notify = notify;

  // Evita que un nombre con etiquetas HTML (por ejemplo, de un JSON cargado) se ejecute en la página
  function escapeHTML(text) {
    const div = document.createElement('div');
    div.textContent = String(text);
    return div.innerHTML;
  }

  // Canvas drawing and interaction
  const canvas = document.getElementById('map-canvas');
  const ctx = canvas.getContext('2d');
  let transform = null;
  let draggingId = null;

  let viewWidth = 600, viewHeight = 520;
  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    viewWidth = rect.width || canvas.offsetWidth || 600;
    // Altura definida en styles.css (getBoundingClientRect puede dar 0 antes del primer pintado)
    viewHeight = parseInt(getComputedStyle(canvas).height) || 520;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(viewWidth * ratio);
    canvas.height = Math.round(viewHeight * ratio);
  }
  window.addEventListener('resize', () => { resizeCanvas(); drawRoutesOnCanvas(state.data); });
  resizeCanvas();

  function computeTransform(data){
    const lats = Object.values(data.nodes).map(n=>n.lat);
    const lons = Object.values(data.nodes).map(n=>n.lon);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLon = Math.min(...lons), maxLon = Math.max(...lons);
    const padding = 50;
    const scaleX = (viewWidth - 2*padding) / ( (maxLon - minLon) || 1 );
    const scaleY = (viewHeight - 2*padding) / ( (maxLat - minLat) || 1 );
    const scale = Math.min(scaleX, scaleY);
    // Centra el conjunto en el lienzo
    const offsetX = (viewWidth - 2*padding - (maxLon - minLon) * scale) / 2;
    const offsetY = (viewHeight - 2*padding - (maxLat - minLat) * scale) / 2;
    transform = {minLat, minLon, scale, padding, offsetX, offsetY, canvasHeight: viewHeight};
    return transform;
  }

  function mapCoords(lat,lon){
    const t = transform;
    return {
      x: t.padding + t.offsetX + (lon - t.minLon) * t.scale,
      y: t.canvasHeight - t.padding - t.offsetY - (lat - t.minLat) * t.scale
    };
  }

  function pixelToLatLon(x,y){
    const t = transform;
    const lon = t.minLon + (x - t.padding - t.offsetX) / t.scale;
    const lat = t.minLat + (t.canvasHeight - t.padding - t.offsetY - y) / t.scale;
    return { lat, lon };
  }

  // Helper para dibujar flechas en las líneas de rutas
  function drawArrowOnSegment(ctx, p1, p2, color) {
    const arrowLength = 8;
    const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
    // Dibujar en el punto medio del segmento
    const midX = (p1.x + p2.x) / 2;
    const midY = (p1.y + p2.y) / 2;
    
    ctx.save();
    ctx.translate(midX, midY);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-arrowLength, -arrowLength / 2);
    ctx.lineTo(-arrowLength, arrowLength / 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Texto con borde blanco, para que se lea aunque pase una ruta por debajo
  function labelWithHalo(text, x, y, color) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  // Dibujar rutas en Canvas
  function drawRoutesOnCanvas(data){
    const ratio = window.devicePixelRatio || 1;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, viewWidth, viewHeight);
    // Mientras se arrastra un nodo la escala queda fija, para que el punto siga al cursor
    if (!(draggingId !== null && transform)) transform = computeTransform(data);
    if (!Object.keys(data.nodes).length) return;

    // 1. Dibujar Cuadrícula de Coordenadas de Fondo (Premium Grid)
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    const step = 40;
    for(let x=0; x<canvas.width; x+=step){
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for(let y=0; y<canvas.height; y+=step){
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    // Agrupar rutas por depot
    const routesByDepot = {};
    Object.entries(data.routes || {}).forEach(([rid, r])=>{
      const depotId = (r.depot !== undefined) ? String(r.depot) : (r.sequence? String(r.sequence[0]) : '0');
      if(!routesByDepot[depotId]) routesByDepot[depotId] = [];
      routesByDepot[depotId].push({ rid, r });
    });

    // Cada cliente toma el color de la ruta que lo atiende
    const clientColor = {};
    let colorCounter = 0;
    Object.values(routesByDepot).forEach(list => list.forEach(({ r }) => {
      const color = routeColor(colorCounter++);
      (r.sequence || []).forEach(id => { clientColor[String(id)] = color; });
    }));
    const unserved = new Set((data.unserved || []).map(String));

    // 2. Dibujar las Rutas
    let colorIndex = 0;
    Object.entries(routesByDepot).forEach(([depotId, routes])=>{
      const depotNode = data.nodes[depotId];
      if (!depotNode) return;
      const depotPos = mapCoords(depotNode.lat, depotNode.lon);
      const n = routes.length;

      routes.forEach((entry, idx)=>{
        const rid = entry.rid;
        const r = entry.r;
        const seq = r.sequence || [];
        const isHovered = hoveredRouteId === rid;
        const activeHover = hoveredRouteId !== null;

        // Si hay una ruta seleccionada y no es esta, atenuar opacidad
        ctx.save();
        if (activeHover && !isHovered) {
          ctx.globalAlpha = 0.15;
        }

        const color = routeColor(colorIndex);

        const angle = (2 * Math.PI * idx) / Math.max(n,1);
        const offsetRadius = 12; // px
        const ox = Math.cos(angle) * offsetRadius;
        const oy = Math.sin(angle) * offsetRadius;

        ctx.beginPath();
        ctx.strokeStyle = color;
        ctx.lineWidth = isHovered ? 5 : 3;
        ctx.setLineDash([]);
        
        if (isHovered) {
          ctx.shadowColor = color;
          ctx.shadowBlur = 8;
        }

        // Trazar línea de ruta
        if(seq.length > 0){
          const first = seq[0];
          ctx.moveTo(depotPos.x, depotPos.y);
          ctx.lineTo(depotPos.x + ox, depotPos.y + oy);
          ctx.moveTo(depotPos.x + ox, depotPos.y + oy);
          
          let prevX = depotPos.x + ox;
          let prevY = depotPos.y + oy;
          
          for (let j = 1; j < seq.length; j++) {
            const nid = String(seq[j]); // FIX: string key
            const nodeJ = data.nodes[nid];
            if (!nodeJ) continue; // FIX: guard para nodos indefinidos
            const p = mapCoords(nodeJ.lat, nodeJ.lon);
            ctx.lineTo(p.x, p.y);
            prevX = p.x;
            prevY = p.y;
          }
        }
        ctx.stroke();
        ctx.restore();

        // 3. Dibujar Flechas de Dirección
        ctx.save();
        if (activeHover && !isHovered) {
          ctx.globalAlpha = 0.15;
        }
        if(seq.length > 0){
          let currentPos = { x: depotPos.x + ox, y: depotPos.y + oy };
          // Flecha de salida del depósito
          drawArrowOnSegment(ctx, { x: depotPos.x, y: depotPos.y }, currentPos, color);
          
          for (let j = 1; j < seq.length; j++) {
            const nextNode = data.nodes[String(seq[j])]; // FIX: string key
            if (nextNode) {
              const nextPos = mapCoords(nextNode.lat, nextNode.lon);
              drawArrowOnSegment(ctx, currentPos, nextPos, color);
              currentPos = nextPos;
            }
          }
        }
        ctx.restore();

        colorIndex++;
      });
    });

    // 4. Dibujar Almacenes (Depósitos) con Efecto Pulso Estático
    Object.entries(data.nodes).forEach(([id,node])=>{
      if (!node.depot) return;
      const p = mapCoords(node.lat, node.lon);
      
      const size = 22;
      ctx.beginPath();
      ctx.roundRect(p.x - size / 2, p.y - size / 2, size, size, 5);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(id, p.x, p.y + 0.5);
      ctx.textBaseline = 'alphabetic';

      // Etiqueta del Almacén
      ctx.font = '600 11px Inter, sans-serif';
      labelWithHalo(node.name, p.x, p.y - 18, '#0f172a');
    });

    // 5. Dibujar Clientes
    Object.entries(data.nodes).forEach(([id,node])=>{
      if (node.depot) return;
      const p = mapCoords(node.lat, node.lon);

      // Nodo Cliente
      const isUnserved = unserved.has(id);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7.5, 0, Math.PI*2);
      ctx.fillStyle = isUnserved ? '#e2e8f0' : (clientColor[id] || '#94a3b8');
      ctx.fill();
      ctx.lineWidth = isUnserved ? 2.5 : 2;
      ctx.strokeStyle = isUnserved ? '#dc2626' : '#ffffff';
      ctx.stroke();

      ctx.font = '600 10px Inter, sans-serif';
      ctx.textAlign = 'center';
      labelWithHalo(`N${id}`, p.x, p.y - 13, isUnserved ? '#dc2626' : '#334155');
    });
  }

  // Identificador de nodo en coordenadas x, y de píxel
  function findNodeAtPixel(x, y) {
    if (!transform) return null;
    const thresh = 14;
    for (const [id, node] of Object.entries(state.data.nodes)) {
      const p = mapCoords(node.lat, node.lon);
      const dx = p.x - x, dy = p.y - y;
      if (Math.sqrt(dx*dx + dy*dy) <= thresh) return id; // FIX: retornar string key
    }
    return null;
  }

  // Interacción Canvas: Mouse Dragging & Double Click (Desktop)
  canvas.addEventListener('mousedown', (ev) => {
    const r = canvas.getBoundingClientRect();
    const x = ev.clientX - r.left, y = ev.clientY - r.top;
    const nid = findNodeAtPixel(x, y);
    if (nid !== null) { draggingId = nid; canvas.style.cursor = 'grabbing'; }
  });

  window.addEventListener('mousemove', (ev) => {
    if (draggingId === null) return;
    const r = canvas.getBoundingClientRect();
    const x = ev.clientX - r.left, y = ev.clientY - r.top;
    const ll = pixelToLatLon(x, y);
    state.data.nodes[draggingId].lat = ll.lat; // FIX: usa state.data
    state.data.nodes[draggingId].lon = ll.lon;
    drawRoutesOnCanvas(state.data);
    refreshClientsList();
    refreshDepotsList();
    document.getElementById('dataJson').value = JSON.stringify(state.data, null, 2);
  });

  window.addEventListener('mouseup', () => {
    if (draggingId !== null) { draggingId = null; canvas.style.cursor = 'grab'; refreshAll(); }
  });

  // Mobile Touch Support: Drag nodes & long press to add
  let touchLongPressTimer = null;
  let touchMoved = false;

  canvas.addEventListener('touchstart', (ev)=>{
    if (ev.touches.length > 1) return;
    const touch = ev.touches[0];
    const r = canvas.getBoundingClientRect();
    const x = touch.clientX - r.left, y = touch.clientY - r.top;
    const nid = findNodeAtPixel(x,y);
    
    if(nid !== null){
      draggingId = nid;
      ev.preventDefault();
    } else {
      touchMoved = false;
      touchLongPressTimer = setTimeout(() => {
        const ll = pixelToLatLon(x, y);
        const nodes = state.data.nodes;
        const ids = Object.keys(nodes).map(Number);
        const newId = ids.length ? Math.max(...ids) + 1 : 1;
        nodes[String(newId)] = { name: 'Cliente ' + newId, demand: MIN_DEMAND, lat: ll.lat, lon: ll.lon };
        refreshAll();
        notify('Cliente ' + newId + ' agregado');
      }, 600);
    }
  }, { passive: false });

  canvas.addEventListener('touchmove', (ev) => {
    if (!ev.touches || ev.touches.length === 0) return;
    const touch = ev.touches[0];
    const r = canvas.getBoundingClientRect();
    const x = touch.clientX - r.left, y = touch.clientY - r.top;
    touchMoved = true;
    if (touchLongPressTimer) { clearTimeout(touchLongPressTimer); touchLongPressTimer = null; }
    if (draggingId === null) return;
    ev.preventDefault();
    const ll = pixelToLatLon(x, y);
    state.data.nodes[draggingId].lat = ll.lat;
    state.data.nodes[draggingId].lon = ll.lon;
    drawRoutesOnCanvas(state.data);
    refreshClientsList();
    document.getElementById('dataJson').value = JSON.stringify(state.data, null, 2);
  }, { passive: false });

  canvas.addEventListener('touchend', ()=>{
    if(touchLongPressTimer){ clearTimeout(touchLongPressTimer); touchLongPressTimer = null; }
    if (draggingId !== null) { draggingId = null; refreshAll(); }
  });

  // Tooltip al mover cursor sobre nodos (Canvas Hover)
  canvas.addEventListener('mousemove', (ev) => {
    if (draggingId !== null) return; // omit tooltip while dragging
    const rect = canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    
    const nid = findNodeAtPixel(x, y);
    const tooltip = document.getElementById('map-tooltip');
    if (nid !== null && tooltip) {
      const node = state.data.nodes[nid];
      
      tooltip.style.left = (ev.clientX + 14) + 'px';
      tooltip.style.top = (ev.clientY + 14) + 'px';
      tooltip.classList.remove('hidden');
      
      if (node.depot) {
        tooltip.innerHTML = `
          <div class="flex items-center gap-1.5 border-b border-white/10 pb-1.5 mb-1.5">
            <span class="w-2 h-2 rounded-full bg-red-500"></span>
            <span class="font-bold font-heading text-xs text-white">Almacén D${nid}</span>
          </div>
          <span class="text-slate-300"><strong>Nombre:</strong> ${escapeHTML(node.name)}</span>
          <span class="text-slate-300"><strong>Vehículos:</strong> ${node.vehicles || 1}</span>
          <span class="text-slate-300"><strong>Lat/Lon:</strong> ${node.lat.toFixed(5)}, ${node.lon.toFixed(5)}</span>
        `;
      } else {
        tooltip.innerHTML = `
          <div class="flex items-center gap-1.5 border-b border-white/10 pb-1.5 mb-1.5">
            <span class="w-2 h-2 rounded-full bg-yellow-500 animate-pulse"></span>
            <span class="font-bold font-heading text-xs text-white">Cliente N${nid}</span>
          </div>
          <span class="text-slate-300"><strong>Nombre:</strong> ${escapeHTML(node.name)}</span>
          <span class="text-slate-300"><strong>Demanda:</strong> ${node.demand || MIN_DEMAND} kg</span>
          <span class="text-slate-300"><strong>Lat/Lon:</strong> ${node.lat.toFixed(5)}, ${node.lon.toFixed(5)}</span>
        `;
      }
    } else if (tooltip) {
      tooltip.classList.add('hidden');
    }
  });

  canvas.addEventListener('mouseleave', () => {
    const tooltip = document.getElementById('map-tooltip');
    if (tooltip) tooltip.classList.add('hidden');
  });

  // Generador de formato TXT (Legacy Compatibility)
  function formatResultsText(data){
    const lines = [];
    lines.push('Status: '+(data.status||'')+' | Dist(total): '+(data.totalDistance||0).toFixed(3)+' km'
      + (data.greedyDistance ? ' | Greedy sin 2-opt: ' + data.greedyDistance.toFixed(3) + ' km' : ''));
    const byDepot = {};
    Object.entries(data.routes||{}).forEach(([rid, r])=>{
      const depot = r.depot !== undefined ? r.depot : (r.sequence? r.sequence[0] : 'unknown');
      if(!byDepot[depot]) byDepot[depot] = [];
      byDepot[depot].push({ rid, r });
    });
    for(const depotId of Object.keys(byDepot)){
      const depot = data.nodes[String(depotId)];
      const depotRoutes = byDepot[depotId];
      const totalDemand = depotRoutes.reduce((s,entry)=> s + ((entry.r && entry.r.demand) || 0), 0);
      const vehCount = depot ? (depot.vehicles||1) : 1;
      const capPerVeh = parseFloat(document.getElementById('vehicleCapInput')?.value) || DEFAULT_CAPACITY;
      const totalCap = vehCount * capPerVeh;
      lines.push('\nAlmacén ' + depotId + ' - ' + (depot? depot.name : '') + ` | Salida: ${totalDemand}kg / Cap: ${totalCap}kg` );
      byDepot[depotId].forEach((entry, idx)=>{
        const r = entry.r;
        const seqParts = (r.sequence||[]).map(id=>{
          const node = data.nodes[String(id)];
          if(!node) return id;
          if(node.depot) return `D${id}`;
          return `N${id}(d=${node.demand||0})`;
        });
        const capText = r.capacity !== undefined ? ` / Cap:${r.capacity}` : '';
        lines.push(`  Vehículo ${idx+1}: ${ seqParts.join(' -> ') } | Carga: ${r.demand||0}${capText} | Dist: ${ (r.distance||0).toFixed(3) } km`);
      });
    }
    if ((data.unserved || []).length) {
      lines.push('\nClientes sin atender (no caben en ningún almacén con capacidad disponible):');
      data.unserved.forEach(id => { const n = data.nodes[String(id)]; if (n) lines.push(`  N${id} - ${n.name} (${n.demand} kg)`); });
    }
    const orphan = Object.entries(data.routes||{}).filter(([,r])=> r.depot===undefined);
    if(orphan.length) {
      lines.push('\nRutas sin almacén asignado:');
      orphan.forEach(([rid,r])=> lines.push(`  R${rid}: ${(r.sequence||[]).join(' -> ')}`));
    }
    return lines.join('\n');
  }

  // Renderizador Premium de Tarjetas de Rutas (HTML Cards)
  function renderRouteCards(data) {
    const container = document.getElementById('routesCards');
    if (!container) return;
    container.innerHTML = '';
    
    const routes = data.routes || {};
    const routeList = Object.entries(routes);
    
    if (routeList.length === 0) {
      container.innerHTML = `
        <div class="text-center py-8 text-slate-400 flex flex-col items-center justify-center gap-2">
          <i data-lucide="map" class="w-8 h-8 text-slate-300 animate-pulse"></i>
          <p class="text-[11px] font-medium leading-tight px-4">Pulsa "Recalcular" para generar e inspeccionar las rutas óptimas del negocio.</p>
        </div>
      `;
      if (window.lucide) lucide.createIcons();
      return;
    }
    
    // Agrupar rutas por almacén
    const byDepot = {};
    routeList.forEach(([rid, r]) => {
      const depot = r.depot !== undefined ? r.depot : (r.sequence ? r.sequence[0] : 'unknown');
      if (!byDepot[String(depot)]) byDepot[String(depot)] = [];
      byDepot[String(depot)].push({ rid, r });
    });
    
    let totalDistanceSum = 0;
    let colorCounter = 0;
    let totalCapUsedSum = 0;
    let routeCount = 0;
    
    Object.entries(byDepot).forEach(([depotId, entries]) => {
      const depotNode = data.nodes[String(depotId)];
      const depotName = depotNode ? depotNode.name : 'Almacén';
      
      const groupDiv = document.createElement('div');
      groupDiv.className = 'border-b border-slate-100 pb-3 mb-3 last:border-0 last:pb-0 last:mb-0';
      
      const groupTitle = document.createElement('h4');
      groupTitle.className = 'text-[11px] font-bold text-slate-700 font-heading mb-2 flex items-center gap-1.5';
      groupTitle.innerHTML = `<i data-lucide="warehouse" class="w-3.5 h-3.5 text-indigo-500"></i> Almacén ${depotId} - ${escapeHTML(depotName)}`;
      groupDiv.appendChild(groupTitle);
      
      entries.forEach(({ rid, r }, idx) => {
        routeCount++;
        totalDistanceSum += r.distance || 0;
        
        const cap = r.capacity || DEFAULT_CAPACITY;
        const load = r.demand || 0;
        const pct = Math.min(100, Math.round((load / cap) * 100));
        totalCapUsedSum += pct;
        
        let colorClass = 'bg-brand-500';
        let bgLightClass = 'bg-brand-50';
        let textClass = 'text-brand-700';
        
        if (pct >= 95) {
          colorClass = 'bg-red-500';
          bgLightClass = 'bg-red-50';
          textClass = 'text-red-700';
        } else if (pct >= 80) {
          colorClass = 'bg-amber-500';
          bgLightClass = 'bg-amber-50';
          textClass = 'text-amber-700';
        }
        
        const card = document.createElement('div');
        const color = routeColor(colorCounter++);
        card.className = 'route-card p-3 rounded-xl border border-slate-200 bg-white hover:shadow-md cursor-pointer mb-2 last:mb-0 transition-all duration-200';
        card.style.borderLeft = `4px solid ${color}`;
        
        // Efecto hover para destacar en Canvas
        card.addEventListener('mouseenter', () => {
          hoveredRouteId = rid;
          drawRoutesOnCanvas(data);
        });
        card.addEventListener('mouseleave', () => {
          hoveredRouteId = null;
          drawRoutesOnCanvas(data);
        });
        
        const seqText = (r.sequence || []).map(id => {
          const node = data.nodes[String(id)];
          return node ? (node.depot ? `D${id}` : `N${id}`) : id;
        }).join(' → ');
        
        card.innerHTML = `
          <div class="flex items-center justify-between text-[10px] mb-1.5">
            <span class="font-bold text-slate-700 flex items-center gap-1">
              <span class="w-2.5 h-2.5 rounded-full" style="background: ${color}"></span> Vehículo ${idx + 1}
            </span>
            <span class="text-slate-500 font-medium">${(r.distance || 0).toFixed(3)} km${r.greedyDistance && r.greedyDistance - r.distance > 1e-9 ? ` <span class="text-brand-600">(−${(r.greedyDistance - r.distance).toFixed(3)} con 2-opt)</span>` : ''}</span>
          </div>
          
          <div class="text-[9px] text-slate-600 bg-white px-2.5 py-1.5 rounded-lg border border-slate-100 font-mono mb-2 overflow-x-auto whitespace-nowrap">
            ${seqText}
          </div>
          
          <div>
            <div class="flex justify-between items-center text-[9px] font-medium text-slate-500 mb-1">
              <span>Carga: ${load} / ${cap} kg</span>
              <span class="font-bold ${textClass}">${pct}%</span>
            </div>
            <div class="w-full bg-slate-200/60 rounded-full h-1.5 overflow-hidden">
              <div class="${colorClass} h-1.5 rounded-full" style="width: ${pct}%"></div>
            </div>
          </div>
        `;
        
        groupDiv.appendChild(card);
      });
      
      container.appendChild(groupDiv);
    });
    
    // Actualizar Panel de KPI
    const kpiDist = document.getElementById('kpi-distance');
    const kpiCapAvg = document.getElementById('kpi-capacity-avg');
    const kpiRoutes = document.getElementById('kpi-routes-count');
    
    if (kpiDist) kpiDist.textContent = totalDistanceSum.toFixed(2) + ' km';
    if (kpiCapAvg && routeCount > 0) {
      kpiCapAvg.textContent = Math.round(totalCapUsedSum / routeCount) + '%';
    } else if (kpiCapAvg) {
      kpiCapAvg.textContent = '0%';
    }
    if (kpiRoutes) kpiRoutes.textContent = routeCount.toString();
    const kpiServed = document.getElementById('kpi-served');
    if (kpiServed) {
      const total = Object.values(data.nodes).filter(n => !n.depot).length;
      const served = total - (data.unserved || []).length;
      kpiServed.textContent = `${served} de ${total}`;
      kpiServed.classList.toggle('text-red-600', served < total);
    }

    const kpiImprovement = document.getElementById('kpi-improvement');
    if (kpiImprovement) {
      const greedy = data.greedyDistance || 0;
      const ahorro = greedy - totalDistanceSum;
      kpiImprovement.textContent = greedy <= 0 ? ''
        : ahorro > 1e-9
          ? `Greedy: ${greedy.toFixed(3)} km → 2-opt: ${totalDistanceSum.toFixed(3)} km (−${((ahorro / greedy) * 100).toFixed(1)}%)`
          : `Greedy: ${greedy.toFixed(3)} km · el 2-opt no encontró mejoras`;
    }
    renderUnservedNotice(data);
    
    if (window.lucide) lucide.createIcons();
  }

  // Aviso de clientes que no caben en ningún almacén
  function renderUnservedNotice(data) {
    const box = document.getElementById('unservedNotice');
    if (!box) return;
    const ids = data.unserved || [];
    if (!ids.length) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    const names = ids.map(id => {
      const n = data.nodes[String(id)];
      return n ? `<li>N${id} · ${escapeHTML(n.name)} (${n.demand} kg)</li>` : '';
    }).join('');
    box.innerHTML = `<strong>${ids.length === 1 ? '1 cliente quedó' : ids.length + ' clientes quedaron'} sin atender.</strong>
      ${ids.length === 1 ? 'No cabe' : 'No caben'} en el espacio que le queda a ningún almacén. Para ${ids.length === 1 ? 'atenderlo' : 'atenderlos'}, sube la capacidad del vehículo o agrega un almacén.
      <ul>${names}</ul>`;
    box.classList.remove('hidden');
  }

  // Para cada nodo: el color y el almacén de la ruta que lo atiende
  function routeInfoByNode(data) {
    const info = {};
    Object.values(data.routes || {}).forEach((r, index) => {
      const depot = data.nodes[String(r.depot)];
      const entry = { color: routeColor(index), depotName: depot ? depot.name : 'Almacén', route: r };
      (r.sequence || []).forEach(id => { info[String(id)] = entry; });
    });
    return info;
  }

  // Recalcula las rutas y actualiza todo lo que se ve
  function refreshAll() {
    executeRecomputation();
    refreshDepotsList();
  }

  // UI Event Handlers: Recompute Heuristic
  function executeRecomputation() {
    const cap = parseFloat(document.getElementById('vehicleCapInput').value) || DEFAULT_CAPACITY;
    const res = recomputeGreedyFromData(state.data, cap);
    if (res.error) { notify(res.error, 'error'); return; }
    state.data.routes = res.routes;
    state.data.totalDistance = res.totalKm;
    state.data.greedyDistance = res.greedyKm;
    state.data.unserved = res.unserved;
    if (res.adjusted.length) {
      notify(`Se subió a ${MIN_DEMAND} kg (demanda mínima) la demanda de: ${res.adjusted.map(id => 'N' + id).join(', ')}`);
    }
    state.data.status = 'Heuristic';
    window.OPTIMIZATION_RESULTS = state.data;
    drawRoutesOnCanvas(state.data);
    document.getElementById('resultsBox').textContent = formatResultsText(state.data);
    renderRouteCards(state.data);
    document.getElementById('dataJson').value = JSON.stringify(state.data, null, 2);
    refreshClientsList();
  }

  document.getElementById('recomputeBtn').addEventListener('click', refreshAll);

  // Botón Reset
  document.getElementById('resetSimBtn').addEventListener('click', () => {
    state.data = JSON.parse(JSON.stringify(ORIGINAL_DATA));
    window.OPTIMIZATION_RESULTS = state.data;
    document.getElementById('dataJson').value = JSON.stringify(state.data, null, 2);
    const capSlider = document.getElementById('vehicleCapSlider');
    const capInput = document.getElementById('vehicleCapInput');
    const capValue = document.getElementById('vehicleCapValue');
    if (capSlider) capSlider.value = DEFAULT_CAPACITY;
    if (capInput) capInput.value = DEFAULT_CAPACITY;
    if (capValue) capValue.textContent = DEFAULT_CAPACITY + ' kg';
    refreshDepotsList();
    executeRecomputation();
    notify('Se restauró la instancia de ejemplo');
  });

  // Cargar JSON
  document.getElementById('loadJsonBtn').addEventListener('click', () => {
    try {
      const txt = document.getElementById('dataJson').value;
      const parsed = JSON.parse(txt);
      if (!parsed.nodes) throw new Error('Falta campo nodes');
      state.data = parsed;
      window.OPTIMIZATION_RESULTS = state.data;
      drawRoutesOnCanvas(state.data);
      refreshClientsList();
      refreshDepotsList();
      renderRouteCards(state.data);
    } catch (e) {
      notify('JSON inválido: ' + e.message, 'error');
    }
  });

  // Descargar Reporte
  document.getElementById('downloadBtn').addEventListener('click', () => {
    const content = formatResultsText(state.data);
    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'resultado_rutas.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  // Descargar data.json (lo lee ejercicio.py para comparar resultados)
  document.getElementById('downloadJsonBtn')?.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'data.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify('data.json descargado: guárdalo junto a ejercicio.py');
  });

  // Demanda del formulario: si es menor al mínimo se ajusta y se avisa
  function readDemand(value) {
    const demand = parseFloat(value);
    if (isNaN(demand) || demand < MIN_DEMAND) {
      notify(`La demanda mínima es ${MIN_DEMAND} kg: se guardó con ${MIN_DEMAND} kg`);
      return MIN_DEMAND;
    }
    return demand;
  }

  // Restaurar clientes por defecto — FIX: coordenadas con precisión completa
  document.getElementById('clearClientsBtn').addEventListener('click', async () => {
    if (!(await askConfirm('Se reemplazarán todos los clientes por los de ejemplo.', 'Restaurar'))) return;
    const nodes = state.data.nodes;
    Object.keys(nodes).forEach(k => { if (!nodes[k].depot) delete nodes[k]; });
    Object.assign(nodes, JSON.parse(JSON.stringify(DEFAULT_CLIENTS)));
    refreshAll();
  });

  // Restaurar Almacenes por defecto — FIX: coordenadas con precisión completa
  document.getElementById('clearDepotsBtn').addEventListener('click', async () => {
    if (!(await askConfirm('Se reemplazarán todos los almacenes por los de ejemplo.', 'Restaurar'))) return;
    const nodes = state.data.nodes;
    Object.keys(nodes).forEach(k => { if (nodes[k].depot) delete nodes[k]; });
    Object.assign(nodes, JSON.parse(JSON.stringify(DEFAULT_DEPOTS)));
    refreshAll();
  });

  // ==========================================
  // MODAL DE EDICIÓN Y CREACIÓN RÁPIDA DE NODOS
  // ==========================================
  const modal = document.getElementById('editNodeModal');
  const modalForm = document.getElementById('modalNodeForm');
  const closeModalBtn = document.getElementById('closeModalBtn');
  const cancelModalBtn = document.getElementById('cancelModalBtn');

  function openNodeModal(nodeId = null, forceDepot = false) {
    if (!modal) return;
    const isEdit = nodeId !== null && state.data.nodes[nodeId];
    const node = isEdit ? state.data.nodes[nodeId] : null;
    const isDepot = isEdit ? !!node.depot : forceDepot;

    document.getElementById('modalNodeId').value = isEdit ? nodeId : '';
    document.getElementById('modalIsDepot').value = isDepot ? 'true' : 'false';
    document.getElementById('modalTitle').innerHTML = `
      <i data-lucide="${isDepot ? 'home' : 'user'}" class="w-4 h-4 ${isDepot ? 'text-indigo-600' : 'text-brand-600'}"></i>
      ${isEdit ? (isDepot ? 'Editar Almacén D' + nodeId : 'Editar Cliente N' + nodeId) : (isDepot ? 'Nuevo Almacén' : 'Nuevo Cliente')}
    `;

    document.getElementById('modalName').value = isEdit ? node.name : (isDepot ? 'Nuevo Almacén' : 'Nuevo Cliente');
    document.getElementById('modalLat').value = isEdit ? node.lat : DEFAULT_CENTER.lat;
    document.getElementById('modalLon').value = isEdit ? node.lon : DEFAULT_CENTER.lon;

    const demandGroup = document.getElementById('modalDemandGroup');
    if (isDepot) {
      if (demandGroup) demandGroup.classList.add('hidden');
    } else {
      if (demandGroup) demandGroup.classList.remove('hidden');
      document.getElementById('modalDemand').value = isEdit ? (node.demand || MIN_DEMAND) : MIN_DEMAND;
    }

    modal.classList.remove('hidden');
    if (window.lucide) lucide.createIcons();
  }

  function closeNodeModal() {
    if (modal) modal.classList.add('hidden');
  }

  if (closeModalBtn) closeModalBtn.addEventListener('click', closeNodeModal);
  if (cancelModalBtn) cancelModalBtn.addEventListener('click', closeNodeModal);

  if (modalForm) {
    modalForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const nodeId = document.getElementById('modalNodeId').value;
      const isDepot = document.getElementById('modalIsDepot').value === 'true';
      const name = document.getElementById('modalName').value;
      const lat = parseFloat(document.getElementById('modalLat').value) || DEFAULT_CENTER.lat;
      const lon = parseFloat(document.getElementById('modalLon').value) || DEFAULT_CENTER.lon;

      const nodes = state.data.nodes;

      if (nodeId) {
        // Editar existente
        if (isDepot) {
          nodes[nodeId] = { ...nodes[nodeId], name, lat, lon };
        } else {
          const demand = readDemand(document.getElementById('modalDemand').value);
          nodes[nodeId] = { name, demand, lat, lon };
        }
      } else {
        // Crear nuevo
        const ids = Object.keys(nodes).map(Number);
        const newId = ids.length ? Math.max(...ids) + 1 : (isDepot ? 1 : 10);
        if (isDepot) {
          nodes[String(newId)] = { name, demand: 0, lat, lon, depot: true, vehicles: 1 };
        } else {
          const demand = readDemand(document.getElementById('modalDemand').value);
          nodes[String(newId)] = { name, demand, lat, lon };
        }
      }

      closeNodeModal();
      refreshAll();
    });
  }

  // Vincular botones "+" rápidos en headers
  document.getElementById('quickAddClientBtn')?.addEventListener('click', () => openNodeModal(null, false));
  document.getElementById('quickAddDepotBtn')?.addEventListener('click', () => openNodeModal(null, true));

  // Actualizar doble-clic en Canvas para abrir modal o crear
  canvas.addEventListener('dblclick', (ev) => {
    const r = canvas.getBoundingClientRect();
    const x = ev.clientX - r.left, y = ev.clientY - r.top;
    const nid = findNodeAtPixel(x, y);
    if (nid !== null) {
      openNodeModal(nid);
    } else {
      const ll = pixelToLatLon(x, y);
      openNodeModal(null, false);
      document.getElementById('modalLat').value = ll.lat.toFixed(6);
      document.getElementById('modalLon').value = ll.lon.toFixed(6);
    }
  });

  // Manejo de Listas: Refrescar Clientes (Premium Cards HTML)
  function refreshClientsList() {
    const container = document.getElementById('clientsList');
    if (!container) return;
    container.innerHTML = '';
    const nodes = state.data.nodes;
    const routes = routeInfoByNode(state.data);
    const unservedIds = new Set((state.data.unserved || []).map(String));
    let count = 0;

    Object.entries(nodes).forEach(([id, node]) => {
      if (node.depot) return;
      count++;
      const div = document.createElement('div');
      div.className = 'p-2.5 bg-slate-50 border border-slate-100 rounded-xl flex items-center justify-between hover:bg-slate-100/50 transition-colors duration-150 group';
      div.innerHTML = `
        <div class="flex items-center gap-2">
          <span class="w-7 h-7 rounded-lg font-bold text-[10px] flex items-center justify-center border ${unservedIds.has(id) ? 'bg-red-50 text-red-700 border-red-200' : 'bg-slate-50 text-slate-700 border-slate-200'}">N${id}</span>
          <div>
            <span class="font-semibold text-slate-700 block">${escapeHTML(node.name)}</span>
            <span class="text-[10px] text-slate-500 font-medium flex items-center gap-1.5 flex-wrap">${node.demand} kg ·
              ${routes[id]
                ? `<span class="w-2 h-2 rounded-full inline-block" style="background: ${routes[id].color}"></span> ${escapeHTML(routes[id].depotName)}`
                : (unservedIds.has(id) ? '<span class="text-red-600 font-semibold">Sin atender</span>' : '<span class="text-slate-400">Sin calcular</span>')}</span>
          </div>
        </div>
      `;
      const actions = document.createElement('div');
      actions.className = 'flex gap-1 opacity-90 group-hover:opacity-100 transition-opacity';

      const edit = document.createElement('button');
      edit.className = 'p-1 text-slate-400 hover:text-brand-600 hover:bg-white rounded-lg border border-transparent hover:border-slate-200 transition-colors';
      edit.innerHTML = '<i data-lucide="edit-2" class="w-3.5 h-3.5"></i>';
      edit.title = 'Editar Cliente';
      edit.onclick = () => openNodeModal(id, false);

      const del = document.createElement('button');
      del.className = 'p-1 text-slate-400 hover:text-red-600 hover:bg-white rounded-lg border border-transparent hover:border-slate-200 transition-colors';
      del.innerHTML = '<i data-lucide="trash-2" class="w-3.5 h-3.5"></i>';
      del.title = 'Eliminar Cliente';
      del.onclick = async () => {
        if (await askConfirm('¿Eliminar el cliente N' + id + ' (' + node.name + ')?', 'Eliminar')) {
          delete state.data.nodes[id];
          refreshAll();
        }
      };

      actions.appendChild(edit);
      actions.appendChild(del);
      div.appendChild(actions);
      container.appendChild(div);
    });
    const badge = document.getElementById('client-badge-count');
    if (badge) badge.textContent = count.toString();
    if (window.lucide) lucide.createIcons();
  }

  // Manejo de Listas: Refrescar Almacenes (Premium Cards HTML)
  function refreshDepotsList() {
    const container = document.getElementById('depotsList');
    if (!container) return;
    container.innerHTML = '';
    const nodes = state.data.nodes;
    const routes = routeInfoByNode(state.data);
    let count = 0;

    Object.entries(nodes).forEach(([id, node]) => {
      if (!node.depot) return;
      count++;
      const div = document.createElement('div');
      div.className = 'p-2.5 bg-slate-50 border border-slate-100 rounded-xl flex items-center justify-between hover:bg-slate-100/50 transition-colors duration-150 group';
      div.innerHTML = `
        <div class="flex items-center gap-2">
          <span class="w-7 h-7 rounded-lg bg-slate-900 text-white font-bold text-[10px] flex items-center justify-center">D${id}</span>
          <div>
            <span class="font-semibold text-slate-700 block">${escapeHTML(node.name)}</span>
            <span class="text-[10px] text-slate-500 font-medium flex items-center gap-1.5">${routes[id]
              ? `<span class="w-2 h-2 rounded-full inline-block" style="background: ${routes[id].color}"></span> ${routes[id].route.sequence.length - 2} clientes · ${routes[id].route.demand} kg`
              : 'Sin ruta calculada'}</span>
          </div>
        </div>
      `;
      const actions = document.createElement('div');
      actions.className = 'flex gap-1 opacity-90 group-hover:opacity-100 transition-opacity';

      const edit = document.createElement('button');
      edit.className = 'p-1 text-slate-400 hover:text-indigo-600 hover:bg-white rounded-lg border border-transparent hover:border-slate-200 transition-colors';
      edit.innerHTML = '<i data-lucide="edit-2" class="w-3.5 h-3.5"></i>';
      edit.title = 'Editar Almacén';
      edit.onclick = () => openNodeModal(id, true);

      const del = document.createElement('button');
      del.className = 'p-1 text-slate-400 hover:text-red-600 hover:bg-white rounded-lg border border-transparent hover:border-slate-200 transition-colors';
      del.innerHTML = '<i data-lucide="trash-2" class="w-3.5 h-3.5"></i>';
      del.title = 'Eliminar Almacén';
      del.onclick = async () => {
        if (await askConfirm('¿Eliminar el almacén D' + id + ' (' + node.name + ')?', 'Eliminar')) {
          delete state.data.nodes[id];
          refreshAll();
        }
      };

      actions.appendChild(edit);
      actions.appendChild(del);
      div.appendChild(actions);
      container.appendChild(div);
    });

    const badge = document.getElementById('depot-badge-count');
    if (badge) badge.textContent = count.toString();
    if (window.lucide) lucide.createIcons();
  }

  // Sincronización del slider visual con el input de capacidad
  function initCapacitySlider() {
    const slider = document.getElementById('vehicleCapSlider');
    const input = document.getElementById('vehicleCapInput');
    const valueText = document.getElementById('vehicleCapValue');

    if (slider && input) {
      slider.addEventListener('input', (e) => {
        const val = e.target.value;
        input.value = val;
        if (valueText) valueText.textContent = val + ' kg';
      });

      input.addEventListener('input', (e) => {
        let val = parseFloat(e.target.value);
        if (isNaN(val)) val = 1000;
        slider.value = val;
        if (valueText) valueText.textContent = val + ' kg';
      });
    }
  }

  // Inicialización General
  document.getElementById('dataJson').value = JSON.stringify(state.data, null, 2);
  initCapacitySlider();
  document.getElementById('vehicleCapSlider').addEventListener('change', refreshAll);
  document.getElementById('vehicleCapInput').addEventListener('change', refreshAll);
  drawRoutesOnCanvas(state.data);
  refreshClientsList();
  refreshDepotsList();
  executeRecomputation();

  // Toggle results visual context (mobile helper)
  const toggleBtn = document.getElementById('toggleResultsBtn');
  const resultsBox = document.getElementById('routesCards');
  if (toggleBtn && resultsBox) {
    toggleBtn.addEventListener('click', () => {
      if (resultsBox.style.display === 'none' || resultsBox.classList.contains('hidden')) {
        resultsBox.style.display = 'block';
        resultsBox.classList.remove('hidden');
        toggleBtn.textContent = 'Ocultar';
      } else {
        resultsBox.style.display = 'none';
        toggleBtn.textContent = 'Mostrar';
      }
    });
  }

})();
