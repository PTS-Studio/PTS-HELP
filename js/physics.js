// =========================================================================
// ФИЗИКА МАШИНЫ, КАМЕРА, ПРИБОРЫ
// =========================================================================
let lastTime = performance.now();
let frameCounter = 0;
const keys = {};

function initKeyboard() {
  window.addEventListener('keydown', (e) => {
    if (document.activeElement.tagName === 'INPUT') return;
    if (state.activeDeviceId && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    keys[e.code] = true;
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
}

function syncCamera(dt) {
  if (!state.activeDeviceId || !map) return;
  const cosLat = Math.cos(state.carLat * DEG2RAD);
  const zoomScale = Math.pow(2, 17 - state.currentZoom);
  const lookAheadMeters = (22 + Math.abs(state.carSpeed) * 0.25) * zoomScale;
  const camRad = state.continuousCameraHeading * DEG2RAD;

  const targetLat = state.carLat + (lookAheadMeters * Math.cos(camRad)) / 111320;
  const targetLon = state.carLon + (lookAheadMeters * Math.sin(camRad)) / (111320 * cosLat);

  const lerp = Math.min(CONFIG.CAMERA_POS_SMOOTH * dt, 1);
  state.camFocusLat += (targetLat - state.camFocusLat) * lerp;
  state.camFocusLon += (targetLon - state.camFocusLon) * lerp;

  const marker = state.markersMap.get(state.activeDeviceId);
  if (marker) marker.setLngLat([state.carLon, state.carLat]);

  map.jumpTo({
    center: [state.camFocusLon, state.camFocusLat],
    zoom: state.currentZoom,
    bearing: state.continuousCameraHeading,
    pitch: CONFIG.CAMERA_PITCH_CONTROL + Math.min(Math.abs(state.carSpeed) * 0.04, 6)
  });
}

function updatePhysics(now) {
  const dt = Math.min((now - lastTime) / 16.6667, 2.5);
  lastTime = now;

  if (state.activeDeviceId && state.appMode === 2) {
    // Проверка прав (если админ снял назначение — выходим из управления)
    const dev = state.devices.find(d => d.id === state.activeDeviceId);
    if (!canControlDevice(dev)) { exitDeviceControl(); requestAnimationFrame(updatePhysics); return; }

    // Газ / тормоз
    if (keys['KeyW'] || keys['ArrowUp']) state.carSpeed = Math.min(state.carSpeed + CONFIG.ACCELERATION * dt, CONFIG.MAX_SPEED);
    else if (keys['KeyS'] || keys['ArrowDown']) state.carSpeed = Math.max(state.carSpeed - CONFIG.BRAKE_FORCE * dt, -CONFIG.MAX_REVERSE_SPEED);
    else {
      const decel = CONFIG.FRICTION * dt;
      state.carSpeed = Math.abs(state.carSpeed) < decel ? 0 : state.carSpeed - Math.sign(state.carSpeed) * decel;
    }
    if (keys['Space']) {
      state.carSpeed *= Math.pow(CONFIG.HANDBRAKE_DRAG, dt);
      if (Math.abs(state.carSpeed) < 0.5) state.carSpeed = 0;
    }

    // Руль
    if (keys['KeyA'] || keys['ArrowLeft']) state.steeringAngle = Math.max(state.steeringAngle - CONFIG.STEER_SPEED * dt, -1);
    else if (keys['KeyD'] || keys['ArrowRight']) state.steeringAngle = Math.min(state.steeringAngle + CONFIG.STEER_SPEED * dt, 1);
    else state.steeringAngle = Math.abs(state.steeringAngle) < CONFIG.STEER_RETURN * dt
      ? 0 : state.steeringAngle - Math.sign(state.steeringAngle) * CONFIG.STEER_RETURN * dt;

    // Поворот
    if ((CONFIG.ALLOW_PIVOT_TURN || Math.abs(state.carSpeed) > 1) && Math.abs(state.steeringAngle) > 0.001) {
      const dir = state.carSpeed < -0.5 ? -1 : 1;
      const speedFactor = CONFIG.ALLOW_PIVOT_TURN ? 1 : Math.min(Math.abs(state.carSpeed) / 15, 1);
      state.continuousCarHeading += state.steeringAngle * CONFIG.TURN_FORCE * speedFactor * dir * dt;
    }

    const displayHeading = ((state.continuousCarHeading % 360) + 360) % 360;
    const angleDiff = shortestAngleDiff(state.continuousCameraHeading, displayHeading);
    state.continuousCameraHeading += angleDiff * Math.min(CONFIG.CAMERA_FOLLOW_LAG * dt, 1);

    // Движение
    if (Math.abs(state.carSpeed) > 0.01) {
      const rad = displayHeading * DEG2RAD;
      const mPerFrame = (state.carSpeed * 1000 / 3600) * (dt / 60);
      state.carLat += (mPerFrame * Math.cos(rad)) / 111320;
      state.carLon += (mPerFrame * Math.sin(rad)) / (111320 * Math.cos(state.carLat * DEG2RAD));
    }

    syncCamera(dt);

    document.getElementById('speed-val').textContent = String(Math.round(Math.abs(state.carSpeed)));
    document.getElementById('heading-val').textContent = `${Math.round(displayHeading)}°`;

    frameCounter++;
    if (frameCounter % 15 === 0) {
        const dev = state.devices.find(d => d.id === state.activeDeviceId);
        if (dev) {
            dev.lat = Number(state.carLat.toFixed(6));
            dev.lon = Number(state.carLon.toFixed(6));
            dev.heading = Math.round(((state.continuousCarHeading % 360) + 360) % 360);

            const coordEl = document.getElementById(`coords-${dev.id}`);
            if (coordEl) coordEl.textContent = `${dev.lat.toFixed(6)}, ${dev.lon.toFixed(6)}`;

            // ЗАПИСЬ В devices.js (если файл привязан)
            if (typeof writeDevicesFile === 'function') writeDevicesFile();
        }

        if (state.destCoords) {
            const d = fastDistanceMeters(state.carLat, state.carLon, state.destCoords[1], state.destCoords[0]);
            document.getElementById('dist-val').textContent =
            d > 1000 ? `${(d / 1000).toFixed(1)} км` : `${Math.round(d)} м`;
        }
    }
  }

  requestAnimationFrame(updatePhysics);
}

function startPhysics() {
  initKeyboard();
  requestAnimationFrame(updatePhysics);
}