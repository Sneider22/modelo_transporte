// main.js - Interfaz CVRP (cliente-side) - heurística greedy y edición de nodos
(function(){
  // Datos por defecto cargados desde JSON del usuario (instancia proporcionada recientemente)
  window.OPTIMIZATION_RESULTS = {
    totalDistance: 2.754661170184616,
    status: 'Heuristic',
    nodes: {
      "1": { "name": "Almacén Norte", "demand": 0, "E": 0, "L": 1440, "lat": 40.44528933211498, "lon": -3.6955678224704815, "depot": true, "vehicles": 1 },
      "2": { "name": "Almacén Sur", "demand": 0, "E": 0, "L": 1440, "lat": 40.44118520927391, "lon": -3.6940182715253753, "depot": true, "vehicles": 1 },
      "3": { "name": "Almacén Este", "demand": 0, "E": 0, "L": 1440, "lat": 40.443506084379536, "lon": -3.693013713679337, "depot": true, "vehicles": 1 },
      "10": { "name": "Cliente 10", "demand": 200, "E": 0, "L": 480, "lat": 40.44859519461797, "lon": -3.6926292780233725 },
      "11": { "name": "Cliente 11", "demand": 220, "E": 0, "L": 480, "lat": 40.44932983072975, "lon": -3.697363599788293 },
      "12": { "name": "Cliente 12", "demand": 250, "E": 0, "L": 480, "lat": 40.447370801098344, "lon": -3.6948739997874047 },
      "13": { "name": "Cliente 13", "demand": 200, "E": 0, "L": 480, "lat": 40.440141139987915, "lon": -3.6976901048825503 },
      "14": { "name": "Cliente 14", "demand": 210, "E": 0, "L": 480, "lat": 40.44215512692083, "lon": -3.696616266836483 },
      "15": { "name": "Cliente", "demand": 200, "E": 0, "L": 480, "lat": 40.44566918127527, "lon": -3.691091197295794 }
    },
    routes: {
      "1": { "sequence": [1,12,10,11,1], "demand": 670, "distance": 1.355614079477195, "depot": 1, "vehicleIdx": 0, "capacity": 22000 },
      "2": { "sequence": [2,14,13,2], "demand": 410, "distance": 0.8182880438967184, "depot": 2, "vehicleIdx": 0, "capacity": 22000 },
      "3": { "sequence": [3,15,3], "demand": 200, "distance": 0.5807590468107028, "depot": 3, "vehicleIdx": 0, "capacity": 22000 }
    }
  };

  // Copia original para reset
  const ORIGINAL_DATA = JSON.parse(JSON.stringify(window.OPTIMIZATION_RESULTS));

  // contenedor de estado — editingClientId/editingDepotId guardan el ID siendo editado
  const state = { data: window.OPTIMIZATION_RESULTS, editingClientId: null, editingDepotId: null };

  // Helper: modo edición cliente
  function setClientEditMode(id) {
    state.editingClientId = id;
    const btn = document.getElementById('addClientBtn');
    const cancelBtn = document.getElementById('cancelClientEditBtn');
    if (btn) { btn.textContent = 'Actualizar Cliente'; btn.classList.remove('bg-brand-500','hover:bg-brand-600'); btn.classList.add('bg-amber-500','hover:bg-amber-600'); }
    if (cancelBtn) cancelBtn.classList.remove('hidden');
  }
  function clearClientEditMode() {
    state.editingClientId = null;
    const btn = document.getElementById('addClientBtn');
    const cancelBtn = document.getElementById('cancelClientEditBtn');
    if (btn) { btn.textContent = 'Guardar Cliente'; btn.classList.remove('bg-amber-500','hover:bg-amber-600'); btn.classList.add('bg-brand-500','hover:bg-brand-600'); }
    if (cancelBtn) cancelBtn.classList.add('hidden');
    ['newName','newDemand','newE','newL','newLat','newLon'].forEach(fid => { const el = document.getElementById(fid); if(el) el.value = el.defaultValue || ''; });
    document.getElementById('newName').value = '';
    document.getElementById('newDemand').value = '200';
    document.getElementById('newE').value = '0';
    document.getElementById('newL').value = '480';
    document.getElementById('newLat').value = '';
    document.getElementById('newLon').value = '';
  }

  // Helper: modo edición almacén
  function setDepotEditMode(id) {
    state.editingDepotId = id;
    const btn = document.getElementById('addDepotBtn');
    const cancelBtn = document.getElementById('cancelDepotEditBtn');
    if (btn) { btn.textContent = 'Actualizar Almacén'; btn.classList.remove('bg-indigo-600','hover:bg-indigo-700'); btn.classList.add('bg-amber-500','hover:bg-amber-600'); }
    if (cancelBtn) cancelBtn.classList.remove('hidden');
  }
  function clearDepotEditMode() {
    state.editingDepotId = null;
    const btn = document.getElementById('addDepotBtn');
    const cancelBtn = document.getElementById('cancelDepotEditBtn');
    if (btn) { btn.textContent = 'Guardar Almacén'; btn.classList.remove('bg-amber-500','hover:bg-amber-600'); btn.classList.add('bg-indigo-600','hover:bg-indigo-700'); }
    if (cancelBtn) cancelBtn.classList.add('hidden');
    document.getElementById('newDepotName').value = '';
    document.getElementById('newDepotLat').value = '';
    document.getElementById('newDepotLon').value = '';
  }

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

  // Recompute greedy — misma lógica que Python greedy_multidepot()
  function recomputeGreedyFromData(data, _numVehiclesIgnored, vehicleCapacity) {
    const nodes = data.nodes;
    // FIX: mantener IDs como strings para acceder a nodes consistentemente
    const depotIds = Object.keys(nodes).filter(id => nodes[id].depot);
    const customerIds = Object.keys(nodes).filter(id => !nodes[id].depot);

    // FIX: construir coords con string keys para evitar mismatch numérico
    const coords = {};
    Object.keys(nodes).forEach(id => { coords[id] = [nodes[id].lat, nodes[id].lon]; });

    // Asegurar demanda mínima por cliente (>=200 kg) — igual que Python
    customerIds.forEach(c => {
      const n = nodes[c];
      if (!n) return;
      if ((n.demand || 0) < 200) { n.demand = 200; }
    });

    const demands = {};
    customerIds.forEach(c => { demands[c] = nodes[c].demand || 200; });

    const totalDemand = customerIds.reduce((s, c) => s + (demands[c] || 0), 0);
    const totalVehicles = depotIds.reduce((s, d) => s + (nodes[d].vehicles || 0), 0);
    if (totalDemand > totalVehicles * vehicleCapacity) {
      return { error: 'La demanda total (' + totalDemand + ' kg) excede la capacidad máxima disponible (' + (totalVehicles * vehicleCapacity) + ' kg).' };
    }

    // Asignar cada cliente al almacén más cercano — igual que Python
    const customersByDepot = {};
    depotIds.forEach(d => { customersByDepot[d] = []; });
    for (const c of customerIds) {
      let bestDepot = null, bestD = Infinity;
      for (const d of depotIds) {
        const dDist = haversine(coords[c], coords[d]);
        if (dDist < bestD) { bestD = dDist; bestDepot = d; }
      }
      if (bestDepot === null) bestDepot = depotIds[0];
      customersByDepot[bestDepot].push(c);
    }

    const served = new Set();
    const routes = {};
    let totalKm = 0;
    let routeCounter = 1;

    // FIX: eliminados los break prematuros que saltaban depots cuando served === total
    // Para cada almacén, ejecutar greedy sobre los clientes asignados — igual que Python
    for (const depotId of depotIds) {
      const assignedCustomers = customersByDepot[depotId] || [];
      const vehiclesForDepot = 1; // 1 vehículo por almacén (regla del negocio)
      for (let v = 0; v < vehiclesForDepot; v++) {
        let cur = depotId; // string key
        let load = 0;
        const seq = [depotId];
        while (true) {
          let best = null, bestD = Infinity;
          for (const c of assignedCustomers) {
            if (served.has(c)) continue;
            if ((demands[c] || 0) > (vehicleCapacity - load)) continue;
            const d = haversine(coords[cur], coords[c]);
            if (d < bestD) { bestD = d; best = c; }
          }
          if (best === null) break;
          seq.push(best);
          load += demands[best] || 0;
          served.add(best);
          cur = best;
        }
        seq.push(depotId);
        // Calcular distancia de la ruta — igual que Python
        let rd = 0;
        for (let i = 0; i < seq.length - 1; i++) rd += haversine(coords[seq[i]], coords[seq[i+1]]);
        // FIX: convertir seq a números para compatibilidad con drawRoutesOnCanvas
        const seqNums = seq.map(id => Number(id));
        routes[String(routeCounter)] = { sequence: seqNums, demand: load, distance: rd, depot: Number(depotId), vehicleIdx: v, capacity: vehicleCapacity };
        totalKm += rd;
        routeCounter += 1;
      }
    }
    return { routes, totalKm };
  }

  // Canvas drawing and interaction
  const canvas = document.getElementById('map-canvas');
  const ctx = canvas.getContext('2d');
  let transform = null;
  let draggingId = null;

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width || canvas.offsetWidth || 600;
    // FIX: leer altura del CSS (definida en styles.css) en vez de getBoundingClientRect
    // que devuelve 0 antes del primer paint del navegador
    const cssHeight = parseInt(getComputedStyle(canvas).height) || 520;
    canvas.height = cssHeight;
  }
  window.addEventListener('resize', () => { resizeCanvas(); drawRoutesOnCanvas(state.data); });
  resizeCanvas();

  function computeTransform(data){
    const lats = Object.values(data.nodes).map(n=>n.lat);
    const lons = Object.values(data.nodes).map(n=>n.lon);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLon = Math.min(...lons), maxLon = Math.max(...lons);
    const padding = 50;
    const scaleX = (canvas.width - 2*padding) / ( (maxLon - minLon) || 1 );
    const scaleY = (canvas.height - 2*padding) / ( (maxLat - minLat) || 1 );
    const scale = Math.min(scaleX, scaleY);
    transform = {minLat, minLon, scale, padding, canvasHeight:canvas.height};
    return transform;
  }

  function mapCoords(lat,lon){
    const t = transform;
    return {
      x: t.padding + (lon - t.minLon) * t.scale,
      y: t.canvasHeight - t.padding - (lat - t.minLat) * t.scale
    };
  }

  function pixelToLatLon(x,y){
    const t = transform;
    const lon = t.minLon + (x - t.padding) / t.scale;
    const lat = t.minLat + (t.canvasHeight - t.padding - y) / t.scale;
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

  // Dibujar rutas en Canvas
  function drawRoutesOnCanvas(data){
    ctx.clearRect(0,0,canvas.width,canvas.height);
    transform = computeTransform(data);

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

    const colors = ['#3b82f6','#06b6d4','#f59e0b','#ef4444','#10b981','#6366f1','#8b5cf6','#ec4899','#14b8a6','#f97316'];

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

        const routeColor = colors[colorIndex % colors.length];

        const angle = (2 * Math.PI * idx) / Math.max(n,1);
        const offsetRadius = 12; // px
        const ox = Math.cos(angle) * offsetRadius;
        const oy = Math.sin(angle) * offsetRadius;

        ctx.beginPath();
        ctx.strokeStyle = routeColor;
        ctx.lineWidth = isHovered ? 5 : 3;
        ctx.setLineDash([]);
        
        if (isHovered) {
          ctx.shadowColor = routeColor;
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
            // Dibujar etiqueta de la demanda del cliente
            if (nodeJ && !nodeJ.depot && !isHovered) {
              const midX = (prevX + p.x) / 2;
              const midY = (prevY + p.y) / 2;
              ctx.fillStyle = '#475569';
              ctx.font = '10px sans-serif';
              ctx.textAlign = 'center';
              ctx.fillText(`${nodeJ.demand}kg`, midX, midY - 6);
            }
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
          drawArrowOnSegment(ctx, { x: depotPos.x, y: depotPos.y }, currentPos, routeColor);
          
          for (let j = 1; j < seq.length; j++) {
            const nextNode = data.nodes[String(seq[j])]; // FIX: string key
            if (nextNode) {
              const nextPos = mapCoords(nextNode.lat, nextNode.lon);
              drawArrowOnSegment(ctx, currentPos, nextPos, routeColor);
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
      
      // Anillo de brillo/pulso exterior
      ctx.beginPath();
      ctx.arc(p.x, p.y, 18, 0, Math.PI*2);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.12)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.3)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Nodo Central
      ctx.beginPath();
      ctx.arc(p.x, p.y, 11, 0, Math.PI*2);
      ctx.fillStyle = '#ef4444'; // Red
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      // Sombra del nodo
      ctx.shadowColor = 'rgba(0, 0, 0, 0.15)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;

      // Etiqueta del Almacén
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`D${id}`, p.x, p.y - 22);
      ctx.shadowBlur = 0; // reset shadow
      ctx.shadowOffsetY = 0;
    });

    // 5. Dibujar Clientes
    Object.entries(data.nodes).forEach(([id,node])=>{
      if (node.depot) return;
      const p = mapCoords(node.lat, node.lon);

      // Nodo Cliente
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7.5, 0, Math.PI*2);
      ctx.fillStyle = '#eab308'; // Yellow
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      // Sombra del nodo
      ctx.shadowColor = 'rgba(0, 0, 0, 0.1)';
      ctx.shadowBlur = 3;
      ctx.shadowOffsetY = 1;

      // Etiqueta del Cliente
      ctx.fillStyle = '#334155';
      ctx.font = '500 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`N${id}`, p.x, p.y - 14);
      ctx.shadowBlur = 0; // reset shadow
      ctx.shadowOffsetY = 0;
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
    if (draggingId !== null) { draggingId = null; canvas.style.cursor = 'grab'; }
  });

  canvas.addEventListener('dblclick', (ev) => {
    const r = canvas.getBoundingClientRect();
    const x = ev.clientX - r.left, y = ev.clientY - r.top;
    const ll = pixelToLatLon(x, y);
    const nodes = state.data.nodes;
    const ids = Object.keys(nodes).map(Number);
    const newId = ids.length ? Math.max(...ids) + 1 : 1;
    nodes[String(newId)] = { name: 'Cliente ' + newId, demand: 200, E: 0, L: 480, lat: ll.lat, lon: ll.lon };
    document.getElementById('dataJson').value = JSON.stringify(state.data, null, 2);
    drawRoutesOnCanvas(state.data);
    refreshClientsList();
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
        nodes[String(newId)] = { name: 'Cliente ' + newId, demand: 200, E: 0, L: 480, lat: ll.lat, lon: ll.lon };
        document.getElementById('dataJson').value = JSON.stringify(state.data, null, 2);
        drawRoutesOnCanvas(state.data);
        refreshClientsList();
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
    draggingId = null;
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
          <span class="text-slate-300"><strong>Nombre:</strong> ${node.name}</span>
          <span class="text-slate-300"><strong>Vehículos:</strong> ${node.vehicles || 1}</span>
          <span class="text-slate-300"><strong>Lat/Lon:</strong> ${node.lat.toFixed(5)}, ${node.lon.toFixed(5)}</span>
        `;
      } else {
        tooltip.innerHTML = `
          <div class="flex items-center gap-1.5 border-b border-white/10 pb-1.5 mb-1.5">
            <span class="w-2 h-2 rounded-full bg-yellow-500 animate-pulse"></span>
            <span class="font-bold font-heading text-xs text-white">Cliente N${nid}</span>
          </div>
          <span class="text-slate-300"><strong>Nombre:</strong> ${node.name}</span>
          <span class="text-slate-300"><strong>Demanda:</strong> ${node.demand || 200} kg</span>
          <span class="text-slate-300"><strong>Ventana:</strong> [${node.E || 0}, ${node.L || 480}] min</span>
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
    lines.push('Status: '+(data.status||'')+' | Dist(total): '+(data.totalDistance||0).toFixed(3)+' km');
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
      const capPerVeh = parseFloat(document.getElementById('vehicleCapInput')?.value) || 22000;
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
    let totalCapUsedSum = 0;
    let routeCount = 0;
    
    Object.entries(byDepot).forEach(([depotId, entries]) => {
      const depotNode = data.nodes[String(depotId)];
      const depotName = depotNode ? depotNode.name : 'Almacén';
      
      const groupDiv = document.createElement('div');
      groupDiv.className = 'border-b border-slate-100 pb-3 mb-3 last:border-0 last:pb-0 last:mb-0';
      
      const groupTitle = document.createElement('h4');
      groupTitle.className = 'text-[11px] font-bold text-slate-700 font-heading mb-2 flex items-center gap-1.5';
      groupTitle.innerHTML = `<i data-lucide="warehouse" class="w-3.5 h-3.5 text-indigo-500"></i> Almacén ${depotId} - ${depotName}`;
      groupDiv.appendChild(groupTitle);
      
      entries.forEach(({ rid, r }, idx) => {
        routeCount++;
        totalDistanceSum += r.distance || 0;
        
        const cap = r.capacity || 22000;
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
        card.className = 'route-card p-3 rounded-xl border border-slate-100 bg-[#f8fafc] hover:bg-white cursor-pointer mb-2 last:mb-0 transition-all duration-200';
        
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
              <i data-lucide="truck" class="w-3.5 h-3.5 text-slate-400"></i> Vehículo ${idx + 1}
            </span>
            <span class="text-slate-500 font-medium">${(r.distance || 0).toFixed(3)} km</span>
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
    
    if (window.lucide) lucide.createIcons();
  }

  // UI Event Handlers: Recompute Heuristic
  function executeRecomputation() {
    const cap = parseFloat(document.getElementById('vehicleCapInput').value) || 22000;
    const res = recomputeGreedyFromData(state.data, undefined, cap);
    if (res.error) { alert(res.error); return; }
    state.data.routes = res.routes;
    state.data.totalDistance = res.totalKm;
    state.data.status = 'Heuristic';
    window.OPTIMIZATION_RESULTS = state.data;
    drawRoutesOnCanvas(state.data);
    document.getElementById('resultsBox').textContent = formatResultsText(state.data);
    renderRouteCards(state.data);
    document.getElementById('dataJson').value = JSON.stringify(state.data, null, 2);
    refreshClientsList();
  }

  document.getElementById('recomputeBtn').addEventListener('click', executeRecomputation);

  // Botón Reset
  document.getElementById('resetSimBtn').addEventListener('click', () => {
    state.data = JSON.parse(JSON.stringify(ORIGINAL_DATA));
    window.OPTIMIZATION_RESULTS = state.data;
    document.getElementById('dataJson').value = JSON.stringify(state.data, null, 2);
    const capSlider = document.getElementById('vehicleCapSlider');
    const capInput = document.getElementById('vehicleCapInput');
    const capValue = document.getElementById('vehicleCapValue');
    if (capSlider) capSlider.value = 22000;
    if (capInput) capInput.value = 22000;
    if (capValue) capValue.textContent = '22000 kg';
    drawRoutesOnCanvas(state.data);
    refreshClientsList();
    refreshDepotsList();
    renderRouteCards(state.data);
    document.getElementById('resultsBox').textContent = 'Pulsa Recalcular Rutas';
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
      alert('JSON inválido: ' + e.message);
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

  // Guardar / Actualizar cliente
  document.getElementById('addClientBtn').addEventListener('click', () => {
    const name = document.getElementById('newName').value || 'Cliente';
    let demand = parseFloat(document.getElementById('newDemand').value);
    if (isNaN(demand) || demand < 200) demand = 200;
    const E = parseFloat(document.getElementById('newE').value) || 0;
    const L = parseFloat(document.getElementById('newL').value) || 480;
    const lat = parseFloat(document.getElementById('newLat').value) || 40.442;
    const lon = parseFloat(document.getElementById('newLon').value) || -3.696;
    const nodes = state.data.nodes;

    if (state.editingClientId !== null) {
      // ACTUALIZAR nodo existente — mismo ID, preserva la lógica de rutas
      nodes[state.editingClientId] = { name, demand, E, L, lat, lon };
      clearClientEditMode();
    } else {
      // NUEVO nodo
      const ids = Object.keys(nodes).map(Number);
      const nid = ids.length ? Math.max(...ids) + 1 : 10;
      nodes[String(nid)] = { name, demand, E, L, lat, lon };
    }

    document.getElementById('dataJson').value = JSON.stringify(state.data, null, 2);
    drawRoutesOnCanvas(state.data);
    refreshClientsList();
  });

  // Cancelar edición cliente
  document.getElementById('cancelClientEditBtn')?.addEventListener('click', () => { clearClientEditMode(); refreshClientsList(); });

  // Restaurar clientes por defecto — FIX: coordenadas con precisión completa
  document.getElementById('clearClientsBtn').addEventListener('click', () => {
    if (!confirm('¿Restablecer clientes a los 5 predeterminados?')) return;
    const nodes = state.data.nodes;
    Object.keys(nodes).forEach(k => { if (!nodes[k].depot) delete nodes[k]; });
    nodes['10'] = { name: 'Cliente 10', demand: 200, E: 0, L: 480, lat: 40.44859519461797,  lon: -3.6926292780233725 };
    nodes['11'] = { name: 'Cliente 11', demand: 220, E: 0, L: 480, lat: 40.44932983072975,  lon: -3.697363599788293  };
    nodes['12'] = { name: 'Cliente 12', demand: 250, E: 0, L: 480, lat: 40.447370801098344, lon: -3.6948739997874047 };
    nodes['13'] = { name: 'Cliente 13', demand: 200, E: 0, L: 480, lat: 40.440141139987915, lon: -3.6976901048825503 };
    nodes['14'] = { name: 'Cliente 14', demand: 210, E: 0, L: 480, lat: 40.44215512692083,  lon: -3.696616266836483  };
    nodes['15'] = { name: 'Cliente',    demand: 200, E: 0, L: 480, lat: 40.44566918127527,  lon: -3.691091197295794  };
    document.getElementById('dataJson').value = JSON.stringify(state.data, null, 2);
    drawRoutesOnCanvas(state.data);
    refreshClientsList();
  });

  // Guardar / Actualizar almacén
  document.getElementById('addDepotBtn').addEventListener('click', () => {
    const name = document.getElementById('newDepotName').value || 'Almacén';
    const lat = parseFloat(document.getElementById('newDepotLat').value) || 40.443;
    const lon = parseFloat(document.getElementById('newDepotLon').value) || -3.694;
    const vehicles = 1;
    const nodes = state.data.nodes;

    if (state.editingDepotId !== null) {
      // ACTUALIZAR depot existente — preserva vehicles y demand=0
      const existing = nodes[state.editingDepotId];
      nodes[state.editingDepotId] = { ...existing, name, lat, lon };
      clearDepotEditMode();
    } else {
      const ids = Object.keys(nodes).map(Number);
      const newId = ids.length ? Math.max(...ids) + 1 : 1;
      nodes[String(newId)] = { name, demand: 0, E: 0, L: 1440, lat, lon, depot: true, vehicles };
    }

    document.getElementById('dataJson').value = JSON.stringify(state.data, null, 2);
    drawRoutesOnCanvas(state.data);
    refreshDepotsList();
  });

  // Cancelar edición almacén
  document.getElementById('cancelDepotEditBtn')?.addEventListener('click', () => { clearDepotEditMode(); refreshDepotsList(); });

  // Restaurar Almacenes por defecto — FIX: coordenadas con precisión completa
  document.getElementById('clearDepotsBtn').addEventListener('click', () => {
    if (!confirm('¿Restablecer almacenes a los 3 predeterminados?')) return;
    const nodes = state.data.nodes;
    Object.keys(nodes).forEach(k => { if (nodes[k].depot) delete nodes[k]; });
    nodes['1'] = { name: "Almacén Norte", demand: 0, E: 0, L: 1440, lat: 40.44528933211498,  lon: -3.6955678224704815, depot: true, vehicles: 1 };
    nodes['2'] = { name: "Almacén Sur",   demand: 0, E: 0, L: 1440, lat: 40.44118520927391,  lon: -3.6940182715253753, depot: true, vehicles: 1 };
    nodes['3'] = { name: "Almacén Este",  demand: 0, E: 0, L: 1440, lat: 40.443506084379536, lon: -3.693013713679337,  depot: true, vehicles: 1 };
    document.getElementById('dataJson').value = JSON.stringify(state.data, null, 2);
    drawRoutesOnCanvas(state.data);
    refreshDepotsList();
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
    document.getElementById('modalLat').value = isEdit ? node.lat : 40.443;
    document.getElementById('modalLon').value = isEdit ? node.lon : -3.694;

    const demandGroup = document.getElementById('modalDemandGroup');
    if (isDepot) {
      if (demandGroup) demandGroup.classList.add('hidden');
    } else {
      if (demandGroup) demandGroup.classList.remove('hidden');
      document.getElementById('modalDemand').value = isEdit ? (node.demand || 200) : 200;
      document.getElementById('modalE').value = isEdit ? (node.E || 0) : 0;
      document.getElementById('modalL').value = isEdit ? (node.L || 480) : 480;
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
      const lat = parseFloat(document.getElementById('modalLat').value) || 40.443;
      const lon = parseFloat(document.getElementById('modalLon').value) || -3.694;

      const nodes = state.data.nodes;

      if (nodeId) {
        // Editar existente
        if (isDepot) {
          nodes[nodeId] = { ...nodes[nodeId], name, lat, lon };
        } else {
          let demand = parseFloat(document.getElementById('modalDemand').value);
          if (isNaN(demand) || demand < 200) demand = 200;
          const E = parseFloat(document.getElementById('modalE').value) || 0;
          const L = parseFloat(document.getElementById('modalL').value) || 480;
          nodes[nodeId] = { name, demand, E, L, lat, lon };
        }
      } else {
        // Crear nuevo
        const ids = Object.keys(nodes).map(Number);
        const newId = ids.length ? Math.max(...ids) + 1 : (isDepot ? 1 : 10);
        if (isDepot) {
          nodes[String(newId)] = { name, demand: 0, E: 0, L: 1440, lat, lon, depot: true, vehicles: 1 };
        } else {
          let demand = parseFloat(document.getElementById('modalDemand').value);
          if (isNaN(demand) || demand < 200) demand = 200;
          const E = parseFloat(document.getElementById('modalE').value) || 0;
          const L = parseFloat(document.getElementById('modalL').value) || 480;
          nodes[String(newId)] = { name, demand, E, L, lat, lon };
        }
      }

      document.getElementById('dataJson').value = JSON.stringify(state.data, null, 2);
      drawRoutesOnCanvas(state.data);
      refreshClientsList();
      refreshDepotsList();
      closeNodeModal();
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
    let count = 0;

    Object.entries(nodes).forEach(([id, node]) => {
      if (node.depot) return;
      count++;
      const div = document.createElement('div');
      div.className = 'p-2.5 bg-slate-50 border border-slate-100 rounded-xl flex items-center justify-between hover:bg-slate-100/50 transition-colors duration-150 group';
      div.innerHTML = `
        <div class="flex items-center gap-2">
          <span class="w-6 h-6 rounded-lg bg-brand-50 text-brand-700 font-bold text-[10px] flex items-center justify-center border border-brand-100">N${id}</span>
          <div>
            <span class="font-semibold text-slate-700 block">${node.name}</span>
            <span class="text-[10px] text-slate-400 font-medium">Demanda: <strong>${node.demand} kg</strong> · Lat: ${node.lat.toFixed(4)}</span>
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
      del.onclick = () => {
        if (confirm('¿Eliminar cliente N' + id + '?')) {
          delete state.data.nodes[id];
          document.getElementById('dataJson').value = JSON.stringify(state.data, null, 2);
          drawRoutesOnCanvas(state.data);
          refreshClientsList();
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
    let count = 0;

    Object.entries(nodes).forEach(([id, node]) => {
      if (!node.depot) return;
      count++;
      const div = document.createElement('div');
      div.className = 'p-2.5 bg-slate-50 border border-slate-100 rounded-xl flex items-center justify-between hover:bg-slate-100/50 transition-colors duration-150 group';
      div.innerHTML = `
        <div class="flex items-center gap-2">
          <span class="w-6 h-6 rounded-lg bg-indigo-50 text-indigo-700 font-bold text-[10px] flex items-center justify-center border border-indigo-100">D${id}</span>
          <div>
            <span class="font-semibold text-slate-700 block">${node.name}</span>
            <span class="text-[10px] text-slate-400 font-medium">Cap. Vehículo: <strong>${parseFloat(document.getElementById('vehicleCapInput')?.value || 22000)} kg</strong> · Lat: ${node.lat.toFixed(4)}</span>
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
      del.onclick = () => {
        if (confirm('¿Eliminar almacén D' + id + '?')) {
          delete state.data.nodes[id];
          document.getElementById('dataJson').value = JSON.stringify(state.data, null, 2);
          drawRoutesOnCanvas(state.data);
          refreshDepotsList();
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
  drawRoutesOnCanvas(state.data);
  refreshClientsList();
  refreshDepotsList();
  renderRouteCards(state.data);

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
