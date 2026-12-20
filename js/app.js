// =========================================================================
// UI: список устройств, выбор АСУ, маршрут, вход/выход из управления
// =========================================================================

// ---------- Правая панель ----------
function renderDeviceList() {
  const listEl = document.getElementById('device-list');
  if (!listEl) return;
  listEl.innerHTML = '';

  const visible = filterDevicesForCurrentUser(state.devices);
  visible.forEach(dev => {
    const card = document.createElement('div');
    card.className = 'device-card' + (dev.id === state.activeDeviceId ? ' active' : '');
    card.onclick = () => onDeviceSelect(dev.id);

    card.innerHTML = `
      <div class="device-card-top">
        <span class="device-name">${dev.name}</span>
        <span class="device-type">${dev.type}</span>
      </div>
      <div class="device-coords" id="coords-${dev.id}">${dev.lat.toFixed(6)}, ${dev.lon.toFixed(6)}</div>
    `;
    listEl.appendChild(card);
  });
}

function toggleRightPanel() {
  const panel = document.getElementById('right-panel');
  const btn = document.getElementById('toggle-panel-btn');
  panel.classList.toggle('collapsed');
  btn.textContent = panel.classList.contains('collapsed') ? '❮ Устройства' : 'Устройства ❯';
}

// ---------- Выбор АСУ ----------
function onDeviceSelect(id) {
  const dev = state.devices.find(d => d.id === id);
  if (!dev) return;

  if (!canControlDevice(dev)) {
    setStatus(`АСУ «${dev.name}» — только просмотр (вы не назначены)`);
    if (state.appMode === 1) map.flyTo({ center: [dev.lon, dev.lat], zoom: 18, pitch: 0 });
    return;
  }

  if (state.appMode === 1) {
    map.flyTo({ center: [dev.lon, dev.lat], zoom: 18, pitch: 0 });
    setStatus(`Просмотр: ${dev.name} (${dev.lat.toFixed(6)}, ${dev.lon.toFixed(6)})`);
    return;
  }

  state.activeDeviceId = dev.id;
  state.carLat = dev.lat;
  state.carLon = dev.lon;
  state.carSpeed = 0;
  state.steeringAngle = 0;
  state.continuousCarHeading = dev.heading || 0;
  state.continuousCameraHeading = state.continuousCarHeading;
  state.camFocusLat = dev.lat;
  state.camFocusLon = dev.lon;
  state.currentZoom = CONFIG.CONTROL_ZOOM;

  map.stop();
  map.dragPan.disable(); map.dragRotate.disable(); map.scrollZoom.disable();
  map.boxZoom.disable(); map.doubleClickZoom.disable(); map.keyboard.disable();

  document.getElementById('dashboard').classList.remove('hidden');
  document.getElementById('active-dev-name').textContent = `${dev.name} (${dev.type})`;
  document.getElementById('zoom-val').textContent = `${state.currentZoom.toFixed(1)}x`;

  syncAllMarkers();
  renderDeviceList();
  syncCamera(1);
  setStatus(`Управление АСУ: ${dev.name}`);
}

function exitDeviceControl() {
  if (state.activeDeviceId) {
    // При выходе обновим координаты в локальном state (в файл не пишем — файл обновляет C#)
    const dev = state.devices.find(d => d.id === state.activeDeviceId);
    if (dev) {
      dev.lat = Number(state.carLat.toFixed(6));
      dev.lon = Number(state.carLon.toFixed(6));
      dev.heading = Math.round(((state.continuousCarHeading % 360) + 360) % 360);
    }
  }

  state.activeDeviceId = null;
  state.carSpeed = 0;
  clearRoute();

  map.dragPan.enable(); map.dragRotate.enable(); map.scrollZoom.enable();
  map.boxZoom.enable(); map.doubleClickZoom.enable(); map.keyboard.enable();

  state.currentZoom = CONFIG.OVERVIEW_ZOOM;
  document.getElementById('zoom-val').textContent = `${state.currentZoom.toFixed(1)}x`;
  document.getElementById('dashboard').classList.add('hidden');

  map.easeTo({ pitch: CONFIG.CAMERA_PITCH_OVERVIEW, bearing: 0, zoom: state.currentZoom });
  syncAllMarkers();
  renderDeviceList();
  setStatus('Режим обзора всех устройств на карте');
  if (typeof writeDevicesFile === 'function') writeDevicesFile();
}

// ---------- Маршруты ----------
async function buildRoute() {
  if (!state.activeDeviceId) {
    setStatus('Сначала выберите устройство в правой панели.');
    return;
  }
  const query = document.getElementById('dest-input').value.trim();
  if (!query) return;

  setStatus('Поиск маршрута...');
  try {
    const geoRes = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`);
    const geoData = await geoRes.json();
    if (!geoData || geoData.length === 0) return setStatus('Адрес не найден.');

    const targetLat = parseFloat(geoData[0].lat);
    const targetLon = parseFloat(geoData[0].lon);
    state.destCoords = [targetLon, targetLat];

    const routeRes = await fetch(`https://router.project-osrm.org/route/v1/driving/${state.carLon},${state.carLat};${targetLon},${targetLat}?overview=full&geometries=geojson`);
    const routeData = await routeRes.json();
    if (!routeData.routes || routeData.routes.length === 0) return setStatus('Маршрут не найден.');

    map.getSource('route-source').setData({ type: 'Feature', geometry: routeData.routes[0].geometry });
    map.getSource('dest-source').setData({ type: 'Feature', geometry: { type: 'Point', coordinates: state.destCoords } });
    setStatus(`Маршрут построен (${(routeData.routes[0].distance / 1000).toFixed(1)} км)`);
  } catch (err) {
    setStatus('Ошибка сети при построении маршрута.');
  }
}

function clearRoute() {
  const empty = { type: 'FeatureCollection', features: [] };
  if (map?.getSource('route-source')) map.getSource('route-source').setData(empty);
  if (map?.getSource('dest-source')) map.getSource('dest-source').setData(empty);
  state.destCoords = null;
  document.getElementById('dest-input').value = '';
  document.getElementById('dist-val').textContent = '—';
}

// ---------- Интерфейс для C# (WebView2) ----------
window.setCSharpMode = function(mode) {
  state.appMode = Number(mode) === 1 ? 1 : 2;
  document.body.classList.toggle('mode-view', state.appMode === 1);
  if (state.appMode === 1 && state.activeDeviceId) exitDeviceControl();
  setStatus(state.appMode === 1 ? 'Режим 1: только просмотр' : 'Режим 2: полное управление');
  renderDeviceList();
};

window.loadDevicesFromCSharp = function(jsonString) {
  try {
    const parsed = typeof jsonString === 'string' ? JSON.parse(jsonString) : jsonString;
    if (Array.isArray(parsed)) {
      state.devices = parsed;
      syncAllMarkers();
      renderDeviceList();
    }
  } catch (e) {
    console.error('Ошибка loadDevicesFromCSharp:', e);
  }
};

// ---------- Старт приложения ----------
function bootstrapApp() {
  // user.js мог быть подключён тегом <script> — подхватим
  if (window.USER) setCurrentUser(window.USER);
  else showUserBadge();

  loadDevicesFromWindow();
  initMap();
  startPhysics();

  setStatus('Готово. Выберите АСУ в правой панели.');
}

window.addEventListener('DOMContentLoaded', bootstrapApp);