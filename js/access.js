// =========================================================================
// ПРАВА ДОСТУПА: user.js + фильтрация АСУ
// =========================================================================
function setCurrentUser(user) {
  state.currentUser = {
    КодПользователя: user?.КодПользователя ?? null,
    Роль: user?.Роль ?? null
  };
  showUserBadge();
}

function isAdmin() { return state.currentUser.Роль === ROLE_ADMIN; }
function isTech()  { return state.currentUser.Роль === ROLE_TECH; }

function showUserBadge() {
  const el = document.getElementById('user-badge');
  if (!el) return;
  const role = isAdmin() ? 'Администратор' : isTech() ? 'Техник' : 'Неизвестно';
  el.textContent = `Пользователь: ${state.currentUser.КодПользователя ?? '—'} (${role})`;
}

function canControlDevice(device) {
  if (!device) return false;
  if (isAdmin()) return true;
  if (!isTech()) return false;

  const uid = state.currentUser.КодПользователя;
  if (device.КодПользователя === uid) return true;
  if (Array.isArray(device.assignments)) {
    return device.assignments.some(a => a.КодПользователя === uid);
  }
  return false;
}

function filterDevicesForCurrentUser(allDevices) {
  if (!Array.isArray(allDevices)) return [];
  if (isAdmin()) return allDevices;
  if (isTech()) {
    const uid = state.currentUser.КодПользователя;
    return allDevices.filter(d => {
      if (d.КодПользователя === uid) return true;
      if (Array.isArray(d.assignments)) {
        return d.assignments.some(a => a.КодПользователя === uid);
      }
      return false;
    });
  }
  return [];
}

function loadDevicesFromWindow() {
  state.devices = Array.isArray(window.ASU_DEVICES)
    ? structuredClone(window.ASU_DEVICES)
    : [];
}