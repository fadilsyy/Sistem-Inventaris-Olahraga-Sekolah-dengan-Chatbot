const bcrypt = require('bcryptjs');
const customKeyModel = require('../models/customKeyModel');
const userModel = require('../models/userModel');
const keyCrypto = require('../utils/keyCrypto');
const AppError = require('../utils/AppError');
const {
  isPasswordAttemptBlocked,
  recordFailedPasswordAttempt,
  resetPasswordAttempts
} = require('../middlewares/rateLimitMiddleware');

const ALLOWED_PROVIDERS = new Set(['gemini', 'groq']);
const MAX_API_KEY_LENGTH = 512;

function isCustomKeyFeatureEnabled() {
  return keyCrypto.isSecretConfigured();
}

function formatMaskedStatus(row) {
  if (!row) {
    return { configured: false };
  }

  const decrypted = keyCrypto.decryptKey(row.key_encrypted);
  return {
    configured: true,
    provider: row.provider,
    maskedKey: `****${row.key_last4}`,
    usable: Boolean(decrypted)
  };
}

async function getCustomKeyStatus() {
  const row = await customKeyModel.findCustomKey();
  return formatMaskedStatus(row);
}

async function getDecryptedCustomKey() {
  if (!isCustomKeyFeatureEnabled()) {
    return null;
  }

  const row = await customKeyModel.findCustomKey();
  if (!row) {
    return null;
  }

  const decrypted = keyCrypto.decryptKey(row.key_encrypted);
  if (!decrypted) {
    return null;
  }

  return {
    provider: row.provider,
    apiKey: decrypted
  };
}

function validateSavePayload({ provider, apiKey, password }) {
  if (typeof provider !== 'string' || !ALLOWED_PROVIDERS.has(provider)) {
    throw new AppError('Penyedia harus Gemini atau Groq.', 400);
  }

  if (typeof apiKey !== 'string' || apiKey.length === 0) {
    throw new AppError('API key wajib diisi.', 400);
  }

  if (
    apiKey.length > MAX_API_KEY_LENGTH ||
    /\s/.test(apiKey) ||
    /[\x00-\x1F\x7F]/.test(apiKey)
  ) {
    throw new AppError('Format API key tidak valid.', 400);
  }

  if (typeof password !== 'string' || password.trim().length === 0) {
    throw new AppError('Password akun wajib diisi.', 400);
  }
}

function validateDeletePayload({ password }) {
  if (typeof password !== 'string' || password.trim().length === 0) {
    throw new AppError('Password akun wajib diisi.', 400);
  }
}

async function verifyAccountPassword(userEmail, plainPassword) {
  if (!userEmail) {
    return false;
  }

  const user = await userModel.findByEmail(userEmail);
  if (!user || !user.password_hash) {
    return false;
  }

  return bcrypt.compare(String(plainPassword), user.password_hash);
}

async function saveCustomKey({ provider, apiKey, password, userId, userEmail }) {
  // 1. Validasi bentuk (400)
  validateSavePayload({ provider, apiKey, password });

  // 2. Fitur terkonfigurasi di server (503)
  if (!isCustomKeyFeatureEnabled()) {
    throw new AppError('Fitur API key custom belum dikonfigurasi di server.', 503);
  }

  // 3. Pembatas percobaan password (429)
  if (isPasswordAttemptBlocked(userId)) {
    throw new AppError('Terlalu banyak percobaan password. Silakan coba lagi dalam beberapa menit.', 429);
  }

  // 4. Verifikasi password akun (403)
  const isPasswordValid = await verifyAccountPassword(userEmail, password);
  if (!isPasswordValid) {
    recordFailedPasswordAttempt(userId);
    throw new AppError('Password yang Anda masukkan salah.', 403);
  }
  resetPasswordAttempts(userId);

  // 5. Konflik penyedia (409)
  const existing = await customKeyModel.findCustomKey();
  if (existing && existing.provider !== provider) {
    throw new AppError(
      'Sudah ada key custom untuk penyedia lain. Hapus key yang ada terlebih dahulu sebelum mengganti penyedia.',
      409
    );
  }

  // 6. Enkripsi dan simpan
  const keyLast4 = apiKey.slice(-4);
  const keyEncrypted = keyCrypto.encryptKey(apiKey);
  const savedRow = await customKeyModel.upsertCustomKey({
    provider,
    key_encrypted: keyEncrypted,
    key_last4: keyLast4
  });

  // 7. Respons tersamar seperti GET
  return formatMaskedStatus(savedRow);
}

async function removeCustomKey({ password, userId, userEmail }) {
  // 1. Validasi bentuk (400)
  validateDeletePayload({ password });

  // 2. Pembatas percobaan password (429)
  if (isPasswordAttemptBlocked(userId)) {
    throw new AppError('Terlalu banyak percobaan password. Silakan coba lagi dalam beberapa menit.', 429);
  }

  // 3. Verifikasi password akun (403)
  const isPasswordValid = await verifyAccountPassword(userEmail, password);
  if (!isPasswordValid) {
    recordFailedPasswordAttempt(userId);
    throw new AppError('Password yang Anda masukkan salah.', 403);
  }
  resetPasswordAttempts(userId);

  // 4. Pastikan baris key ada (404)
  const existing = await customKeyModel.findCustomKey();
  if (!existing) {
    throw new AppError('Belum ada key custom yang tersimpan.', 404);
  }

  // 5. Hapus key
  await customKeyModel.deleteCustomKey();
  return { configured: false };
}

module.exports = {
  isCustomKeyFeatureEnabled,
  getCustomKeyStatus,
  getDecryptedCustomKey,
  saveCustomKey,
  removeCustomKey
};