const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';

function loadOrCreateSecret() {
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 32) {
    return process.env.AUTH_SECRET;
  }
  if (process.env.VERCEL || process.env.NOW_REGION) {
    // Deterministic fallback across serverless cold starts when AUTH_SECRET env is not yet set
    return crypto
      .createHash('sha256')
      .update(`cityfiber-fiber-df6b4-${ADMIN_USERNAME}-${ADMIN_PASSWORD}`)
      .digest('hex');
  }
  const dataDir = path.join(__dirname, '..', 'data');
  const secretFile = path.join(dataDir, '.auth_secret');
  try {
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const generated = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(48).toString('hex');
  }
}

const TOKEN_SECRET = loadOrCreateSecret();

if (ADMIN_PASSWORD === 'admin123') {
  console.warn(
    '[SECURITY WARNING] Using default ADMIN_PASSWORD. Set ADMIN_USERNAME, ADMIN_PASSWORD, and AUTH_SECRET in environment variables before production deployment.'
  );
}

function safeEqualStrings(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signToken(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(
    JSON.stringify({
      ...payload,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
    })
  ).toString('base64url');
  const signature = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts;
  const expected = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');
  if (signature.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (payload.exp && Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

function requireAdmin(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  const payload = verifyToken(token);
  if (!payload || payload.role !== 'admin') {
    return res.status(401).json({ error: 'Unauthorized. Please log in as admin.' });
  }
  req.admin = payload;
  next();
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, original] = stored.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(Buffer.from(derived), Buffer.from(original));
}

function requireCustomer(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  const payload = verifyToken(token);
  if (!payload || payload.role !== 'customer') {
    return res.status(401).json({ error: 'Please log in to your customer account.' });
  }
  req.customerUser = payload;
  next();
}

module.exports = {
  ADMIN_USERNAME,
  ADMIN_PASSWORD,
  safeEqualStrings,
  signToken,
  verifyToken,
  requireAdmin,
  hashPassword,
  verifyPassword,
  requireCustomer,
};
