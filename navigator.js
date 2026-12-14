    // =========================================================================
    // 1. НАСТРОЙКИ ФИЗИКИ АВТОМОБИЛЯ И КАМЕРЫ (МЕНЯЙТЕ ЭТИ ЗНАЧЕНИЯ ПОД СЕБЯ)
    // =========================================================================
    const CONFIG = {
      // --- Скорость и ускорение ---
      MAX_SPEED: 60,          // Максимальная скорость вперед (км/ч)
      MAX_REVERSE_SPEED: 35,   // Максимальная скорость задним ходом (км/ч)
      ACCELERATION: 0.5,      // Сила разгона при нажатии газа (чем больше, тем быстрее разгон)
      BRAKE_FORCE: 1.1,        // Сила торможения / ускорения назад
      FRICTION: 0.22,          // Сопротивление качению (как быстро машина замедляется накатом)
      HANDBRAKE_DRAG: 0.86,    // Эффективность ручника (Пробел): ближе к 0 — резче остановка

      // --- Рулевое управление и сила поворота ---
      STEER_SPEED: 0.8,       // Скорость вращения руля (насколько быстро водитель поворачивает колёса)
      STEER_RETURN: 0.18,      // Скорость автовозврата руля в прямое положение
      TURN_FORCE: 2.0,         // СИЛА ПОВОРОТА (максимальный выворот колёс / крутизна дуги в градусах за кадр)
      ALLOW_PIVOT_TURN: false, // true = машина может крутиться на месте даже при нулевой скорости

      // --- Масштаб (зум) и поведение камеры ---
      DEFAULT_ZOOM: 20.0,      // Начальный зум (18.2 — близко к дороге)
      MIN_ZOOM: 14.5,          // Максимальное отдаление карты
      MAX_ZOOM: 20.0,          // Максимальное приближение карты
      ZOOM_STEP: 0.4,          // Шаг приближения/отдаления при прокрутке колесика или нажатии кнопок
      CAMERA_PITCH: 58,        // Наклон камеры ближе к земле (0 = вид сверху, 65 = почти у земли)
      CAMERA_FOLLOW_LAG: 0.045,// Инерция поворота камеры за машиной (меньше = машина сильнее крутится сама, камера плавно догоняет)
      CAMERA_POS_SMOOTH: 0.18, // Плавность следования позиции камеры за точкой машины

      // --- Стартовые координаты (центр Твери) ---
      START_LAT: 56.8587,
      START_LON: 35.9176
    };
    // =========================================================================

    let carLat = CONFIG.START_LAT;
    let carLon = CONFIG.START_LON;
    let carSpeed = 0;
    let steeringAngle = 0;     // Текущее положение руля от -1 (влево) до +1 (вправо)

    // Непрерывный угол машины и непрерывный угол камеры (исключают скачок на 360°)
    let continuousCarHeading = 0;
    let continuousCameraHeading = 0;

    // Плавные координаты фокуса камеры
    let camFocusLat = carLat;
    let camFocusLon = carLon;

    let currentZoom = CONFIG.DEFAULT_ZOOM;
    let destCoords = null;

    // Инициализация WebGL-карты
    const map = new maplibregl.Map({
      container: 'map',
      center: [carLon, carLat],
      zoom: currentZoom,
      pitch: CONFIG.CAMERA_PITCH,
      bearing: 0,
      interactive: false,       // Блокируем перетаскивание карты курсором
      fadeDuration: 0,          // Без анимации тайлов для высокого FPS
      maxTileCacheSize: 32,
      antialias: false,
      style: {
        version: 8,
        // Освещение для 3D-домов (создаёт объём и тени на стенах зданий)
        light: {
          anchor: 'viewport',
          color: '#ffffff',
          // intensity: 0.4
        },
        sources: {
          'yandex-tiles': {
            type: 'raster',
            tiles: ['https://core-renderer-tiles.maps.yandex.net/tiles?l=map&x={x}&y={y}&z={z}&scale=1&lang=ru_RU'],
            tileSize: 256,
            maxzoom: 19
          },
          'google-tiles': {
            type: 'raster',
            tiles: ['https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}&hl=ru'],
            tileSize: 256,
            maxzoom: 20
          },
          // Источник векторных тайлов OpenFreeMap с контурами и высотами 3D-зданий
          'openmaptiles': {
            type: 'vector',
            url: 'https://tiles.openfreemap.org/planet'
          },
          'route-source': {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] }
          },
          'dest-source': {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] }
          }
        },
        layers: [
          {
            id: 'yandex-layer',
            type: 'raster',
            source: 'yandex-tiles',
            layout: { visibility: 'visible' }
          },
          {
            id: 'google-layer',
            type: 'raster',
            source: 'google-tiles',
            layout: { visibility: 'none' }
          },

          // --- СЛОЙ 3D-ДОМОВ ---
          {
            id: '3d-buildings',
            source: 'openmaptiles',       // Ссылка на векторный источник с данными OpenStreetMap
            'source-layer': 'building',   // Слой со зданиями внутри векторного тайла
            type: 'fill-extrusion',       // КЛЮЧЕВОЕ СВОЙСТВО: превращает плоские контуры домов в объёмные 3D-объекты
            minzoom: 15,                  // Минимальный зум, с которого начинают отрисовываться 3D-дома
            filter: ['!=', ['get', 'hide_3d'], true], // Исключаем подземные и служебные объекты
            layout: {
              visibility: 'none' // <-- ДОБАВЬТЕ ЭТУ СТРОКУ, чтобы полностью отключить показ 3D-домов
            },
            paint: {
              // Цвет стен и крыш 3D-домов
              'fill-extrusion-color': '#cbd5e1',

              // КЛЮЧЕВОЕ СВОЙСТВО ВЫСОТЫ: задаёт итоговую высоту вытягивания здания в метрах
              // ['get', 'render_height'] извлекает реальную высоту дома из базы карты (в метрах)
              // ['coalesce', ..., 10] подставляет 10 метров по умолчанию, если высота/этажность не указана
              'fill-extrusion-height': [
                'interpolate', ['linear'], ['zoom'],
                15, 0,                                           // На 15 зуме высота 0 (плавное появление из земли)
                15.2, ['coalesce', ['get', 'render_height'], 10] // На 15.2+ зуме применяется реальная высота здания
              ],

              // СВОЙСТВО НИЖНЕЙ ГРАНИЦЫ: высота основания дома над землёй в метрах (для арок, мостов и навесов)
              'fill-extrusion-base': [
                'interpolate', ['linear'], ['zoom'],
                15, 0,
                15.2, ['coalesce', ['get', 'render_min_height'], 0]
              ],

              // Прозрачность 3D-зданий (от 0 — невидимые, до 1 — полностью непрозрачные)
              'fill-extrusion-opacity': 0.85
            }
          },

          {
            id: 'route-line',
            type: 'line',
            source: 'route-source',
            layout: {
              'line-join': 'round',
              'line-cap': 'round'
            },
            paint: {
              'line-color': '#2979ff',
              'line-width': 10
            }
          },
          {
            id: 'dest-point',
            type: 'circle',
            source: 'dest-source',
            paint: {
              'circle-radius': 9,
              'circle-color': '#ff3b30',
              'circle-stroke-width': 2.5,
              'circle-stroke-color': '#ffffff'
            }
          }
        ]
      }
    });

    // Создаем 3D-маркер автомобиля прямо в плоскости дороги (pitchAlignment: 'map'),
    // чтобы машина физически вращалась вокруг своей оси на асфальте, а не висела наклейкой на экране
    const carEl = document.createElement('div');
    carEl.className = 'car-map-marker';
    carEl.innerHTML = `
      <svg width="44" height="44" viewBox="0 0 36 36">
        <rect x="9" y="4" width="18" height="28" rx="4" fill="#ff3b30" stroke="#ffffff" stroke-width="2"/>
        <rect x="11" y="9" width="14" height="6" rx="1.5" fill="#1c2833"/>
        <rect x="11" y="22" width="14" height="4" rx="1" fill="#1c2833"/>
        <rect x="10" y="4" width="3" height="2" fill="#fff59d"/>
        <rect x="23" y="4" width="3" height="2" fill="#fff59d"/>
      </svg>
    `;

    const carMarker = new maplibregl.Marker({
      element: carEl,
      rotationAlignment: 'map', // Вращение привязано к компасу карты
      pitchAlignment: 'map'     // Лежит в плоскости дороги под углом камеры
    })
      .setLngLat([carLon, carLat])
      .setRotation(0)
      .addTo(map);

    // Управление приближением / отдалением
    const zoomLabelEl = document.getElementById('zoom-val');
    function changeZoom(delta) {
      currentZoom = Math.max(CONFIG.MIN_ZOOM, Math.min(CONFIG.MAX_ZOOM, currentZoom + delta));
      zoomLabelEl.textContent = `${currentZoom.toFixed(1)}x`;
      syncCamera(1);
    }

    window.addEventListener('wheel', (e) => {
      if (document.activeElement.tagName === 'INPUT') return;
      const step = e.deltaY < 0 ? CONFIG.ZOOM_STEP : -CONFIG.ZOOM_STEP;
      changeZoom(step);
    }, { passive: true });

    function switchMap(provider) {
      document.getElementById('btn-yandex').classList.remove('active');
      document.getElementById('btn-google').classList.remove('active');

      if (provider === 'yandex') {
        map.setLayoutProperty('yandex-layer', 'visibility', 'visible');
        map.setLayoutProperty('google-layer', 'visibility', 'none');
        document.getElementById('btn-yandex').classList.add('active');
        setStatus('Яндекс.Карты');
      } else {
        map.setLayoutProperty('yandex-layer', 'visibility', 'none');
        map.setLayoutProperty('google-layer', 'visibility', 'visible');
        document.getElementById('btn-google').classList.add('active');
        setStatus('Google Карты');
      }
    }

    async function buildRoute() {
      const query = document.getElementById('dest-input').value.trim();
      if (!query) {
        setStatus('Введите адрес назначения.');
        return;
      }

      setStatus('Поиск маршрута...');

      try {
        const geoRes = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`);
        const geoData = await geoRes.json();

        if (!geoData || geoData.length === 0) {
          setStatus('Адрес не найден.');
          return;
        }

        const targetLat = parseFloat(geoData[0].lat);
        const targetLon = parseFloat(geoData[0].lon);
        destCoords = [targetLon, targetLat];

        const routeRes = await fetch(`https://router.project-osrm.org/route/v1/driving/${carLon},${carLat};${targetLon},${targetLat}?overview=full&geometries=geojson`);
        const routeData = await routeRes.json();

        if (!routeData.routes || routeData.routes.length === 0) {
          setStatus('Маршрут не найден.');
          return;
        }

        map.getSource('route-source').setData({
          type: 'Feature',
          geometry: routeData.routes[0].geometry
        });

        map.getSource('dest-source').setData({
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: destCoords
          }
        });

        const distKm = (routeData.routes[0].distance / 1000).toFixed(1);
        setStatus(`Маршрут: ${geoData[0].display_name.split(',')[0]} (${distKm} км)`);
      } catch (err) {
        setStatus('Ошибка сети.');
      }
    }

    function clearRoute() {
      const empty = { type: 'FeatureCollection', features: [] };
      map.getSource('route-source').setData(empty);
      map.getSource('dest-source').setData(empty);
      destCoords = null;
      document.getElementById('dest-input').value = '';
      distEl.textContent = '—';
      setStatus('Маршрут сброшен.');
    }

    const statusEl = document.getElementById('status-msg');
    function setStatus(text) {
      statusEl.textContent = text;
    }

    document.getElementById('dest-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        buildRoute();
        e.target.blur();
      }
    });

    const keys = {};
    window.addEventListener('keydown', (e) => {
      if (document.activeElement.tagName === 'INPUT') return;
      keys[e.code] = true;

      if (e.code === 'Equal' || e.code === 'NumpadAdd') changeZoom(CONFIG.ZOOM_STEP);
      if (e.code === 'Minus' || e.code === 'NumpadSubtract') changeZoom(-CONFIG.ZOOM_STEP);
    });
    window.addEventListener('keyup', (e) => {
      keys[e.code] = false;
    });

    const speedEl = document.getElementById('speed-val');
    const headingEl = document.getElementById('heading-val');
    const distEl = document.getElementById('dist-val');
    const DEG2RAD = Math.PI / 180;

    let lastSpeedText = '';
    let lastHeadingText = '';
    let lastDistText = '';
    let lastTime = performance.now();
    let frameCounter = 0;

    // Кратчайшая разница между углами (предотвращает разворот камеры на 360°)
    function shortestAngleDiff(fromDeg, toDeg) {
      return ((toDeg - fromDeg + 540) % 360) - 180;
    }

    function fastDistanceMeters(lat1, lon1, lat2, lon2) {
      const dLat = (lat2 - lat1) * DEG2RAD;
      const dLon = (lon2 - lon1) * DEG2RAD;
      const a = Math.sin(dLat * 0.5) * Math.sin(dLat * 0.5) +
                Math.cos(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) *
                Math.sin(dLon * 0.5) * Math.sin(dLon * 0.5);
      return 12742000 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    // Обновление позиции машины и плавное следование камеры
    function syncCamera(dt) {
      const cosLat = Math.cos(carLat * DEG2RAD);
      const zoomScale = Math.pow(2, 17 - currentZoom);

      // Камера смещается чуть вперед по курсу камеры, чтобы машина оставалась в нижней части экрана
      const lookAheadMeters = (26 + Math.abs(carSpeed) * 0.25) * zoomScale;
      const camRad = continuousCameraHeading * DEG2RAD;

      const targetCamLat = carLat + (lookAheadMeters * Math.cos(camRad)) / 111320;
      const targetCamLon = carLon + (lookAheadMeters * Math.sin(camRad)) / (111320 * cosLat);

      const posLerp = Math.min(CONFIG.CAMERA_POS_SMOOTH * dt, 1);
      camFocusLat += (targetCamLat - camFocusLat) * posLerp;
      camFocusLon += (targetCamLon - camFocusLon) * posLerp;

      // Обновляем координаты и собственный угол поворота машины на месте
      carMarker.setLngLat([carLon, carLat]);
      carMarker.setRotation(continuousCarHeading);

      // Обновляем камеру (она догоняет поворот машины с заданной плавностью)
      map.jumpTo({
        center: [camFocusLon, camFocusLat],
        zoom: currentZoom,
        bearing: continuousCameraHeading,
        pitch: CONFIG.CAMERA_PITCH + Math.min(Math.abs(carSpeed) * 0.04, 6)
      });
    }

    function updatePhysics(now) {
      const dt = Math.min((now - lastTime) / 16.6667, 2.5);
      lastTime = now;

      // 1. Разгон и торможение
      if (keys['KeyW'] || keys['ArrowUp']) {
        carSpeed = Math.min(carSpeed + CONFIG.ACCELERATION * dt, CONFIG.MAX_SPEED);
      } else if (keys['KeyS'] || keys['ArrowDown']) {
        carSpeed = Math.max(carSpeed - CONFIG.BRAKE_FORCE * dt, -CONFIG.MAX_REVERSE_SPEED);
      } else {
        const decel = CONFIG.FRICTION * dt;
        if (Math.abs(carSpeed) < decel) carSpeed = 0;
        else carSpeed -= Math.sign(carSpeed) * decel;
      }

      // Ручник (Пробел)
      if (keys['Space']) {
        carSpeed *= Math.pow(CONFIG.HANDBRAKE_DRAG, dt);
        if (Math.abs(carSpeed) < 0.5) carSpeed = 0;
      }

      // 2. Рулевое управление: плавный поворот руля и применение силы поворота (TURN_FORCE)
      let isTurning = false;
      if (keys['KeyA'] || keys['ArrowLeft']) {
        steeringAngle = Math.max(steeringAngle - CONFIG.STEER_SPEED * dt, -1);
      } else if (keys['KeyD'] || keys['ArrowRight']) {
        steeringAngle = Math.min(steeringAngle + CONFIG.STEER_SPEED * dt, 1);
      } else {
        // Автовозврат руля в прямое положение
        if (Math.abs(steeringAngle) < CONFIG.STEER_RETURN * dt) steeringAngle = 0;
        else steeringAngle -= Math.sign(steeringAngle) * CONFIG.STEER_RETURN * dt;
      }

      const canTurn = CONFIG.ALLOW_PIVOT_TURN || Math.abs(carSpeed) > 1;
      if (canTurn && Math.abs(steeringAngle) > 0.001) {
        const dir = carSpeed < -0.5 ? -1 : 1;
        // На малой скорости машина поворачивает мягче, на скорости >= 15 км/ч действует полная сила TURN_FORCE
        const speedFactor = CONFIG.ALLOW_PIVOT_TURN ? 1 : Math.min(Math.abs(carSpeed) / 15, 1);
        continuousCarHeading += steeringAngle * CONFIG.TURN_FORCE * speedFactor * dir * dt;
        isTurning = true;
      }

      // Нормализуем курс для отображения на приборах (0..359°)
      const displayHeading = ((continuousCarHeading % 360) + 360) % 360;

      // 3. Плавное дотягивание угла камеры за машиной без скачка через 360°
      const angleDiff = shortestAngleDiff(continuousCameraHeading, displayHeading);
      continuousCameraHeading += angleDiff * Math.min(CONFIG.CAMERA_FOLLOW_LAG * dt, 1);

      // 4. Перемещение координат машины строго по направлению её носа (displayHeading)
      if (Math.abs(carSpeed) > 0.01) {
        const rad = displayHeading * DEG2RAD;
        const metersPerFrame = (carSpeed * 1000 / 3600) * (dt / 60);
        const cosLat = Math.cos(carLat * DEG2RAD);

        carLat += (metersPerFrame * Math.cos(rad)) / 111320;
        carLon += (metersPerFrame * Math.sin(rad)) / (111320 * cosLat);
      }

      // Синхронизируем сцену при движении, повороте или доводке камеры
      if (isTurning || Math.abs(carSpeed) > 0.01 || Math.abs(angleDiff) > 0.05) {
        syncCamera(dt);
      }

      // 5. Обновление приборов
      const speedText = String(Math.round(Math.abs(carSpeed)));
      if (speedText !== lastSpeedText) {
        speedEl.textContent = speedText;
        lastSpeedText = speedText;
      }

      const headingText = `${Math.round(displayHeading)}°`;
      if (headingText !== lastHeadingText) {
        headingEl.textContent = headingText;
        lastHeadingText = headingText;
      }

      frameCounter++;
      if (destCoords && frameCounter % 10 === 0) {
        const distMeters = fastDistanceMeters(carLat, carLon, destCoords[1], destCoords[0]);
        const distText = distMeters > 1000
          ? `${(distMeters / 1000).toFixed(1)} км`
          : `${Math.round(distMeters)} м`;
        if (distText !== lastDistText) {
          distEl.textContent = distText;
          lastDistText = distText;
        }
      }

      requestAnimationFrame(updatePhysics);
    }

    syncCamera(1);
    requestAnimationFrame(updatePhysics);