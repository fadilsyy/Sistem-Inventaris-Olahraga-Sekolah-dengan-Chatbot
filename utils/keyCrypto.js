const crypto = require('crypto');
const env = require('../config/env');
const AppError = require('./AppError');

const CIPHER_ALGORITHM = 'aes-256-gcm';
const KEY_FORMAT_VERSION = 'v1';
const IV_LENGTH_BYTES = 12;
const AUTH_TAG_LENGTH_BYTES = 16;
const HEX_SECRET_REGEX = /^[0-9a-fA-F]{64}$/;

function getSecretKeyBuffer() {
  const rawSecret = (env.keyEncryptionSecret || process.env.KEY_ENCRYPTION_SECRET || '').trim();
  if (!HEX_SECRET_REGEX.test(rawSecret)) {
    return null;
  }
  return Buffer.from(rawSecret, 'hex');
}

function isSecretConfigured() {
  return getSecretKeyBuffer() !== null;
}

function encryptKey(plain) {
  const secretBuffer = getSecretKeyBuffer();
  if (!secretBuffer) {
    throw new AppError('Fitur API key custom belum dikonfigurasi di server.', 503);
  }

  if (typeof plain !== 'string' || !plain) {
    throw new AppError('API key wajib diisi.', 400);
  }

  const iv = crypto.randomBytes(IV_LENGTH_BYTES);
  const cipher = crypto.createCipheriv(CIPHER_ALGORITHM, secretBuffer, iv, {
    authTagLength: AUTH_TAG_LENGTH_BYTES
  });

  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [
    KEY_FORMAT_VERSION,
    iv.toString('base64'),
    authTag.toString('base64'),
    encrypted.toString('base64')
  ].join(':');
}

function decryptKey(stored) {
  try {
    const secretBuffer = getSecretKeyBuffer();
    if (!secretBuffer || typeof stored !== 'string' || !stored) {
      return null;
    }

    const parts = stored.split(':');
    if (parts.length !== 4) {
      return null;
    }

    const [version, ivB64, tagB64, cipherB64] = parts;
    if (version !== KEY_FORMAT_VERSION || !ivB64 || !tagB64 || !cipherB64) {
      return null;
    }

    const iv = Buffer.from(ivB64, 'base64');
    const authTag = Buffer.from(tagB64, 'base64');
    const ciphertext = Buffer.from(cipherB64, 'base64');

    if (iv.length !== IV_LENGTH_BYTES || authTag.length !== AUTH_TAG_LENGTH_BYTES || ciphertext.length === 0) {
      return null;
    }

    const decipher = crypto.createDecipheriv(CIPHER_ALGORITHM, secretBuffer, iv, {
      authTagLength: AUTH_TAG_LENGTH_BYTES
    });
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    return decrypted || null;
  } catch (_) {
    return null;
  }
}

module.exports = {
  isSecretConfigured,
  encryptKey,
  decryptKey
};