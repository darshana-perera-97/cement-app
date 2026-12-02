const fs = require('fs').promises;
const path = require('path');

const COLLECTOR_PAYMENT_HOURS_FILE = path.join(
  __dirname,
  '..',
  'data',
  'collectorPaymentHoursSettings.json',
);

const PAYMENT_HOURS_TIME_ZONE = 'Asia/Colombo';

const DEFAULT_COLLECTOR_PAYMENT_HOURS = {
  enabled: false,
  start: '08:00',
  end: '18:00',
};

function normalizeTimeHHMM(raw, fallback) {
  const s = String(raw ?? '').trim();
  const m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!m) return fallback;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return fallback;
  }
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function normalizeCollectorPaymentHoursSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: Boolean(src.enabled),
    start: normalizeTimeHHMM(src.start, DEFAULT_COLLECTOR_PAYMENT_HOURS.start),
    end: normalizeTimeHHMM(src.end, DEFAULT_COLLECTOR_PAYMENT_HOURS.end),
  };
}

async function readCollectorPaymentHoursSettings() {
  try {
    const raw = await fs.readFile(COLLECTOR_PAYMENT_HOURS_FILE, 'utf8');
    const data = JSON.parse(raw);
    return normalizeCollectorPaymentHoursSettings(data);
  } catch (e) {
    if (e.code === 'ENOENT') return { ...DEFAULT_COLLECTOR_PAYMENT_HOURS };
    throw e;
  }
}

async function writeCollectorPaymentHoursSettings(settings) {
  const current = await readCollectorPaymentHoursSettings();
  const src = settings && typeof settings === 'object' ? settings : {};
  const next = normalizeCollectorPaymentHoursSettings({
    ...current,
    ...src,
  });
  await fs.mkdir(path.dirname(COLLECTOR_PAYMENT_HOURS_FILE), { recursive: true });
  await fs.writeFile(COLLECTOR_PAYMENT_HOURS_FILE, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

/** Current clock time in Sri Lanka as HH:MM. */
function colomboTimeHHMM(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: PAYMENT_HOURS_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  let hour = parts.find((p) => p.type === 'hour')?.value || '00';
  const minute = parts.find((p) => p.type === 'minute')?.value || '00';
  if (hour === '24') hour = '00';
  return `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`;
}

/**
 * Inclusive daily window. When end is earlier than start, the window continues past midnight.
 */
function isTimeWithinOpenHours(hm, start, end) {
  const time = normalizeTimeHHMM(hm, '');
  const from = normalizeTimeHHMM(start, '');
  const to = normalizeTimeHHMM(end, '');
  if (!time || !from || !to) return true;
  if (from <= to) return time >= from && time <= to;
  return time >= from || time <= to;
}

/**
 * Collectors marking a payment outside the configured window need admin approval.
 * Returns outside: false when the setting is off.
 */
function collectorMarkedOutsideOpenHours(settings, at = new Date()) {
  const normalized = normalizeCollectorPaymentHoursSettings(settings);
  const recordedTime = colomboTimeHHMM(at);
  if (!normalized.enabled) {
    return {
      outside: false,
      recordedTime,
      openHoursStart: normalized.start,
      openHoursEnd: normalized.end,
    };
  }
  return {
    outside: !isTimeWithinOpenHours(recordedTime, normalized.start, normalized.end),
    recordedTime,
    openHoursStart: normalized.start,
    openHoursEnd: normalized.end,
  };
}

module.exports = {
  COLLECTOR_PAYMENT_HOURS_FILE,
  DEFAULT_COLLECTOR_PAYMENT_HOURS,
  PAYMENT_HOURS_TIME_ZONE,
  normalizeCollectorPaymentHoursSettings,
  readCollectorPaymentHoursSettings,
  writeCollectorPaymentHoursSettings,
  colomboTimeHHMM,
  isTimeWithinOpenHours,
  collectorMarkedOutsideOpenHours,
};
