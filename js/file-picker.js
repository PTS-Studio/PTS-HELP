// =========================================================================
// ВЫБОР user.js И devices.js ИЗ ПРОВОДНИКА (File System Access API)
// =========================================================================

let userFileHandle = null;
let devicesFileHandle = null;

function updateFileStatus() {
  const el = document.getElementById('file-status');
  if (!el) return;
  const parts = [];
  if (userFileHandle) parts.push('user.js ✔');
  if (devicesFileHandle) parts.push('devices.js ✔');
  el.textContent = parts.length ? parts.join(' | ') : 'Файлы не выбраны';
  el.classList.toggle('ok', parts.length > 0);
}

// ---------- user.js ----------
async function pickUserFile() {
  if (!('showOpenFilePicker' in window)) {
    alert('Браузер не поддерживает выбор файла. Откройте в Chrome/Edge или WebView2.');
    return;
  }
  try {
    const [handle] = await window.showOpenFilePicker({
      types: [{ description: 'Файл пользователя (user.js)', accept: { 'application/javascript': ['.js'] } }],
      multiple: false
    });
    userFileHandle = handle;
    const file = await handle.getFile();
    const text = await file.text();

    const userMatch = text.match(/window\.USER\s*=\s*(\{[\s\S]*?\});/);
    if (userMatch) {
      const user = JSON.parse(userMatch[1]);
      setCurrentUser(user);
      setStatus(`user.js загружен: пользователь ${user.КодПользователя}, роль ${user.Роль}`);
    } else {
      const idMatch = text.match(/window\.USER_ID\s*=\s*(\d+)/);
      if (idMatch) {
        setCurrentUser({ КодПользователя: Number(idMatch[1]), Роль: null });
        setStatus(`user.js загружен: пользователь ${idMatch[1]} (роль не указана)`);
      } else {
        setStatus('В файле не найден window.USER или window.USER_ID');
        return;
      }
    }
    updateFileStatus();
    if (typeof syncAllMarkers === 'function') syncAllMarkers();
    if (typeof renderDeviceList === 'function') renderDeviceList();
  } catch (e) {
    if (e.name !== 'AbortError') {
      console.error(e);
      setStatus('Ошибка чтения user.js: ' + e.message);
    }
  }
}

// ---------- devices.js ----------
async function pickDevicesFile() {
  if (!('showOpenFilePicker' in window)) {
    alert('Браузер не поддерживает выбор файла. Откройте в Chrome/Edge или WebView2.');
    return;
  }
  try {
    const [handle] = await window.showOpenFilePicker({
      types: [{ description: 'Файл базы АСУ (devices.js)', accept: { 'application/javascript': ['.js'] } }],
      multiple: false
    });
    devicesFileHandle = handle;
    const file = await handle.getFile();
    const text = await file.text();

    // Парсим window.ASU_DEVICES = [...]
    const match = text.match(/window\.ASU_DEVICES\s*=\s*(\[[\s\S]*?\]);/);
    if (!match) {
      setStatus('В файле не найден window.ASU_DEVICES');
      return;
    }
    const parsed = JSON.parse(match[1]);
    if (!Array.isArray(parsed)) {
      setStatus('window.ASU_DEVICES не является массивом');
      return;
    }

    state.devices = parsed;
    updateFileStatus();
    if (typeof syncAllMarkers === 'function') syncAllMarkers();
    if (typeof renderDeviceList === 'function') renderDeviceList();
    setStatus(`devices.js загружен: ${parsed.length} устройств. Изменения будут записываться в этот файл.`);
  } catch (e) {
    if (e.name !== 'AbortError') {
      console.error(e);
      setStatus('Ошибка чтения devices.js: ' + e.message);
    }
  }
}

// ---------- запись devices.js ----------
let _writeInFlight = false;

async function writeDevicesFile() {
  if (!devicesFileHandle) return;     // файл не привязан — молча выходим
  if (_writeInFlight) return;         // не пишем одновременно
  _writeInFlight = true;
  try {
    const content =
      "// База данных устройств АСУ (автоматически обновляется программой)\n" +
      "window.ASU_DEVICES = " + JSON.stringify(state.devices, null, 2) + ";\n";

    const writable = await devicesFileHandle.createWritable();
    await writable.write(content);
    await writable.close();
  } catch (e) {
    console.error('Ошибка записи devices.js:', e);
    // Если файл «пропал» (удалён/перемещён) — сбрасываем привязку
    if (e.name === 'NotFoundError' || e.name === 'NotAllowedError') {
      devicesFileHandle = null;
      updateFileStatus();
      setStatus('Не удалось записать devices.js — выберите файл заново');
    }
  } finally {
    _writeInFlight = false;
  }
}