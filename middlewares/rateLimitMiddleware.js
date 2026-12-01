// Konstanta pembatas laju permintaan LLM (jendela 60 detik)
const WINDOW_MS = 60 * 1000;
const MAX_REQUESTS_PER_IP = 10;
const MAX_REQUESTS_GLOBAL = 60;
const CLEANUP_INTERVAL_MS = 60 * 1000;

// Konstanta pembatas percobaan gagal password (jendela 15 menit, maks 5 gagal per pengguna)
const PASSWORD_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_PASSWORD_ATTEMPTS = 5;

const ipBuckets = new Map();
let globalTimestamps = [];
const failedPasswordBuckets = new Map();

// Pembersihan berkala entri yang sudah kedaluwarsa agar memori tidak membengkak
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  const cutoff = now - WINDOW_MS;
  globalTimestamps = globalTimestamps.filter((ts) => ts > cutoff);

  for (const [ip, timestamps] of ipBuckets.entries()) {
    const fresh = timestamps.filter((ts) => ts > cutoff);
    if (fresh.length === 0) {
      ipBuckets.delete(ip);
    } else {
      ipBuckets.set(ip, fresh);
    }
  }

  const passwordCutoff = now - PASSWORD_WINDOW_MS;
  for (const [userKey, timestamps] of failedPasswordBuckets.entries()) {
    const fresh = timestamps.filter((ts) => ts > passwordCutoff);
    if (fresh.length === 0) {
      failedPasswordBuckets.delete(userKey);
    } else {
      failedPasswordBuckets.set(userKey, fresh);
    }
  }
}, CLEANUP_INTERVAL_MS);

if (typeof cleanupTimer.unref === 'function') {
  cleanupTimer.unref();
}

function checkLlmRateLimit(ipAddress) {
  const now = Date.now();
  const cutoff = now - WINDOW_MS;
  const clientIp = ipAddress || 'unknown';

  globalTimestamps = globalTimestamps.filter((ts) => ts > cutoff);
  if (globalTimestamps.length >= MAX_REQUESTS_GLOBAL) {
    return false;
  }

  const currentIpTimestamps = (ipBuckets.get(clientIp) || []).filter((ts) => ts > cutoff);
  if (currentIpTimestamps.length >= MAX_REQUESTS_PER_IP) {
    ipBuckets.set(clientIp, currentIpTimestamps);
    return false;
  }

  currentIpTimestamps.push(now);
  ipBuckets.set(clientIp, currentIpTimestamps);
  globalTimestamps.push(now);
  return true;
}

function isPasswordAttemptBlocked(userId) {
  const userKey = String(userId || 'unknown');
  const cutoff = Date.now() - PASSWORD_WINDOW_MS;
  const fresh = (failedPasswordBuckets.get(userKey) || []).filter((ts) => ts > cutoff);

  if (fresh.length === 0) {
    failedPasswordBuckets.delete(userKey);
    return false;
  }

  failedPasswordBuckets.set(userKey, fresh);
  return fresh.length >= MAX_FAILED_PASSWORD_ATTEMPTS;
}

function recordFailedPasswordAttempt(userId) {
  const userKey = String(userId || 'unknown');
  const now = Date.now();
  const cutoff = now - PASSWORD_WINDOW_MS;
  const fresh = (failedPasswordBuckets.get(userKey) || []).filter((ts) => ts > cutoff);

  fresh.push(now);
  failedPasswordBuckets.set(userKey, fresh);
}

function resetPasswordAttempts(userId) {
  const userKey = String(userId || 'unknown');
  failedPasswordBuckets.delete(userKey);
}

module.exports = {
  WINDOW_MS,
  MAX_REQUESTS_PER_IP,
  MAX_REQUESTS_GLOBAL,
  PASSWORD_WINDOW_MS,
  MAX_FAILED_PASSWORD_ATTEMPTS,
  checkLlmRateLimit,
  isPasswordAttemptBlocked,
  recordFailedPasswordAttempt,
  resetPasswordAttempts
};