import {
  SMA_SERVICE_UUID,
  SMA_TX_CHAR_UUID,
  SMA_RX_CHAR_UUID,
  SMA_CTL_REPLY,
  SMA_FLAG,
  SMA_KEY,
  SmaFrameAssembler,
  buildSmaFrame,
  buildPowerReadFrame,
  buildTimeReadFrame,
  buildIdentityCreateFrame,
  buildSessionFrame,
  buildTimeZoneFrame,
  buildTimeUpdateFrame,
  bytesToHex,
  decodeBleDeviceInfo,
  decodeSmaBleTime,
  generateRandomInt32,
  parseIdentityInput,
  verifySmaFrame,
} from './sma_protocol.js';

const STORAGE_KEY_SMA_IDENTITY = 'nova_connect_sma_identity_v1';

const CURRENT_TIME_SERVICE_UUID = '00001805-0000-1000-8000-00805f9b34fb';
const CURRENT_TIME_CHAR_UUID = '00002a2b-0000-1000-8000-00805f9b34fb';
const LOCAL_TIME_INFO_CHAR_UUID = '00002a0f-0000-1000-8000-00805f9b34fb';
const BATTERY_SERVICE_UUID = '0000180f-0000-1000-8000-00805f9b34fb';
const BATTERY_LEVEL_CHAR_UUID = '00002a19-0000-1000-8000-00805f9b34fb';
const SMA_READ_TIMEOUT_MS = 6000;
const IST_OFFSET_MINUTES = 330; // UTC+05:30 => +22 (0x16) in 15-minute SMA BleTimeZone units

const MONITOR_TARGETS = [
  {
    serviceUuid: '0000ae00-0000-1000-8000-00805f9b34fb',
    charUuid: '0000ae02-0000-1000-8000-00805f9b34fb',
    label: 'ae02',
  },
  {
    serviceUuid: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
    charUuid: '6e400003-b5a3-f393-e0a9-e50e24dcca9e',
    label: '6e400003',
  },
];
const MAX_MONITOR_ENTRIES = 300;

const OPTIONAL_SERVICES = [
  'generic_access',
  'generic_attribute',
  'device_information',
  'battery_service',
  'current_time',
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
  '0000ae00-0000-1000-8000-00805f9b34fb',
];

const STANDARD_LABELS = new Map([
  [CURRENT_TIME_SERVICE_UUID, 'Current Time Service (0x1805)'],
  [CURRENT_TIME_CHAR_UUID, 'Current Time (0x2A2B)'],
  [LOCAL_TIME_INFO_CHAR_UUID, 'Local Time Information (0x2A0F)'],
  ['00001800-0000-1000-8000-00805f9b34fb', 'Generic Access (0x1800)'],
  ['00002a00-0000-1000-8000-00805f9b34fb', 'Device Name (0x2A00)'],
  ['6e400001-b5a3-f393-e0a9-e50e24dcca9e', 'Nordic UART Service'],
  ['0000ae00-0000-1000-8000-00805f9b34fb', 'Custom Vendor Service (0xAE00)'],
]);

const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
const deviceNameEl = document.getElementById('device-name');
const connectBtn = document.getElementById('connect-btn');
const discoverBtn = document.getElementById('discover-btn');
const disconnectBtn = document.getElementById('disconnect-btn');
const timeSyncSection = document.getElementById('time-sync-section');
const timeSyncBadge = document.getElementById('time-sync-badge');
const timeSyncStatus = document.getElementById('time-sync-status');
const timeSyncControls = document.getElementById('time-sync-controls');
const pcTimePreview = document.getElementById('pc-time-preview');
const syncTimeBtn = document.getElementById('sync-time-btn');
const watchTimeReadback = document.getElementById('watch-time-readback');
const watchTimeValue = document.getElementById('watch-time-value');
const monitorSection = document.getElementById('monitor-section');
const monitorBadge = document.getElementById('monitor-badge');
const monitorStatus = document.getElementById('monitor-status');
const monitorStartBtn = document.getElementById('monitor-start-btn');
const monitorStopBtn = document.getElementById('monitor-stop-btn');
const monitorCountEl = document.getElementById('monitor-count');
const monitorClearBtn = document.getElementById('monitor-clear-btn');
const monitorLog = document.getElementById('monitor-log');
const discoverySection = document.getElementById('discovery-section');
const discoveryState = document.getElementById('discovery-state');
const discoverySummary = document.getElementById('discovery-summary');
const servicesList = document.getElementById('services-list');
const errorBox = document.getElementById('error-box');
const errorText = document.getElementById('error-text');
const errorDismissBtn = document.getElementById('error-dismiss-btn');

// New companion UI mirrors & tabs
const headerStatusDot = document.getElementById('header-status-dot');
const headerStatusText = document.getElementById('header-status-text');
const mobileStatusDot = document.getElementById('mobile-status-dot');
const mobileStatusText = document.getElementById('mobile-status-text');
const watchRing = document.getElementById('watch-ring');
const watchFaceTime = document.getElementById('watch-face-time');
const watchFaceState = document.getElementById('watch-face-state');
const homeStatusDot = document.getElementById('home-status-dot');
const homeStatusText = document.getElementById('home-status-text');
const homeDeviceName = document.getElementById('home-device-name');
const homeDeviceHint = document.getElementById('home-device-hint');
const homeConnectBtn = document.getElementById('home-connect-btn');
const homeDisconnectBtn = document.getElementById('home-disconnect-btn');
const liveClockTime = document.getElementById('live-clock-time');
const liveClockDate = document.getElementById('live-clock-date');
const liveClockTz = document.getElementById('live-clock-tz');
const batteryValueEl = document.getElementById('battery-value');
const batteryNoteEl = document.getElementById('battery-note');
const batteryBarFill = document.getElementById('battery-bar-fill');
const readBatteryBtn = document.getElementById('read-battery-btn');
const diagSecure = document.getElementById('diag-secure');
const diagBle = document.getElementById('diag-ble');
const diagServices = document.getElementById('diag-services');
const diagMonitor = document.getElementById('diag-monitor');
const smaTimeBadge = document.getElementById('sma-time-badge');
const smaTimeStatus = document.getElementById('sma-time-status');
const smaWatchTime = document.getElementById('sma-watch-time');
const smaPcTime = document.getElementById('sma-pc-time');
const smaReadTimeBtn = document.getElementById('sma-read-time-btn');
const smaClearLogBtn = document.getElementById('sma-clear-log-btn');
const smaCopyLogBtn = document.getElementById('sma-copy-log-btn');
const smaFrameLog = document.getElementById('sma-frame-log');
const smaSyncBadge = document.getElementById('sma-sync-badge');
const smaSyncStatus = document.getElementById('sma-sync-status');
const smaIdentityInput = document.getElementById('sma-identity-input');
const smaSyncBtn = document.getElementById('sma-sync-btn');
const smaBindSyncBtn = document.getElementById('sma-bind-sync-btn');
const stagePills = document.querySelectorAll('.stage-pill');
const navButtons = document.querySelectorAll('[data-tab]');
const tabPanels = document.querySelectorAll('[data-panel]');
const jumpButtons = document.querySelectorAll('[data-jump]');

let isReadingSmaTime = false;
let isSyncingSmaTime = false;

/** @type {BluetoothDevice | null} */
let activeDevice = null;
/** @type {BluetoothRemoteGATTServer | null} */
let activeServer = null;
/** @type {BluetoothRemoteGATTCharacteristic | null} */
let currentTimeChar = null;
/** @type {BluetoothRemoteGATTCharacteristic | null} */
let localTimeInfoChar = null;
/** @type {Array<{ characteristic: BluetoothRemoteGATTCharacteristic, handler: (event: Event) => void, label: string }>} */
let activeSubscriptions = [];
let monitorNotificationCount = 0;
let isListening = false;
let isMonitorBusy = false;
let pcClockTimer = null;
let isBusy = false;
let isDiscovering = false;
let isSyncing = false;

function switchTab(tabName) {
  for (const btn of navButtons) {
    const isActive = btn.dataset.tab === tabName;
    btn.classList.toggle('active', isActive);
    if (isActive) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  }
  for (const panel of tabPanels) {
    panel.hidden = panel.dataset.panel !== tabName;
    if (!panel.hidden) {
      panel.classList.add('active');
    } else {
      panel.classList.remove('active');
    }
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function updateLiveClock() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const hhmm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  liveClockTime.textContent = `${hhmm}:${pad(now.getSeconds())}`;
  watchFaceTime.textContent = hhmm;
  if (smaPcTime) {
    smaPcTime.textContent = formatLocalDateTime(now);
  }
  liveClockDate.textContent = now.toLocaleDateString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function initClockAndDiagnostics() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) liveClockTz.textContent = tz.split('/').pop().replace(/_/g, ' ').toUpperCase();
  } catch {
    liveClockTz.textContent = 'LOCAL';
  }
  updateLiveClock();
  window.setInterval(updateLiveClock, 1000);

  diagSecure.textContent = window.isSecureContext ? 'HTTPS / Local' : 'Insecure';
  diagBle.textContent = navigator.bluetooth && typeof navigator.bluetooth.requestDevice === 'function'
    ? 'Supported'
    : 'Unavailable';
}

function resetBatteryDisplay() {
  batteryValueEl.textContent = 'Not read yet';
  batteryValueEl.classList.add('stat-muted');
  batteryNoteEl.textContent = 'Connect and tap Read Battery (or run Sync Watch Time).';
  if (batteryBarFill) {
    batteryBarFill.style.width = '0%';
    delete batteryBarFill.dataset.level;
  }
}

function showBatteryPercentage(percent, sourceNote) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  batteryValueEl.textContent = `${clamped}%`;
  batteryValueEl.classList.remove('stat-muted');
  batteryNoteEl.textContent = sourceNote;
  if (batteryBarFill) {
    batteryBarFill.style.width = `${clamped}%`;
    batteryBarFill.dataset.level = clamped <= 20 ? 'low' : clamped <= 50 ? 'mid' : 'high';
  }
}

function setStatus(state, label) {
  statusDot.dataset.state = state;
  statusText.textContent = label;
  headerStatusDot.dataset.state = state;
  headerStatusText.textContent = label;
  mobileStatusDot.dataset.state = state;
  mobileStatusText.textContent = state === 'connected' ? 'LIVE' : state === 'connecting' ? 'PAIRING' : 'OFFLINE';
  homeStatusDot.dataset.state = state;
  homeStatusText.textContent = label;
  watchRing.dataset.state = state;
  watchFaceState.textContent = state === 'connected' ? 'CONNECTED' : state === 'connecting' ? 'WAIT...' : 'OFFLINE';
  homeDeviceHint.textContent = state === 'connected'
    ? 'GATT link active. Open Device to inspect services or monitor packets.'
    : 'Connect over Web Bluetooth to inspect live device state.';
}

function showError(message) {
  errorText.textContent = message;
  errorBox.hidden = false;
}

function clearError() {
  errorText.textContent = '';
  errorBox.hidden = true;
}

function updateButtons() {
  const isConnected = Boolean(activeServer && activeServer.connected);
  const locked = isBusy || isDiscovering || isSyncing || isMonitorBusy || isReadingSmaTime || isSyncingSmaTime;
  const canSyncTime = Boolean(
    isConnected &&
    currentTimeChar &&
    currentTimeChar.properties &&
    (currentTimeChar.properties.write || currentTimeChar.properties.writeWithoutResponse)
  );
  connectBtn.disabled = locked || isConnected;
  discoverBtn.disabled = locked || !isConnected;
  disconnectBtn.disabled = isBusy || isDiscovering || isSyncing || !isConnected;
  homeConnectBtn.disabled = locked || isConnected;
  homeDisconnectBtn.disabled = isBusy || isDiscovering || isSyncing || !isConnected;
  syncTimeBtn.disabled = locked || !canSyncTime;
  smaReadTimeBtn.disabled = locked || !isConnected;
  smaSyncBtn.disabled = locked || !isConnected;
  smaBindSyncBtn.disabled = locked || !isConnected;
  if (readBatteryBtn) readBatteryBtn.disabled = locked || !isConnected;
  monitorStartBtn.disabled = locked || !isConnected || isListening;
  monitorStopBtn.disabled = isMonitorBusy || !isListening;
}

function setStage(stageName, state, labelText) {
  for (const pill of stagePills) {
    if (pill.dataset.stage === stageName) {
      if (state) pill.dataset.state = state;
      else delete pill.dataset.state;
      if (labelText) pill.textContent = labelText;
    }
  }
}

function resetStages(isConnected = false) {
  for (const pill of stagePills) {
    delete pill.dataset.state;
  }
  setStage('connected', isConnected ? 'done' : '', 'CONNECTED');
  setStage('authenticating', '', 'AUTHENTICATING');
  setStage('session', '', 'SESSION ESTABLISHED');
  setStage('timezone', '', 'TIMEZONE SENT');
  setStage('time', '', 'TIME SENT');
  setStage('result', '', 'SYNC RESULT');
}

function setSmaSyncState(state, badgeText, statusMessage) {
  smaSyncBadge.dataset.state = state;
  smaSyncBadge.textContent = badgeText;
  smaSyncStatus.textContent = statusMessage;
}

function resetSmaSyncCard(isConnected = false) {
  isSyncingSmaTime = false;
  resetStages(isConnected);
  setSmaSyncState(
    'idle',
    'IDLE',
    'Requires your watch\'s existing paired Identity (mId) from beatXP FIT. Sends SESSION (0x0302) -> TIME_ZONE (0x0202, +22) -> TIME (0x0201). Never sends random IDENTITY/BIND.'
  );
}

async function writeSmaFrame(txChar, frame) {
  if (txChar.properties && txChar.properties.writeWithoutResponse && typeof txChar.writeValueWithoutResponse === 'function') {
    await txChar.writeValueWithoutResponse(frame);
  } else if (typeof txChar.writeValueWithResponse === 'function') {
    await txChar.writeValueWithResponse(frame);
  } else if (typeof txChar.writeValue === 'function') {
    await txChar.writeValue(frame);
  } else {
    throw new Error('TX characteristic 6e400002 does not expose a compatible write method.');
  }
}

async function smaTransact(txChar, rxChar, frame, expectedKey, label, timeoutMs = SMA_READ_TIMEOUT_MS) {
  const assembler = new SmaFrameAssembler();
  let rxHandler = null;
  let timerId = null;

  try {
    const replyPromise = new Promise((resolve, reject) => {
      rxHandler = (event) => {
        const ch = event.target;
        if (!ch || !ch.value) return;
        const chunk = new Uint8Array(ch.value.buffer, ch.value.byteOffset, ch.value.byteLength);
        appendSmaFrameLog('RX', chunk, `chunk (${chunk.length}B)`);

        const complete = assembler.push(chunk);
        if (!complete) return;

        const parsed = verifySmaFrame(complete);
        if (!parsed.valid) {
          appendSmaFrameLog('RX', complete, `INVALID: ${parsed.reason}`);
          return;
        }
        if (parsed.cmd === expectedKey.cmd && parsed.key === expectedKey.key) {
          resolve(parsed);
        } else {
          appendSmaFrameLog(
            'RX',
            complete,
            `other (cmd=0x${parsed.cmd.toString(16).padStart(2, '0')} key=0x${parsed.key.toString(16).padStart(2, '0')} flag=0x${parsed.flag.toString(16).padStart(2, '0')})`
          );
        }
      };

      rxChar.addEventListener('characteristicvaluechanged', rxHandler);
      timerId = window.setTimeout(() => {
        reject(new Error(`No ${label} response received within ${timeoutMs / 1000}s.`));
      }, timeoutMs);
    });

    appendSmaFrameLog('TX', frame, label);
    await writeSmaFrame(txChar, frame);
    return await replyPromise;
  } finally {
    if (timerId !== null) window.clearTimeout(timerId);
    if (rxHandler) {
      rxChar.removeEventListener('characteristicvaluechanged', rxHandler);
    }
  }
}

function savePersistedIdentity(mIdHex, mIdDec) {
  try {
    window.localStorage.setItem(STORAGE_KEY_SMA_IDENTITY, JSON.stringify({ mIdHex, mIdDec }));
  } catch {
    // Ignore storage errors
  }
  smaIdentityInput.value = mIdHex;
}

function loadPersistedIdentity() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_SMA_IDENTITY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.mIdHex === 'string') {
      smaIdentityInput.value = parsed.mIdHex;
    }
  } catch {
    // Ignore storage errors
  }
}

async function runSessionAndTimeSync(txChar, rxChar, identityInt32, idSourceLabel) {
  // 1. SESSION (0x0302, CREATE 0x20, 4-byte BIG_ENDIAN int32)
  setStage('authenticating', 'active', 'AUTHENTICATING');
  setSmaSyncState('loading', 'AUTH', `Sending SESSION (0x0302, CREATE 0x20) using ${idSourceLabel}...`);
  const sessionFrame = buildSessionFrame(identityInt32);
  const sessionReply = await smaTransact(txChar, rxChar, sessionFrame, SMA_KEY.SESSION, 'SESSION CREATE (03 02 20)');

  if (sessionReply.isNack) {
    setStage('authenticating', 'failed', 'AUTHENTICATING');
    setStage('result', 'failed', 'SYNC FAILED');
    throw new Error('Watch rejected SESSION (0x0302) with NACK. Identity mId does not match the watch\'s paired identity.');
  }

  setStage('authenticating', 'done', 'AUTHENTICATING');
  setStage('session', 'done', 'SESSION ESTABLISHED');

  // 2. TIME_ZONE (0x0202, UPDATE 0x00, IST +330 min => +22 / 0x16)
  setStage('timezone', 'active', 'TIMEZONE SENT');
  setSmaSyncState('loading', 'TIMEZONE', 'Session established. Sending IST TIME_ZONE (0x0202, +22 / 0x16)...');
  const tzFrame = buildTimeZoneFrame(IST_OFFSET_MINUTES);
  const tzReply = await smaTransact(txChar, rxChar, tzFrame, SMA_KEY.TIME_ZONE, 'TIME_ZONE UPDATE IST (02 02 00 16)');

  if (tzReply.isNack) {
    setStage('timezone', 'failed', 'TIMEZONE SENT');
    setStage('result', 'failed', 'SYNC FAILED');
    throw new Error('Watch replied NACK to TIME_ZONE UPDATE (0x0202).');
  }
  setStage('timezone', 'done', 'TIMEZONE SENT');

  // 3. TIME (0x0201, UPDATE 0x00, 6-byte BleTime)
  const now = new Date();
  const formattedNow = formatLocalDateTime(now);
  setStage('time', 'active', 'TIME SENT');
  setSmaSyncState('loading', 'TIME', `Sending TIME UPDATE (0x0201): ${formattedNow}...`);
  const timeFrame = buildTimeUpdateFrame(now);
  const timeReply = await smaTransact(txChar, rxChar, timeFrame, SMA_KEY.TIME, `TIME UPDATE (${formattedNow})`);

  if (timeReply.isNack) {
    setStage('time', 'failed', 'TIME SENT');
    setStage('result', 'failed', 'SYNC FAILED');
    throw new Error('Watch replied NACK to TIME UPDATE (0x0201).');
  }

  setStage('time', 'done', 'TIME SENT');
  setStage('result', 'done', 'SYNC SUCCESS');
  setSmaSyncState(
    'success',
    'SYNCED',
    `SESSION, IST TIME_ZONE (+22), and TIME (${formattedNow}) were all ACKed by the watch with valid CRC-16/IBM.`
  );

  // Also read real watch battery via POWER (0x0203, READ 0x10) on the authenticated session
  try {
    const powerReply = await smaTransact(txChar, rxChar, buildPowerReadFrame(), SMA_KEY.POWER, 'POWER READ (02 03 10)');
    if (!powerReply.isNack && powerReply.payload.length >= 1) {
      const pct = powerReply.payload[0];
      if (pct >= 0 && pct <= 100) {
        showBatteryPercentage(pct, `Live reading from SMA v3 POWER (0x0203) · raw: ${bytesToHex(powerReply.payload)}`);
      }
    }
  } catch {
    // Non-fatal: time sync already succeeded
  }
}

async function readBatterySma() {
  clearError();

  if (!activeServer || !activeServer.connected) {
    showError('Connect to the watch before reading battery percentage.');
    return;
  }

  const parsedId = parseIdentityInput(smaIdentityInput.value);
  if (!parsedId.ok) {
    const msg = 'No Identity mId saved on this browser/origin. Open Controls → enter your bound mId (e.g. A5 13 DF 3E), or run Sync Watch Time once.';
    batteryNoteEl.textContent = msg;
    showError(msg);
    return;
  }

  isReadingSmaTime = true;
  batteryNoteEl.textContent = 'Authenticating SESSION (0x0302) then reading POWER (0x0203)...';
  updateButtons();

  /** @type {BluetoothRemoteGATTCharacteristic | null} */
  let rxChar = null;
  let startedNotificationsHere = false;

  try {
    const service = await activeServer.getPrimaryService(SMA_SERVICE_UUID);
    const txChar = await service.getCharacteristic(SMA_TX_CHAR_UUID);
    rxChar = await service.getCharacteristic(SMA_RX_CHAR_UUID);

    const alreadySubscribed = activeSubscriptions.some(
      (s) => s.characteristic.uuid.toLowerCase() === SMA_RX_CHAR_UUID
    );
    if (!alreadySubscribed) {
      await rxChar.startNotifications();
      startedNotificationsHere = true;
    }

    // Authenticate with saved Identity mId first (watch drops unauthenticated 0x02xx commands)
    const sessionReply = await smaTransact(txChar, rxChar, buildSessionFrame(parsedId.value), SMA_KEY.SESSION, 'SESSION CREATE (03 02 20)');
    if (sessionReply.isNack) {
      throw new Error('Watch rejected SESSION (0x0302) with NACK. Check your saved Identity mId in Controls.');
    }

    await new Promise((r) => window.setTimeout(r, 150));

    const powerReply = await smaTransact(txChar, rxChar, buildPowerReadFrame(), SMA_KEY.POWER, 'POWER READ (02 03 10)');
    if (powerReply.isNack) {
      throw new Error('Watch rejected POWER READ (0x0203) with NACK.');
    }
    if (!powerReply.payload || powerReply.payload.length < 1) {
      throw new Error('Watch returned an empty POWER (0x0203) payload.');
    }
    const pct = powerReply.payload[0];
    if (pct > 100) {
      throw new Error(`Unexpected battery value ${pct}% (raw: ${bytesToHex(powerReply.payload)}).`);
    }
    showBatteryPercentage(pct, `Live reading from SMA v3 POWER (0x0203) · raw: ${bytesToHex(powerReply.payload)}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    batteryNoteEl.textContent = msg;
    showError(msg);
  } finally {
    if (startedNotificationsHere && rxChar && activeServer && activeServer.connected) {
      try {
        await rxChar.stopNotifications();
      } catch {
        // Ignore teardown errors
      }
    }
    isReadingSmaTime = false;
    updateButtons();
  }
}

async function bindNewIdentityAndSyncSma() {
  clearError();

  if (!activeServer || !activeServer.connected) {
    resetStages(false);
    setSmaSyncState('error', 'DISCONNECTED', 'Connect to the watch before binding a new identity.');
    showError('Cannot bind identity: no active GATT connection.');
    updateButtons();
    return;
  }

  const confirmed = window.confirm(
    'BIND NEW IDENTITY (0x0301) WARNING:\n\n' +
    'This sends a single new random Identity to your BeatXP Unbound Nova, then authenticates SESSION (0x0302) and syncs IST timezone (+22) and PC local time.\n\n' +
    'Existing beatXP FIT phone pairing may stop working and require re-pairing.\n\n' +
    'Continue?'
  );
  if (!confirmed) {
    return;
  }

  isSyncingSmaTime = true;
  resetStages(true);
  setStage('authenticating', 'active', 'AUTHENTICATING');
  setSmaSyncState('loading', 'BINDING', 'Sending IDENTITY (0x0301, CREATE 0x20) with new random signed int32...');
  updateButtons();

  /** @type {BluetoothRemoteGATTCharacteristic | null} */
  let rxChar = null;
  let startedNotificationsHere = false;

  try {
    const service = await activeServer.getPrimaryService(SMA_SERVICE_UUID);
    const txChar = await service.getCharacteristic(SMA_TX_CHAR_UUID);
    rxChar = await service.getCharacteristic(SMA_RX_CHAR_UUID);

    const alreadySubscribed = activeSubscriptions.some(
      (s) => s.characteristic.uuid.toLowerCase() === SMA_RX_CHAR_UUID
    );
    if (!alreadySubscribed) {
      await rxChar.startNotifications();
      startedNotificationsHere = true;
    }

    // Single attempt ONLY — never blindly retry BIND or generate multiple IDs
    const candidateId = generateRandomInt32();
    const bindFrame = buildIdentityCreateFrame(candidateId);

    // Watch replies in 2 steps on BeatXP Unbound Nova:
    //   Step A: immediate 1-byte status/ACK while pairing prompt appears on watch screen
    //   Step B: full BleDeviceInfo frame (>= 4 bytes) AFTER user taps confirm on watch screen
    const bindResult = await new Promise((resolve, reject) => {
      const assembler = new SmaFrameAssembler();
      let rxHandler = null;
      let timerId = null;

      const finish = (fn, arg) => {
        if (timerId !== null) window.clearTimeout(timerId);
        if (rxHandler) rxChar.removeEventListener('characteristicvaluechanged', rxHandler);
        fn(arg);
      };

      rxHandler = (event) => {
        const ch = event.target;
        if (!ch || !ch.value) return;
        const chunk = new Uint8Array(ch.value.buffer, ch.value.byteOffset, ch.value.byteLength);
        appendSmaFrameLog('RX', chunk, `chunk (${chunk.length}B)`);

        const complete = assembler.push(chunk);
        if (!complete) return;

        const parsed = verifySmaFrame(complete);
        if (!parsed.valid) {
          appendSmaFrameLog('RX', complete, `INVALID: ${parsed.reason}`);
          return;
        }

        if (parsed.cmd === SMA_KEY.IDENTITY.cmd && parsed.key === SMA_KEY.IDENTITY.key) {
          if (parsed.isNack) {
            finish(reject, new Error('Watch rejected IDENTITY/BIND (0x0301) with NACK. No retry performed.'));
            return;
          }

          if (parsed.payload.length >= 4) {
            // Full BleDeviceInfo frame received!
            finish(resolve, { mode: 'deviceInfo', parsed, raw: complete });
            return;
          }

          // 1-byte intermediate reply (watch accepted bind request & is showing pairing prompt!)
          const statusByte = parsed.payload.length === 1 ? parsed.payload[0] : null;
          if (statusByte === 0x00) {
            const candidateBuf = new ArrayBuffer(4);
            new DataView(candidateBuf).setInt32(0, candidateId, false);
            savePersistedIdentity(bytesToHex(new Uint8Array(candidateBuf)), candidateId);
          }
          appendSmaFrameLog(
            'RX',
            complete,
            `IDENTITY ACK status=${statusByte !== null ? '0x' + statusByte.toString(16).toUpperCase().padStart(2, '0') : 'empty'} (saved candidate mId=${candidateId})`
          );
          setSmaSyncState(
            'loading',
            'TAP ✓ WATCH',
            'Pairing prompt is on your watch! Tap ✓. If the watch disconnects right after ✓, just reconnect and click SYNC WATCH TIME (your new mId is saved!).'
          );

          // Reset timer to give the user plenty of time to tap confirm on the watch
          if (timerId !== null) window.clearTimeout(timerId);
          timerId = window.setTimeout(() => {
            finish(
              resolve,
              {
                mode: 'statusOnly',
                statusByte,
                parsed,
                raw: complete,
              }
            );
          }, 30000);
          return;
        }

        appendSmaFrameLog(
          'RX',
          complete,
          `other (cmd=0x${parsed.cmd.toString(16).padStart(2, '0')} key=0x${parsed.key.toString(16).padStart(2, '0')} flag=0x${parsed.flag.toString(16).padStart(2, '0')})`
        );
      };

      rxChar.addEventListener('characteristicvaluechanged', rxHandler);
      timerId = window.setTimeout(() => {
        finish(reject, new Error('No IDENTITY (0x0301) response received within 30s.'));
      }, 30000);

      appendSmaFrameLog('TX', bindFrame, `IDENTITY CREATE (03 01 20) candidate=${candidateId}`);
      writeSmaFrame(txChar, bindFrame).catch((err) => finish(reject, err));
    });

    let confirmedId = null;
    if (bindResult.mode === 'deviceInfo') {
      // Verified in BleConnector.handleData() lines 0x1bb1–0x1bdf:
      //   1. Reply immediately with IDENTITY UPDATE ACK (ctl=0x01, cmd=0x03, key=0x01, flag=0x00)
      //   2. payload[0] (frame[9]) is 1-byte status (0x00 = ok)
      //   3. BleDeviceInfo starts at payload.slice(1) (frame[10]!)
      const statusByte = bindResult.parsed.payload[0];
      if (bindResult.parsed.flag === SMA_FLAG.UPDATE) {
        const ackFrame = buildSmaFrame(SMA_CTL_REPLY, SMA_KEY.IDENTITY.cmd, SMA_KEY.IDENTITY.key, SMA_FLAG.UPDATE);
        appendSmaFrameLog('TX', ackFrame, 'IDENTITY UPDATE ACK (03 01 00)');
        await writeSmaFrame(txChar, ackFrame);
      }

      const deviceInfoBytes = bindResult.parsed.payload.length >= 5
        ? bindResult.parsed.payload.slice(1)
        : bindResult.parsed.payload;
      const deviceInfo = decodeBleDeviceInfo(deviceInfoBytes);
      if (!deviceInfo) {
        setStage('authenticating', 'failed', 'AUTHENTICATING');
        setStage('result', 'failed', 'SYNC FAILED');
        throw new Error(`Could not decode BleDeviceInfo from IDENTITY response (status=0x${statusByte.toString(16).toUpperCase().padStart(2, '0')}).`);
      }
      confirmedId = deviceInfo.mId;
      savePersistedIdentity(deviceInfo.mIdHex, deviceInfo.mId);
      const infoSummary = `BleDeviceInfo confirmed (status=0x${statusByte.toString(16).toUpperCase().padStart(2, '0')}): mId=${deviceInfo.mId} (${deviceInfo.mIdHex})` +
        (deviceInfo.bleName ? `, name=${deviceInfo.bleName}` : '') +
        (deviceInfo.platform ? `, platform=${deviceInfo.platform}` : '');
      appendSmaFrameLog('RX', bindResult.raw, infoSummary);
    } else {
      setStage('authenticating', 'failed', 'AUTHENTICATING');
      setStage('result', 'failed', 'SYNC FAILED');
      throw new Error(
        `Timed out waiting for BleDeviceInfo after IDENTITY 1-byte reply (status=${bindResult.statusByte !== null ? '0x' + bindResult.statusByte.toString(16).toUpperCase().padStart(2, '0') : 'none'}). Please tap ✓ on the watch promptly when prompted.`
      );
    }

    await runSessionAndTimeSync(txChar, rxChar, confirmedId, `confirmed mId ${smaIdentityInput.value}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    setStage('result', 'failed', 'SYNC FAILED');
    setSmaSyncState('error', 'FAILED', msg);
    showError(msg);
  } finally {
    if (startedNotificationsHere && rxChar && activeServer && activeServer.connected) {
      try {
        await rxChar.stopNotifications();
      } catch {
        // Ignore teardown errors
      }
    }
    isSyncingSmaTime = false;
    updateButtons();
  }
}

async function syncWatchTimeSma() {
  clearError();

  if (!activeServer || !activeServer.connected) {
    resetStages(false);
    setSmaSyncState('error', 'DISCONNECTED', 'Connect to the watch before running SMA v3 time sync.');
    showError('Cannot sync watch time: no active GATT connection.');
    updateButtons();
    return;
  }

  const parsedId = parseIdentityInput(smaIdentityInput.value);
  if (!parsedId.ok) {
    resetStages(true);
    setStage('authenticating', 'failed', 'AUTHENTICATING');
    setStage('result', 'failed', 'SYNC FAILED');
    setSmaSyncState('error', 'NO IDENTITY', parsedId.error);
    showError(parsedId.error);
    return;
  }

  isSyncingSmaTime = true;
  resetStages(true);
  updateButtons();

  /** @type {BluetoothRemoteGATTCharacteristic | null} */
  let rxChar = null;
  let startedNotificationsHere = false;

  try {
    const service = await activeServer.getPrimaryService(SMA_SERVICE_UUID);
    const txChar = await service.getCharacteristic(SMA_TX_CHAR_UUID);
    rxChar = await service.getCharacteristic(SMA_RX_CHAR_UUID);

    const alreadySubscribed = activeSubscriptions.some(
      (s) => s.characteristic.uuid.toLowerCase() === SMA_RX_CHAR_UUID
    );
    if (!alreadySubscribed) {
      await rxChar.startNotifications();
      startedNotificationsHere = true;
    }

    await runSessionAndTimeSync(txChar, rxChar, parsedId.value, `saved ${parsedId.format} mId`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    setStage('result', 'failed', 'SYNC FAILED');
    setSmaSyncState('error', 'FAILED', msg);
    showError(msg);
  } finally {
    if (startedNotificationsHere && rxChar && activeServer && activeServer.connected) {
      try {
        await rxChar.stopNotifications();
      } catch {
        // Ignore teardown errors
      }
    }
    isSyncingSmaTime = false;
    updateButtons();
  }
}

function setSmaTimeState(state, badgeText, statusMessage) {
  smaTimeBadge.dataset.state = state;
  smaTimeBadge.textContent = badgeText;
  smaTimeStatus.textContent = statusMessage;
}

function clearSmaFrameLog() {
  const empty = document.createElement('p');
  empty.className = 'monitor-empty';
  empty.textContent = 'No TX/RX frames logged yet.';
  smaFrameLog.replaceChildren(empty);
}

function appendSmaFrameLog(direction, bytes, note = '') {
  const empty = smaFrameLog.querySelector('.monitor-empty');
  if (empty) empty.remove();

  const entry = document.createElement('div');
  entry.className = 'monitor-entry';

  const head = document.createElement('div');
  head.className = 'monitor-entry-head';

  const ts = document.createElement('span');
  ts.className = 'monitor-ts';
  ts.textContent = `${formatTimestampMs(new Date())} · ${direction}`;

  const meta = document.createElement('span');
  meta.className = 'monitor-uuid';
  meta.textContent = note || `${bytes.length} byte${bytes.length === 1 ? '' : 's'}`;

  head.append(ts, meta);

  const hex = document.createElement('p');
  hex.className = 'monitor-data monitor-hex';
  hex.textContent = bytesToHex(bytes);

  entry.append(head, hex);
  smaFrameLog.prepend(entry);
}

function resetSmaTimeCard() {
  isReadingSmaTime = false;
  smaWatchTime.textContent = 'Not read yet';
  setSmaTimeState(
    'idle',
    'IDLE',
    'Sends only the verified SMA v3 TIME READ frame (cmd=02 key=01 flag=10) to 6e400002 and listens on 6e400003. No bind, login, or time update is sent.'
  );
}

async function readWatchTimeSma() {
  clearError();

  if (!activeServer || !activeServer.connected) {
    setSmaTimeState('error', 'DISCONNECTED', 'Connect to the watch first before reading watch time.');
    showError('Cannot read watch time: no active GATT connection.');
    updateButtons();
    return;
  }

  isReadingSmaTime = true;
  setSmaTimeState('loading', 'READING', 'Subscribing to 6e400003 and sending SMA v3 TIME READ (02 01 10)...');
  updateButtons();

  /** @type {BluetoothRemoteGATTCharacteristic | null} */
  let rxChar = null;
  let startedNotificationsHere = false;

  try {
    const service = await activeServer.getPrimaryService(SMA_SERVICE_UUID);
    const txChar = await service.getCharacteristic(SMA_TX_CHAR_UUID);
    rxChar = await service.getCharacteristic(SMA_RX_CHAR_UUID);

    const alreadySubscribed = activeSubscriptions.some(
      (s) => s.characteristic.uuid.toLowerCase() === SMA_RX_CHAR_UUID
    );
    if (!alreadySubscribed) {
      await rxChar.startNotifications();
      startedNotificationsHere = true;
    }

    const txFrame = buildTimeReadFrame();
    const reply = await smaTransact(txChar, rxChar, txFrame, SMA_KEY.TIME, 'TIME READ (cmd=02 key=01 flag=10)');

    if (reply.isNack) {
      smaWatchTime.textContent = 'Rejected (NACK)';
      setSmaTimeState(
        'error',
        'NACK',
        'Watch replied with NACK to TIME READ (0x0201). It likely requires an authenticated SESSION (0x0302) or rejected the request.'
      );
      return;
    }

    if (reply.payload.length < 6) {
      smaWatchTime.textContent = 'Empty payload';
      setSmaTimeState(
        'error',
        'EMPTY',
        `Watch replied to TIME READ with ${reply.payload.length} payload bytes (expected 6). An authenticated SESSION (0x0302) may be required.`
      );
      return;
    }

    const decoded = decodeSmaBleTime(reply.payload);
    smaWatchTime.textContent = decoded;
    setSmaTimeState(
      'success',
      'READ OK',
      `Actual watch time read directly via SMA v3 (02 01 10) with valid CRC-16/IBM.`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    setSmaTimeState('error', 'NO DATA', message);
    showError(message);
  } finally {
    if (startedNotificationsHere && rxChar && activeServer && activeServer.connected) {
      try {
        await rxChar.stopNotifications();
      } catch {
        // Ignore teardown errors
      }
    }
    isReadingSmaTime = false;
    updateButtons();
  }
}

function setMonitorState(state, badgeText, statusMessage) {
  monitorBadge.dataset.state = state;
  monitorBadge.textContent = badgeText;
  monitorStatus.textContent = statusMessage;
  if (diagMonitor) {
    diagMonitor.textContent = badgeText.charAt(0) + badgeText.slice(1).toLowerCase();
  }
}

function updateMonitorCount() {
  monitorCountEl.textContent = `${monitorNotificationCount} notification${monitorNotificationCount === 1 ? '' : 's'}`;
}

function clearMonitorLog() {
  monitorNotificationCount = 0;
  updateMonitorCount();
  const empty = document.createElement('p');
  empty.className = 'monitor-empty';
  empty.textContent = 'No notifications captured yet.';
  monitorLog.replaceChildren(empty);
}

function formatTimestampMs(date) {
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

function formatPayload(dataView) {
  if (!dataView || dataView.byteLength === 0) {
    return { hex: '(empty)', ascii: '' };
  }
  const bytes = new Uint8Array(dataView.buffer, dataView.byteOffset, dataView.byteLength);
  const hexParts = [];
  let ascii = '';
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    hexParts.push(b.toString(16).toUpperCase().padStart(2, '0'));
    ascii += b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.';
  }
  return { hex: hexParts.join(' '), ascii };
}

function appendMonitorEntry(charUuid, dataView) {
  const emptyMsg = monitorLog.querySelector('.monitor-empty');
  if (emptyMsg) {
    emptyMsg.remove();
  }

  monitorNotificationCount += 1;
  updateMonitorCount();

  const { hex, ascii } = formatPayload(dataView);
  const entry = document.createElement('div');
  entry.className = 'monitor-entry';

  const head = document.createElement('div');
  head.className = 'monitor-entry-head';

  const ts = document.createElement('span');
  ts.className = 'monitor-ts';
  ts.textContent = formatTimestampMs(new Date());

  const uuid = document.createElement('span');
  uuid.className = 'monitor-uuid';
  uuid.textContent = charUuid;

  head.append(ts, uuid);

  const hexLine = document.createElement('p');
  hexLine.className = 'monitor-data monitor-hex';
  hexLine.textContent = `HEX: ${hex}`;

  const asciiLine = document.createElement('p');
  asciiLine.className = 'monitor-data monitor-ascii';
  asciiLine.textContent = `ASC: ${ascii || '(none)'}`;

  entry.append(head, hexLine, asciiLine);
  monitorLog.prepend(entry);

  while (monitorLog.children.length > MAX_MONITOR_ENTRIES) {
    monitorLog.lastElementChild?.remove();
  }
}

async function cleanupMonitorSubscriptions({ stopRemote = true } = {}) {
  const subs = activeSubscriptions;
  activeSubscriptions = [];
  isListening = false;

  for (const sub of subs) {
    sub.characteristic.removeEventListener('characteristicvaluechanged', sub.handler);
    if (stopRemote && activeServer && activeServer.connected) {
      try {
        await sub.characteristic.stopNotifications();
      } catch {
        // Ignore errors while tearing down notifications on disconnect
      }
    }
  }
}

async function startListening() {
  clearError();

  if (!activeServer || !activeServer.connected) {
    setMonitorState('error', 'DISCONNECTED', 'Connect to the watch before starting the passive monitor.');
    showError('Cannot start BLE monitor: watch is not connected.');
    updateButtons();
    return;
  }

  if (isListening) return;

  isMonitorBusy = true;
  setMonitorState('loading', 'SUBSCRIBING', 'Subscribing passively to ae02 and 6e400003 notifications...');
  updateButtons();

  const subscribed = [];
  const errors = [];

  for (const target of MONITOR_TARGETS) {
    try {
      const service = await activeServer.getPrimaryService(target.serviceUuid);
      const characteristic = await service.getCharacteristic(target.charUuid);

      if (!characteristic.properties || (!characteristic.properties.notify && !characteristic.properties.indicate)) {
        errors.push(`${target.label}: does not expose notify/indicate`);
        continue;
      }

      const handler = (event) => {
        const ch = event.target;
        if (ch && ch.value) {
          appendMonitorEntry(ch.uuid, ch.value);
        }
      };

      characteristic.addEventListener('characteristicvaluechanged', handler);
      await characteristic.startNotifications();
      activeSubscriptions.push({ characteristic, handler, label: target.label });
      subscribed.push(target.label);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${target.label}: ${msg}`);
    }
  }

  isMonitorBusy = false;

  if (subscribed.length > 0) {
    isListening = true;
    const errorSuffix = errors.length > 0 ? ` (${errors.join('; ')})` : '';
    setMonitorState(
      'success',
      'LISTENING',
      `Passively listening to ${subscribed.join(' & ')}. No writes are sent.${errorSuffix}`
    );
  } else {
    isListening = false;
    const reason = errors.join('; ') || 'No target notification characteristics available.';
    setMonitorState('error', 'FAILED', `Could not subscribe: ${reason}`);
    showError(`Passive monitor could not subscribe: ${reason}`);
  }

  updateButtons();
}

async function stopListening() {
  if (!isListening && activeSubscriptions.length === 0) return;

  isMonitorBusy = true;
  setMonitorState('loading', 'STOPPING', 'Stopping notification listeners...');
  updateButtons();

  try {
    await cleanupMonitorSubscriptions({ stopRemote: true });
    setMonitorState('idle', 'STOPPED', 'Stopped listening. Notification listeners cleaned up.');
  } finally {
    isMonitorBusy = false;
    updateButtons();
  }
}

function formatLocalDateTime(date) {
  const pad = (n) => String(n).padStart(2, '0');
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return `${days[date.getDay()]} ${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function startPcClockPreview() {
  stopPcClockPreview();
  const update = () => {
    pcTimePreview.textContent = formatLocalDateTime(new Date());
  };
  update();
  pcClockTimer = window.setInterval(update, 1000);
}

function stopPcClockPreview() {
  if (pcClockTimer !== null) {
    window.clearInterval(pcClockTimer);
    pcClockTimer = null;
  }
}

function setTimeSyncState(state, badgeText, statusMessage, showControls = false) {
  timeSyncSection.hidden = false;
  timeSyncBadge.dataset.state = state;
  timeSyncBadge.textContent = badgeText;
  timeSyncStatus.textContent = statusMessage;
  timeSyncControls.hidden = !showControls;
  if (showControls) {
    startPcClockPreview();
  } else {
    stopPcClockPreview();
  }
}

function encodeCurrentTime(date) {
  const buffer = new ArrayBuffer(10);
  const view = new DataView(buffer);
  const dayOfWeek = date.getDay() === 0 ? 7 : date.getDay(); // ISO: 1=Mon..7=Sun
  const fractions256 = Math.min(255, Math.floor((date.getMilliseconds() / 1000) * 256));

  view.setUint16(0, date.getFullYear(), true); // little-endian uint16
  view.setUint8(2, date.getMonth() + 1); // 1-12
  view.setUint8(3, date.getDate()); // 1-31
  view.setUint8(4, date.getHours()); // 0-23
  view.setUint8(5, date.getMinutes()); // 0-59
  view.setUint8(6, date.getSeconds()); // 0-59
  view.setUint8(7, dayOfWeek); // 1-7
  view.setUint8(8, fractions256); // 1/256 second fractions
  view.setUint8(9, 0x01); // Adjust Reason: Manual time update

  return buffer;
}

function decodeCurrentTime(dataView) {
  if (!dataView || dataView.byteLength < 7) {
    throw new Error(`Unexpected Current Time payload length (${dataView ? dataView.byteLength : 0} bytes).`);
  }
  const pad = (n) => String(n).padStart(2, '0');
  const year = dataView.getUint16(0, true);
  const month = dataView.getUint8(2);
  const day = dataView.getUint8(3);
  const hours = dataView.getUint8(4);
  const minutes = dataView.getUint8(5);
  const seconds = dataView.getUint8(6);
  const dayNames = ['Unknown', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const dow = dataView.byteLength >= 8 ? (dayNames[dataView.getUint8(7)] || 'Unknown') : 'Unknown';
  return `${dow} ${year}-${pad(month)}-${pad(day)} ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

function resetDiscovery() {
  currentTimeChar = null;
  localTimeInfoChar = null;
  stopPcClockPreview();
  timeSyncBadge.dataset.state = 'idle';
  timeSyncBadge.textContent = 'CHECK';
  timeSyncStatus.textContent = 'Connect to the watch and run service discovery to check whether standard Current Time Service (0x1805 / 0x2A2B) is exposed.';
  timeSyncControls.hidden = true;
  watchTimeReadback.hidden = true;
  watchTimeValue.textContent = '--';

  discoveryState.dataset.state = 'idle';
  discoveryState.textContent = 'IDLE';
  discoverySummary.textContent = 'Connect to the watch and click Discover Watch Services to enumerate all exposed GATT services and properties.';
  servicesList.replaceChildren();
  diagServices.textContent = '0 discovered';
  resetBatteryDisplay();
}

function setDiscoveryState(state, badgeText, summaryText) {
  discoverySection.hidden = false;
  discoveryState.dataset.state = state;
  discoveryState.textContent = badgeText;
  discoverySummary.textContent = summaryText;
}

function getSupportedProperties(properties) {
  const supported = [];
  if (!properties) return supported;
  if (properties.read) supported.push('read');
  if (properties.write) supported.push('write');
  if (properties.writeWithoutResponse) supported.push('writeWithoutResponse');
  if (properties.notify) supported.push('notify');
  if (properties.indicate) supported.push('indicate');
  return supported;
}

function renderServices(entries) {
  const fragment = document.createDocumentFragment();

  for (const entry of entries) {
    const details = document.createElement('details');
    details.className = 'service-item';

    const summary = document.createElement('summary');
    summary.className = 'service-summary';

    const title = document.createElement('div');
    title.className = 'service-title';

    const uuidEl = document.createElement('span');
    uuidEl.className = 'service-uuid';
    uuidEl.textContent = entry.uuid;
    title.appendChild(uuidEl);

    const knownLabel = STANDARD_LABELS.get(entry.uuid.toLowerCase());
    if (knownLabel) {
      const labelEl = document.createElement('span');
      labelEl.className = 'service-meta';
      labelEl.textContent = knownLabel;
      title.appendChild(labelEl);
    }

    const meta = document.createElement('span');
    meta.className = 'service-meta';
    meta.textContent = entry.error
      ? 'Error'
      : `${entry.characteristics.length} char${entry.characteristics.length === 1 ? '' : 's'}`;

    summary.append(title, meta);

    const body = document.createElement('div');
    body.className = 'service-body';

    if (entry.error) {
      const errMsg = document.createElement('p');
      errMsg.className = 'empty-chars';
      errMsg.textContent = `Could not list characteristics: ${entry.error}`;
      body.appendChild(errMsg);
    } else if (entry.characteristics.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'empty-chars';
      empty.textContent = 'No characteristics reported for this service.';
      body.appendChild(empty);
    } else {
      for (const ch of entry.characteristics) {
        const charItem = document.createElement('div');
        charItem.className = 'char-item';

        const charUuid = document.createElement('span');
        charUuid.className = 'char-uuid';
        const charLabel = STANDARD_LABELS.get(ch.uuid.toLowerCase());
        charUuid.textContent = charLabel ? `${ch.uuid} — ${charLabel}` : ch.uuid;
        charItem.appendChild(charUuid);

        const propList = document.createElement('div');
        propList.className = 'prop-list';

        if (ch.properties.length === 0) {
          const noneChip = document.createElement('span');
          noneChip.className = 'prop-chip prop-none';
          noneChip.textContent = 'no read/write/notify/indicate';
          propList.appendChild(noneChip);
        } else {
          for (const prop of ch.properties) {
            const chip = document.createElement('span');
            chip.className = 'prop-chip';
            chip.textContent = prop;
            propList.appendChild(chip);
          }
        }

        charItem.appendChild(propList);
        body.appendChild(charItem);
      }
    }

    details.append(summary, body);
    fragment.appendChild(details);
  }

  servicesList.replaceChildren(fragment);
}

async function discoverServices() {
  clearError();

  if (!activeServer || !activeServer.connected) {
    setDiscoveryState('error', 'ERROR', 'Watch is not connected. Connect first to discover services.');
    showError('Cannot discover services because no active GATT connection exists.');
    updateButtons();
    return;
  }

  isDiscovering = true;
  currentTimeChar = null;
  localTimeInfoChar = null;
  watchTimeReadback.hidden = true;
  watchTimeValue.textContent = '--';
  servicesList.replaceChildren();
  setTimeSyncState('loading', 'CHECKING', 'Checking for standard Current Time Service (0x1805)...', false);
  setDiscoveryState('loading', 'SCANNING', 'Enumerating primary GATT services and characteristics...');
  updateButtons();

  try {
    const services = await activeServer.getPrimaryServices();

    if (!services || services.length === 0) {
      setTimeSyncState(
        'error',
        'UNAVAILABLE',
        'No primary services were exposed. Standard Current Time Service (0x1805) was not found, so time sync is disabled. Further protocol investigation is required.',
        false
      );
      setDiscoveryState(
        'success',
        'COMPLETE',
        '0 primary services were exposed by this device for the current session.'
      );
      return;
    }

    const entries = [];
    let totalChars = 0;
    let foundCtsService = false;

    for (const service of services) {
      const normalizedServiceUuid = service.uuid.toLowerCase();
      if (normalizedServiceUuid === CURRENT_TIME_SERVICE_UUID) {
        foundCtsService = true;
      }

      try {
        const characteristics = await service.getCharacteristics();
        const mapped = characteristics.map((ch) => {
          const normalizedCharUuid = ch.uuid.toLowerCase();
          if (normalizedServiceUuid === CURRENT_TIME_SERVICE_UUID) {
            if (normalizedCharUuid === CURRENT_TIME_CHAR_UUID) {
              currentTimeChar = ch;
            } else if (normalizedCharUuid === LOCAL_TIME_INFO_CHAR_UUID) {
              localTimeInfoChar = ch;
            }
          }
          return {
            uuid: ch.uuid,
            properties: getSupportedProperties(ch.properties),
          };
        });
        totalChars += mapped.length;
        entries.push({
          uuid: service.uuid,
          characteristics: mapped,
          error: null,
        });
      } catch (serviceErr) {
        entries.push({
          uuid: service.uuid,
          characteristics: [],
          error: serviceErr instanceof Error ? serviceErr.message : String(serviceErr),
        });
      }
    }

    renderServices(entries);
    diagServices.textContent = `${entries.length} found (${totalChars} chars)`;
    setDiscoveryState(
      'success',
      'FOUND',
      `Discovered ${entries.length} service${entries.length === 1 ? '' : 's'} and ${totalChars} characteristic${totalChars === 1 ? '' : 's'}. Click a service to inspect.`
    );

    // Genuine read-only Battery Service (0x180F / 0x2A19) check if exposed
    let batteryChar = null;
    for (const service of services) {
      if (service.uuid.toLowerCase() === BATTERY_SERVICE_UUID) {
        try {
          const ch = await service.getCharacteristic(BATTERY_LEVEL_CHAR_UUID);
          if (ch && ch.properties && ch.properties.read) {
            batteryChar = ch;
          }
        } catch {
          batteryChar = null;
        }
        break;
      }
    }

    if (batteryChar) {
      try {
        const batteryDv = await batteryChar.readValue();
        const level = batteryDv.getUint8(0);
        showBatteryPercentage(level, 'Read directly from standard Battery Service (0x180F / 0x2A19).');
      } catch {
        if (batteryValueEl.textContent === 'Not read yet' || batteryValueEl.textContent === 'Not available') {
          batteryNoteEl.textContent = 'Standard 0x180F read failed — tap Read Battery to use SMA v3 POWER (0x0203).';
        }
      }
    } else if (batteryValueEl.textContent === 'Not read yet' || batteryValueEl.textContent === 'Not available') {
      batteryValueEl.textContent = 'Tap Read Battery';
      batteryNoteEl.textContent = 'Standard 0x180F absent — use Read Battery for SMA v3 POWER (0x0203).';
    }

    const localInfoNote = localTimeInfoChar
      ? ` Local Time Information (0x2A0F) also present [${getSupportedProperties(localTimeInfoChar.properties).join(', ') || 'no flags'}].`
      : ' Local Time Information (0x2A0F) not exposed.';

    if (!foundCtsService) {
      setTimeSyncState(
        'error',
        'NOT FOUND',
        'Standard Current Time Service (0x1805) is absent on this watch. No time write was attempted. Inspect the discovered services below — this watch requires further proprietary protocol investigation.',
        false
      );
    } else if (!currentTimeChar) {
      setTimeSyncState(
        'error',
        'NO 0x2A2B',
        `Current Time Service (0x1805) was found, but Current Time characteristic (0x2A2B) is missing.${localInfoNote} Time sync is disabled.`,
        false
      );
    } else {
      const props = currentTimeChar.properties;
      const canWrite = Boolean(props && (props.write || props.writeWithoutResponse));
      const canRead = Boolean(props && props.read);
      if (!canWrite) {
        setTimeSyncState(
          'error',
          'READ ONLY',
          `Current Time (0x2A2B) was found (read: ${canRead ? 'yes' : 'no'}, write: no). It is not writable, so time sync is disabled.${localInfoNote}`,
          false
        );
      } else {
        setTimeSyncState(
          'success',
          'READY',
          `Standard CTS 0x1805 / 0x2A2B detected (read: ${canRead ? 'yes' : 'no'}, write: ${props.write ? 'with response' : 'without response'}).${localInfoNote}`,
          true
        );
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to discover GATT services.';
    setTimeSyncState('error', 'ERROR', 'Service discovery failed before CTS 0x1805 could be verified.', false);
    setDiscoveryState('error', 'ERROR', message);
    showError(message);
  } finally {
    isDiscovering = false;
    updateButtons();
  }
}

async function syncWatchTime() {
  clearError();

  if (!activeServer || !activeServer.connected) {
    setTimeSyncState('error', 'DISCONNECTED', 'Watch is not connected. Connect and discover services first.', false);
    showError('Cannot sync time: no active GATT connection.');
    updateButtons();
    return;
  }

  if (!currentTimeChar || !currentTimeChar.properties) {
    setTimeSyncState('error', 'UNAVAILABLE', 'Current Time characteristic (0x2A2B) is not available.', false);
    showError('Cannot sync time: Current Time (0x2A2B) characteristic missing.');
    updateButtons();
    return;
  }

  const props = currentTimeChar.properties;
  const useWriteWithResponse = Boolean(props.write);
  const useWriteWithoutResponse = !useWriteWithResponse && Boolean(props.writeWithoutResponse);

  if (!useWriteWithResponse && !useWriteWithoutResponse) {
    setTimeSyncState('error', 'NOT WRITABLE', 'Current Time (0x2A2B) does not support writing.', false);
    showError('Cannot sync time: Current Time (0x2A2B) is not writable.');
    updateButtons();
    return;
  }

  const now = new Date();
  const formattedNow = formatLocalDateTime(now);
  const confirmed = window.confirm(
    `Write PC local time to the watch using standard Current Time Service (0x1805 / 0x2A2B)?\n\nTime to write: ${formattedNow}\nFormat: Bluetooth SIG Exact Time (10 bytes, little-endian year)`
  );

  if (!confirmed) {
    setTimeSyncState('success', 'CANCELLED', 'Time sync cancelled by user. Nothing was written to the watch.', true);
    return;
  }

  isSyncing = true;
  setTimeSyncState('loading', 'SYNCING', `Writing ${formattedNow} to Current Time (0x2A2B)...`, true);
  updateButtons();

  try {
    const payload = encodeCurrentTime(now);

    if (useWriteWithResponse && typeof currentTimeChar.writeValueWithResponse === 'function') {
      await currentTimeChar.writeValueWithResponse(payload);
    } else if (useWriteWithoutResponse && typeof currentTimeChar.writeValueWithoutResponse === 'function') {
      await currentTimeChar.writeValueWithoutResponse(payload);
    } else if (typeof currentTimeChar.writeValue === 'function') {
      await currentTimeChar.writeValue(payload);
    } else {
      throw new Error('This browser does not expose a compatible Web Bluetooth write method.');
    }

    if (props.read) {
      try {
        const readBack = await currentTimeChar.readValue();
        const decoded = decodeCurrentTime(readBack);
        watchTimeValue.textContent = decoded;
        watchTimeReadback.hidden = false;
        setTimeSyncState('success', 'SYNCED', `Time written successfully (${formattedNow}) and verified via read-back.`, true);
      } catch (readErr) {
        watchTimeReadback.hidden = true;
        const readMsg = readErr instanceof Error ? readErr.message : String(readErr);
        setTimeSyncState(
          'success',
          'WRITTEN',
          `Time written successfully (${formattedNow}), but read-back failed: ${readMsg}`,
          true
        );
      }
    } else {
      watchTimeReadback.hidden = true;
      setTimeSyncState(
        'success',
        'SYNCED',
        `Time written successfully (${formattedNow}). Characteristic does not support read-back.`,
        true
      );
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to write Current Time (0x2A2B).';
    setTimeSyncState('error', 'FAILED', `Time sync failed: ${message}`, true);
    showError(message);
  } finally {
    isSyncing = false;
    updateButtons();
  }
}

function setDeviceName(device) {
  if (!device) {
    deviceNameEl.textContent = 'None selected';
    homeDeviceName.textContent = 'beatXP Unbound Nova';
    return;
  }
  const cleanName = device.name && device.name.trim()
    ? device.name.trim()
    : 'Unnamed Bluetooth Device';
  deviceNameEl.textContent = cleanName;
  homeDeviceName.textContent = cleanName;
}

function handleDisconnected() {
  cleanupMonitorSubscriptions({ stopRemote: false });
  setMonitorState('idle', 'IDLE', 'Listen passively to notifications from ae02 and 6e400003. No writes are sent.');
  activeServer = null;
  resetDiscovery();
  resetSmaTimeCard();
  // Keep TX/RX log visible and preserve saved Identity mId on disconnect!
  setStage('connected', 'failed', 'DISCONNECTED');
  setStage('result', 'failed', 'DISCONNECTED');
  setStatus('disconnected', 'DISCONNECTED');
  updateButtons();
}

function detachDeviceListener() {
  if (activeDevice) {
    activeDevice.removeEventListener('gattserverdisconnected', handleDisconnected);
  }
}

function checkWebBluetoothSupport() {
  if (!window.isSecureContext) {
    throw new Error(
      'Web Bluetooth requires a secure context (HTTPS or localhost). Open this app on localhost or via HTTPS.'
    );
  }

  if (!navigator.bluetooth || typeof navigator.bluetooth.requestDevice !== 'function') {
    throw new Error(
      'Web Bluetooth API is not supported in this browser. Use Chrome on desktop or Android.'
    );
  }
}

async function connectWatch() {
  clearError();

  try {
    checkWebBluetoothSupport();
  } catch (err) {
    setStatus('error', 'UNSUPPORTED');
    showError(err instanceof Error ? err.message : String(err));
    return;
  }

  isBusy = true;
  updateButtons();

  try {
    setStatus('connecting', 'SELECTING DEVICE...');

    const device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: OPTIONAL_SERVICES,
    });

    if (activeDevice && activeDevice !== device) {
      detachDeviceListener();
      if (activeDevice.gatt && activeDevice.gatt.connected) {
        activeDevice.gatt.disconnect();
      }
    }

    activeDevice = device;
    setDeviceName(device);
    detachDeviceListener();
    activeDevice.addEventListener('gattserverdisconnected', handleDisconnected);

    if (!device.gatt) {
      throw new Error('Selected device does not expose a GATT server.');
    }

    setStatus('connecting', 'CONNECTING...');
    const server = await device.gatt.connect();

    if (!server || !server.connected) {
      throw new Error('GATT connection failed to establish.');
    }

    activeServer = server;
    resetDiscovery();
    resetSmaSyncCard(true);
    clearMonitorLog();
    setMonitorState('idle', 'IDLE', 'Ready to listen passively to ae02 and 6e400003. No writes are sent.');
    setStatus('connected', 'CONNECTED');
  } catch (err) {
    const isCancelled =
      err instanceof DOMException &&
      (err.name === 'NotFoundError' || err.name === 'AbortError');

    if (!activeServer || !activeServer.connected) {
      setStatus('disconnected', 'DISCONNECTED');
    }

    if (isCancelled) {
      showError('Bluetooth device selection was cancelled.');
    } else {
      showError(err instanceof Error ? err.message : 'Unable to connect to device.');
    }
  } finally {
    isBusy = false;
    updateButtons();
  }
}

async function disconnectWatch() {
  clearError();

  await cleanupMonitorSubscriptions({ stopRemote: true });
  setMonitorState('idle', 'IDLE', 'Listen passively to notifications from ae02 and 6e400003. No writes are sent.');

  if (!activeDevice || !activeDevice.gatt) {
    activeServer = null;
    resetDiscovery();
    setStatus('disconnected', 'DISCONNECTED');
    updateButtons();
    return;
  }

  if (activeDevice.gatt.connected) {
    activeDevice.gatt.disconnect();
  }

  activeServer = null;
  resetDiscovery();
  resetSmaTimeCard();
  resetSmaSyncCard(false);
  setStatus('disconnected', 'DISCONNECTED');
  updateButtons();
}

connectBtn.addEventListener('click', connectWatch);
homeConnectBtn.addEventListener('click', connectWatch);
discoverBtn.addEventListener('click', discoverServices);
smaSyncBtn.addEventListener('click', syncWatchTimeSma);
smaBindSyncBtn.addEventListener('click', bindNewIdentityAndSyncSma);
smaReadTimeBtn.addEventListener('click', readWatchTimeSma);
if (readBatteryBtn) readBatteryBtn.addEventListener('click', readBatterySma);
  if (smaCopyLogBtn) {
    smaCopyLogBtn.addEventListener('click', () => {
      const lines = [...smaFrameLog.querySelectorAll('.monitor-entry')].map((el) => el.innerText.replace(/\n/g, ' | '));
      navigator.clipboard?.writeText(lines.join('\n')).catch(() => {});
      const prev = smaCopyLogBtn.textContent;
      smaCopyLogBtn.textContent = 'Copied!';
      window.setTimeout(() => { smaCopyLogBtn.textContent = prev; }, 1200);
    });
  }
  smaClearLogBtn.addEventListener('click', clearSmaFrameLog);
syncTimeBtn.addEventListener('click', syncWatchTime);
monitorStartBtn.addEventListener('click', startListening);
monitorStopBtn.addEventListener('click', stopListening);
monitorClearBtn.addEventListener('click', clearMonitorLog);
disconnectBtn.addEventListener('click', disconnectWatch);
homeDisconnectBtn.addEventListener('click', disconnectWatch);
errorDismissBtn.addEventListener('click', clearError);

for (const btn of navButtons) {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
}
for (const btn of jumpButtons) {
  btn.addEventListener('click', () => switchTab(btn.dataset.jump));
}

initClockAndDiagnostics();
loadPersistedIdentity();

if (!window.isSecureContext || !navigator.bluetooth) {
  const message = !window.isSecureContext
    ? 'Insecure origin detected. Web Bluetooth requires HTTPS or localhost.'
    : 'Web Bluetooth API is not available in this browser. Use desktop Chrome or Android Chrome.';
  showError(message);
}

updateButtons();
