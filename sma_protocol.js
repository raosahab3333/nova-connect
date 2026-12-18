// SMA BLE v3 protocol module derived strictly from com.beatxp.dafit (com.szabh.smable3)

export const SMA_SERVICE_UUID = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
export const SMA_TX_CHAR_UUID = '6e400002-b5a3-f393-e0a9-e50e24dcca9e';
export const SMA_RX_CHAR_UUID = '6e400003-b5a3-f393-e0a9-e50e24dcca9e';

export const SMA_HEADER_MAGIC = 0xab;
export const SMA_CTL_REQUEST = 0x00;
export const SMA_CTL_REPLY = 0x01;
export const SMA_NACK_MASK = 0x02;

export const SMA_FLAG = Object.freeze({
  UPDATE: 0x00,
  READ: 0x10,
  READ_CONTINUE: 0x11,
  CREATE: 0x20,
  DELETE: 0x30,
  RESET: 0x40,
  NONE: 0xff,
});

export const SMA_KEY = Object.freeze({
  TIME: Object.freeze({ cmd: 0x02, key: 0x01, name: 'TIME' }),
  TIME_ZONE: Object.freeze({ cmd: 0x02, key: 0x02, name: 'TIME_ZONE' }),
  POWER: Object.freeze({ cmd: 0x02, key: 0x03, name: 'POWER' }),
  HOUR_SYSTEM: Object.freeze({ cmd: 0x02, key: 0x0e, name: 'HOUR_SYSTEM' }),
  IDENTITY: Object.freeze({ cmd: 0x03, key: 0x01, name: 'IDENTITY' }),
  SESSION: Object.freeze({ cmd: 0x03, key: 0x02, name: 'SESSION' }),
});

// Reflected CRC-16/IBM (ARC) lookup table — polynomial 0xA001, matches MessageFactory.CRC16_TABLE
export const SMA_CRC16_TABLE = new Uint16Array(256);
for (let i = 0; i < 256; i += 1) {
  let c = i;
  for (let j = 0; j < 8; j += 1) {
    c = (c & 1) !== 0 ? (c >>> 1) ^ 0xa001 : c >>> 1;
  }
  SMA_CRC16_TABLE[i] = c;
}

export function smaCrc16(bytes, startOffset = 0) {
  let crc = 0x0000;
  for (let i = startOffset; i < bytes.length; i += 1) {
    crc = (crc >>> 8) ^ SMA_CRC16_TABLE[(crc ^ bytes[i]) & 0xff];
  }
  return crc & 0xffff;
}

export function bytesToHex(bytes) {
  const parts = [];
  for (let i = 0; i < bytes.length; i += 1) {
    parts.push(bytes[i].toString(16).toUpperCase().padStart(2, '0'));
  }
  return parts.join(' ');
}

export function buildSmaFrame(ctl, cmd, key, flag, valueBytes = new Uint8Array(0)) {
  const totalLen = 9 + valueBytes.length;
  const payloadLen = 3 + valueBytes.length;
  const frame = new Uint8Array(totalLen);
  frame[0] = SMA_HEADER_MAGIC;
  frame[1] = ctl & 0x01;
  frame[2] = (payloadLen >>> 8) & 0xff;
  frame[3] = payloadLen & 0xff;
  frame[6] = cmd & 0xff;
  frame[7] = key & 0xff;
  frame[8] = flag & 0xff;
  if (valueBytes.length > 0) {
    frame.set(valueBytes, 9);
  }
  const crc = smaCrc16(frame, 6);
  frame[4] = (crc >>> 8) & 0xff;
  frame[5] = crc & 0xff;
  return frame;
}

export function buildTimeReadFrame() {
  return buildSmaFrame(SMA_CTL_REQUEST, SMA_KEY.TIME.cmd, SMA_KEY.TIME.key, SMA_FLAG.READ);
}

// Verified in SmartTimeWatchConnectionImpl.initialize: BleKey.POWER (0x0203), READ (0x10)
export function buildPowerReadFrame() {
  return buildSmaFrame(SMA_CTL_REQUEST, SMA_KEY.POWER.cmd, SMA_KEY.POWER.key, SMA_FLAG.READ);
}

// Verified in BleConnector.bind(): IDENTITY (0x0301, CREATE 0x20), 4-byte BIG_ENDIAN signed int32
export function buildIdentityCreateFrame(identityInt32) {
  if (!Number.isInteger(identityInt32) || identityInt32 < -2147483648 || identityInt32 > 2147483647) {
    throw new Error('Identity integer must be a valid 32-bit signed integer.');
  }
  const buf = new ArrayBuffer(4);
  new DataView(buf).setInt32(0, identityInt32, false); // BIG_ENDIAN
  return buildSmaFrame(
    SMA_CTL_REQUEST,
    SMA_KEY.IDENTITY.cmd,
    SMA_KEY.IDENTITY.key,
    SMA_FLAG.CREATE,
    new Uint8Array(buf)
  );
}

// Generate a cryptographically random 32-bit signed integer for authorized IDENTITY/BIND
export function generateRandomInt32() {
  const arr = new Int32Array(1);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(arr);
  } else {
    arr[0] = (Math.random() * 0x100000000) | 0;
  }
  return arr[0];
}

// Verified in BleDeviceInfo.decode():
//   bytes 0..3: mId (int32 BIG_ENDIAN)
//   followed by 0x00-terminated: mDataKeys (pairs of bytes), mBleName, mBleAddress, mPlatform, ...
export function decodeBleDeviceInfo(payload) {
  if (!payload || payload.length < 4) {
    return null;
  }
  const dv = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  const mId = dv.getInt32(0, false); // BIG_ENDIAN
  const decoder = new TextDecoder('utf-8', { fatal: false });

  let pos = 4;
  const readUntilZero = () => {
    const start = pos;
    while (pos < payload.length && payload[pos] !== 0) pos += 1;
    const slice = payload.slice(start, pos);
    if (pos < payload.length && payload[pos] === 0) pos += 1;
    return slice;
  };

  const dataKeyBytes = pos < payload.length ? readUntilZero() : new Uint8Array(0);
  const bleName = pos < payload.length ? decoder.decode(readUntilZero()) : '';
  const bleAddress = pos < payload.length ? decoder.decode(readUntilZero()).toUpperCase() : '';
  const platform = pos < payload.length ? decoder.decode(readUntilZero()) : '';

  return {
    mId,
    mIdHex: bytesToHex(payload.slice(0, 4)),
    dataKeyCount: Math.floor(dataKeyBytes.length / 2),
    bleName,
    bleAddress,
    platform,
  };
}

// Verified in BleConnector.sendInt32$default(): ByteOrder.BIG_ENDIAN
export function buildSessionFrame(identityInt32) {
  if (!Number.isInteger(identityInt32) || identityInt32 < -2147483648 || identityInt32 > 2147483647) {
    throw new Error('Identity mId must be a valid 32-bit signed integer.');
  }
  const buf = new ArrayBuffer(4);
  new DataView(buf).setInt32(0, identityInt32, false); // BIG_ENDIAN
  return buildSmaFrame(
    SMA_CTL_REQUEST,
    SMA_KEY.SESSION.cmd,
    SMA_KEY.SESSION.key,
    SMA_FLAG.CREATE,
    new Uint8Array(buf)
  );
}

// Verified in BleTimeZone.encode(): offsetMs / 1000 / 60 / 15 (int8). IST (+05:30) => +22 (0x16)
export function buildTimeZoneFrame(offsetMinutes) {
  const quarterHours = Math.trunc(offsetMinutes / 15);
  if (quarterHours < -128 || quarterHours > 127) {
    throw new Error(`Timezone offset out of int8 range: ${offsetMinutes} min.`);
  }
  const value = new Uint8Array([quarterHours & 0xff]);
  return buildSmaFrame(
    SMA_CTL_REQUEST,
    SMA_KEY.TIME_ZONE.cmd,
    SMA_KEY.TIME_ZONE.key,
    SMA_FLAG.UPDATE,
    value
  );
}

// Verified in BleTime.encode(): 6 bytes [year-2000, month(1-12), day(1-31), hour(0-23), min, sec]
export function buildTimeUpdateFrame(date) {
  const yearOffset = date.getFullYear() - 2000;
  if (yearOffset < 0 || yearOffset > 255) {
    throw new Error(`Year ${date.getFullYear()} is outside SMA BleTime range (2000–2255).`);
  }
  const value = new Uint8Array([
    yearOffset,
    date.getMonth() + 1,
    date.getDate(),
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
  ]);
  return buildSmaFrame(
    SMA_CTL_REQUEST,
    SMA_KEY.TIME.cmd,
    SMA_KEY.TIME.key,
    SMA_FLAG.UPDATE,
    value
  );
}

export function verifySmaFrame(frame) {
  if (!frame || frame.length < 9) {
    return { valid: false, reason: `Frame too short (${frame ? frame.length : 0} bytes)` };
  }
  if (frame[0] !== SMA_HEADER_MAGIC) {
    return { valid: false, reason: `Invalid magic byte 0x${frame[0].toString(16).toUpperCase()}` };
  }
  const expectedLen = 6 + ((frame[2] << 8) | frame[3]);
  if (frame.length !== expectedLen) {
    return { valid: false, reason: `Length mismatch (got ${frame.length}, expected ${expectedLen})` };
  }
  const isNack = (frame[1] & SMA_NACK_MASK) !== 0;
  const crcExpected = smaCrc16(frame, 6);
  const crcReceived = (frame[4] << 8) | frame[5];
  if (crcExpected !== crcReceived) {
    return {
      valid: false,
      isNack,
      reason: `CRC mismatch (expected 0x${crcExpected.toString(16).toUpperCase().padStart(4, '0')}, got 0x${crcReceived.toString(16).toUpperCase().padStart(4, '0')})`,
    };
  }
  return {
    valid: true,
    isNack,
    isReply: (frame[1] & SMA_CTL_REPLY) !== 0,
    ctl: frame[1],
    cmd: frame[6],
    key: frame[7],
    flag: frame[8],
    payload: frame.slice(9),
    raw: frame,
  };
}

export function decodeSmaBleTime(payload) {
  if (!payload || payload.length < 6) {
    throw new Error(`BleTime payload too short (${payload ? payload.length : 0} bytes; expected 6).`);
  }
  const pad = (n) => String(n).padStart(2, '0');
  const year = payload[0] + 2000;
  const month = payload[1];
  const day = payload[2];
  const hour = payload[3];
  const minute = payload[4];
  const second = payload[5];
  return `${year}-${pad(month)}-${pad(day)} ${pad(hour)}:${pad(minute)}:${pad(second)}`;
}

// Parse user-provided recovered Identity mId (decimal int32 OR 4-byte hex e.g. "07 5B CD 15" / "0x075BCD15")
export function parseIdentityInput(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Identity mId is required to establish SESSION (0x0302). Random binding is disabled for safety.' };
  }
  // Hex form: "0x..." or 8 hex chars with optional spaces/colons
  const hexClean = trimmed.replace(/^0x/i, '').replace(/[\s:-]/g, '');
  if (/^[0-9a-fA-F]{8}$/.test(hexClean) && (/[a-fA-F]/.test(hexClean) || /^0x/i.test(trimmed) || /[\s:-]/.test(trimmed))) {
    const val = parseInt(hexClean, 16) | 0; // signed int32
    return { ok: true, value: val, format: 'hex' };
  }
  if (/^-?\d+$/.test(trimmed)) {
    const val = Number(trimmed);
    if (!Number.isSafeInteger(val) || val < -2147483648 || val > 2147483647) {
      return { ok: false, error: 'Decimal Identity mId is outside signed 32-bit integer range.' };
    }
    return { ok: true, value: val | 0, format: 'decimal' };
  }
  return { ok: false, error: 'Enter a valid 32-bit signed decimal integer or 4-byte hex string (e.g. 07 5B CD 15).' };
}

// Multi-packet frame assembler matching com.szabh.smable3.component.BleParser
export class SmaFrameAssembler {
  constructor() {
    this.reset();
  }

  reset() {
    this.buffer = new Uint8Array(0);
    this.expectedLen = -1;
  }

  push(chunk) {
    if (!chunk || chunk.length === 0) return null;
    if (this.expectedLen < 0) {
      if (chunk.length < 4 || chunk[0] !== SMA_HEADER_MAGIC) {
        return null;
      }
      const payloadLen = (chunk[2] << 8) | chunk[3];
      this.expectedLen = 6 + payloadLen;
      this.buffer = chunk.slice(0, this.expectedLen);
    } else {
      const copyLen = Math.min(chunk.length, this.expectedLen - this.buffer.length);
      const merged = new Uint8Array(this.buffer.length + copyLen);
      merged.set(this.buffer, 0);
      merged.set(chunk.slice(0, copyLen), this.buffer.length);
      this.buffer = merged;
    }

    if (this.buffer.length >= this.expectedLen) {
      const complete = this.buffer.slice(0, this.expectedLen);
      this.reset();
      return complete;
    }
    return null;
  }
}
