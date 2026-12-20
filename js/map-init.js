// =========================================================================
// КАРТА, СЛОИ, МАРКЕРЫ АСУ
// =========================================================================
let map = null;

function initMap() {
  const visible = filterDevicesForCurrentUser(state.devices);
  const first = visible[0];

  map = new maplibregl.Map({
    container: 'map',
    center: [first?.lon || CONFIG.START_LON, first?.lat || CONFIG.START_LAT],
    zoom: state.currentZoom,
    pitch: CONFIG.CAMERA_PITCH_OVERVIEW,
    bearing: 0,
    interactive: true,
    fadeDuration: 0,
    style: {
      version: 8,
      sources: {
        'yandex-tiles': {
          type: 'raster',
          tiles: ['https://core-renderer-tiles.maps.yandex.net/tiles?l=map&x={x}&y={y}&z={z}&scale=1&lang=ru_RU'],
          tileSize: 256, maxzoom: 19
        },
        'google-tiles': {
          type: 'raster',
          tiles: ['https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}&hl=ru'],
          tileSize: 256, maxzoom: 20
        },
        'openmaptiles': { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
        'route-source': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
        'dest-source':  { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }
      },
      layers: [
        { id: 'yandex-layer', type: 'raster', source: 'yandex-tiles', layout: { visibility: 'visible' } },
        { id: 'google-layer', type: 'raster', source: 'google-tiles', layout: { visibility: 'none' } },
        {
          id: '3d-buildings', source: 'openmaptiles', 'source-layer': 'building',
          type: 'fill-extrusion', minzoom: 15, filter: ['!=', ['get', 'hide_3d'], true],
          paint: {
            'fill-extrusion-color': '#cbd5e1',
            'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 15, 0, 15.2, ['coalesce', ['get', 'render_height'], 10]],
            'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 15, 0, 15.2, ['coalesce', ['get', 'render_min_height'], 0]],
            'fill-extrusion-opacity': 0.95
          }
        },
        {
          id: 'route-line', type: 'line', source: 'route-source',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': '#2979ff', 'line-width': 8 }
        },
        {
          id: 'dest-point', type: 'circle', source: 'dest-source',
          paint: { 'circle-radius': 8, 'circle-color': '#ff3b30', 'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff' }
        }
      ]
    }
  });

  map.on('load', () => {
    syncAllMarkers();
    renderDeviceList();
  });
}

function syncAllMarkers() {
  if (!map) return;
  const visible = filterDevicesForCurrentUser(state.devices);
  const visibleIds = new Set(visible.map(d => d.id));

  for (const [id, marker] of state.markersMap.entries()) {
    if (!visibleIds.has(id)) {
      marker.remove();
      state.markersMap.delete(id);
    }
  }

  visible.forEach(dev => {
    let marker = state.markersMap.get(dev.id);
    if (!marker) {
      const el = document.createElement('div');
      el.className = 'asu-marker';
      el.innerHTML = `<div class="asu-dot"></div><div class="asu-label">${dev.name}</div>`;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        onDeviceSelect(dev.id);
      });
      marker = new maplibregl.Marker({ element: el }).setLngLat([dev.lon, dev.lat]).addTo(map);
      state.markersMap.set(dev.id, marker);
    } else {
      marker.setLngLat([dev.lon, dev.lat]);
      marker.getElement().querySelector('.asu-label').textContent = dev.name;
    }
    marker.getElement().classList.toggle('selected', dev.id === state.activeDeviceId);
  });
}

function switchMap(provider) {
  if (!map) return;
  document.getElementById('btn-yandex').classList.toggle('active', provider === 'yandex');
  document.getElementById('btn-google').classList.toggle('active', provider === 'google');
  map.setLayoutProperty('yandex-layer', 'visibility', provider === 'yandex' ? 'visible' : 'none');
  map.setLayoutProperty('google-layer', 'visibility', provider === 'google' ? 'visible' : 'none');
}

function changeZoom(delta) {
  state.currentZoom = Math.max(CONFIG.MIN_ZOOM, Math.min(CONFIG.MAX_ZOOM, state.currentZoom + delta));
  const el = document.getElementById('zoom-val');
  if (el) el.textContent = `${state.currentZoom.toFixed(1)}x`;
  if (state.activeDeviceId) syncCamera(1);
  else if (map) map.setZoom(state.currentZoom);
}