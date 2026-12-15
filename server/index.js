const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const express = require('express');
const cors = require('cors');
const { db, isServerless } = require('./db');
const {
  ADMIN_USERNAME,
  ADMIN_PASSWORD,
  safeEqualStrings,
  signToken,
  requireAdmin,
  hashPassword,
  verifyPassword,
  requireCustomer,
} = require('./auth');
const { sendOtpEmail } = require('./mailer');
const {
  syncAllToFirebase,
  loadFromFirebaseToSqlite,
  scheduleFirebaseSync,
  getFirebaseSyncStatus,
} = require('./firebaseSync');

const app = express();
const PORT = process.env.PORT || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

app.disable('x-powered-by');
app.set('trust proxy', 1);

const uploadsDir = path.join(os.tmpdir(), 'cityfiber-uploads');
try {
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
} catch {
  // Ignore on read-only environments
}

const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (allowedOrigins.length > 0) {
        return callback(null, allowedOrigins.includes(origin));
      }
      if (!IS_PROD && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// Security headers (Checklist #15, #16)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

app.use(express.json({ limit: '10mb' }));
app.use('/uploads', express.static(uploadsDir, { dotfiles: 'ignore' }));

// Lightweight in-memory sliding-window rate limiter (Checklist #12)
function createRateLimiter({ windowMs, max, message, label }) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const windowStart = now - windowMs;
    const timestamps = (hits.get(key) || []).filter((t) => t > windowStart);
    if (timestamps.length >= max) {
      console.warn(`[SECURITY][RATE_LIMIT] ${label} blocked IP=${key} path=${req.originalUrl}`);
      return res.status(429).json({ error: message });
    }
    timestamps.push(now);
    hits.set(key, timestamps);
    if (hits.size > 5000) {
      for (const [k, list] of hits.entries()) {
        if (list.every((t) => t <= windowStart)) hits.delete(k);
      }
    }
    next();
  };
}

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  label: 'AUTH',
  message: 'Too many login attempts. Please wait 15 minutes and try again.',
});

const otpLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 6,
  label: 'OTP',
  message: 'Too many OTP requests. Please wait a few minutes before retrying.',
});

const publicLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 40,
  label: 'PUBLIC',
  message: 'Too many requests. Please slow down and try again shortly.',
});

// Real-time SSE broadcast for instant UI updates across Admin & Customer pages
const sseClients = new Set();

function broadcastDataChange() {
  const payload = `data: ${JSON.stringify({ type: 'data_changed', ts: Date.now() })}\n\n`;
  for (const clientRes of sseClients) {
    try {
      clientRes.write(payload);
    } catch {
      sseClients.delete(clientRes);
    }
  }
}

app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  if (isServerless) {
    res.write(`retry: 30000\ndata: ${JSON.stringify({ type: 'connected', ts: Date.now() })}\n\n`);
    return res.end();
  }
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({ type: 'connected', ts: Date.now() })}\n\n`);
  sseClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      sseClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
});

let hydratePromise = null;
let lastHydratedAt = 0;

async function ensureDbReady(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && lastHydratedAt > 0) {
    // Serve warm reads immediately (0ms); refresh quietly in background if older than 20s
    if (now - lastHydratedAt >= 20000 && !hydratePromise) {
      hydratePromise = (async () => {
        try {
          await loadFromFirebaseToSqlite(db);
          lastHydratedAt = Date.now();
        } catch (err) {
          console.error('[Firebase Background Refresh Error]', err?.message || err);
        } finally {
          hydratePromise = null;
        }
      })();
    }
    return;
  }
  if (!hydratePromise) {
    hydratePromise = (async () => {
      try {
        const res = await loadFromFirebaseToSqlite(db);
        if (!res.loaded && lastHydratedAt === 0) {
          await syncAllToFirebase(db, { force: true });
        }
        lastHydratedAt = Date.now();
      } catch (err) {
        console.error('[Firebase Hydrate Error]', err?.message || err);
      } finally {
        hydratePromise = null;
      }
    })();
  }
  await hydratePromise;
}

// Auto-sync all data mutations to Firebase Firestore (fiber-df6b4) + broadcast SSE
app.use('/api', async (req, res, next) => {
  await ensureDbReady(false);
  if (
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
    !req.path.startsWith('/admin/firebase') &&
    !req.path.includes('/login')
  ) {
    const origJson = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode >= 200 && res.statusCode < 400) {
        return syncAllToFirebase(db)
          .then(() => {
            lastHydratedAt = Date.now();
            if (!isServerless) broadcastDataChange();
          })
          .catch((err) => console.error('[Firebase Sync Error]', err?.message || err))
          .finally(() => origJson(body));
      }
      return origJson(body);
    };
  }
  next();
});

function hasValidImageMagicBytes(buf, ext) {
  if (!buf || buf.length < 12) return false;
  if (ext === 'png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (ext === 'jpg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === 'gif') {
    const header = buf.subarray(0, 6).toString('ascii');
    return header === 'GIF87a' || header === 'GIF89a';
  }
  if (ext === 'webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function saveBase64Image(dataUrl) {
  const match = String(dataUrl || '').match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/i);
  if (!match) return null;
  const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length === 0 || buf.length > 5 * 1024 * 1024) return null; // Max 5 MB
  if (!hasValidImageMagicBytes(buf, ext)) return null;
  // Store banner image as data URL so both localhost and Vercel persist it in Firebase Firestore
  return dataUrl;
  const filename = `banner-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const filePath = path.join(uploadsDir, filename);
  fs.writeFileSync(filePath, buf);
  return `/uploads/${filename}`;
}

function isSafePublicUrl(rawUrl, { allowHash = false } = {}) {
  const val = String(rawUrl || '').trim();
  if (!val) return true;
  if (allowHash && val.startsWith('#')) return true;
  if (val.startsWith('/') && !val.startsWith('//')) return true;
  try {
    const parsed = new URL(val);
    if (!['https:', 'http:'].includes(parsed.protocol)) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function parsePlan(row) {
  if (!row) return null;
  let benefits = [];
  let pricing_tiers = {};
  try {
    benefits = JSON.parse(row.benefits || '[]');
  } catch {
    benefits = [];
  }
  try {
    pricing_tiers = JSON.parse(row.pricing_tiers || '{}');
  } catch {
    pricing_tiers = {};
  }
  return {
    ...row,
    benefits,
    pricing_tiers,
    category: row.category || 'wifi_only',
    router_badge: row.router_badge || '',
    ott_summary: row.ott_summary || '',
    upstream_cost: Number(row.upstream_cost || 0),
    post_fup_speed: row.post_fup_speed || '',
    is_coming_soon: Boolean(row.is_coming_soon),
    is_truly_unlimited: Boolean(row.is_truly_unlimited),
    is_popular: Boolean(row.is_popular),
    is_active: Boolean(row.is_active),
  };
}

function getSettingsObject() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const obj = {};
  for (const r of rows) {
    obj[r.key] = r.value;
  }
  return obj;
}

function addMonths(dateStr, count = 1) {
  const base = dateStr ? new Date(`${dateStr}T00:00:00Z`) : new Date();
  if (Number.isNaN(base.getTime())) {
    const fallback = new Date();
    fallback.setUTCMonth(fallback.getUTCMonth() + count);
    return fallback.toISOString().slice(0, 10);
  }
  base.setUTCMonth(base.getUTCMonth() + Number(count || 1));
  return base.toISOString().slice(0, 10);
}

function addOneMonth(dateStr) {
  return addMonths(dateStr, 1);
}

function generateCustomerCode() {
  const row = db.prepare('SELECT MAX(id) AS maxId FROM customers').get();
  const nextNum = 1001 + (row?.maxId || 0);
  return `NF-${nextNum}`;
}

function computePlanTenureTotal(basePrice, pricingTiersJson, months = 1, settings = null) {
  let tiers = {};
  try {
    tiers = typeof pricingTiersJson === 'string' ? JSON.parse(pricingTiersJson || '{}') : (pricingTiersJson || {});
  } catch {
    tiers = {};
  }
  const m = Math.max(1, Number(months || 1));
  const monthlyRate = Number(tiers[String(m)] ?? basePrice ?? 0);
  const baseTotal = monthlyRate * m;
  const s = settings || getSettingsObject();
  const gstOn = s.gst_enabled !== 'false';
  const gstRate = Number(s.gst_rate ?? 18);
  return gstOn ? Math.round(baseTotal * (1 + gstRate / 100)) : Math.round(baseTotal);
}

function syncOverdueCustomers() {
  const today = new Date().toISOString().slice(0, 10);
  const settings = getSettingsObject();

  // 0. Auto-apply any scheduled plan upgrades whose current due date has arrived
  const dueUpgrades = db
    .prepare(`
      SELECT c.id, c.upcoming_plan_id, c.upcoming_plan_months, c.upcoming_plan_paid, c.next_due_date,
             up.price AS upcoming_price, up.pricing_tiers AS upcoming_pricing_tiers
      FROM customers c
      JOIN plans up ON c.upcoming_plan_id = up.id
      WHERE c.upcoming_plan_id IS NOT NULL AND c.next_due_date <= ? AND c.status != 'cancelled'
    `)
    .all(today);

  const applyUpgradePaid = db.prepare(`
    UPDATE customers
    SET plan_id = ?, billing_months = ?, payment_status = 'paid', amount_due = 0, next_due_date = ?,
        upcoming_plan_id = NULL, upcoming_plan_months = 1, upcoming_plan_paid = 0, upcoming_plan_note = ''
    WHERE id = ?
  `);
  const applyUpgradeUnpaid = db.prepare(`
    UPDATE customers
    SET plan_id = ?, billing_months = ?, payment_status = 'pending', amount_due = ?,
        upcoming_plan_id = NULL, upcoming_plan_months = 1, upcoming_plan_paid = 0, upcoming_plan_note = ''
    WHERE id = ?
  `);

  for (const u of dueUpgrades) {
    const upMonths = Math.max(1, Number(u.upcoming_plan_months || 1));
    if (u.upcoming_plan_paid) {
      const nextDue = addMonths(u.next_due_date, upMonths);
      applyUpgradePaid.run(u.upcoming_plan_id, upMonths, nextDue, u.id);
    } else {
      const renewalDue = computePlanTenureTotal(u.upcoming_price, u.upcoming_pricing_tiers, upMonths, settings);
      applyUpgradeUnpaid.run(u.upcoming_plan_id, upMonths, renewalDue, u.id);
    }
  }

  // 1. Any pending customer past due date becomes overdue
  db.prepare(`
    UPDATE customers
    SET payment_status = 'overdue'
    WHERE payment_status = 'pending' AND next_due_date < ? AND status != 'cancelled'
  `).run(today);

  // 2. Any active/suspended customer whose prepaid cycle expired (paid, but next_due_date < today)
  //    rolls into overdue with their full cycle price (1m/3m/6m/etc.) so nobody is ever missed
  const expiredPaid = db
    .prepare(`
      SELECT c.id, c.billing_months, p.price AS plan_price, p.pricing_tiers AS plan_pricing_tiers
      FROM customers c
      LEFT JOIN plans p ON c.plan_id = p.id
      WHERE c.status NOT IN ('disconnected', 'cancelled')
        AND c.payment_status = 'paid'
        AND c.next_due_date < ?
    `)
    .all(today);

  const markExpired = db.prepare(`
    UPDATE customers
    SET payment_status = 'overdue',
        amount_due = CASE WHEN amount_due > 0 THEN amount_due ELSE ? END
    WHERE id = ?
  `);
  for (const row of expiredPaid) {
    markExpired.run(
      computePlanTenureTotal(row.plan_price, row.plan_pricing_tiers, row.billing_months || 1, settings),
      row.id
    );
  }
}

function enrichCustomerRow(row) {
  const todayMs = Date.parse(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  const dueMs = Date.parse(`${row.next_due_date}T00:00:00Z`);
  const days_until_due = Number.isNaN(dueMs)
    ? null
    : Math.round((dueMs - todayMs) / 86400000);
  const billing_months = Math.max(1, Number(row.billing_months || 1));
  const upcoming_total = row.upcoming_plan_id
    ? computePlanTenureTotal(
        row.upcoming_plan_price,
        row.upcoming_pricing_tiers,
        row.upcoming_plan_months || 1
      )
    : 0;
  return { ...row, days_until_due, billing_months, upcoming_total };
}

// ==========================================
// PUBLIC API (Customer-facing website)
// ==========================================

app.get('/api/public/config', (req, res) => {
  const rawSettings = getSettingsObject();
  const publicSettings = {
    brand_name: rawSettings.brand_name,
    brand_tagline: rawSettings.brand_tagline,
    currency_symbol: rawSettings.currency_symbol,
    support_phone: rawSettings.support_phone,
    support_email: rawSettings.support_email,
    service_areas: rawSettings.service_areas,
    company_gstin: rawSettings.company_gstin || '',
    company_address: rawSettings.company_address || '',
    serviceable_pincodes: rawSettings.serviceable_pincodes || '',
    gst_enabled: rawSettings.gst_enabled !== 'false',
    gst_rate: Number(rawSettings.gst_rate ?? 18),
    upi_id: rawSettings.upi_id || '',
    upi_name: rawSettings.upi_name || rawSettings.brand_name || 'CityFiber',
    maintenance_enabled: rawSettings.maintenance_enabled === 'true',
    maintenance_message: rawSettings.maintenance_message || '',
    razorpay_enabled: rawSettings.razorpay_enabled === 'true',
    razorpay_key_id: rawSettings.razorpay_enabled === 'true' ? rawSettings.razorpay_key_id || '' : '',
  };
  const plans = db
    .prepare('SELECT * FROM plans WHERE is_active = 1 ORDER BY speed_mbps ASC')
    .all()
    .map(parsePlan);
  const banners = db
    .prepare('SELECT * FROM banners WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')
    .all()
    .map((b) => ({ ...b, is_active: Boolean(b.is_active) }));
  res.json({ settings: publicSettings, plans, banners });
});

app.post('/api/public/leads', publicLimiter, (req, res) => {
  const {
    name,
    phone,
    alternate_phone = '',
    email = '',
    address = '',
    flat_floor = '',
    building = '',
    landmark = '',
    pincode = '',
    property_type = '',
    map_link = '',
    preferred_date = '',
    preferred_slot = '',
    tenure_months = '',
    area = '',
    plan_id = null,
    notes = '',
  } = req.body || {};

  const combinedAddress = [flat_floor, building, address, landmark ? `Near ${landmark}` : '', pincode ? `PIN: ${pincode}` : '']
    .map((s) => String(s || '').trim())
    .filter(Boolean)
    .join(', ');

  if (!name || !String(name).trim() || !phone || !String(phone).trim() || !combinedAddress) {
    return res.status(400).json({ error: 'Name, phone number, and installation address are required.' });
  }

  const rawSettings = getSettingsObject();
  const allowedPins = String(rawSettings.serviceable_pincodes || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (allowedPins.length > 0 && pincode && !allowedPins.includes(String(pincode).trim())) {
    return res.status(400).json({
      error: `Fiber connection is currently not available for PIN code ${String(pincode).trim()}. Serviceable PIN codes: ${allowedPins.join(', ')}.`,
    });
  }

  const noteParts = [
    tenure_months ? `Tenure: ${tenure_months} months` : '',
    property_type ? `Property: ${property_type}` : '',
    alternate_phone ? `Alt Phone: ${alternate_phone}` : '',
    preferred_date ? `Preferred Date: ${preferred_date}` : '',
    preferred_slot ? `Slot: ${preferred_slot}` : '',
    map_link ? `Map: ${map_link}` : '',
    notes ? String(notes).trim() : '',
  ].filter(Boolean);

  let validPlanId = null;
  if (plan_id) {
    const plan = db.prepare('SELECT id FROM plans WHERE id = ?').get(Number(plan_id));
    if (plan) validPlanId = plan.id;
  }

  const result = db
    .prepare(`
      INSERT INTO leads (name, phone, email, address, area, plan_id, notes, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'new')
    `)
    .run(
      String(name).trim(),
      String(phone).trim(),
      String(email).trim(),
      combinedAddress,
      String(area).trim(),
      validPlanId,
      noteParts.join(' | ')
    );

  const created = db
    .prepare(`
      SELECT l.*, p.name AS plan_name, p.speed_mbps, p.price AS plan_price
      FROM leads l
      LEFT JOIN plans p ON l.plan_id = p.id
      WHERE l.id = ?
    `)
    .get(result.lastInsertRowid);

  res.status(201).json({
    message: 'Thank you! Your interest has been registered. Our team will contact you shortly.',
    lead: created,
  });
});

app.get('/api/public/customer-lookup', (req, res) => {
  const customerCode = String(req.query.customer_code || '').trim();
  const phone = String(req.query.phone || '').trim();
  if (!customerCode || !phone) {
    return res.status(400).json({
      error: 'Please enter both your Customer ID and registered phone number.',
    });
  }

  const customer = db
    .prepare(`
      SELECT c.customer_code, c.name, c.status, c.payment_status, c.amount_due, c.next_due_date, c.last_paid_date,
             c.upcoming_plan_id, c.upcoming_plan_months, c.upcoming_plan_paid,
             p.name AS plan_name, p.speed_mbps, p.upload_mbps, p.price AS plan_price, p.data_limit,
             up.name AS upcoming_plan_name, up.speed_mbps AS upcoming_speed_mbps
      FROM customers c
      LEFT JOIN plans p ON c.plan_id = p.id
      LEFT JOIN plans up ON c.upcoming_plan_id = up.id
      WHERE LOWER(c.customer_code) = LOWER(?) AND c.phone = ?
      LIMIT 1
    `)
    .get(customerCode, phone);

  if (!customer) {
    return res.status(404).json({
      error: 'No matching subscriber found. Please verify both your Customer ID and registered phone number.',
    });
  }

  res.json({ customer });
});

// ==========================================
// PUBLIC SUPPORT TICKETS (Submit & Track)
// ==========================================

function generateTicketNo() {
  const row = db.prepare('SELECT MAX(id) AS maxId FROM support_tickets').get();
  return `TKT-${1001 + (row?.maxId || 0)}`;
}

app.post('/api/public/tickets', publicLimiter, (req, res) => {
  const { name, phone, customer_code = '', issue_type = 'No Internet', description } = req.body || {};
  if (!name || !String(name).trim() || !phone || !String(phone).trim() || !description || !String(description).trim()) {
    return res.status(400).json({ error: 'Name, phone number, and complaint description are required.' });
  }

  const cleanPhone = String(phone).trim();
  const cleanCode = String(customer_code || '').trim();
  const phoneDigits = cleanPhone.replace(/\D/g, '');
  const last10 = phoneDigits.length >= 10 ? phoneDigits.slice(-10) : phoneDigits;

  let matchedCustomer = null;
  if (last10) {
    const candidates = cleanCode
      ? db
          .prepare('SELECT id, customer_code, name, phone, status FROM customers WHERE LOWER(customer_code) = LOWER(?)')
          .all(cleanCode)
      : db.prepare('SELECT id, customer_code, name, phone, status FROM customers').all();

    matchedCustomer = candidates.find((c) => {
      const cDigits = String(c.phone || '').replace(/\D/g, '');
      const cLast10 = cDigits.length >= 10 ? cDigits.slice(-10) : cDigits;
      return c.phone === cleanPhone || (last10 && cLast10 === last10);
    });
  }

  if (!matchedCustomer || matchedCustomer.status === 'cancelled') {
    return res.status(403).json({
      error:
        'Only registered active customers can raise a support ticket. Please check your registered mobile number and Customer ID.',
    });
  }

  const ticketNo = generateTicketNo();
  const result = db
    .prepare(`
      INSERT INTO support_tickets (ticket_no, customer_id, customer_code, name, phone, issue_type, description, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'logged')
    `)
    .run(
      ticketNo,
      matchedCustomer.id,
      matchedCustomer.customer_code,
      matchedCustomer.name || String(name).trim(),
      matchedCustomer.phone || cleanPhone,
      String(issue_type).trim(),
      String(description).trim()
    );

  const ticket = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json({ ticket });
});

app.get('/api/public/tickets/track', publicLimiter, (req, res) => {
  const ticketNo = String(req.query.ticket_no || '').trim();
  const phone = String(req.query.phone || '').trim();
  if (!ticketNo || !phone) {
    return res.status(400).json({ error: 'Please enter both your Ticket Number and Phone Number.' });
  }

  const ticket = db
    .prepare(`
      SELECT ticket_no, customer_code, name, issue_type, description, status, assigned_to, resolution_notes, created_at, updated_at
      FROM support_tickets
      WHERE LOWER(ticket_no) = LOWER(?) AND phone = ?
      LIMIT 1
    `)
    .get(ticketNo, phone);

  if (!ticket) {
    return res.status(404).json({
      error: 'No complaint found matching that Ticket Number and Phone Number.',
    });
  }
  res.json({ ticket });
});

// ==========================================
// CUSTOMER QUICK PAY & SELF-SERVICE AUTH
// ==========================================

function findMatchingSubscriberId(email, phone) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPhone = String(phone || '').trim();
  const row = db
    .prepare("SELECT id FROM customers WHERE (email IS NOT NULL AND email != '' AND LOWER(email) = ?) OR phone = ? LIMIT 1")
    .get(cleanEmail, cleanPhone);
  return row ? row.id : null;
}

app.post('/api/customer/send-otp', otpLimiter, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const purpose = req.body?.purpose === 'reset' ? 'reset' : 'signup';

  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const existing = db.prepare('SELECT id FROM customer_accounts WHERE LOWER(email) = ?').get(email);
  if (purpose === 'signup' && existing) {
    return res.status(409).json({ error: 'An account with this email already exists. Please log in.' });
  }
  if (purpose === 'reset' && !existing) {
    return res.status(404).json({ error: 'No customer account found with this email.' });
  }

  const otp = String(Math.floor(100000 + Math.random() * 900000));
  const expiresAt = Date.now() + 10 * 60 * 1000;

  db.prepare('UPDATE email_otps SET used = 1 WHERE LOWER(email) = ? AND purpose = ?').run(email, purpose);
  db.prepare('INSERT INTO email_otps (email, purpose, otp_code, expires_at) VALUES (?, ?, ?, ?)').run(
    email,
    purpose,
    otp,
    expiresAt
  );

  try {
    const settings = getSettingsObject();
    const mailResult = await sendOtpEmail({
      to: email,
      otp,
      purpose,
      brandName: settings.brand_name || 'CityFiber',
    });

    res.json({
      message: mailResult.sentViaSmtp
        ? `Verification OTP sent to ${email}.`
        : `OTP generated (configure SMTP in Admin Settings to send real emails).`,
      sent_via_smtp: mailResult.sentViaSmtp,
      ...(!IS_PROD && mailResult.devOtp ? { dev_otp: mailResult.devOtp } : {}),
    });
  } catch (err) {
    console.error('Email OTP error:', err);
    res.status(500).json({ error: 'Failed to send OTP email. Check SMTP settings in Admin Panel.' });
  }
});

app.post('/api/customer/register', otpLimiter, (req, res) => {
  const { name, phone, email, password, otp } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();

  if (!name || !phone || !cleanEmail || !password || !otp) {
    return res.status(400).json({ error: 'Name, phone, email, password, and OTP are required.' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const existing = db.prepare('SELECT id FROM customer_accounts WHERE LOWER(email) = ?').get(cleanEmail);
  if (existing) {
    return res.status(409).json({ error: 'Account already exists. Please log in.' });
  }

  const otpRow = db
    .prepare(`
      SELECT * FROM email_otps
      WHERE LOWER(email) = ? AND purpose = 'signup' AND otp_code = ? AND used = 0
      ORDER BY id DESC LIMIT 1
    `)
    .get(cleanEmail, String(otp).trim());

  if (!otpRow) {
    return res.status(400).json({ error: 'Invalid OTP code.' });
  }
  if (Date.now() > otpRow.expires_at) {
    return res.status(400).json({ error: 'OTP has expired. Please request a new one.' });
  }

  const subscriberId = findMatchingSubscriberId(cleanEmail, phone);
  const passwordHash = hashPassword(password);

  const result = db
    .prepare(`
      INSERT INTO customer_accounts (name, email, phone, password_hash, customer_id, is_verified)
      VALUES (?, ?, ?, ?, ?, 1)
    `)
    .run(String(name).trim(), cleanEmail, String(phone).trim(), passwordHash, subscriberId);

  db.prepare('UPDATE email_otps SET used = 1 WHERE id = ?').run(otpRow.id);

  const account = db
    .prepare('SELECT id, name, email, phone, customer_id FROM customer_accounts WHERE id = ?')
    .get(result.lastInsertRowid);

  const token = signToken({ accountId: account.id, email: account.email, role: 'customer' });
  res.status(201).json({ token, account });
});

app.post('/api/customer/login', authLimiter, (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const account = db.prepare('SELECT * FROM customer_accounts WHERE LOWER(email) = ?').get(email);
  if (!account || !verifyPassword(password, account.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  if (!account.customer_id) {
    const matched = findMatchingSubscriberId(account.email, account.phone);
    if (matched) {
      db.prepare('UPDATE customer_accounts SET customer_id = ? WHERE id = ?').run(matched, account.id);
      account.customer_id = matched;
    }
  }

  const token = signToken({ accountId: account.id, email: account.email, role: 'customer' });
  res.json({
    token,
    account: {
      id: account.id,
      name: account.name,
      email: account.email,
      phone: account.phone,
      customer_id: account.customer_id,
    },
  });
});

app.post('/api/customer/reset-password', otpLimiter, (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const otp = String(req.body?.otp || '').trim();
  const newPassword = String(req.body?.new_password || '');

  if (!email || !otp || newPassword.length < 6) {
    return res.status(400).json({ error: 'Valid email, OTP, and password (min 6 chars) are required.' });
  }

  const otpRow = db
    .prepare(`
      SELECT * FROM email_otps
      WHERE LOWER(email) = ? AND purpose = 'reset' AND otp_code = ? AND used = 0
      ORDER BY id DESC LIMIT 1
    `)
    .get(email, otp);

  if (!otpRow || Date.now() > otpRow.expires_at) {
    return res.status(400).json({ error: 'Invalid or expired OTP code.' });
  }

  db.prepare('UPDATE email_otps SET used = 1 WHERE id = ?').run(otpRow.id);
  db.prepare('UPDATE customer_accounts SET password_hash = ? WHERE LOWER(email) = ?').run(
    hashPassword(newPassword),
    email
  );

  res.json({ message: 'Password updated successfully. You can now log in.' });
});

app.get('/api/customer/portal', requireCustomer, (req, res) => {
  const account = db
    .prepare('SELECT id, name, email, phone, customer_id, created_at FROM customer_accounts WHERE id = ?')
    .get(req.customerUser.accountId);
  if (!account) return res.status(404).json({ error: 'Account not found.' });

  if (!account.customer_id) {
    const matched = findMatchingSubscriberId(account.email, account.phone);
    if (matched) {
      db.prepare('UPDATE customer_accounts SET customer_id = ? WHERE id = ?').run(matched, account.id);
      account.customer_id = matched;
    }
  }

  let subscriber = null;
  let payments = [];
  let tickets = [];
  let equipment = [];

  if (account.customer_id) {
    subscriber = db
      .prepare(`
        SELECT c.*, p.name AS plan_name, p.speed_mbps, p.upload_mbps, p.price AS plan_price, p.data_limit, p.billing_cycle,
               up.name AS upcoming_plan_name, up.speed_mbps AS upcoming_speed_mbps, up.price AS upcoming_plan_price
        FROM customers c
        LEFT JOIN plans p ON c.plan_id = p.id
        LEFT JOIN plans up ON c.upcoming_plan_id = up.id
        WHERE c.id = ?
      `)
      .get(account.customer_id);

    payments = db
      .prepare(`
        SELECT pay.*, p.name AS plan_name, p.speed_mbps,
               c.name AS customer_name, c.customer_code, c.phone AS customer_phone,
               c.email AS customer_email, c.address AS customer_address, c.area AS customer_area,
               c.next_due_date, c.security_deposit AS customer_security_deposit,
               c.deposit_status AS customer_deposit_status
        FROM payments pay
        JOIN customers c ON pay.customer_id = c.id
        LEFT JOIN plans p ON pay.plan_id = p.id
        WHERE pay.customer_id = ?
        ORDER BY pay.paid_at DESC, pay.id DESC
      `)
      .all(account.customer_id);

    tickets = db
      .prepare(`
        SELECT * FROM support_tickets
        WHERE customer_id = ? OR (phone != '' AND phone = ?)
        ORDER BY id DESC
      `)
      .all(account.customer_id, subscriber?.phone || account.phone || '');

    equipment = db
      .prepare('SELECT * FROM customer_equipment WHERE customer_id = ? ORDER BY id DESC')
      .all(account.customer_id);
  }

  const plans = db
    .prepare('SELECT * FROM plans WHERE is_active = 1 ORDER BY speed_mbps ASC')
    .all()
    .map(parsePlan);

  res.json({ account, subscriber, payments, tickets, equipment, plans });
});

app.post('/api/customer/tickets', requireCustomer, (req, res) => {
  const { issue_type = 'No Internet', description } = req.body || {};
  if (!description || !String(description).trim()) {
    return res.status(400).json({ error: 'Please describe the problem.' });
  }

  const account = db
    .prepare('SELECT id, name, email, phone, customer_id FROM customer_accounts WHERE id = ?')
    .get(req.customerUser.accountId);
  if (!account) return res.status(404).json({ error: 'Account not found.' });

  let customerId = account.customer_id;
  if (!customerId) {
    customerId = findMatchingSubscriberId(account.email, account.phone);
    if (customerId) {
      db.prepare('UPDATE customer_accounts SET customer_id = ? WHERE id = ?').run(customerId, account.id);
    }
  }

  const subscriber = customerId
    ? db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId)
    : null;

  if (!subscriber || subscriber.status === 'cancelled') {
    return res.status(403).json({
      error: 'Only active registered subscribers can raise a support ticket.',
    });
  }

  const ticketNo = generateTicketNo();
  const result = db
    .prepare(`
      INSERT INTO support_tickets (ticket_no, customer_id, customer_code, name, phone, issue_type, description, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'logged')
    `)
    .run(
      ticketNo,
      subscriber.id,
      subscriber.customer_code,
      subscriber.name,
      subscriber.phone,
      String(issue_type).trim(),
      String(description).trim()
    );

  const ticket = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json({ ticket });
});

app.post('/api/customer/razorpay/create-order', requireCustomer, async (req, res) => {
  const settings = getSettingsObject();
  if (settings.razorpay_enabled !== 'true' || !settings.razorpay_key_id || !settings.razorpay_key_secret) {
    return res.status(503).json({
      error: 'Online Razorpay payments are not enabled yet. Please pay via UPI/Cash and contact support.',
    });
  }

  const account = db
    .prepare('SELECT * FROM customer_accounts WHERE id = ?')
    .get(req.customerUser.accountId);
  if (!account || !account.customer_id) {
    return res.status(400).json({ error: 'No active broadband subscriber profile linked to your account yet.' });
  }

  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(account.customer_id);
  if (!customer) return res.status(404).json({ error: 'Subscriber record not found.' });

  const plan = customer.plan_id ? db.prepare('SELECT * FROM plans WHERE id = ?').get(customer.plan_id) : null;
  const gstEnabled = settings.gst_enabled !== 'false';
  const gstRate = Number(settings.gst_rate ?? 18);
  const planWithGst = plan?.price
    ? gstEnabled
      ? Math.round(Number(plan.price) * (1 + gstRate / 100))
      : Math.round(Number(plan.price))
    : 0;
  const amount = Number(customer.amount_due) > 0 ? Number(customer.amount_due) : planWithGst;
  if (amount <= 0) {
    return res.status(400).json({ error: 'Payment amount must be greater than zero.' });
  }

  try {
    const auth = Buffer.from(`${settings.razorpay_key_id}:${settings.razorpay_key_secret}`).toString('base64');
    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: Math.round(amount * 100), // paise
        currency: 'INR',
        receipt: `${customer.customer_code}-${Date.now()}`,
        notes: {
          customer_id: String(customer.id),
          customer_code: customer.customer_code,
        },
      }),
    });
    const order = await rzpRes.json();
    if (!rzpRes.ok) {
      return res.status(502).json({ error: order?.error?.description || 'Failed to create Razorpay order.' });
    }
    res.json({ order, key_id: settings.razorpay_key_id, amount });
  } catch (err) {
    res.status(500).json({ error: 'Could not reach Razorpay API.' });
  }
});

app.post('/api/customer/razorpay/verify', requireCustomer, async (req, res) => {
  const settings = getSettingsObject();
  if (settings.razorpay_enabled !== 'true' || !settings.razorpay_key_id || !settings.razorpay_key_secret) {
    return res.status(503).json({ error: 'Online Razorpay payments are not enabled yet.' });
  }

  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return res.status(400).json({ error: 'Missing Razorpay payment verification fields.' });
  }

  const expected = crypto
    .createHmac('sha256', settings.razorpay_key_secret)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest('hex');

  if (!safeEqualStrings(expected, String(razorpay_signature))) {
    return res.status(400).json({ error: 'Payment signature verification failed.' });
  }

  // Idempotency guard: prevent duplicate recording of the same Razorpay payment ID
  const duplicate = db
    .prepare("SELECT id FROM payments WHERE method = 'Razorpay' AND reference = ? LIMIT 1")
    .get(String(razorpay_payment_id));
  if (duplicate) {
    return res.json({ message: 'Payment already verified and recorded.', reference: razorpay_payment_id });
  }

  const account = db
    .prepare('SELECT * FROM customer_accounts WHERE id = ?')
    .get(req.customerUser.accountId);
  if (!account || !account.customer_id) {
    return res.status(400).json({ error: 'No subscriber profile linked.' });
  }

  // Server-side verification against Razorpay Orders API (Checklist #24)
  let verifiedAmount = 0;
  try {
    const auth = Buffer.from(`${settings.razorpay_key_id}:${settings.razorpay_key_secret}`).toString('base64');
    const orderRes = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(razorpay_order_id)}`, {
      headers: { Authorization: `Basic ${auth}` },
    });
    const orderData = await orderRes.json();
    if (!orderRes.ok || orderData.currency !== 'INR' || orderData.status !== 'paid') {
      return res.status(400).json({ error: 'Razorpay order is not marked as paid in INR.' });
    }
    if (orderData.notes?.customer_id && String(orderData.notes.customer_id) !== String(account.customer_id)) {
      return res.status(403).json({ error: 'Order does not belong to your subscriber account.' });
    }
    verifiedAmount = Math.round(Number(orderData.amount_paid || orderData.amount || 0) / 100);
  } catch {
    return res.status(502).json({ error: 'Could not verify payment with Razorpay API.' });
  }

  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(account.customer_id);
  const plan = customer.plan_id ? db.prepare('SELECT * FROM plans WHERE id = ?').get(customer.plan_id) : null;
  const paidAmount = verifiedAmount > 0 ? verifiedAmount : Number(customer.amount_due || 0);
  const upstreamShare =
    plan && plan.price > 0
      ? Math.round((paidAmount / Number(plan.price)) * Number(plan.upstream_cost || 0))
      : 0;
  const today = new Date().toISOString().slice(0, 10);

  db.prepare(`
    INSERT INTO payments (customer_id, plan_id, amount, upstream_share, method, reference, paid_for_month, notes, paid_at)
    VALUES (?, ?, ?, ?, 'Razorpay', ?, ?, ?, ?)
  `).run(
    customer.id,
    customer.plan_id,
    paidAmount,
    upstreamShare,
    razorpay_payment_id,
    today.slice(0, 7),
    `Razorpay Order ${razorpay_order_id}`,
    new Date().toISOString()
  );

  const remainingDue = Math.max(0, Number(customer.amount_due || 0) - paidAmount);
  const newPaymentStatus = remainingDue === 0 ? 'paid' : 'pending';
  const effectiveMonths = Math.max(1, Number(tenure_months || customer.billing_months || 1));
  const nextDue =
    remainingDue === 0
      ? addMonths(customer.next_due_date, effectiveMonths)
      : customer.next_due_date;

  db.prepare(`
    UPDATE customers
    SET payment_status = ?, amount_due = ?, last_paid_date = ?, next_due_date = ?, billing_months = ?
    WHERE id = ?
  `).run(newPaymentStatus, remainingDue, today, nextDue, effectiveMonths, customer.id);

  res.json({ message: 'Payment verified and recorded.', reference: razorpay_payment_id });
});

app.post('/api/customer/pay', requireCustomer, (req, res) => {
  return res.status(503).json({
    error: 'Online checkout is not enabled yet. Please pay via UPI/Cash and our team will update your receipt.',
  });
});

app.put('/api/customer/profile', requireCustomer, (req, res) => {
  const account = db
    .prepare('SELECT * FROM customer_accounts WHERE id = ?')
    .get(req.customerUser.accountId);
  if (!account) return res.status(404).json({ error: 'Account not found.' });

  const name = String(req.body?.name ?? account.name).trim();
  const phone = String(req.body?.phone ?? account.phone).trim();
  const address = req.body?.address !== undefined ? String(req.body.address).trim() : null;

  db.prepare('UPDATE customer_accounts SET name = ?, phone = ? WHERE id = ?').run(name, phone, account.id);
  if (account.customer_id) {
    if (address !== null) {
      db.prepare('UPDATE customers SET name = ?, phone = ?, address = ? WHERE id = ?').run(
        name,
        phone,
        address,
        account.customer_id
      );
    } else {
      db.prepare('UPDATE customers SET name = ?, phone = ? WHERE id = ?').run(
        name,
        phone,
        account.customer_id
      );
    }
  }
  res.json({ message: 'Profile updated.' });
});

app.post('/api/customer/request-plan', requireCustomer, (req, res) => {
  const account = db
    .prepare('SELECT * FROM customer_accounts WHERE id = ?')
    .get(req.customerUser.accountId);
  if (!account) return res.status(404).json({ error: 'Account not found.' });

  const planId = req.body?.plan_id ? Number(req.body.plan_id) : null;
  const address = String(req.body?.address || '').trim() || 'Requested from Quick Pay portal';
  const notes = String(req.body?.notes || 'Plan request from customer portal').trim();

  db.prepare(`
    INSERT INTO leads (name, phone, email, address, area, plan_id, notes, status)
    VALUES (?, ?, ?, ?, '', ?, ?, 'new')
  `).run(account.name, account.phone, account.email, address, planId, notes);

  res.status(201).json({ message: 'Plan request submitted. Our team will activate it shortly.' });
});

// ==========================================
// ADMIN AUTH
// ==========================================

app.post('/api/admin/login', authLimiter, (req, res) => {
  const { username, password } = req.body || {};
  if (safeEqualStrings(username, ADMIN_USERNAME) && safeEqualStrings(password, ADMIN_PASSWORD)) {
    const token = signToken({ username, role: 'admin' });
    return res.json({ token, user: { username, role: 'admin' } });
  }
  console.warn(`[SECURITY][FAILED_ADMIN_LOGIN] IP=${req.ip || 'unknown'} user=${String(username || '')}`);
  return res.status(401).json({ error: 'Invalid admin username or password.' });
});

app.get('/api/admin/me', requireAdmin, (req, res) => {
  res.json({ user: req.admin });
});

// ==========================================
// ADMIN DASHBOARD
// ==========================================

app.get('/api/admin/dashboard', requireAdmin, (req, res) => {
  syncOverdueCustomers();
  const customerStats = db
    .prepare(`
      SELECT
        COUNT(*) AS totalCustomers,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS activeCustomers,
        SUM(CASE WHEN status = 'suspended' THEN 1 ELSE 0 END) AS suspendedCustomers,
        SUM(CASE WHEN payment_status = 'pending' THEN 1 ELSE 0 END) AS pendingPaymentsCount,
        SUM(CASE WHEN payment_status = 'overdue' THEN 1 ELSE 0 END) AS overduePaymentsCount,
        COALESCE(SUM(CASE WHEN payment_status IN ('pending', 'overdue') THEN amount_due ELSE 0 END), 0) AS totalAmountDue
      FROM customers
    `)
    .get();

  const mrrRow = db
    .prepare(`
      SELECT COALESCE(SUM(p.price), 0) AS mrr
      FROM customers c
      JOIN plans p ON c.plan_id = p.id
      WHERE c.status = 'active'
    `)
    .get();

  const leadStats = db
    .prepare(`
      SELECT
        COUNT(*) AS totalLeadsCount,
        SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) AS newLeadsCount
      FROM leads
    `)
    .get();

  const recentLeads = db
    .prepare(`
      SELECT l.*, p.name AS plan_name, p.speed_mbps, p.price AS plan_price
      FROM leads l
      LEFT JOIN plans p ON l.plan_id = p.id
      ORDER BY l.created_at DESC, l.id DESC
      LIMIT 6
    `)
    .all();

  const dueCustomers = db
    .prepare(`
      SELECT c.*, p.name AS plan_name, p.speed_mbps, p.price AS plan_price
      FROM customers c
      LEFT JOIN plans p ON c.plan_id = p.id
      WHERE c.status != 'cancelled' AND (c.payment_status IN ('pending', 'overdue') OR c.amount_due > 0)
      ORDER BY
        CASE c.payment_status WHEN 'overdue' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END,
        c.next_due_date ASC
      LIMIT 15
    `)
    .all();

  const needsReconnection = db
    .prepare(`
      SELECT c.*, p.name AS plan_name, p.speed_mbps, p.price AS plan_price
      FROM customers c
      LEFT JOIN plans p ON c.plan_id = p.id
      WHERE c.status = 'suspended' AND c.payment_status = 'paid'
      ORDER BY c.last_paid_date DESC, c.id DESC
    `)
    .all();

  const todayPlus5 = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  const upcomingUpgrades = db
    .prepare(`
      SELECT c.*, p.name AS plan_name, p.speed_mbps, p.price AS plan_price,
             up.name AS upcoming_plan_name, up.speed_mbps AS upcoming_speed_mbps, up.price AS upcoming_plan_price
      FROM customers c
      LEFT JOIN plans p ON c.plan_id = p.id
      JOIN plans up ON c.upcoming_plan_id = up.id
      WHERE c.next_due_date <= ?
      ORDER BY c.next_due_date ASC
    `)
    .all(todayPlus5);

  const openTicketsCount =
    db.prepare("SELECT COUNT(*) AS cnt FROM support_tickets WHERE status IN ('logged', 'in_progress')").get().cnt || 0;
  const lowStockCount =
    db.prepare('SELECT COUNT(*) AS cnt FROM inventory_items WHERE stock_qty <= min_alert_qty').get().cnt || 0;
  const noticeCount =
    db.prepare("SELECT COUNT(*) AS cnt FROM customers WHERE cancellation_notice_date != '' AND status != 'cancelled'").get().cnt || 0;
  const refundPendingCount =
    db.prepare("SELECT COUNT(*) AS cnt FROM customers WHERE deposit_status = 'refund_pending'").get().cnt || 0;

  res.json({
    metrics: {
      totalCustomers: customerStats.totalCustomers || 0,
      activeCustomers: customerStats.activeCustomers || 0,
      suspendedCustomers: customerStats.suspendedCustomers || 0,
      monthlyRecurringRevenue: mrrRow.mrr || 0,
      pendingPaymentsCount: customerStats.pendingPaymentsCount || 0,
      overduePaymentsCount: customerStats.overduePaymentsCount || 0,
      totalAmountDue: customerStats.totalAmountDue || 0,
      newLeadsCount: leadStats.newLeadsCount || 0,
      totalLeadsCount: leadStats.totalLeadsCount || 0,
      needsReconnectionCount: needsReconnection.length,
      upcomingUpgradesCount: upcomingUpgrades.length,
      openTicketsCount,
      lowStockCount,
      noticeCount,
      refundPendingCount,
    },
    recentLeads,
    dueCustomers,
    needsReconnection,
    upcomingUpgrades,
  });
});

// ==========================================
// ADMIN PLANS
// ==========================================

app.get('/api/admin/plans', requireAdmin, (req, res) => {
  const plans = db.prepare('SELECT * FROM plans ORDER BY speed_mbps ASC').all().map(parsePlan);
  res.json({ plans });
});

app.post('/api/admin/plans', requireAdmin, (req, res) => {
  const {
    name,
    speed_mbps,
    upload_mbps,
    price,
    billing_cycle = 'monthly',
    data_limit = 'Unlimited',
    tagline = '',
    benefits = [],
    category = 'wifi_only',
    router_badge = 'Wi-Fi router/modem',
    ott_summary = '',
    pricing_tiers = {},
    upstream_cost = 0,
    post_fup_speed = '',
    is_coming_soon = false,
    is_truly_unlimited = false,
    is_popular = false,
    is_active = true,
  } = req.body || {};

  if (!name || !speed_mbps || price === undefined) {
    return res.status(400).json({ error: 'Plan name, speed, and price are required.' });
  }

  const benefitsArray = Array.isArray(benefits)
    ? benefits.map((b) => String(b).trim()).filter(Boolean)
    : String(benefits)
        .split('\n')
        .map((b) => b.trim())
        .filter(Boolean);

  const allowedCat = ['wifi_only', 'wifi_ott', 'iptv'].includes(category) ? category : 'wifi_only';
  const result = db
    .prepare(`
      INSERT INTO plans (name, speed_mbps, upload_mbps, price, billing_cycle, data_limit, tagline, benefits, category, router_badge, ott_summary, pricing_tiers, upstream_cost, post_fup_speed, is_coming_soon, is_truly_unlimited, is_popular, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      String(name).trim(),
      Number(speed_mbps),
      Number(upload_mbps || speed_mbps),
      Number(price),
      String(billing_cycle),
      String(data_limit),
      String(tagline).trim(),
      JSON.stringify(benefitsArray),
      allowedCat,
      String(router_badge || '').trim(),
      String(ott_summary || '').trim(),
      JSON.stringify(pricing_tiers || {}),
      Number(upstream_cost || 0),
      String(post_fup_speed || '').trim(),
      is_coming_soon ? 1 : 0,
      is_truly_unlimited ? 1 : 0,
      is_popular ? 1 : 0,
      is_active ? 1 : 0
    );

  const created = parsePlan(db.prepare('SELECT * FROM plans WHERE id = ?').get(result.lastInsertRowid));
  res.status(201).json({ plan: created });
});

app.put('/api/admin/plans/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM plans WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Plan not found.' });

  const {
    name = existing.name,
    speed_mbps = existing.speed_mbps,
    upload_mbps = existing.upload_mbps,
    price = existing.price,
    billing_cycle = existing.billing_cycle,
    data_limit = existing.data_limit,
    tagline = existing.tagline,
    benefits,
    category = existing.category || 'wifi_only',
    router_badge = existing.router_badge || '',
    ott_summary = existing.ott_summary || '',
    pricing_tiers,
    upstream_cost = existing.upstream_cost || 0,
    post_fup_speed = existing.post_fup_speed || '',
    is_coming_soon = Boolean(existing.is_coming_soon),
    is_truly_unlimited = Boolean(existing.is_truly_unlimited),
    is_popular = Boolean(existing.is_popular),
    is_active = Boolean(existing.is_active),
  } = req.body || {};

  let benefitsJson = existing.benefits;
  if (benefits !== undefined) {
    const arr = Array.isArray(benefits)
      ? benefits.map((b) => String(b).trim()).filter(Boolean)
      : String(benefits)
          .split('\n')
          .map((b) => b.trim())
          .filter(Boolean);
    benefitsJson = JSON.stringify(arr);
  }

  const tiersJson =
    pricing_tiers !== undefined ? JSON.stringify(pricing_tiers || {}) : existing.pricing_tiers || '{}';

  const allowedCat = ['wifi_only', 'wifi_ott', 'iptv'].includes(category) ? category : 'wifi_only';
  db.prepare(`
    UPDATE plans
    SET name = ?, speed_mbps = ?, upload_mbps = ?, price = ?, billing_cycle = ?,
        data_limit = ?, tagline = ?, benefits = ?, category = ?, router_badge = ?,
        ott_summary = ?, pricing_tiers = ?, upstream_cost = ?, post_fup_speed = ?,
        is_coming_soon = ?, is_truly_unlimited = ?, is_popular = ?, is_active = ?
    WHERE id = ?
  `).run(
    String(name).trim(),
    Number(speed_mbps),
    Number(upload_mbps),
    Number(price),
    String(billing_cycle),
    String(data_limit),
    String(tagline).trim(),
    benefitsJson,
    allowedCat,
    String(router_badge || '').trim(),
    String(ott_summary || '').trim(),
    tiersJson,
    Number(upstream_cost || 0),
    String(post_fup_speed || '').trim(),
    is_coming_soon ? 1 : 0,
    is_truly_unlimited ? 1 : 0,
    is_popular ? 1 : 0,
    is_active ? 1 : 0,
    id
  );

  const updated = parsePlan(db.prepare('SELECT * FROM plans WHERE id = ?').get(id));
  res.json({ plan: updated });
});

app.delete('/api/admin/plans/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const info = db.prepare('DELETE FROM plans WHERE id = ?').run(id);
  if (info.changes === 0) return res.status(404).json({ error: 'Plan not found.' });
  res.json({ success: true });
});


// ==========================================
// ADMIN LEADS (Interested Customers)
// ==========================================

app.get('/api/admin/leads', requireAdmin, (req, res) => {
  const { status } = req.query;
  let sql = `
    SELECT l.*, p.name AS plan_name, p.speed_mbps, p.price AS plan_price
    FROM leads l
    LEFT JOIN plans p ON l.plan_id = p.id
  `;
  const params = [];
  if (status && status !== 'all') {
    sql += ' WHERE l.status = ?';
    params.push(status);
  }
  sql += ' ORDER BY l.created_at DESC, l.id DESC';
  const leads = db.prepare(sql).all(...params);
  res.json({ leads });
});

app.patch('/api/admin/leads/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM leads WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Lead not found.' });

  const status = req.body.status ?? existing.status;
  const notes = req.body.notes ?? existing.notes;
  const plan_id = req.body.plan_id !== undefined ? req.body.plan_id : existing.plan_id;

  db.prepare('UPDATE leads SET status = ?, notes = ?, plan_id = ? WHERE id = ?').run(
    status,
    notes,
    plan_id ? Number(plan_id) : null,
    id
  );

  const updated = db
    .prepare(`
      SELECT l.*, p.name AS plan_name, p.speed_mbps, p.price AS plan_price
      FROM leads l
      LEFT JOIN plans p ON l.plan_id = p.id
      WHERE l.id = ?
    `)
    .get(id);
  res.json({ lead: updated });
});

app.post('/api/admin/leads/:id/convert', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const lead = db.prepare('SELECT * FROM leads WHERE id = ?').get(id);
  if (!lead) return res.status(404).json({ error: 'Lead not found.' });

  const planId = req.body?.plan_id ? Number(req.body.plan_id) : lead.plan_id;
  const plan = planId ? db.prepare('SELECT * FROM plans WHERE id = ?').get(planId) : null;
  const paymentStatus = req.body?.payment_status || 'pending';
  const amountDue = paymentStatus === 'paid' ? 0 : plan ? plan.price : 0;
  const today = new Date().toISOString().slice(0, 10);
  const nextDue = req.body?.next_due_date || addOneMonth(today);
  const code = generateCustomerCode();

  const result = db
    .prepare(`
      INSERT INTO customers (customer_code, name, phone, email, address, area, plan_id, status, payment_status, amount_due, billing_day, next_due_date, last_paid_date, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?)
    `)
    .run(
      code,
      lead.name,
      lead.phone,
      lead.email || '',
      lead.address,
      lead.area || '',
      plan ? plan.id : null,
      paymentStatus,
      amountDue,
      new Date().getUTCDate(),
      nextDue,
      paymentStatus === 'paid' ? today : null,
      lead.notes || 'Converted from website inquiry'
    );

  db.prepare("UPDATE leads SET status = 'converted' WHERE id = ?").run(id);

  const customer = db
    .prepare(`
      SELECT c.*, p.name AS plan_name, p.speed_mbps, p.price AS plan_price
      FROM customers c
      LEFT JOIN plans p ON c.plan_id = p.id
      WHERE c.id = ?
    `)
    .get(result.lastInsertRowid);

  res.status(201).json({ customer });
});

app.delete('/api/admin/leads/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const info = db.prepare('DELETE FROM leads WHERE id = ?').run(id);
  if (info.changes === 0) return res.status(404).json({ error: 'Lead not found.' });
  res.json({ success: true });
});


// ==========================================
// ADMIN CUSTOMERS
// ==========================================

app.get('/api/admin/customers', requireAdmin, (req, res) => {
  syncOverdueCustomers();
  const { status, payment_status, search } = req.query;
  let sql = `
    SELECT c.*, p.name AS plan_name, p.speed_mbps, p.price AS plan_price, p.pricing_tiers AS plan_pricing_tiers,
           up.name AS upcoming_plan_name, up.speed_mbps AS upcoming_speed_mbps, up.price AS upcoming_plan_price,
           up.pricing_tiers AS upcoming_pricing_tiers
    FROM customers c
    LEFT JOIN plans p ON c.plan_id = p.id
    LEFT JOIN plans up ON c.upcoming_plan_id = up.id
    WHERE 1=1
  `;
  const params = [];

  if (status && status !== 'all') {
    if (status === 'needs_reconnection') {
      sql += " AND c.status = 'suspended' AND c.payment_status = 'paid'";
    } else if (status === 'has_upgrade') {
      sql += ' AND c.upcoming_plan_id IS NOT NULL';
    } else {
      sql += ' AND c.status = ?';
      params.push(status);
    }
  }
  if (payment_status && payment_status !== 'all') {
    if (payment_status === 'due') {
      sql += " AND (c.payment_status IN ('pending', 'overdue') OR c.amount_due > 0)";
    } else {
      sql += ' AND c.payment_status = ?';
      params.push(payment_status);
    }
  }
  if (search && String(search).trim()) {
    const q = `%${String(search).trim()}%`;
    sql += ' AND (c.name LIKE ? OR c.phone LIKE ? OR c.customer_code LIKE ? OR c.area LIKE ? OR c.address LIKE ?)';
    params.push(q, q, q, q, q);
  }

  const todayPlus5 = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  sql += ` ORDER BY
    CASE WHEN c.upcoming_plan_id IS NOT NULL AND c.next_due_date <= '${todayPlus5}' THEN 0
         WHEN c.payment_status = 'overdue' THEN 1
         WHEN c.payment_status = 'pending' THEN 2
         ELSE 3 END,
    c.next_due_date ASC, c.id DESC`;
  const customers = db.prepare(sql).all(...params).map(enrichCustomerRow);
  res.json({ customers });
});

app.get('/api/admin/customers/:id/details', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const customer = db
    .prepare(`
      SELECT c.*, p.name AS plan_name, p.speed_mbps, p.price AS plan_price, p.upstream_cost,
             up.name AS upcoming_plan_name, up.speed_mbps AS upcoming_speed_mbps, up.price AS upcoming_plan_price
      FROM customers c
      LEFT JOIN plans p ON c.plan_id = p.id
      LEFT JOIN plans up ON c.upcoming_plan_id = up.id
      WHERE c.id = ?
    `)
    .get(id);
  if (!customer) return res.status(404).json({ error: 'Customer not found.' });

  const payments = db
    .prepare(`
      SELECT pay.*, p.name AS plan_name
      FROM payments pay
      LEFT JOIN plans p ON pay.plan_id = p.id
      WHERE pay.customer_id = ?
      ORDER BY pay.paid_at DESC, pay.id DESC
    `)
    .all(id);

  const equipment = db
    .prepare('SELECT * FROM customer_equipment WHERE customer_id = ? ORDER BY id DESC')
    .all(id);

  const deposits = db
    .prepare('SELECT * FROM deposit_ledger WHERE customer_id = ? ORDER BY id DESC')
    .all(id);

  res.json({ customer: enrichCustomerRow(customer), payments, equipment, deposits });
});

function normalizeAadhaar(val) {
  const digits = String(val || '').replace(/\D/g, '');
  return /^\d{12}$/.test(digits) ? digits : null;
}

app.post('/api/admin/customers', requireAdmin, (req, res) => {
  const {
    name,
    phone,
    alternate_phone = '',
    email = '',
    address,
    area = '',
    plan_id,
    status = 'active',
    payment_status = 'pending',
    amount_due,
    next_due_date,
    aadhaar_number = '',
    kyc_verified = false,
    security_deposit = 1500,
    installation_date = '',
    equipment = [],
    notes = '',
  } = req.body || {};

  if (!name || !phone || !address) {
    return res.status(400).json({ error: 'Customer name, phone, and address are required.' });
  }
  const hasAadhaarInput = String(aadhaar_number || '').trim().length > 0;
  const cleanAadhaar = hasAadhaarInput ? normalizeAadhaar(aadhaar_number) : '';
  if (kyc_verified && !cleanAadhaar) {
    return res.status(400).json({ error: 'Aadhaar card number must be exactly 12 digits.' });
  }
  if (hasAadhaarInput && !cleanAadhaar) {
    return res.status(400).json({ error: 'Aadhaar card number must be exactly 12 digits.' });
  }

  const effectiveStatus = kyc_verified ? status : 'kyc_pending';
  const effectivePaymentStatus = kyc_verified ? payment_status : 'pending';
  const plan = plan_id ? db.prepare('SELECT * FROM plans WHERE id = ?').get(Number(plan_id)) : null;
  const computedDue = !kyc_verified
    ? 0
    : amount_due !== undefined && amount_due !== ''
      ? Number(amount_due)
      : effectivePaymentStatus === 'paid'
        ? 0
        : plan
          ? plan.price
          : 0;

  const today = new Date().toISOString().slice(0, 10);
  const dueDate = next_due_date || addOneMonth(today);
  const code = generateCustomerCode();

  const result = db
    .prepare(`
      INSERT INTO customers (customer_code, name, phone, alternate_phone, email, address, area, plan_id, status, payment_status, amount_due, billing_day, next_due_date, last_paid_date, aadhaar_number, kyc_verified, security_deposit, installation_date, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      code,
      String(name).trim(),
      String(phone).trim(),
      String(alternate_phone).trim(),
      String(email).trim(),
      String(address).trim(),
      String(area).trim(),
      plan ? plan.id : null,
      effectiveStatus,
      effectivePaymentStatus,
      computedDue,
      new Date().getUTCDate(),
      dueDate,
      effectivePaymentStatus === 'paid' ? today : null,
      cleanAadhaar,
      kyc_verified ? 1 : 0,
      Number(security_deposit ?? 1500),
      installation_date || today,
      String(notes).trim()
    );

  const created = db
    .prepare(`
      SELECT c.*, p.name AS plan_name, p.speed_mbps, p.price AS plan_price
      FROM customers c
      LEFT JOIN plans p ON c.plan_id = p.id
      WHERE c.id = ?
    `)
    .get(result.lastInsertRowid);

  if (Array.isArray(equipment) && equipment.length > 0) {
    const insertEquip = db.prepare(`
      INSERT INTO customer_equipment (customer_id, item_name, brand_model, serial_number, quantity, condition_issued, status, issued_date, notes)
      VALUES (?, ?, ?, ?, ?, 'Good', 'issued', ?, ?)
    `);
    for (const eq of equipment) {
      if (!eq || !eq.item_name || !String(eq.item_name).trim()) continue;
      insertEquip.run(
        created.id,
        String(eq.item_name).trim(),
        String(eq.brand_model || '').trim(),
        String(eq.serial_number || '').trim(),
        String(eq.quantity || '1').trim(),
        installation_date || today,
        String(eq.notes || '').trim()
      );
      const qtyNum = parseFloat(String(eq.quantity || '1')) || 1;
      adjustInventoryStock(eq.item_name, -qtyNum);
    }
  }

  res.status(201).json({ customer: created });
});

app.put('/api/admin/customers/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Customer not found.' });

  const {
    name = existing.name,
    phone = existing.phone,
    alternate_phone = existing.alternate_phone || '',
    email = existing.email,
    address = existing.address,
    area = existing.area,
    plan_id = existing.plan_id,
    status = existing.status,
    payment_status = existing.payment_status,
    amount_due = existing.amount_due,
    next_due_date = existing.next_due_date,
    aadhaar_number = existing.aadhaar_number || '',
    kyc_verified = Boolean(existing.kyc_verified),
    security_deposit = existing.security_deposit ?? 1500,
    installation_date = existing.installation_date || '',
    notes = existing.notes,
  } = req.body || {};

  const cleanAadhaar = normalizeAadhaar(aadhaar_number);
  if (!cleanAadhaar) {
    return res.status(400).json({ error: 'Aadhaar card number must be exactly 12 digits.' });
  }

  db.prepare(`
    UPDATE customers
    SET name = ?, phone = ?, alternate_phone = ?, email = ?, address = ?, area = ?, plan_id = ?,
        status = ?, payment_status = ?, amount_due = ?, next_due_date = ?,
        aadhaar_number = ?, kyc_verified = ?, security_deposit = ?, installation_date = ?, notes = ?
    WHERE id = ?
  `).run(
    String(name).trim(),
    String(phone).trim(),
    String(alternate_phone).trim(),
    String(email).trim(),
    String(address).trim(),
    String(area).trim(),
    plan_id ? Number(plan_id) : null,
    status,
    payment_status,
    Number(amount_due),
    next_due_date,
    cleanAadhaar,
    kyc_verified ? 1 : 0,
    Number(security_deposit ?? 1500),
    String(installation_date || '').trim(),
    String(notes).trim(),
    id
  );

  const updated = db
    .prepare(`
      SELECT c.*, p.name AS plan_name, p.speed_mbps, p.price AS plan_price
      FROM customers c
      LEFT JOIN plans p ON c.plan_id = p.id
      WHERE c.id = ?
    `)
    .get(id);

  res.json({ customer: updated });
});

app.patch('/api/admin/customers/:id/connection', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const status = req.body?.status;
  if (!['active', 'suspended', 'disconnected'].includes(status)) {
    return res.status(400).json({ error: 'Invalid connection status.' });
  }
  const existing = db.prepare('SELECT id, status, kyc_verified FROM customers WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Customer not found.' });
  if (status === 'active' && !existing.kyc_verified) {
    return res.status(400).json({
      error: 'Complete customer KYC (12-digit Aadhaar) before activating this connection.',
    });
  }
  if (existing.status === 'cancelled' && status === 'active') {
    return res.status(400).json({
      error: 'Cancelled connections must be reactivated via the Reactivate workflow so due dates, deposit, and billing reset cleanly.',
    });
  }
  db.prepare('UPDATE customers SET status = ? WHERE id = ?').run(status, id);
  const updated = db
    .prepare(`
      SELECT c.*, p.name AS plan_name, p.speed_mbps, p.price AS plan_price
      FROM customers c
      LEFT JOIN plans p ON c.plan_id = p.id
      WHERE c.id = ?
    `)
    .get(id);
  res.json({ customer: updated });
});

app.post('/api/admin/customers/:id/mark-due', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const customer = db
    .prepare(`
      SELECT c.*, p.price AS plan_price
      FROM customers c
      LEFT JOIN plans p ON c.plan_id = p.id
      WHERE c.id = ?
    `)
    .get(id);

  if (!customer) return res.status(404).json({ error: 'Customer not found.' });

  const paymentStatus = req.body?.payment_status || 'pending';
  const amountDue =
    req.body?.amount_due !== undefined ? Number(req.body.amount_due) : customer.plan_price || customer.amount_due || 0;

  db.prepare('UPDATE customers SET payment_status = ?, amount_due = ? WHERE id = ?').run(
    paymentStatus,
    amountDue,
    id
  );

  const updated = db
    .prepare(`
      SELECT c.*, p.name AS plan_name, p.speed_mbps, p.price AS plan_price
      FROM customers c
      LEFT JOIN plans p ON c.plan_id = p.id
      WHERE c.id = ?
    `)
    .get(id);

  res.json({ customer: updated });
});

app.post('/api/admin/customers/:id/schedule-upgrade', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!customer) return res.status(404).json({ error: 'Customer not found.' });

  const {
    upcoming_plan_id,
    upcoming_plan_months = 1,
    paid_in_advance = false,
    amount = 0,
    method = 'UPI',
    reference = '',
    note = '',
  } = req.body || {};

  const upPlan = db.prepare('SELECT * FROM plans WHERE id = ?').get(Number(upcoming_plan_id));
  if (!upPlan) return res.status(404).json({ error: 'Selected upcoming plan not found.' });

  const monthsCount = Math.max(1, Number(upcoming_plan_months || 1));
  const isPaid = Boolean(paid_in_advance);
  const noteText =
    String(note || '').trim() ||
    `Upgrade to ${upPlan.name} (${monthsCount}m)${isPaid ? ' - Paid in advance' : ''}`;

  db.prepare(`
    UPDATE customers
    SET upcoming_plan_id = ?, upcoming_plan_months = ?, upcoming_plan_paid = ?, upcoming_plan_note = ?
    WHERE id = ?
  `).run(upPlan.id, monthsCount, isPaid ? 1 : 0, noteText, id);

  let recordedPayment = null;
  if (isPaid && Number(amount) > 0) {
    const today = new Date().toISOString().slice(0, 10);
    const ins = db
      .prepare(`
        INSERT INTO payments (customer_id, plan_id, amount, upstream_share, method, reference, paid_for_month, notes, paid_at)
        VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?)
      `)
      .run(
        id,
        upPlan.id,
        Number(amount),
        method,
        String(reference).trim() || `UPG-${Date.now().toString().slice(-6)}`,
        `Advance (${monthsCount}m)`,
        `Advance payment for upcoming ${upPlan.name} (${upPlan.speed_mbps} Mbps) starting ${customer.next_due_date}`,
        new Date().toISOString()
      );
    recordedPayment = db
      .prepare(`
        SELECT pay.*, c.name AS customer_name, c.customer_code, c.phone AS customer_phone,
               c.email AS customer_email, c.address AS customer_address, c.area AS customer_area,
               c.next_due_date, c.security_deposit AS customer_security_deposit,
               c.deposit_status AS customer_deposit_status, p.name AS plan_name, p.speed_mbps
        FROM payments pay
        JOIN customers c ON pay.customer_id = c.id
        LEFT JOIN plans p ON pay.plan_id = p.id
        WHERE pay.id = ?
      `)
      .get(ins.lastInsertRowid);
  }

  const updated = db
    .prepare(`
      SELECT c.*, p.name AS plan_name, p.speed_mbps, p.price AS plan_price,
             up.name AS upcoming_plan_name, up.speed_mbps AS upcoming_speed_mbps, up.price AS upcoming_plan_price
      FROM customers c
      LEFT JOIN plans p ON c.plan_id = p.id
      LEFT JOIN plans up ON c.upcoming_plan_id = up.id
      WHERE c.id = ?
    `)
    .get(id);

  res.json({ customer: enrichCustomerRow(updated), payment: recordedPayment });
});

app.delete('/api/admin/customers/:id/schedule-upgrade', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  db.prepare(`
    UPDATE customers
    SET upcoming_plan_id = NULL, upcoming_plan_months = 1, upcoming_plan_paid = 0, upcoming_plan_note = ''
    WHERE id = ?
  `).run(id);
  res.json({ success: true });
});

app.delete('/api/admin/customers/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const info = db.prepare('DELETE FROM customers WHERE id = ?').run(id);
  if (info.changes === 0) return res.status(404).json({ error: 'Customer not found.' });
  res.json({ success: true });
});


// ==========================================
// ADMIN PAYMENTS
// ==========================================

app.get('/api/admin/payments', requireAdmin, (req, res) => {
  const payments = db
    .prepare(`
      SELECT pay.*, c.name AS customer_name, c.customer_code, c.phone AS customer_phone,
             c.email AS customer_email, c.address AS customer_address, c.area AS customer_area,
             c.next_due_date, c.security_deposit AS customer_security_deposit,
             c.deposit_status AS customer_deposit_status, p.name AS plan_name, p.speed_mbps
      FROM payments pay
      JOIN customers c ON pay.customer_id = c.id
      LEFT JOIN plans p ON pay.plan_id = p.id
      ORDER BY pay.paid_at DESC, pay.id DESC
    `)
    .all();
  res.json({ payments });
});

app.post('/api/admin/payments', requireAdmin, (req, res) => {
  const {
    customer_id,
    amount,
    deposit_amount = 0,
    activation_charge = 0,
    tenure_months = 1,
    method = 'UPI',
    reference = '',
    paid_for_month = '',
    notes = '',
  } = req.body || {};
  if (!customer_id || amount === undefined || Number(amount) <= 0) {
    return res.status(400).json({ error: 'Valid customer and payment amount are required.' });
  }

  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(customer_id));
  if (!customer) return res.status(404).json({ error: 'Customer not found.' });
  if (!customer.kyc_verified) {
    return res.status(400).json({ error: 'Complete customer KYC before collecting payment.' });
  }

  const paidAmount = Number(amount);
  const depositAmt = Math.max(0, Number(deposit_amount || 0));
  const activationAmt = Math.max(0, Number(activation_charge || 0));
  const plan = customer.plan_id ? db.prepare('SELECT * FROM plans WHERE id = ?').get(customer.plan_id) : null;
  const computedUpstream =
    req.body?.upstream_share !== undefined && req.body?.upstream_share !== ''
      ? Number(req.body.upstream_share)
      : plan && plan.price > 0
        ? Math.round((paidAmount / Number(plan.price)) * Number(plan.upstream_cost || 0))
        : 0;
  const today = new Date().toISOString().slice(0, 10);
  const monthLabel = paid_for_month || today.slice(0, 7);

  const insertResult = db
    .prepare(`
      INSERT INTO payments (customer_id, plan_id, amount, upstream_share, activation_charge, method, reference, paid_for_month, notes, paid_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      customer.id,
      customer.plan_id,
      paidAmount,
      computedUpstream,
      activationAmt,
      method,
      String(reference).trim(),
      monthLabel,
      String(notes).trim(),
      new Date().toISOString()
    );

  let depositRecord = null;
  let depReceiptNo = '';
  if (depositAmt > 0) {
    const depMax = db.prepare('SELECT COALESCE(MAX(id), 0) AS maxId FROM deposit_ledger').get().maxId || 0;
    depReceiptNo = `DEP-${String(depMax + 1).padStart(6, '0')}`;
    const depRes = db
      .prepare(`
        INSERT INTO deposit_ledger (customer_id, receipt_no, type, amount, method, reference, notes)
        VALUES (?, ?, 'collected', ?, ?, ?, ?)
      `)
      .run(
        customer.id,
        depReceiptNo,
        depositAmt,
        method,
        String(reference).trim(),
        'Refundable router & connection security deposit'
      );
    db.prepare('UPDATE payments SET deposit_collected = ?, deposit_receipt_no = ? WHERE id = ?').run(
      depositAmt,
      depReceiptNo,
      insertResult.lastInsertRowid
    );
    db.prepare("UPDATE customers SET security_deposit = ?, deposit_status = 'held' WHERE id = ?").run(
      depositAmt,
      customer.id
    );
    depositRecord = db
      .prepare(`
        SELECT dl.*, c.name AS customer_name, c.customer_code, c.phone AS customer_phone, c.address AS customer_address, c.area AS customer_area
        FROM deposit_ledger dl
        JOIN customers c ON dl.customer_id = c.id
        WHERE dl.id = ?
      `)
      .get(depRes.lastInsertRowid);
  }

  const remainingDue = Math.max(0, Number(customer.amount_due || 0) - (paidAmount + depositAmt));
  const newPaymentStatus = remainingDue === 0 ? 'paid' : customer.payment_status === 'paid' ? 'pending' : customer.payment_status;
  const effectiveMonths = Math.max(1, Number(tenure_months || customer.billing_months || 1));
  const nextDue =
    remainingDue === 0
      ? addMonths(customer.next_due_date, effectiveMonths)
      : customer.next_due_date;

  db.prepare(`
    UPDATE customers
    SET payment_status = ?, amount_due = ?, last_paid_date = ?, next_due_date = ?, billing_months = ?
    WHERE id = ?
  `).run(newPaymentStatus, remainingDue, today, nextDue, effectiveMonths, customer.id);

  const payment = db
    .prepare(`
      SELECT pay.*, c.name AS customer_name, c.customer_code, c.phone AS customer_phone,
             c.email AS customer_email, c.address AS customer_address, c.area AS customer_area,
             c.next_due_date, c.security_deposit AS customer_security_deposit,
             c.deposit_status AS customer_deposit_status, p.name AS plan_name, p.speed_mbps
      FROM payments pay
      JOIN customers c ON pay.customer_id = c.id
      LEFT JOIN plans p ON pay.plan_id = p.id
      WHERE pay.id = ?
    `)
    .get(insertResult.lastInsertRowid);

  res.status(201).json({ payment, depositRecord });
});

// ==========================================
// ADMIN SETTINGS (Branding)
// ==========================================

app.get('/api/admin/settings', requireAdmin, (req, res) => {
  res.json({ settings: getSettingsObject() });
});

app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const allowedKeys = [
    'brand_name',
    'brand_tagline',
    'currency_symbol',
    'support_phone',
    'support_email',
    'service_areas',
    'company_gstin',
    'gst_enabled',
    'gst_rate',
    'upi_id',
    'upi_name',
    'company_address',
    'serviceable_pincodes',
    'maintenance_enabled',
    'maintenance_message',
    'smtp_host',
    'smtp_port',
    'smtp_user',
    'smtp_pass',
    'smtp_from_name',
    'razorpay_enabled',
    'razorpay_key_id',
    'razorpay_key_secret',
    'razorpay_webhook_secret',
  ];
  const upsert = db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);
  for (const key of allowedKeys) {
    if (req.body[key] !== undefined) {
      upsert.run(key, String(req.body[key]).trim());
    }
  }
  res.json({ settings: getSettingsObject() });
});

// ==========================================
// ADMIN BANNERS (Swipeable Homepage Images)
// ==========================================

app.get('/api/admin/banners', requireAdmin, (req, res) => {
  const banners = db
    .prepare('SELECT * FROM banners ORDER BY sort_order ASC, id ASC')
    .all()
    .map((b) => ({ ...b, is_active: Boolean(b.is_active) }));
  res.json({ banners });
});

app.post('/api/admin/banners', requireAdmin, (req, res) => {
  const { title = '', image_url = '', image_data = '', link_url = '#plans', is_active = true } = req.body || {};

  let finalUrl = String(image_url || '').trim();
  if (image_data) {
    const saved = saveBase64Image(image_data);
    if (!saved) {
      return res.status(400).json({ error: 'Invalid image format. Please upload PNG, JPG, WebP, or GIF.' });
    }
    finalUrl = saved;
  }

  if (!finalUrl) {
    return res.status(400).json({ error: 'Please upload an image or provide an image URL.' });
  }
  if (!isSafePublicUrl(finalUrl) || !isSafePublicUrl(link_url, { allowHash: true })) {
    return res.status(400).json({ error: 'Unsafe or private image/link URL is not allowed.' });
  }

  const maxRow = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS maxOrder FROM banners').get();
  const sortOrder = (maxRow?.maxOrder || 0) + 1;

  const result = db
    .prepare(`
      INSERT INTO banners (title, image_url, link_url, sort_order, is_active)
      VALUES (?, ?, ?, ?, ?)
    `)
    .run(String(title).trim(), finalUrl, String(link_url || '#plans').trim(), sortOrder, is_active ? 1 : 0);

  const banner = db.prepare('SELECT * FROM banners WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json({ banner: { ...banner, is_active: Boolean(banner.is_active) } });
});

app.put('/api/admin/banners/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM banners WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Banner not found.' });

  let finalUrl = req.body.image_url !== undefined ? String(req.body.image_url).trim() : existing.image_url;
  if (req.body.image_data) {
    const saved = saveBase64Image(req.body.image_data);
    if (!saved) return res.status(400).json({ error: 'Invalid image format.' });
    finalUrl = saved;
  }

  const title = req.body.title !== undefined ? String(req.body.title).trim() : existing.title;
  const link_url = req.body.link_url !== undefined ? String(req.body.link_url).trim() : existing.link_url;
  if (!isSafePublicUrl(finalUrl) || !isSafePublicUrl(link_url, { allowHash: true })) {
    return res.status(400).json({ error: 'Unsafe or private image/link URL is not allowed.' });
  }
  const is_active = req.body.is_active !== undefined ? (req.body.is_active ? 1 : 0) : existing.is_active;

  db.prepare('UPDATE banners SET title = ?, image_url = ?, link_url = ?, is_active = ? WHERE id = ?').run(
    title,
    finalUrl,
    link_url,
    is_active,
    id
  );

  const updated = db.prepare('SELECT * FROM banners WHERE id = ?').get(id);
  res.json({ banner: { ...updated, is_active: Boolean(updated.is_active) } });
});

app.post('/api/admin/banners/reorder', requireAdmin, (req, res) => {
  const orderedIds = Array.isArray(req.body?.ids) ? req.body.ids.map(Number) : [];
  const update = db.prepare('UPDATE banners SET sort_order = ? WHERE id = ?');
  orderedIds.forEach((id, idx) => {
    update.run(idx + 1, id);
  });
  const banners = db
    .prepare('SELECT * FROM banners ORDER BY sort_order ASC, id ASC')
    .all()
    .map((b) => ({ ...b, is_active: Boolean(b.is_active) }));
  res.json({ banners });
});

app.delete('/api/admin/banners/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM banners WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Banner not found.' });

  db.prepare('DELETE FROM banners WHERE id = ?').run(id);
  if (existing.image_url && existing.image_url.startsWith('/uploads/')) {
    const filePath = path.join(uploadsDir, path.basename(existing.image_url));
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch {}
    }
  }
  res.json({ success: true });
});

// ==========================================
// ADMIN FINANCE CRM (Revenue, Expenses & P&L)
// ==========================================

app.get('/api/admin/finance', requireAdmin, (req, res) => {
  const month = String(req.query.month || 'all').trim(); // 'all' | '6m' | '3m' | '1m' | 'YYYY-MM'
  const exactDate = String(req.query.date || '').trim();
  const category = String(req.query.category || 'all').trim();
  const search = String(req.query.search || '').trim();
  const upstreamCategories = "('Upstream ISP / RailWire', 'Upstream Bandwidth')";

  const payWhere = [];
  const payParams = [];
  const expWhere = [];
  const expParams = [];

  if (exactDate) {
    payWhere.push('substr(paid_at, 1, 10) = ?');
    payParams.push(exactDate);
    expWhere.push('expense_date = ?');
    expParams.push(exactDate);
  } else if (month === '6m' || month === '3m' || month === '1m') {
    const monthsBack = month === '6m' ? 6 : month === '3m' ? 3 : 1;
    const d = new Date();
    d.setUTCMonth(d.getUTCMonth() - (monthsBack - 1));
    const startMonth = d.toISOString().slice(0, 7);
    payWhere.push('substr(paid_at, 1, 7) >= ?');
    payParams.push(startMonth);
    expWhere.push('substr(expense_date, 1, 7) >= ?');
    expParams.push(startMonth);
  } else if (month && month !== 'all') {
    payWhere.push('substr(paid_at, 1, 7) = ?');
    payParams.push(month);
    expWhere.push('substr(expense_date, 1, 7) = ?');
    expParams.push(month);
  }

  const payWhereSql = payWhere.length ? `WHERE ${payWhere.join(' AND ')}` : '';
  const expBaseWhereSql = expWhere.length ? `WHERE ${expWhere.join(' AND ')}` : '';
  const expAndPrefix = expWhere.length ? `${expBaseWhereSql} AND` : 'WHERE';

  const totalCollected = db
    .prepare(`SELECT COALESCE(SUM(amount), 0) AS collected FROM payments ${payWhereSql}`)
    .get(...payParams).collected || 0;
  const totalUpstreamShare = db
    .prepare(`SELECT COALESCE(SUM(amount), 0) AS total FROM expenses ${expAndPrefix} category IN ${upstreamCategories}`)
    .get(...expParams).total || 0;
  const yourGrossRevenue = totalCollected - totalUpstreamShare;
  const totalExpenses = db
    .prepare(`SELECT COALESCE(SUM(amount), 0) AS total FROM expenses ${expAndPrefix} category NOT IN ${upstreamCategories}`)
    .get(...expParams).total || 0;
  const netProfit = yourGrossRevenue - totalExpenses;

  // Filtered expense ledger (category + search by title/paid_to/notes/date/amount)
  const listWhere = [...expWhere];
  const listParams = [...expParams];
  if (category && category !== 'all') {
    listWhere.push('category = ?');
    listParams.push(category);
  }
  if (search) {
    const q = `%${search}%`;
    listWhere.push('(title LIKE ? OR paid_to LIKE ? OR notes LIKE ? OR category LIKE ? OR expense_date LIKE ? OR CAST(amount AS TEXT) LIKE ?)');
    listParams.push(q, q, q, q, q, q);
  }
  const listWhereSql = listWhere.length ? `WHERE ${listWhere.join(' AND ')}` : '';

  const expenses = db
    .prepare(`SELECT * FROM expenses ${listWhereSql} ORDER BY expense_date DESC, id DESC`)
    .all(...listParams);
  const filteredExpenseTotal = expenses.reduce((acc, e) => acc + Number(e.amount || 0), 0);

  const categoryBreakdown = db
    .prepare(`SELECT category, COALESCE(SUM(amount), 0) AS total, COUNT(*) AS count FROM expenses ${expBaseWhereSql} GROUP BY category ORDER BY total DESC`)
    .all(...expParams);

  const monthlyRev = db
    .prepare('SELECT substr(paid_at, 1, 7) AS month, COALESCE(SUM(amount), 0) AS collected FROM payments GROUP BY month')
    .all();
  const monthlyUpstream = db
    .prepare(`SELECT substr(expense_date, 1, 7) AS month, COALESCE(SUM(amount), 0) AS total FROM expenses WHERE category IN ${upstreamCategories} GROUP BY month`)
    .all();
  const monthlyOpExp = db
    .prepare(`SELECT substr(expense_date, 1, 7) AS month, COALESCE(SUM(amount), 0) AS total FROM expenses WHERE category NOT IN ${upstreamCategories} GROUP BY month`)
    .all();

  const monthMap = {};
  const ensureMonth = (m) => {
    if (!monthMap[m]) {
      monthMap[m] = { month: m, collected: 0, upstreamShare: 0, grossRevenue: 0, expenses: 0 };
    }
  };

  for (const r of monthlyRev) {
    if (!r.month) continue;
    ensureMonth(r.month);
    monthMap[r.month].collected = r.collected;
  }
  for (const u of monthlyUpstream) {
    if (!u.month) continue;
    ensureMonth(u.month);
    monthMap[u.month].upstreamShare = u.total;
  }
  for (const e of monthlyOpExp) {
    if (!e.month) continue;
    ensureMonth(e.month);
    monthMap[e.month].expenses = e.total;
  }

  const monthlyTrend = Object.values(monthMap)
    .sort((a, b) => b.month.localeCompare(a.month))
    .map((m) => {
      const grossRevenue = m.collected - m.upstreamShare;
      return {
        ...m,
        grossRevenue,
        profit: grossRevenue - m.expenses,
      };
    });

  const depositsHeldTotal =
    db.prepare("SELECT COALESCE(SUM(security_deposit), 0) AS total FROM customers WHERE deposit_status IN ('held', 'refund_pending')").get().total || 0;
  const depositsRefundedTotal =
    db.prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM deposit_ledger WHERE type = 'refunded'").get().total || 0;

  res.json({
    summary: {
      totalCollected,
      totalUpstreamShare,
      yourGrossRevenue,
      totalExpenses,
      netProfit,
      depositsHeldTotal,
      depositsRefundedTotal,
    },
    filteredExpenseTotal,
    categoryBreakdown,
    monthlyTrend,
    expenses,
  });
});

app.post('/api/admin/expenses', requireAdmin, (req, res) => {
  const {
    title,
    category = 'Other',
    amount,
    expense_date,
    paid_to = '',
    payment_method = 'Bank Transfer',
    notes = '',
  } = req.body || {};

  if (!title || amount === undefined || Number(amount) <= 0) {
    return res.status(400).json({ error: 'Expense title and valid amount are required.' });
  }

  const dateVal = expense_date || new Date().toISOString().slice(0, 10);
  const result = db
    .prepare(`
      INSERT INTO expenses (title, category, amount, expense_date, paid_to, payment_method, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      String(title).trim(),
      String(category).trim(),
      Number(amount),
      dateVal,
      String(paid_to).trim(),
      String(payment_method).trim(),
      String(notes).trim()
    );

  const created = db.prepare('SELECT * FROM expenses WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json({ expense: created });
});

app.put('/api/admin/expenses/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM expenses WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Expense not found.' });

  const {
    title = existing.title,
    category = existing.category,
    amount = existing.amount,
    expense_date = existing.expense_date,
    paid_to = existing.paid_to,
    payment_method = existing.payment_method,
    notes = existing.notes,
  } = req.body || {};

  const cleanAadhaar = normalizeAadhaar(aadhaar_number);
  if (!cleanAadhaar) {
    return res.status(400).json({ error: 'Aadhaar card number must be exactly 12 digits.' });
  }

  db.prepare(`
    UPDATE expenses
    SET title = ?, category = ?, amount = ?, expense_date = ?, paid_to = ?, payment_method = ?, notes = ?
    WHERE id = ?
  `).run(
    String(title).trim(),
    String(category).trim(),
    Number(amount),
    expense_date,
    String(paid_to).trim(),
    String(payment_method).trim(),
    String(notes).trim(),
    id
  );

  const updated = db.prepare('SELECT * FROM expenses WHERE id = ?').get(id);
  res.json({ expense: updated });
});

app.delete('/api/admin/expenses/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const info = db.prepare('DELETE FROM expenses WHERE id = ?').run(id);
  if (info.changes === 0) return res.status(404).json({ error: 'Expense not found.' });
  res.json({ success: true });
});

// ==========================================
// ADMIN KYC & EQUIPMENT REGISTRY
// ==========================================

app.get('/api/admin/kyc-equipment', requireAdmin, (req, res) => {
  const search = String(req.query.search || '').trim().toLowerCase();
  const customers = db
    .prepare(`
      SELECT c.*, p.name AS plan_name, p.speed_mbps, p.price AS plan_price
      FROM customers c
      LEFT JOIN plans p ON c.plan_id = p.id
      ORDER BY c.id DESC
    `)
    .all();

  const allEquipment = db.prepare('SELECT * FROM customer_equipment ORDER BY id DESC').all();
  const equipByCustomer = {};
  for (const item of allEquipment) {
    if (!equipByCustomer[item.customer_id]) equipByCustomer[item.customer_id] = [];
    equipByCustomer[item.customer_id].push(item);
  }

  let records = customers.map((c) => ({
    ...c,
    kyc_verified: Boolean(c.kyc_verified),
    equipment: equipByCustomer[c.id] || [],
  }));

  if (search) {
    records = records.filter((r) => {
      const equipMatch = r.equipment.some(
        (e) =>
          (e.item_name || '').toLowerCase().includes(search) ||
          (e.serial_number || '').toLowerCase().includes(search) ||
          (e.brand_model || '').toLowerCase().includes(search)
      );
      return (
        (r.name || '').toLowerCase().includes(search) ||
        (r.customer_code || '').toLowerCase().includes(search) ||
        (r.phone || '').toLowerCase().includes(search) ||
        (r.aadhaar_number || '').toLowerCase().includes(search) ||
        (r.address || '').toLowerCase().includes(search) ||
        equipMatch
      );
    });
  }

  res.json({ records });
});

app.patch('/api/admin/customers/:id/kyc', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Customer not found.' });

  const {
    name = existing.name,
    phone = existing.phone,
    email = existing.email || '',
    aadhaar_number = existing.aadhaar_number || '',
    alternate_phone = existing.alternate_phone || '',
    kyc_verified = Boolean(existing.kyc_verified),
    security_deposit = existing.security_deposit ?? 1500,
    installation_date = existing.installation_date || '',
    address = existing.address,
    area = existing.area || '',
    plan_id = existing.plan_id,
    status = existing.status,
    payment_status = existing.payment_status,
    amount_due = existing.amount_due ?? 0,
    next_due_date = existing.next_due_date || '',
    notes = existing.notes || '',
    equipment = [],
  } = req.body || {};

  const cleanAadhaar = normalizeAadhaar(aadhaar_number);
  if (!cleanAadhaar) {
    return res.status(400).json({ error: 'Aadhaar card number must be exactly 12 digits.' });
  }

  const nextStatus =
    kyc_verified && (!status || status === 'kyc_pending') ? 'active' : String(status || existing.status).trim();

  db.prepare(`
    UPDATE customers
    SET name = ?, phone = ?, email = ?,
        aadhaar_number = ?, alternate_phone = ?, kyc_verified = ?,
        security_deposit = ?, installation_date = ?, address = ?, area = ?,
        plan_id = ?, status = ?, payment_status = ?, amount_due = ?, next_due_date = ?,
        notes = ?
    WHERE id = ?
  `).run(
    String(name).trim(),
    String(phone).trim(),
    String(email).trim(),
    cleanAadhaar,
    String(alternate_phone).trim(),
    kyc_verified ? 1 : 0,
    Number(security_deposit ?? 1500),
    String(installation_date).trim(),
    String(address).trim(),
    String(area).trim(),
    plan_id ? Number(plan_id) : null,
    nextStatus,
    String(payment_status).trim(),
    Number(amount_due ?? 0),
    String(next_due_date).trim(),
    String(notes).trim(),
    id
  );

  if (Array.isArray(equipment) && equipment.length > 0) {
    const today = new Date().toISOString().slice(0, 10);
    const insertEquip = db.prepare(`
      INSERT INTO customer_equipment (customer_id, item_name, brand_model, serial_number, quantity, condition_issued, status, issued_date, notes)
      VALUES (?, ?, ?, ?, ?, 'Good', 'issued', ?, ?)
    `);
    for (const eq of equipment) {
      if (!eq || !eq.item_name || !String(eq.item_name).trim()) continue;
      insertEquip.run(
        id,
        String(eq.item_name).trim(),
        String(eq.brand_model || '').trim(),
        String(eq.serial_number || '').trim(),
        String(eq.quantity || '1').trim(),
        installation_date || today,
        String(eq.notes || '').trim()
      );
      const qtyNum = parseFloat(String(eq.quantity || '1')) || 1;
      adjustInventoryStock(eq.item_name, -qtyNum);
    }
  }

  const updated = db
    .prepare(`
      SELECT c.*, p.name AS plan_name, p.speed_mbps, p.price AS plan_price
      FROM customers c
      LEFT JOIN plans p ON c.plan_id = p.id
      WHERE c.id = ?
    `)
    .get(id);

  res.json({ success: true, customer: updated });
});

function adjustInventoryStock(itemName, delta) {
  const numDelta = Number(delta || 0);
  if (!itemName || Number.isNaN(numDelta) || numDelta === 0) return;
  const inv = db
    .prepare('SELECT id, stock_qty FROM inventory_items WHERE LOWER(item_name) = LOWER(?) LIMIT 1')
    .get(String(itemName).trim());
  if (inv) {
    const nextQty = Math.max(0, Number(inv.stock_qty || 0) + numDelta);
    db.prepare('UPDATE inventory_items SET stock_qty = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(
      nextQty,
      inv.id
    );
  }
}

app.post('/api/admin/customers/:id/equipment', requireAdmin, (req, res) => {
  const customerId = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM customers WHERE id = ?').get(customerId);
  if (!existing) return res.status(404).json({ error: 'Customer not found.' });

  const {
    item_name,
    brand_model = '',
    serial_number = '',
    quantity = '1',
    condition_issued = 'Good',
    issued_date,
    notes = '',
  } = req.body || {};

  if (!item_name || !String(item_name).trim()) {
    return res.status(400).json({ error: 'Equipment item name is required.' });
  }

  const result = db
    .prepare(`
      INSERT INTO customer_equipment (customer_id, item_name, brand_model, serial_number, quantity, condition_issued, status, issued_date, notes)
      VALUES (?, ?, ?, ?, ?, ?, 'issued', ?, ?)
    `)
    .run(
      customerId,
      String(item_name).trim(),
      String(brand_model).trim(),
      String(serial_number).trim(),
      String(quantity || '1').trim(),
      String(condition_issued).trim(),
      issued_date || new Date().toISOString().slice(0, 10),
      String(notes).trim()
    );

  const item = db.prepare('SELECT * FROM customer_equipment WHERE id = ?').get(result.lastInsertRowid);
  const qtyNum = parseFloat(String(quantity || '1')) || 1;
  adjustInventoryStock(item.item_name, -qtyNum);
  res.status(201).json({ item });
});

app.patch('/api/admin/equipment/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM customer_equipment WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Equipment record not found.' });

  const status = req.body?.status || existing.status;
  const returnedDate =
    status === 'issued' ? '' : req.body?.returned_date || existing.returned_date || new Date().toISOString().slice(0, 10);
  const notes = req.body?.notes !== undefined ? String(req.body.notes).trim() : existing.notes;

  db.prepare('UPDATE customer_equipment SET status = ?, returned_date = ?, notes = ? WHERE id = ?').run(
    status,
    returnedDate,
    notes,
    id
  );

  if (existing.status === 'issued' && status === 'returned_good') {
    const qtyNum = parseFloat(String(existing.quantity || '1')) || 1;
    adjustInventoryStock(existing.item_name, qtyNum);
  }

  const updated = db.prepare('SELECT * FROM customer_equipment WHERE id = ?').get(id);
  res.json({ item: updated });
});

app.delete('/api/admin/equipment/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const info = db.prepare('DELETE FROM customer_equipment WHERE id = ?').run(id);
  if (info.changes === 0) return res.status(404).json({ error: 'Equipment record not found.' });
  res.json({ success: true });
});

// ==========================================
// ADMIN SUPPORT TICKETS
// ==========================================

app.get('/api/admin/tickets', requireAdmin, (req, res) => {
  const { status, search } = req.query;
  let sql = `
    SELECT t.*, c.address AS customer_address, c.area AS customer_area, p.name AS plan_name
    FROM support_tickets t
    LEFT JOIN customers c ON t.customer_id = c.id
    LEFT JOIN plans p ON c.plan_id = p.id
    WHERE 1=1
  `;
  const params = [];
  if (status && status !== 'all') {
    sql += ' AND t.status = ?';
    params.push(status);
  }
  if (search && String(search).trim()) {
    const q = `%${String(search).trim()}%`;
    sql += ' AND (t.ticket_no LIKE ? OR t.name LIKE ? OR t.phone LIKE ? OR t.customer_code LIKE ? OR t.description LIKE ?)';
    params.push(q, q, q, q, q);
  }
  sql += " ORDER BY CASE t.status WHEN 'logged' THEN 0 WHEN 'in_progress' THEN 1 WHEN 'resolved' THEN 2 ELSE 3 END, t.id DESC";
  const tickets = db.prepare(sql).all(...params);
  res.json({ tickets });
});

app.post('/api/admin/tickets', requireAdmin, (req, res) => {
  const { customer_id = null, name, phone, issue_type = 'No Internet', description, assigned_to = '' } = req.body || {};
  let cust = null;
  if (customer_id) {
    cust = db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(customer_id));
  }
  const finalName = cust ? cust.name : String(name || '').trim();
  const finalPhone = cust ? cust.phone : String(phone || '').trim();
  if (!finalName || !finalPhone || !description || !String(description).trim()) {
    return res.status(400).json({ error: 'Customer name, phone, and complaint description are required.' });
  }

  const ticketNo = generateTicketNo();
  const result = db
    .prepare(`
      INSERT INTO support_tickets (ticket_no, customer_id, customer_code, name, phone, issue_type, description, status, assigned_to)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'logged', ?)
    `)
    .run(
      ticketNo,
      cust ? cust.id : null,
      cust ? cust.customer_code : '',
      finalName,
      finalPhone,
      String(issue_type).trim(),
      String(description).trim(),
      String(assigned_to).trim()
    );

  const ticket = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json({ ticket });
});

app.patch('/api/admin/tickets/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Ticket not found.' });

  const status = req.body?.status ?? existing.status;
  const assigned_to = req.body?.assigned_to ?? existing.assigned_to;
  const resolution_notes = req.body?.resolution_notes ?? existing.resolution_notes;

  db.prepare(`
    UPDATE support_tickets
    SET status = ?, assigned_to = ?, resolution_notes = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(status, String(assigned_to).trim(), String(resolution_notes).trim(), id);

  const updated = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(id);
  res.json({ ticket: updated });
});

app.delete('/api/admin/tickets/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM support_tickets WHERE id = ?').run(id);
  res.json({ success: true });
});

// ==========================================
// ADMIN INVENTORY & STOCK TRACKER
// ==========================================

app.get('/api/admin/inventory', requireAdmin, (req, res) => {
  const items = db.prepare('SELECT * FROM inventory_items ORDER BY item_name ASC').all();
  res.json({ items });
});

app.post('/api/admin/inventory', requireAdmin, (req, res) => {
  const { item_name, brand_model = '', unit = 'pcs', stock_qty = 0, min_alert_qty = 5, unit_cost = 0, notes = '' } = req.body || {};
  if (!item_name || !String(item_name).trim()) {
    return res.status(400).json({ error: 'Item name is required.' });
  }
  const result = db
    .prepare(`
      INSERT INTO inventory_items (item_name, brand_model, unit, stock_qty, min_alert_qty, unit_cost, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      String(item_name).trim(),
      String(brand_model).trim(),
      String(unit).trim(),
      Number(stock_qty || 0),
      Number(min_alert_qty || 5),
      Number(unit_cost || 0),
      String(notes).trim()
    );
  const item = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json({ item });
});

app.put('/api/admin/inventory/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Inventory item not found.' });

  const {
    item_name = existing.item_name,
    brand_model = existing.brand_model,
    unit = existing.unit,
    stock_qty = existing.stock_qty,
    min_alert_qty = existing.min_alert_qty,
    unit_cost = existing.unit_cost,
    notes = existing.notes,
  } = req.body || {};

  const cleanAadhaar = normalizeAadhaar(aadhaar_number);
  if (!cleanAadhaar) {
    return res.status(400).json({ error: 'Aadhaar card number must be exactly 12 digits.' });
  }

  db.prepare(`
    UPDATE inventory_items
    SET item_name = ?, brand_model = ?, unit = ?, stock_qty = ?, min_alert_qty = ?, unit_cost = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(
    String(item_name).trim(),
    String(brand_model).trim(),
    String(unit).trim(),
    Math.max(0, Number(stock_qty)),
    Number(min_alert_qty),
    Number(unit_cost),
    String(notes).trim(),
    id
  );

  const updated = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id);
  res.json({ item: updated });
});

app.delete('/api/admin/inventory/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM inventory_items WHERE id = ?').run(id);
  res.json({ success: true });
});

// ==========================================
// SECURITY DEPOSITS, CANCELLATIONS & REFUNDS
// ==========================================

app.get('/api/admin/deposits', requireAdmin, (req, res) => {
  const customers = db
    .prepare(`
      SELECT c.*, p.name AS plan_name, p.speed_mbps
      FROM customers c
      LEFT JOIN plans p ON c.plan_id = p.id
      ORDER BY
        CASE WHEN c.deposit_status = 'refund_pending' THEN 0
             WHEN c.cancellation_notice_date != '' AND c.status != 'cancelled' THEN 1
             WHEN c.status = 'cancelled' THEN 2
             ELSE 3 END,
        c.id DESC
    `)
    .all();

  const equipmentRows = db.prepare('SELECT * FROM customer_equipment ORDER BY id DESC').all();
  const ledger = db
    .prepare(`
      SELECT dl.*, c.name AS customer_name, c.customer_code, c.phone AS customer_phone,
             c.address AS customer_address, c.area AS customer_area
      FROM deposit_ledger dl
      JOIN customers c ON dl.customer_id = c.id
      ORDER BY dl.id DESC
    `)
    .all();

  const equipByCust = {};
  for (const eq of equipmentRows) {
    if (!equipByCust[eq.customer_id]) equipByCust[eq.customer_id] = [];
    equipByCust[eq.customer_id].push(eq);
  }
  const ledgerByCust = {};
  for (const row of ledger) {
    if (!ledgerByCust[row.customer_id]) ledgerByCust[row.customer_id] = [];
    ledgerByCust[row.customer_id].push(row);
  }

  const enriched = customers.map((c) => {
    const eqList = equipByCust[c.id] || [];
    const depList = ledgerByCust[c.id] || [];
    return {
      ...enrichCustomerRow(c),
      equipment: eqList,
      issued_equip_count: eqList.filter((e) => e.status === 'issued').length,
      damaged_equip_count: eqList.filter((e) => e.status === 'returned_damaged' || e.status === 'missing').length,
      returned_ok_count: eqList.filter((e) => e.status === 'returned_good').length,
      deposit_records: depList,
    };
  });

  const heldRows = enriched.filter((c) => c.deposit_status === 'held');
  const refundPendingRows = enriched.filter((c) => c.deposit_status === 'refund_pending');
  const noticeRows = enriched.filter((c) => c.cancellation_notice_date && c.status !== 'cancelled');
  const cancelledRows = enriched.filter((c) => c.status === 'cancelled');
  const refundedRows = enriched.filter((c) => c.deposit_status === 'refunded');
  const forfeitedRows = enriched.filter((c) => c.deposit_status === 'forfeited');

  const summary = {
    heldCount: heldRows.length,
    heldTotal: heldRows.reduce((s, c) => s + Number(c.security_deposit || 0), 0),
    noticeCount: noticeRows.length,
    refundPendingCount: refundPendingRows.length,
    refundPendingTotal: refundPendingRows.reduce((s, c) => s + Number(c.security_deposit || 0), 0),
    cancelledCount: cancelledRows.length,
    refundedCount: refundedRows.length,
    refundedTotal: ledger.filter((l) => l.type === 'refunded').reduce((s, l) => s + Number(l.amount || 0), 0),
    forfeitedCount: forfeitedRows.length,
  };

  res.json({ summary, customers: enriched, ledger });
});

app.post('/api/admin/customers/:id/deposit', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!customer) return res.status(404).json({ error: 'Customer not found.' });

  const {
    type = 'collected',
    amount,
    method = 'UPI',
    reference = '',
    notes = '',
    deduction_amount = 0,
    deduction_reason = '',
    equipment_waived = false,
    waiver_reason = '',
  } = req.body || {};
  if (!['collected', 'refunded', 'forfeited'].includes(type)) {
    return res.status(400).json({ error: 'Invalid deposit transaction type.' });
  }

  if (type === 'refunded') {
    const stillIssued = db
      .prepare("SELECT id FROM customer_equipment WHERE customer_id = ? AND status = 'issued'")
      .all(id);
    if (stillIssued.length > 0 && !equipment_waived) {
      return res.status(400).json({
        error: 'Mandatory Equipment Check: Mark all issued equipment (Returned OK / Damaged / Missing) before issuing a refund, or approve the rare exception with a written reason.',
      });
    }
    if (stillIssued.length > 0 && equipment_waived && !String(waiver_reason).trim()) {
      return res.status(400).json({
        error: 'Please enter a written reason for issuing a refund without taking back equipment.',
      });
    }
  }

  const heldAmt = Number(customer.security_deposit ?? 1500);
  const dedAmt =
    type === 'forfeited'
      ? heldAmt
      : type === 'refunded'
        ? Math.min(heldAmt, Math.max(0, Number(deduction_amount || 0)))
        : 0;
  const computedRefund = Math.max(0, heldAmt - dedAmt);
  const amt =
    type === 'forfeited'
      ? 0
      : type === 'refunded' && amount === undefined
        ? computedRefund
        : Number(amount ?? heldAmt);
  if (amt < 0 || (type === 'collected' && amt <= 0)) {
    return res.status(400).json({ error: 'Valid deposit amount is required.' });
  }

  const maxId = db.prepare('SELECT COALESCE(MAX(id), 0) AS maxId FROM deposit_ledger').get().maxId || 0;
  const prefix = type === 'refunded' ? 'REF' : type === 'forfeited' ? 'FRF' : 'DEP';
  const receiptNo = `${prefix}-${String(maxId + 1).padStart(6, '0')}`;

  const result = db
    .prepare(`
      INSERT INTO deposit_ledger (
        customer_id, receipt_no, type, amount, method, reference, notes,
        deduction_amount, deduction_reason, equipment_waived, waiver_reason
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      id,
      receiptNo,
      type,
      amt,
      String(method).trim(),
      String(reference).trim(),
      String(notes).trim(),
      dedAmt,
      String(deduction_reason).trim(),
      equipment_waived ? 1 : 0,
      String(waiver_reason).trim()
    );

  const nextDepositStatus = type === 'collected' ? 'held' : type === 'refunded' ? 'refunded' : 'forfeited';
  if (type === 'collected') {
    db.prepare('UPDATE customers SET deposit_status = ?, security_deposit = ? WHERE id = ?').run(nextDepositStatus, amt, id);
  } else {
    db.prepare('UPDATE customers SET deposit_status = ? WHERE id = ?').run(nextDepositStatus, id);
  }

  const record = db
    .prepare(`
      SELECT dl.*, c.name AS customer_name, c.customer_code, c.phone AS customer_phone,
             c.address AS customer_address, c.area AS customer_area
      FROM deposit_ledger dl
      JOIN customers c ON dl.customer_id = c.id
      WHERE dl.id = ?
    `)
    .get(result.lastInsertRowid);

  res.status(201).json({ record });
});

app.post('/api/admin/customers/:id/cancellation-notice', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!customer) return res.status(404).json({ error: 'Customer not found.' });

  const today = new Date().toISOString().slice(0, 10);
  const noticeDate = String(req.body?.notice_date || today).trim();
  let effectiveDate = String(req.body?.effective_date || '').trim();
  if (!effectiveDate) {
    const d = new Date(`${noticeDate}T00:00:00`);
    d.setMonth(d.getMonth() + 1);
    effectiveDate = d.toISOString().slice(0, 10);
  }
  const noticeRefNo = String(req.body?.notice_ref_no || '').trim();
  const noticeReceivedBy = String(req.body?.notice_received_by || '').trim();
  const noticeMode = String(req.body?.notice_mode || 'Written Letter').trim();
  const refundUpiOrBank = String(req.body?.refund_upi_or_bank || '').trim();
  const reason = String(req.body?.reason || '').trim();

  if (!noticeRefNo || !noticeReceivedBy) {
    return res.status(400).json({ error: 'Notice Reference / Letter No. and Received By staff name are required.' });
  }

  db.prepare(`
    UPDATE customers
    SET cancellation_notice_date = ?, cancellation_effective_date = ?, cancellation_reason = ?,
        notice_ref_no = ?, notice_received_by = ?, notice_mode = ?, refund_upi_or_bank = ?
    WHERE id = ?
  `).run(noticeDate, effectiveDate, reason, noticeRefNo, noticeReceivedBy, noticeMode, refundUpiOrBank, id);

  res.json({ success: true, notice_date: noticeDate, effective_date: effectiveDate });
});

app.post('/api/admin/customers/:id/cancel', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!customer) return res.status(404).json({ error: 'Customer not found.' });

  const {
    cancelled_date,
    reason = customer.cancellation_reason || '',
    equipment_decisions = [],
    equipment_waived = false,
    waiver_reason = '',
  } = req.body || {};

  const today = new Date().toISOString().slice(0, 10);
  const cancelledDate = String(cancelled_date || today).trim();

  // Apply any inline equipment inspection decisions submitted during cancellation
  if (Array.isArray(equipment_decisions) && equipment_decisions.length > 0) {
    for (const dec of equipment_decisions) {
      const eq = db.prepare('SELECT * FROM customer_equipment WHERE id = ? AND customer_id = ?').get(Number(dec.id), id);
      if (!eq) continue;
      const nextSt = ['returned_good', 'returned_damaged', 'missing', 'issued'].includes(dec.status)
        ? dec.status
        : eq.status;
      const retDate = nextSt === 'issued' ? '' : eq.returned_date || today;
      db.prepare('UPDATE customer_equipment SET status = ?, returned_date = ?, notes = ? WHERE id = ?').run(
        nextSt,
        retDate,
        String(dec.notes ?? eq.notes ?? '').trim(),
        eq.id
      );
      if (eq.status !== 'returned_good' && nextSt === 'returned_good') {
        adjustInventoryStock(eq.item_name, eq.quantity);
      }
    }
  }

  // Enforce mandatory equipment check
  const remainingIssued = db
    .prepare("SELECT id FROM customer_equipment WHERE customer_id = ? AND status = 'issued'")
    .all(id);
  if (remainingIssued.length > 0 && !equipment_waived) {
    return res.status(400).json({
      error: 'Mandatory Equipment Check: Please mark every issued router/cable (Returned OK / Damaged / Missing), or explicitly approve the rare exception with a reason.',
    });
  }
  if (remainingIssued.length > 0 && equipment_waived && !String(waiver_reason).trim()) {
    return res.status(400).json({
      error: 'Please enter a written reason for cancelling without taking equipment back.',
    });
  }

  const d = new Date(`${cancelledDate}T00:00:00`);
  d.setDate(d.getDate() + 30);
  const refundDueDate = d.toISOString().slice(0, 10);
  const nextDepositStatus = customer.deposit_status === 'held' ? 'refund_pending' : customer.deposit_status;
  const finalReason = [String(reason).trim(), equipment_waived && waiver_reason ? `Equip Exception: ${waiver_reason}` : '']
    .filter(Boolean)
    .join(' | ');

  db.prepare(`
    UPDATE customers
    SET status = 'cancelled', cancelled_date = ?, refund_due_date = ?, cancellation_reason = ?, deposit_status = ?,
        upcoming_plan_id = NULL, upcoming_plan_months = 1, upcoming_plan_paid = 0, upcoming_plan_note = ''
    WHERE id = ?
  `).run(cancelledDate, refundDueDate, finalReason, nextDepositStatus, id);

  res.json({ success: true, cancelled_date: cancelledDate, refund_due_date: refundDueDate, deposit_status: nextDepositStatus });
});

app.post('/api/admin/customers/:id/reactivate', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  if (!customer) return res.status(404).json({ error: 'Customer not found.' });
  if (customer.status !== 'cancelled') {
    return res.status(400).json({ error: 'Only cancelled connections can be reactivated.' });
  }

  const today = new Date().toISOString().slice(0, 10);
  const planId = Number(req.body?.plan_id || customer.plan_id);
  const plan = db.prepare('SELECT * FROM plans WHERE id = ?').get(planId);
  if (!plan) return res.status(400).json({ error: 'Please select a valid broadband plan.' });

  const months = Math.max(1, Math.min(24, Number(req.body?.months || 1)));
  const startDate = String(req.body?.start_date || today).trim() || today;
  const nextDueDate = addMonths(startDate, months);
  const collectPayment = req.body?.collect_payment !== false;
  const method = ['UPI', 'Cash', 'Bank Transfer', 'Card', 'Razorpay'].includes(req.body?.method)
    ? req.body.method
    : 'UPI';
  const reference = String(req.body?.reference || '').trim();
  const notes = String(req.body?.notes || '').trim();

  // Compute authoritative plan total (respecting pricing_tiers & GST settings)
  let pricingTiers = {};
  try {
    pricingTiers = plan.pricing_tiers ? JSON.parse(plan.pricing_tiers) : {};
  } catch {
    pricingTiers = {};
  }
  const monthlyBase = Number(pricingTiers[String(months)] ?? plan.price ?? 0);
  const planBaseTotal = monthlyBase * months;
  const settingsRows = db.prepare('SELECT key, value FROM settings').all();
  const rawSettings = Object.fromEntries(settingsRows.map((r) => [r.key, r.value]));
  const gstEnabled = rawSettings.gst_enabled !== 'false';
  const gstRate = Number(rawSettings.gst_rate ?? 18);
  const planTotal = gstEnabled ? Math.round(planBaseTotal * (1 + gstRate / 100)) : Math.round(planBaseTotal);

  // Security deposit: if previously refunded, forfeited, or not_collected, allow collecting a fresh deposit
  const hadSettledDeposit = ['refunded', 'forfeited', 'not_collected', ''].includes(customer.deposit_status || '');
  const requestedDeposit = Math.max(0, Number(req.body?.security_deposit ?? (hadSettledDeposit ? 1500 : customer.security_deposit || 0)));

  let nextDepositStatus = 'held';
  let nextSecurityDeposit = Number(customer.security_deposit || 0);
  let depReceiptNo = '';
  let depositCollectedNow = 0;

  if (hadSettledDeposit) {
    nextSecurityDeposit = requestedDeposit;
    if (requestedDeposit > 0 && collectPayment) {
      const depMax = db.prepare('SELECT COALESCE(MAX(id), 0) AS maxId FROM deposit_ledger').get().maxId || 0;
      depReceiptNo = `DEP-${String(depMax + 1).padStart(6, '0')}`;
      db.prepare(`
        INSERT INTO deposit_ledger (customer_id, receipt_no, type, amount, method, reference, notes)
        VALUES (?, ?, 'collected', ?, ?, ?, ?)
      `).run(
        id,
        depReceiptNo,
        requestedDeposit,
        method,
        reference,
        notes || 'Fresh security deposit collected on connection reactivation'
      );
      nextDepositStatus = 'held';
      depositCollectedNow = requestedDeposit;
    } else {
      nextDepositStatus = 'not_collected';
    }
  } else {
    // Deposit was still 'held' or 'refund_pending' (not refunded yet) -> retain as held
    nextDepositStatus = 'held';
  }

  let nextPaymentStatus = 'pending';
  let nextAmountDue = planTotal;
  let nextLastPaidDate = customer.last_paid_date || '';

  if (collectPayment && planTotal > 0) {
    db.prepare(`
      INSERT INTO payments (
        customer_id, plan_id, amount, upstream_share, method, reference,
        paid_for_month, notes, paid_at, deposit_collected, deposit_receipt_no
      )
      VALUES (?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      plan.id,
      planTotal,
      method,
      reference,
      startDate.slice(0, 7),
      notes || `Connection reactivated (${months} month${months > 1 ? 's' : ''})`,
      new Date().toISOString(),
      depositCollectedNow,
      depReceiptNo
    );
    nextPaymentStatus = 'paid';
    nextAmountDue = 0;
    nextLastPaidDate = startDate;
  }

  // Clear all old cancellation, 1-month notice, and upcoming upgrade fields so the customer starts fresh
  db.prepare(`
    UPDATE customers
    SET status = 'active',
        plan_id = ?,
        billing_months = ?,
        installation_date = ?,
        next_due_date = ?,
        payment_status = ?,
        amount_due = ?,
        last_paid_date = ?,
        security_deposit = ?,
        deposit_status = ?,
        cancelled_date = '',
        refund_due_date = '',
        cancellation_notice_date = '',
        cancellation_effective_date = '',
        cancellation_reason = '',
        notice_ref_no = '',
        notice_received_by = '',
        notice_mode = '',
        upcoming_plan_id = NULL,
        upcoming_plan_months = 1,
        upcoming_plan_paid = 0,
        upcoming_plan_note = ''
    WHERE id = ?
  `).run(
    plan.id,
    months,
    startDate,
    nextDueDate,
    nextPaymentStatus,
    nextAmountDue,
    nextLastPaidDate,
    nextSecurityDeposit,
    nextDepositStatus,
    id
  );

  const updated = db
    .prepare(`
      SELECT c.*, p.name AS plan_name, p.speed_mbps, p.price AS plan_price
      FROM customers c
      LEFT JOIN plans p ON c.plan_id = p.id
      WHERE c.id = ?
    `)
    .get(id);

  res.json({
    success: true,
    customer: updated,
    next_due_date: nextDueDate,
    plan_total: planTotal,
    deposit_collected: depositCollectedNow,
    deposit_receipt_no: depReceiptNo,
  });
});

// ==========================================
// FIREBASE CLOUD FIRESTORE SYNC (fiber-df6b4)
// ==========================================

app.get('/api/admin/firebase/status', requireAdmin, (req, res) => {
  res.json(getFirebaseSyncStatus());
});

app.post('/api/admin/firebase/sync', requireAdmin, async (req, res) => {
  const result = await syncAllToFirebase(db);
  if (!result.ok) {
    return res.status(500).json({ error: result.lastError || 'Firebase sync failed', ...result });
  }
  res.json(result);
});

// ==========================================
// SERVE FRONTEND IN PRODUCTION
// ==========================================

const distDir = path.join(__dirname, '..', 'dist');
if (!isServerless && fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// Global error handler — never leak stack traces in production (Checklist #17)
app.use((err, req, res, next) => {
  console.error('[SERVER_ERROR]', err?.message || err);
  if (res.headersSent) return next(err);
  res.status(err?.status || 500).json({
    error: IS_PROD ? 'Internal server error.' : err?.message || 'Internal server error.',
  });
});

if (require.main === module) {
  ensureDbReady(true).then(() => {
    app.listen(PORT, () => {
      console.log(`CityFiber ISP server running at http://localhost:${PORT} (Firebase Firestore connected)`);
    });
  });
}

module.exports = { app, ensureDbReady };
