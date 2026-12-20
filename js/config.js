// =========================================================================
// ГЛОБАЛЬНЫЕ КОНСТАНТЫ И СОСТОЯНИЕ
// =========================================================================
const CONFIG = {
  MAX_SPEED: 60,
  MAX_REVERSE_SPEED: 35,
  ACCELERATION: 0.5,
  BRAKE_FORCE: 1.1,
  FRICTION: 0.22,
  HANDBRAKE_DRAG: 0.86,
  STEER_SPEED: 0.2,
  STEER_RETURN: 0.2,
  TURN_FORCE: 2.0,
  ALLOW_PIVOT_TURN: false,
  OVERVIEW_ZOOM: 16.5,
  CONTROL_ZOOM: 19.5,
  MIN_ZOOM: 12.0,
  MAX_ZOOM: 20.5,
  ZOOM_STEP: 0.4,
  CAMERA_PITCH_OVERVIEW: 0,
  CAMERA_PITCH_CONTROL: 58,
  CAMERA_FOLLOW_LAG: 0.045,
  CAMERA_POS_SMOOTH: 0.18,
  START_LAT: 55.749451,
  START_LON: 37.542824
};

const ROLE_ADMIN = 2;
const ROLE_TECH  = 3;

// Состояние приложения (общий объект, чтобы модули видели изменения)
const state = {
  devices: [],
  markersMap: new Map(),
  activeDeviceId: null,
  appMode: 2,
  currentUser: { КодПользователя: null, Роль: null },
  // физика
  carLat: CONFIG.START_LAT,
  carLon: CONFIG.START_LON,
  carSpeed: 0,
  steeringAngle: 0,
  continuousCarHeading: 0,
  continuousCameraHeading: 0,
  camFocusLat: CONFIG.START_LAT,
  camFocusLon: CONFIG.START_LON,
  currentZoom: CONFIG.OVERVIEW_ZOOM,
  destCoords: null
};

const DEG2RAD = Math.PI / 180;

// Утилиты
function setStatus(text) {
  const el = document.getElementById('status-msg');
  if (el) el.textContent = text;
}

function shortestAngleDiff(fromDeg, toDeg) {
  return ((toDeg - fromDeg + 540) % 360) - 180;
}

function fastDistanceMeters(lat1, lon1, lat2, lon2) {
  const dLat = (lat2 - lat1) * DEG2RAD;
  const dLon = (lon2 - lon1) * DEG2RAD;
  const a = Math.sin(dLat * 0.5) ** 2
          + Math.cos(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) * Math.sin(dLon * 0.5) ** 2;
  return 12742000 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}