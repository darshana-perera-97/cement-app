const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const qrcode = require('qrcode');
const { Client, LocalAuth } = require('whatsapp-web.js');
const { readNotificationSettings, isNotificationTypeEnabled } = require('./notificationSettingsStore');
const { readWhatsAppConfig, writeWhatsAppConfig } = require('./whatsappConfigsStore');
const { readCompanyData } = require('./companyDataStore');
const { getBagProducts } = require('./bagProducts');
const { appendSentWhatsapp } = require('./sentWhatsappStore');
const {
  buildBillWhatsApp,
  buildPaymentWhatsApp,
  buildPromotionWhatsApp,
  buildChequeReturnWhatsApp,
  buildOverdueBalanceWhatsApp,
  buildUnloadWhatsApp,
} = require('./whatsappTemplates');

const SESSION_PATH = path.join(__dirname, '..', 'data', 'wwebjs_auth');
const SESSION_DIR = path.join(SESSION_PATH, 'session');
const WEB_CACHE_PATH = path.join(__dirname, '..', '.wwebjs_cache');
/** Cached WA Web build (see backend/.wwebjs_cache). Older builds 404 their JS and never expose Debug.VERSION. */
const WEB_VERSION = '2.3000.1056497149-alpha';
const AUTH_TIMEOUT_MS = 60000;
const CHROME_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36';
const RECONNECT_DELAY_MS = 5000;
const STUCK_RESTORE_TIMEOUT_MS = 90000;

let client = null;
let clientState = 'idle';
let lastQrDataUrl = null;
let lastClientError = null;
let initPromise = null;
let reconnectTimer = null;
let stuckWatchdogTimer = null;
let stateEnteredAt = 0;
let connectionInfo = null;
let lastKnownConnection = null;
/** Bumped whenever the current client is intentionally replaced or stopped. */
let launchToken = 0;
/** Serializes Chrome launch/teardown so two startups cannot share one profile. */
let operationQueue = Promise.resolve();

function normalizeConnectionInfo(info) {
  if (!info || typeof info !== 'object') return null;
  const phone = String(info.phone ?? '').trim();
  const pushname = String(info.pushname ?? '').trim();
  const platform = String(info.platform ?? '').trim();
  const connectedAt = String(info.connectedAt ?? '').trim();
  if (!phone && !pushname && !platform && !connectedAt) return null;
  return { phone, pushname, platform, connectedAt };
}

function readClientConnectionInfo(waClient) {
  const info = waClient?.info;
  if (!info) return null;
  const user = info.wid?.user ? String(info.wid.user) : '';
  return normalizeConnectionInfo({
    phone: user ? `+${user}` : '',
    pushname: info.pushname || '',
    platform: info.platform || '',
    connectedAt: new Date().toISOString(),
  });
}

async function persistConnectionInfo(info) {
  const normalized = normalizeConnectionInfo(info);
  if (!normalized) return;
  lastKnownConnection = normalized;
  try {
    const config = await readWhatsAppConfig();
    await writeWhatsAppConfig({ ...config, lastConnection: normalized });
  } catch (err) {
    console.error('whatsapp persist connection', err);
  }
}

async function loadLastKnownConnection() {
  try {
    const config = await readWhatsAppConfig();
    lastKnownConnection = config.lastConnection || null;
  } catch (err) {
    console.error('whatsapp load last connection', err);
    lastKnownConnection = null;
  }
}

function clearReconnectTimer() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function clearStuckWatchdog() {
  if (stuckWatchdogTimer) {
    clearTimeout(stuckWatchdogTimer);
    stuckWatchdogTimer = null;
  }
}

function markStateEntered(state) {
  if (state === 'initializing' || state === 'authenticated') {
    stateEnteredAt = Date.now();
    scheduleStuckWatchdog();
    return;
  }
  clearStuckWatchdog();
}

function scheduleStuckWatchdog() {
  clearStuckWatchdog();
  stuckWatchdogTimer = setTimeout(() => {
    stuckWatchdogTimer = null;
    if (clientState !== 'initializing' && clientState !== 'authenticated') return;
    const elapsedSec = Math.round((Date.now() - stateEnteredAt) / 1000);
    console.warn(`[whatsapp] stuck in ${clientState} for ${elapsedSec}s — forcing reconnect`);
    restartWhatsAppClient('stuck_watchdog');
  }, STUCK_RESTORE_TIMEOUT_MS);
}

function enqueueOperation(task) {
  const run = operationQueue.then(task, task);
  operationQueue = run.then(
    () => {},
    () => {},
  );
  return run;
}

function isBenignBrowserClose(err) {
  const message = String(err?.message || err || '');
  return (
    message.includes("reading 'close'") ||
    message.includes('Session closed') ||
    message.includes('Target closed') ||
    message.includes('Protocol error')
  );
}

function webVersionCacheFile() {
  return path.join(WEB_CACHE_PATH, `${WEB_VERSION}.html`);
}

function hasLocalWebVersionCache() {
  try {
    return fs.existsSync(webVersionCacheFile());
  } catch (_) {
    return false;
  }
}

async function ensureWebVersionCache() {
  if (hasLocalWebVersionCache()) return;
  const url = `https://raw.githubusercontent.com/wppconnect-team/wa-version/main/html/${WEB_VERSION}.html`;
  console.warn(`[whatsapp] downloading web version ${WEB_VERSION}…`);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`WhatsApp web cache download failed (${res.status})`);
  }
  const html = await res.text();
  if (!html.includes('id="whatsapp-web"')) {
    throw new Error('WhatsApp web cache download was not a WhatsApp Web page');
  }
  fs.mkdirSync(WEB_CACHE_PATH, { recursive: true });
  fs.writeFileSync(webVersionCacheFile(), html);
}

function resolvePuppeteerExecutablePath() {
  const fromEnv = String(process.env.PUPPETEER_EXECUTABLE_PATH || '').trim();
  if (fromEnv) return fromEnv;
  for (const candidate of ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome']) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch (_) {}
  }
  return undefined;
}

function buildWhatsAppClientOptions() {
  const hasLocalCache = hasLocalWebVersionCache();
  if (!hasLocalCache) {
    console.warn(
      `[whatsapp] local web version cache missing for ${WEB_VERSION} — will download on first connect`,
    );
  }
  const executablePath = resolvePuppeteerExecutablePath();
  if (executablePath) {
    console.log(`[whatsapp] using Chrome at ${executablePath}`);
  }
  return {
    authStrategy: new LocalAuth({ dataPath: SESSION_PATH }),
    authTimeoutMs: AUTH_TIMEOUT_MS,
    // Library default is Chrome/101. WhatsApp rejects that, and HeadlessChrome never boots.
    userAgent: CHROME_USER_AGENT,
    webVersion: WEB_VERSION,
    webVersionCache: {
      type: 'local',
      path: WEB_CACHE_PATH,
      // strict: true fails immediately when .wwebjs_cache is not deployed on the server.
      strict: hasLocalCache,
    },
    takeoverOnConflict: true,
    puppeteer: {
      headless: true,
      ...(executablePath ? { executablePath } : {}),
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
      ],
    },
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pageHasMainFrame(page) {
  try {
    return Boolean(page.mainFrame());
  } catch (err) {
    const message = String(err?.message || err || '');
    if (message.includes('Requesting main frame too early')) return false;
    throw err;
  }
}

/**
 * Puppeteer 24 can hand back the first tab before its main frame exists.
 * whatsapp-web.js then calls evaluateOnNewDocument and crashes. Swap in a
 * page that already has a frame, or fail once so reconnect can try again.
 */
async function ensureLaunchedPageReady(browser) {
  const deadline = Date.now() + 8000;
  let lastError = null;
  while (Date.now() < deadline) {
    if (browser.connected === false) {
      throw new Error('Browser closed before the page was ready');
    }
    let existing = [];
    try {
      existing = await browser.pages();
    } catch (err) {
      lastError = err;
      break;
    }
    for (const page of existing) {
      if (pageHasMainFrame(page)) return;
    }
    try {
      const fresh = await browser.newPage();
      if (pageHasMainFrame(fresh)) {
        await Promise.all(existing.map((page) => page.close().catch(() => {})));
        return;
      }
      await fresh.close().catch(() => {});
    } catch (err) {
      lastError = err;
      const message = String(err?.message || err || '');
      if (
        message.includes('Session closed') ||
        message.includes('Target closed') ||
        message.includes('Browser closed')
      ) {
        throw err;
      }
    }
    await sleep(100);
  }
  if (lastError) throw lastError;
  throw new Error('Requesting main frame too early!');
}

let whatsAppRuntimeGuardsInstalled = false;

function installWhatsAppRuntimeGuards() {
  if (whatsAppRuntimeGuardsInstalled) return;
  whatsAppRuntimeGuardsInstalled = true;

  const puppeteer = require('puppeteer');
  const originalLaunch = puppeteer.launch;
  const guardedLaunch = async function guardedLaunch(options) {
    const browser = await originalLaunch(options);
    await ensureLaunchedPageReady(browser);
    return browser;
  };
  guardedLaunch.__waFrameGuard = true;
  puppeteer.launch = guardedLaunch;

  const originalDestroy = Client.prototype.destroy;
  Client.prototype.destroy = async function destroyWithoutBrowser() {
    if (!this.pupBrowser) {
      if (this.authStrategy && typeof this.authStrategy.destroy === 'function') {
        await this.authStrategy.destroy();
      }
      return;
    }
    await originalDestroy.call(this);
  };
}

installWhatsAppRuntimeGuards();

function killOrphanedSessionBrowsers() {
  const userDataArg = `user-data-dir=${SESSION_DIR}`;
  try {
    execSync(`pkill -f '${userDataArg.replace(/'/g, "'\\''")}'`, { stdio: 'ignore' });
  } catch (_) {
    // pkill exits 1 when no matching process is found
  }

  try {
    execSync(`pkill -f '${SESSION_DIR.replace(/'/g, "'\\''")}'`, { stdio: 'ignore' });
  } catch (_) {}

  for (const name of ['SingletonLock', 'SingletonCookie', 'SingletonSocket']) {
    try {
      fs.unlinkSync(path.join(SESSION_DIR, name));
    } catch (_) {}
  }
}

async function prepareSessionForLaunch() {
  killOrphanedSessionBrowsers();
  await sleep(750);
}

let shutdownHandlersRegistered = false;

function registerShutdownHandlers() {
  if (shutdownHandlersRegistered) return;
  shutdownHandlersRegistered = true;

  const shutdown = async (signal) => {
    clearReconnectTimer();
    clearStuckWatchdog();
    console.log(`[whatsapp] shutting down (${signal})…`);
    await destroyClient();
    killOrphanedSessionBrowsers();
  };

  process.once('SIGINT', () => {
    shutdown('SIGINT')
      .catch((err) => console.error('whatsapp shutdown', err))
      .finally(() => process.exit(0));
  });

  process.once('SIGTERM', () => {
    shutdown('SIGTERM')
      .catch((err) => console.error('whatsapp shutdown', err))
      .finally(() => process.exit(0));
  });
}

function isBrowserAlreadyRunningError(err) {
  const message = String(err?.message || err || '');
  return message.includes('browser is already running');
}

function scheduleReconnect(reason) {
  clearReconnectTimer();
  reconnectTimer = setTimeout(async () => {
    reconnectTimer = null;
    try {
      const config = await readWhatsAppConfig();
      if (!config.enabled) return;
      if (
        clientState === 'ready' ||
        clientState === 'qr' ||
        clientState === 'authenticated' ||
        clientState === 'initializing'
      ) {
        return;
      }
      console.log('[whatsapp] reconnecting…', reason || '');
      await startWhatsAppClient();
    } catch (err) {
      console.error('whatsapp reconnect', err);
      scheduleReconnect('retry');
    }
  }, RECONNECT_DELAY_MS);
}

function normalizePhoneForWhatsApp(contactNumber) {
  const digits = String(contactNumber ?? '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('94') && digits.length >= 11) return digits;
  if (digits.startsWith('0') && digits.length >= 9) return `94${digits.slice(1)}`;
  if (digits.length === 9) return `94${digits}`;
  return digits;
}

function getWhatsAppStatus() {
  const activeConnection = clientState === 'ready' ? connectionInfo : null;
  return {
    state: clientState,
    connected: clientState === 'ready',
    qrDataUrl: clientState === 'qr' ? lastQrDataUrl : null,
    connection: activeConnection,
    lastConnection: activeConnection || lastKnownConnection,
    lastError: lastClientError,
  };
}

function isActiveClient(waClient, token) {
  return token === launchToken && client === waClient;
}

function attachClientEvents(waClient, token) {
  waClient.on('qr', async (qr) => {
    if (!isActiveClient(waClient, token) || clientState === 'ready') return;
    clientState = 'qr';
    lastClientError = null;
    markStateEntered('qr');
    try {
      lastQrDataUrl = await qrcode.toDataURL(qr);
    } catch (err) {
      console.error('whatsapp qr encode', err);
      lastQrDataUrl = null;
    }
  });

  waClient.on('authenticated', () => {
    if (!isActiveClient(waClient, token) || clientState === 'ready') return;
    const firstAuth = clientState !== 'authenticated';
    clientState = 'authenticated';
    markStateEntered('authenticated');
    lastQrDataUrl = null;
    if (firstAuth) {
      console.log('[whatsapp] authenticated — waiting for ready…');
    }
  });

  waClient.on('loading_screen', (percent, message) => {
    if (!isActiveClient(waClient, token) || clientState === 'ready') return;
    console.log(`[whatsapp] loading ${percent}%`, message || '');
  });

  waClient.on('ready', async () => {
    if (!isActiveClient(waClient, token) || clientState === 'ready') return;
    clientState = 'ready';
    markStateEntered('ready');
    lastQrDataUrl = null;
    lastClientError = null;
    clearReconnectTimer();
    connectionInfo = readClientConnectionInfo(waClient);
    if (connectionInfo) {
      await persistConnectionInfo(connectionInfo);
    }
    console.log('[whatsapp] client ready', connectionInfo?.phone || '');
  });

  waClient.on('auth_failure', (msg) => {
    if (!isActiveClient(waClient, token)) return;
    clientState = 'auth_failure';
    markStateEntered('auth_failure');
    lastQrDataUrl = null;
    lastClientError = String(msg || 'Authentication failed');
    connectionInfo = null;
    console.error('[whatsapp] auth failure', msg);
    scheduleReconnect('auth_failure');
  });

  waClient.on('disconnected', (reason) => {
    // destroy/restart already dropped this client. Ignore the close it caused.
    if (!isActiveClient(waClient, token)) return;
    clientState = 'disconnected';
    markStateEntered('disconnected');
    lastQrDataUrl = null;
    connectionInfo = null;
    console.warn('[whatsapp] disconnected', reason);
    restartWhatsAppClient(reason || 'disconnected');
  });
}

async function clearSavedWhatsAppSession() {
  await destroyClient();
  try {
    fs.rmSync(SESSION_PATH, { recursive: true, force: true });
  } catch (err) {
    console.error('[whatsapp] clear saved session', err);
  }
  killOrphanedSessionBrowsers();
}

async function safeDestroy(waClient) {
  if (!waClient) return;
  try {
    await waClient.destroy();
  } catch (err) {
    if (!isBenignBrowserClose(err)) {
      console.error('whatsapp destroy', err);
    }
    killOrphanedSessionBrowsers();
  }
}

function invalidateCurrentClient() {
  launchToken += 1;
  const previous = client;
  client = null;
  initPromise = null;
  clearReconnectTimer();
  clearStuckWatchdog();
  return { token: launchToken, previous };
}

async function destroyClient() {
  const { previous } = invalidateCurrentClient();
  clientState = 'idle';
  lastQrDataUrl = null;
  connectionInfo = null;
  killOrphanedSessionBrowsers();
  await enqueueOperation(() => safeDestroy(previous));
}

async function openWhatsAppClient(token) {
  if (token !== launchToken) return null;
  const config = await readWhatsAppConfig();
  if (!config.enabled || token !== launchToken) {
    clientState = 'idle';
    return null;
  }

  await ensureWebVersionCache();
  if (token !== launchToken) return null;

  clientState = 'initializing';
  markStateEntered('initializing');
  lastQrDataUrl = null;
  connectionInfo = null;

  const waClient = new Client(buildWhatsAppClientOptions());
  attachClientEvents(waClient, token);
  client = waClient;

  try {
    await waClient.initialize();
  } catch (err) {
    console.error('whatsapp initialize', err);
    if (token !== launchToken) return null;
    lastClientError = String(err?.message || err || 'Failed to start WhatsApp client');
    if (client === waClient) client = null;
    await safeDestroy(waClient);
    if (isBrowserAlreadyRunningError(err)) {
      await prepareSessionForLaunch();
    }
    if (token !== launchToken) return null;
    clientState = 'disconnected';
    initPromise = null;
    scheduleReconnect('initialize_failed');
    throw err;
  }

  if (token !== launchToken || client !== waClient) {
    await safeDestroy(waClient);
    return null;
  }
  return waClient;
}

function restartWhatsAppClient(reason) {
  const { token, previous } = invalidateCurrentClient();
  // Close Chrome now so an in-flight initialize rejects instead of racing the next launch.
  killOrphanedSessionBrowsers();
  clientState = 'initializing';
  markStateEntered('initializing');
  lastQrDataUrl = null;
  connectionInfo = null;

  const pending = enqueueOperation(async () => {
    await safeDestroy(previous);
    if (token !== launchToken) return null;
    await sleep(750);
    if (token !== launchToken) return null;
    try {
      return await openWhatsAppClient(token);
    } catch (err) {
      if (token !== launchToken) return null;
      if (initPromise === pending && clientState === 'initializing') {
        clientState = 'disconnected';
        initPromise = null;
        lastClientError = String(err?.message || err || 'Failed to start WhatsApp client');
        scheduleReconnect('initialize_failed');
      }
      throw err;
    }
  });
  initPromise = pending;
  pending.catch((err) => {
    console.error('whatsapp restart', reason || '', err);
  });
  return pending;
}

async function startWhatsAppClient() {
  const config = await readWhatsAppConfig();
  if (!config.enabled) {
    await destroyClient();
    return null;
  }

  if (client && (clientState === 'ready' || clientState === 'qr')) {
    return client;
  }

  if (
    initPromise &&
    (clientState === 'initializing' || clientState === 'authenticated' || clientState === 'qr')
  ) {
    return initPromise;
  }

  return restartWhatsAppClient('start');
}

async function applyWhatsAppConfigChange(enabled) {
  if (!enabled) {
    await destroyClient();
    return getWhatsAppStatus();
  }
  restartWhatsAppClient('config');
  return getWhatsAppStatus();
}

async function reconnectWhatsAppClient() {
  const config = await readWhatsAppConfig();
  if (!config.enabled) {
    return { ok: false, error: 'WhatsApp notifications are disabled' };
  }
  lastClientError = null;
  restartWhatsAppClient('manual');
  return { ok: true, status: getWhatsAppStatus() };
}

async function resetWhatsAppSession() {
  const config = await readWhatsAppConfig();
  if (!config.enabled) {
    return { ok: false, error: 'WhatsApp notifications are disabled' };
  }
  lastClientError = null;
  lastKnownConnection = null;
  await clearSavedWhatsAppSession();
  try {
    const next = { ...config, lastConnection: null };
    await writeWhatsAppConfig(next);
  } catch (err) {
    console.error('[whatsapp] clear last connection', err);
  }
  restartWhatsAppClient('session reset');
  return { ok: true, status: getWhatsAppStatus() };
}

async function waitForClientReady(timeoutMs = 120000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (clientState === 'ready') return true;
    if (clientState === 'qr' || clientState === 'auth_failure' || clientState === 'disconnected') {
      return false;
    }
    await sleep(500);
  }
  return clientState === 'ready';
}

async function bootstrapWhatsAppOnStartup() {
  registerShutdownHandlers();
  await loadLastKnownConnection();
  const config = await readWhatsAppConfig();
  if (!config.enabled) {
    console.log('[whatsapp] notifications disabled — skipping startup restore');
    return;
  }
  console.log('[whatsapp] restoring connection on startup…');
  restartWhatsAppClient('startup');
}

async function sendCustomerWhatsApp({ type, customer, record, remainingAmount, referenceId }) {
  const phone = normalizePhoneForWhatsApp(customer?.contactNumber);
  if (!phone) return null;

  const config = await readWhatsAppConfig();
  if (!config.enabled) return null;

  const notificationSettings = await readNotificationSettings();
  if (!isNotificationTypeEnabled(notificationSettings, type)) return null;

  const hideFinancialDetails = Boolean(notificationSettings.hideFinancialDetails);

  const refId =
    referenceId ||
    (record && typeof record === 'object' && record.payment?.id && record.cheque?.id
      ? `${record.payment.id}::${record.cheque.id}`
      : record?.id);

  let built;
  const [company, bagProducts] = await Promise.all([readCompanyData(), getBagProducts()]);
  switch (type) {
    case 'bill':
      built = buildBillWhatsApp({
        customer,
        bill: record,
        remainingAmount,
        company,
        hideFinancialDetails,
        products: bagProducts,
      });
      break;
    case 'payment':
      built = buildPaymentWhatsApp({ customer, payment: record, remainingAmount, company });
      break;
    case 'promotion':
      built = buildPromotionWhatsApp({ customer, promotion: record, company });
      break;
    case 'unload':
      built = buildUnloadWhatsApp({ customer, unload: record, company, products: bagProducts });
      break;
    case 'cheque_return': {
      const payload = record && typeof record === 'object' ? record : {};
      built = buildChequeReturnWhatsApp({
        customer,
        payment: payload.payment,
        cheque: payload.cheque,
        remainingAmount,
        company,
      });
      break;
    }
    case 'overdue_balance': {
      const payload = record && typeof record === 'object' ? record : {};
      built = buildOverdueBalanceWhatsApp({
        customer,
        overdueBills: payload.overdueBills,
        pendingBills: payload.pendingBills,
        totalOverdueAmount: payload.totalOverdueAmount,
        totalPendingAmount: payload.totalPendingAmount,
        shareMode: payload.shareMode,
        company,
      });
      break;
    }
    default:
      return null;
  }

  try {
    await startWhatsAppClient();
    if (!client || clientState !== 'ready') {
      await appendSentWhatsapp({
        type,
        to: phone,
        customerName: customer.name,
        preview: built.preview,
        status: 'failed',
        error: 'WhatsApp is not connected. Scan the QR code in Messages settings.',
        referenceId: refId,
      });
      return { ok: false, error: 'WhatsApp not connected' };
    }

    const chatId = `${phone}@c.us`;
    await client.sendMessage(chatId, built.text);
    await appendSentWhatsapp({
      type,
      to: phone,
      customerName: customer.name,
      preview: built.preview,
      status: 'sent',
      error: null,
      referenceId: refId,
    });
    return { ok: true };
  } catch (err) {
    console.error(`whatsapp notification (${type})`, err);
    await appendSentWhatsapp({
      type,
      to: phone,
      customerName: customer.name,
      preview: built.preview,
      status: 'failed',
      error: err.message || 'Send failed',
      referenceId: refId,
    });
    return { ok: false, error: err.message };
  }
}

function notifyBillWhatsApp(customer, bill, remainingAmount) {
  return sendCustomerWhatsApp({ type: 'bill', customer, record: bill, remainingAmount });
}

function notifyPaymentWhatsApp(customer, payment, remainingAmount) {
  return sendCustomerWhatsApp({ type: 'payment', customer, record: payment, remainingAmount });
}

function notifyPromotionWhatsApp(customer, promotion) {
  return sendCustomerWhatsApp({ type: 'promotion', customer, record: promotion });
}

function notifyUnloadWhatsApp(customer, unload) {
  return sendCustomerWhatsApp({ type: 'unload', customer, record: unload });
}

function notifyChequeReturnWhatsApp(customer, payload) {
  const payment = payload?.payment;
  const cheque = payload?.cheque;
  const referenceId = payment?.id && cheque?.id ? `${payment.id}::${cheque.id}` : payment?.id;
  return sendCustomerWhatsApp({
    type: 'cheque_return',
    customer,
    record: payload,
    remainingAmount: payload?.remainingAmount,
    referenceId,
  });
}

function notifyOverdueBalanceWhatsApp(customer, payload, referenceId) {
  return sendCustomerWhatsApp({
    type: 'overdue_balance',
    customer,
    record: payload,
    referenceId,
  });
}

module.exports = {
  getWhatsAppStatus,
  startWhatsAppClient,
  applyWhatsAppConfigChange,
  reconnectWhatsAppClient,
  resetWhatsAppSession,
  bootstrapWhatsAppOnStartup,
  destroyClient,
  notifyBillWhatsApp,
  notifyPaymentWhatsApp,
  notifyPromotionWhatsApp,
  notifyUnloadWhatsApp,
  notifyChequeReturnWhatsApp,
  notifyOverdueBalanceWhatsApp,
  sendCustomerWhatsApp,
  normalizePhoneForWhatsApp,
};
