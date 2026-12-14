const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const isServerless = Boolean(process.env.VERCEL || process.env.NOW_REGION || process.env.USE_MEMORY_DB);

let db;
if (isServerless) {
  db = new DatabaseSync(':memory:');
} else {
  const dataDir = path.join(__dirname, '..', 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const dbPath = path.join(dataDir, 'isp.db');
  db = new DatabaseSync(dbPath);
}

db.exec(`
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    speed_mbps INTEGER NOT NULL,
    upload_mbps INTEGER NOT NULL,
    price REAL NOT NULL,
    billing_cycle TEXT NOT NULL DEFAULT 'monthly',
    data_limit TEXT NOT NULL DEFAULT 'Unlimited',
    tagline TEXT DEFAULT '',
    benefits TEXT NOT NULL DEFAULT '[]',
    category TEXT NOT NULL DEFAULT 'wifi_only',
    router_badge TEXT DEFAULT '',
    ott_summary TEXT DEFAULT '',
    pricing_tiers TEXT NOT NULL DEFAULT '{}',
    is_popular INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS leads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT DEFAULT '',
    address TEXT NOT NULL,
    area TEXT DEFAULT '',
    plan_id INTEGER REFERENCES plans(id) ON DELETE SET NULL,
    notes TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'new',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT DEFAULT '',
    address TEXT NOT NULL,
    area TEXT DEFAULT '',
    plan_id INTEGER REFERENCES plans(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'active',
    payment_status TEXT NOT NULL DEFAULT 'pending',
    amount_due REAL NOT NULL DEFAULT 0,
    billing_day INTEGER NOT NULL DEFAULT 1,
    next_due_date TEXT NOT NULL,
    last_paid_date TEXT DEFAULT NULL,
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    plan_id INTEGER REFERENCES plans(id) ON DELETE SET NULL,
    amount REAL NOT NULL,
    method TEXT NOT NULL DEFAULT 'UPI',
    reference TEXT DEFAULT '',
    paid_for_month TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    paid_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS banners (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT DEFAULT '',
    image_url TEXT NOT NULL,
    link_url TEXT DEFAULT '#plans',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS customer_accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    phone TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
    is_verified INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS email_otps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    purpose TEXT NOT NULL,
    otp_code TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Other',
    amount REAL NOT NULL,
    expense_date TEXT NOT NULL,
    paid_to TEXT DEFAULT '',
    payment_method TEXT DEFAULT 'Bank Transfer',
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS customer_equipment (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    item_name TEXT NOT NULL,
    brand_model TEXT DEFAULT '',
    serial_number TEXT DEFAULT '',
    quantity TEXT DEFAULT '1',
    condition_issued TEXT NOT NULL DEFAULT 'Good',
    status TEXT NOT NULL DEFAULT 'issued',
    issued_date TEXT NOT NULL,
    returned_date TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS support_tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_no TEXT UNIQUE NOT NULL,
    customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
    customer_code TEXT DEFAULT '',
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    issue_type TEXT NOT NULL DEFAULT 'No Internet',
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'logged',
    assigned_to TEXT DEFAULT '',
    resolution_notes TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS inventory_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_name TEXT NOT NULL,
    brand_model TEXT DEFAULT '',
    unit TEXT NOT NULL DEFAULT 'pcs',
    stock_qty REAL NOT NULL DEFAULT 0,
    min_alert_qty REAL NOT NULL DEFAULT 5,
    unit_cost REAL NOT NULL DEFAULT 0,
    notes TEXT DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

function seedDatabase() {
  const planCount = db.prepare('SELECT COUNT(*) AS count FROM plans').get().count;
  if (planCount === 0) {
    const insertPlan = db.prepare(`
      INSERT INTO plans (name, speed_mbps, upload_mbps, price, billing_cycle, data_limit, tagline, benefits, is_popular, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertPlan.run(
      'Essential Fiber',
      50,
      50,
      499,
      'monthly',
      'Unlimited',
      'Reliable everyday browsing & HD streaming',
      JSON.stringify([
        'Symmetrical 50 Mbps Download & Upload',
        'Prepaid Unlimited Data (No FUP)',
        'Wi-Fi Router/Modem Included',
        '48-Hour Installation Guarantee',
      ]),
      0,
      1
    );

    insertPlan.run(
      'Stream Pro 150',
      150,
      150,
      799,
      'monthly',
      'Unlimited',
      'Built for 4K streaming, remote work & families',
      JSON.stringify([
        'Symmetrical 150 Mbps Fiber Speed',
        'Wi-Fi Router/Modem Included',
        'Zero Installation & Activation Fee',
        'Low-Latency Gaming Routing',
        '24/7 Priority WhatsApp & Phone Support',
      ]),
      1,
      1
    );

    insertPlan.run(
      'Ultra 300',
      300,
      300,
      1199,
      'monthly',
      'Unlimited',
      'High-speed fiber for multi-device homes & creators',
      JSON.stringify([
        'Symmetrical 300 Mbps Pure Fiber',
        'Wi-Fi Router/Modem Included',
        'Prepaid Multi-Month Discounts',
        'Static IP Option Available',
        'Same-Day Priority Technician Dispatch',
      ]),
      0,
      1
    );

    insertPlan.run(
      'Gigabit Apex',
      1000,
      1000,
      2499,
      'monthly',
      'Unlimited',
      '1 Gbps dedicated-grade fiber for studios & offices',
      JSON.stringify([
        '1000 Mbps (1 Gbps) Symmetrical Fiber',
        'High-Speed Wi-Fi Router/Modem Included',
        'Dedicated Static IPv4 Address',
        '99.95% Uptime SLA Guarantee',
        'Dedicated Account Engineer',
      ]),
      0,
      1
    );
  }

  const settingsCount = db.prepare('SELECT COUNT(*) AS count FROM settings').get().count;
  if (settingsCount === 0) {
    const insertSetting = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)');
    const defaults = {
      brand_name: 'CityFiber',
      brand_tagline: 'Pure Fiber. Zero Throttling. Local Support.',
      currency_symbol: '₹',
      support_phone: '+91 98765 43210',
      support_email: 'support@cityfiber.in',
      service_areas: 'Sector 14, MG Road, Indiranagar, Koramangala, Whitefield, HSR Layout',
    };
    for (const [k, v] of Object.entries(defaults)) {
      insertSetting.run(k, v);
    }
  }

  const customerCount = db.prepare('SELECT COUNT(*) AS count FROM customers').get().count;
  if (customerCount === 0) {
    const plans = db.prepare('SELECT id, price FROM plans ORDER BY speed_mbps ASC').all();
    const p50 = plans[0]?.id || 1;
    const p150 = plans[1]?.id || 2;
    const p300 = plans[2]?.id || 3;
    const p1000 = plans[3]?.id || 4;

    const insertCustomer = db.prepare(`
      INSERT INTO customers (customer_code, name, phone, email, address, area, plan_id, status, payment_status, amount_due, billing_day, next_due_date, last_paid_date, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertCustomer.run(
      'NF-1001',
      'Aarav Sharma',
      '9811223344',
      'aarav.sharma@example.com',
      'Flat 402, Palm Grove Apartments',
      'Indiranagar',
      p150,
      'active',
      'paid',
      0,
      5,
      '2027-01-05',
      '2026-12-05',
      'Auto-pays via UPI on the 5th'
    );

    insertCustomer.run(
      'NF-1002',
      'Priya Nair',
      '9822334455',
      'priya.nair@example.com',
      '18, 2nd Cross, 1st Block',
      'Koramangala',
      p300,
      'active',
      'overdue',
      1199,
      1,
      '2026-12-01',
      '2026-11-01',
      'Reminder sent on WhatsApp'
    );

    insertCustomer.run(
      'NF-1003',
      'Rohan Verma',
      '9833445566',
      'rohan.v@example.com',
      'House 77, Green Park Lane',
      'HSR Layout',
      p150,
      'active',
      'pending',
      799,
      15,
      '2026-12-15',
      '2026-11-15',
      'Prefers cash or UPI collection'
    );

    insertCustomer.run(
      'NF-1004',
      'PixelCraft Studio',
      '9844556677',
      'ops@pixelcraft.io',
      '3rd Floor, Tech Hub Tower',
      'Whitefield',
      p1000,
      'active',
      'paid',
      0,
      10,
      '2027-01-10',
      '2026-12-10',
      'Static IP assigned: 103.44.12.88'
    );

    insertCustomer.run(
      'NF-1005',
      'Meera Krishnan',
      '9855667788',
      'meera.k@example.com',
      'B-12, Maple Residency',
      'Sector 14',
      p50,
      'suspended',
      'overdue',
      998,
      1,
      '2026-11-01',
      '2026-09-02',
      '2 months due — temporarily suspended'
    );

    const insertPayment = db.prepare(`
      INSERT INTO payments (customer_id, plan_id, amount, method, reference, paid_for_month, notes, paid_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertPayment.run(1, p150, 799, 'UPI', 'UPI-88421092', '2026-12', 'Monthly renewal', '2026-12-05T10:15:00Z');
    insertPayment.run(4, p1000, 2499, 'Bank Transfer', 'NEFT-903122', '2026-12', 'Corporate invoice #412', '2026-12-10T14:30:00Z');
    insertPayment.run(2, p300, 1199, 'UPI', 'UPI-77210045', '2026-11', 'November cycle', '2026-11-02T09:10:00Z');
  }

  const leadCount = db.prepare('SELECT COUNT(*) AS count FROM leads').get().count;
  if (leadCount === 0) {
    const plans = db.prepare('SELECT id FROM plans ORDER BY speed_mbps ASC').all();
    const p150 = plans[1]?.id || 2;
    const p300 = plans[2]?.id || 3;

    const insertLead = db.prepare(`
      INSERT INTO leads (name, phone, email, address, area, plan_id, notes, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertLead.run(
      'Vikram Malhotra',
      '9899001122',
      'vikram.m@example.com',
      '24, Orchid Enclave, 4th Main',
      'Indiranagar',
      p150,
      'Wants installation this weekend',
      'new'
    );

    insertLead.run(
      'Sneha Patel',
      '9888776655',
      'sneha.patel@example.com',
      'Flat 1104, Skyline Towers',
      'Koramangala',
      p300,
      'Switching from previous ISP, needs dual-band router',
      'contacted'
    );
  }

  const bannerCount = db.prepare('SELECT COUNT(*) AS count FROM banners').get().count;
  if (bannerCount === 0) {
    db.prepare(`
      INSERT INTO banners (title, image_url, link_url, sort_order, is_active)
      VALUES (?, ?, ?, ?, ?)
    `).run('Pure Optical Fiber Broadband', '/hero-fiber.jpg', '#plans', 1, 1);
  }
}

seedDatabase();

// Safe schema migration for existing isp.db
const planCols = db.prepare('PRAGMA table_info(plans)').all().map((c) => c.name);
if (!planCols.includes('category')) {
  db.exec("ALTER TABLE plans ADD COLUMN category TEXT NOT NULL DEFAULT 'wifi_only'");
}
if (!planCols.includes('router_badge')) {
  db.exec("ALTER TABLE plans ADD COLUMN router_badge TEXT DEFAULT ''");
}
if (!planCols.includes('ott_summary')) {
  db.exec("ALTER TABLE plans ADD COLUMN ott_summary TEXT DEFAULT ''");
}
  if (!planCols.includes('pricing_tiers')) {
  db.exec("ALTER TABLE plans ADD COLUMN pricing_tiers TEXT NOT NULL DEFAULT '{}'");
}
if (!planCols.includes('upstream_cost')) {
  db.exec('ALTER TABLE plans ADD COLUMN upstream_cost REAL NOT NULL DEFAULT 0');
}
if (!planCols.includes('post_fup_speed')) {
  db.exec("ALTER TABLE plans ADD COLUMN post_fup_speed TEXT DEFAULT ''");
}
if (!planCols.includes('is_coming_soon')) {
  db.exec('ALTER TABLE plans ADD COLUMN is_coming_soon INTEGER NOT NULL DEFAULT 0');
}
if (!planCols.includes('is_truly_unlimited')) {
  db.exec('ALTER TABLE plans ADD COLUMN is_truly_unlimited INTEGER NOT NULL DEFAULT 0');
}

const paymentCols = db.prepare('PRAGMA table_info(payments)').all().map((c) => c.name);
if (!paymentCols.includes('upstream_share')) {
  db.exec('ALTER TABLE payments ADD COLUMN upstream_share REAL NOT NULL DEFAULT 0');
}

const custCols = db.prepare('PRAGMA table_info(customers)').all().map((c) => c.name);
if (!custCols.includes('aadhaar_number')) {
  db.exec("ALTER TABLE customers ADD COLUMN aadhaar_number TEXT DEFAULT ''");
}
if (!custCols.includes('alternate_phone')) {
  db.exec("ALTER TABLE customers ADD COLUMN alternate_phone TEXT DEFAULT ''");
}
if (!custCols.includes('kyc_verified')) {
  db.exec('ALTER TABLE customers ADD COLUMN kyc_verified INTEGER NOT NULL DEFAULT 0');
}
if (!custCols.includes('security_deposit')) {
  db.exec('ALTER TABLE customers ADD COLUMN security_deposit REAL NOT NULL DEFAULT 1500');
}
if (!custCols.includes('installation_date')) {
  db.exec("ALTER TABLE customers ADD COLUMN installation_date TEXT DEFAULT ''");
}
if (!custCols.includes('upcoming_plan_id')) {
  db.exec('ALTER TABLE customers ADD COLUMN upcoming_plan_id INTEGER REFERENCES plans(id) ON DELETE SET NULL');
}
if (!custCols.includes('upcoming_plan_months')) {
  db.exec('ALTER TABLE customers ADD COLUMN upcoming_plan_months INTEGER NOT NULL DEFAULT 1');
}
if (!custCols.includes('upcoming_plan_paid')) {
  db.exec('ALTER TABLE customers ADD COLUMN upcoming_plan_paid INTEGER NOT NULL DEFAULT 0');
}
if (!custCols.includes('upcoming_plan_note')) {
  db.exec("ALTER TABLE customers ADD COLUMN upcoming_plan_note TEXT DEFAULT ''");
}
if (!custCols.includes('deposit_status')) {
  db.exec("ALTER TABLE customers ADD COLUMN deposit_status TEXT NOT NULL DEFAULT 'not_collected'");
}
if (!custCols.includes('cancellation_notice_date')) {
  db.exec("ALTER TABLE customers ADD COLUMN cancellation_notice_date TEXT DEFAULT ''");
}
if (!custCols.includes('cancellation_effective_date')) {
  db.exec("ALTER TABLE customers ADD COLUMN cancellation_effective_date TEXT DEFAULT ''");
}
if (!custCols.includes('cancelled_date')) {
  db.exec("ALTER TABLE customers ADD COLUMN cancelled_date TEXT DEFAULT ''");
}
if (!custCols.includes('cancellation_reason')) {
  db.exec("ALTER TABLE customers ADD COLUMN cancellation_reason TEXT DEFAULT ''");
}
if (!custCols.includes('refund_due_date')) {
  db.exec("ALTER TABLE customers ADD COLUMN refund_due_date TEXT DEFAULT ''");
}
if (!custCols.includes('notice_ref_no')) {
  db.exec("ALTER TABLE customers ADD COLUMN notice_ref_no TEXT DEFAULT ''");
}
if (!custCols.includes('notice_received_by')) {
  db.exec("ALTER TABLE customers ADD COLUMN notice_received_by TEXT DEFAULT ''");
}
if (!custCols.includes('notice_mode')) {
  db.exec("ALTER TABLE customers ADD COLUMN notice_mode TEXT DEFAULT 'Written Letter'");
}
if (!custCols.includes('refund_upi_or_bank')) {
  db.exec("ALTER TABLE customers ADD COLUMN refund_upi_or_bank TEXT DEFAULT ''");
}

db.exec(`
  CREATE TABLE IF NOT EXISTS deposit_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    receipt_no TEXT UNIQUE NOT NULL,
    type TEXT NOT NULL DEFAULT 'collected',
    amount REAL NOT NULL DEFAULT 0,
    method TEXT NOT NULL DEFAULT 'UPI',
    reference TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    deduction_amount REAL NOT NULL DEFAULT 0,
    deduction_reason TEXT DEFAULT '',
    equipment_waived INTEGER NOT NULL DEFAULT 0,
    waiver_reason TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

const depCols = db.prepare('PRAGMA table_info(deposit_ledger)').all().map((c) => c.name);
if (!depCols.includes('deduction_amount')) {
  db.exec('ALTER TABLE deposit_ledger ADD COLUMN deduction_amount REAL NOT NULL DEFAULT 0');
}
if (!depCols.includes('deduction_reason')) {
  db.exec("ALTER TABLE deposit_ledger ADD COLUMN deduction_reason TEXT DEFAULT ''");
}
if (!depCols.includes('equipment_waived')) {
  db.exec('ALTER TABLE deposit_ledger ADD COLUMN equipment_waived INTEGER NOT NULL DEFAULT 0');
}
if (!depCols.includes('waiver_reason')) {
  db.exec("ALTER TABLE deposit_ledger ADD COLUMN waiver_reason TEXT DEFAULT ''");
}

const payColsExtra = db.prepare('PRAGMA table_info(payments)').all().map((c) => c.name);
if (!payColsExtra.includes('deposit_collected')) {
  db.exec('ALTER TABLE payments ADD COLUMN deposit_collected REAL NOT NULL DEFAULT 0');
}
if (!payColsExtra.includes('deposit_receipt_no')) {
  db.exec("ALTER TABLE payments ADD COLUMN deposit_receipt_no TEXT DEFAULT ''");
}

// Migrate legacy NovaFiber branding in existing DBs to CityFiber
db.exec("UPDATE settings SET value = 'CityFiber' WHERE key = 'brand_name' AND value = 'NovaFiber'");
db.exec("UPDATE settings SET value = 'support@cityfiber.in' WHERE key = 'support_email' AND value = 'support@novafiber.in'");
db.exec("UPDATE settings SET value = 'CityFiber Broadband' WHERE key = 'upi_name' AND value = 'NovaFiber Broadband'");
db.exec("UPDATE plans SET name = REPLACE(name, 'NovaFiber', 'CityFiber') WHERE name LIKE '%NovaFiber%'");

const invCount = db.prepare('SELECT COUNT(*) AS count FROM inventory_items').get().count;
if (invCount === 0) {
  const insInv = db.prepare(`
    INSERT INTO inventory_items (item_name, brand_model, unit, stock_qty, min_alert_qty, unit_cost, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insInv.run('ONT / Wi-Fi Router', 'Syrotech / TP-Link', 'pcs', 15, 5, 1150, 'Primary customer CPE');
  insInv.run('Power Adapter (12V)', 'Standard 12V 1A', 'pcs', 20, 5, 120, 'For ONT/Router');
  insInv.run('Fiber Patch Cord (SC/APC)', 'Single-mode 3m', 'pcs', 35, 10, 45, 'Indoor patch cord');
  insInv.run('Drop Fiber Cable', '1-Core / 2-Core FTTH', 'meters', 1200, 200, 6, 'Outdoor drop cable');
  insInv.run('LAN / Ethernet Cable', 'Cat6 Patch', 'pcs', 25, 5, 60, '1.5m LAN cable');
}

// Sync the official Wi-Fi Only & Truly Unlimited broadband catalog if still on legacy 4-plan seed
const has40Mbps = db.prepare('SELECT id FROM plans WHERE speed_mbps = 40').get();
if (!has40Mbps) {
  db.exec('UPDATE customers SET plan_id = NULL WHERE plan_id IS NOT NULL');
  db.exec('UPDATE leads SET plan_id = NULL WHERE plan_id IS NOT NULL');
  db.exec('DELETE FROM plans');

  const insertCatalog = db.prepare(`
    INSERT INTO plans (name, speed_mbps, upload_mbps, price, billing_cycle, data_limit, tagline, benefits, category, router_badge, ott_summary, pricing_tiers, upstream_cost, post_fup_speed, is_coming_soon, is_truly_unlimited, is_popular, is_active)
    VALUES (?, ?, ?, ?, 'monthly', ?, ?, ?, ?, ?, '', ?, 0, ?, ?, ?, ?, 1)
  `);

  // Wi-Fi Only Broadband Plans (sorted 40 -> 300 Mbps)
  insertCatalog.run(
    'Fiber 40', 40, 40, 479, '3000 GB', 'Affordable everyday Wi-Fi',
    JSON.stringify(['3000 GB High-Speed Data', '2 Mbps Speed After FUP', 'Wi-Fi Router/Modem Included']),
    'wifi_only', 'Affordable', JSON.stringify({ '1': 479, '3': 427, '6': 349 }), '2 Mbps', 0, 0, 0
  );
  insertCatalog.run(
    'Fiber 60', 60, 60, 629, '3072 GB', 'Smooth browsing & HD streaming',
    JSON.stringify(['3072 GB High-Speed Data', '5 Mbps Speed After FUP', 'Wi-Fi Router/Modem Included']),
    'wifi_only', '', JSON.stringify({ '1': 629, '3': 577, '6': 499 }), '5 Mbps', 0, 0, 0
  );
  insertCatalog.run(
    'Fiber 75', 75, 75, 679, '3072 GB', 'Fast family Wi-Fi',
    JSON.stringify(['3072 GB High-Speed Data', '5 Mbps Speed After FUP', 'Wi-Fi Router/Modem Included']),
    'wifi_only', '', JSON.stringify({ '1': 679, '3': 627 }), '5 Mbps', 0, 0, 0
  );
  insertCatalog.run(
    'Fiber 100', 100, 100, 575, '2500 GB', 'Work from home & 4K streaming',
    JSON.stringify(['2500 GB High-Speed Data', '2 Mbps Speed After FUP', 'Wi-Fi Router/Modem Included']),
    'wifi_only', '', JSON.stringify({ '1': 575, '3': 502, '6': 396 }), '2 Mbps', 0, 0, 0
  );
  insertCatalog.run(
    'Fiber 125', 125, 125, 929, '3000 GB', 'Multi-device home broadband',
    JSON.stringify(['3000 GB High-Speed Data', '10 Mbps Speed After FUP', 'Wi-Fi Router/Modem Included']),
    'wifi_only', '', JSON.stringify({ '1': 929, '3': 877 }), '10 Mbps', 0, 0, 0
  );
  insertCatalog.run(
    'Fiber 150', 150, 150, 1029, '3072 GB', 'High-speed gaming & streaming',
    JSON.stringify(['3072 GB High-Speed Data', '10 Mbps Speed After FUP', 'Wi-Fi Router/Modem Included']),
    'wifi_only', '', JSON.stringify({ '1': 1029, '3': 977 }), '10 Mbps', 0, 0, 0
  );
  insertCatalog.run(
    'Fiber 200', 200, 200, 681, '2500 GB', 'Best Value high-speed fiber',
    JSON.stringify(['2500 GB High-Speed Data', '2 Mbps Speed After FUP', 'Wi-Fi Router/Modem Included']),
    'wifi_only', 'Best Value', JSON.stringify({ '1': 681, '3': 615 }), '2 Mbps', 0, 0, 1
  );
  insertCatalog.run(
    'Fiber 300', 300, 300, 0, 'TBA', 'Standalone 300 Mbps Wi-Fi package pending confirmation',
    JSON.stringify(['High-Speed Data: TBA', 'Speed After FUP: TBA']),
    'wifi_only', '', JSON.stringify({ '1': 0 }), 'TBA', 1, 0, 0
  );

  // Truly Unlimited Plans (No FUP)
  insertCatalog.run(
    'Truly Unlimited 75', 75, 75, 799, 'Truly Unlimited', 'Uncapped data with zero fair-usage throttling',
    JSON.stringify(['Truly Unlimited Data (No FUP)', 'No Speed Throttling', 'Wi-Fi Router/Modem Included']),
    'wifi_only', 'No FUP', JSON.stringify({ '1': 799 }), 'No FUP', 0, 1, 0
  );
  insertCatalog.run(
    'Truly Unlimited 100', 100, 100, 999, 'Truly Unlimited', 'Uncapped 100 Mbps with zero fair-usage throttling',
    JSON.stringify(['Truly Unlimited Data (No FUP)', 'No Speed Throttling', 'Wi-Fi Router/Modem Included']),
    'wifi_only', 'No FUP', JSON.stringify({ '1': 999, '3': 899 }), 'No FUP', 0, 1, 0
  );

  // Re-link seeded customers to the new plans
  const p60 = db.prepare('SELECT id FROM plans WHERE speed_mbps = 60 LIMIT 1').get()?.id;
  const p100 = db.prepare('SELECT id FROM plans WHERE speed_mbps = 100 AND is_truly_unlimited = 0 LIMIT 1').get()?.id;
  const p150 = db.prepare('SELECT id FROM plans WHERE speed_mbps = 150 LIMIT 1').get()?.id;
  const p200 = db.prepare('SELECT id FROM plans WHERE speed_mbps = 200 LIMIT 1').get()?.id;
  if (p100) db.prepare("UPDATE customers SET plan_id = ? WHERE customer_code IN ('NF-1001','NF-1003')").run(p100);
  if (p150) db.prepare("UPDATE customers SET plan_id = ? WHERE customer_code = 'NF-1002'").run(p150);
  if (p200) db.prepare("UPDATE customers SET plan_id = ? WHERE customer_code = 'NF-1004'").run(p200);
  if (p60) db.prepare("UPDATE customers SET plan_id = ? WHERE customer_code = 'NF-1005'").run(p60);
  if (p100) db.prepare("UPDATE leads SET plan_id = ? WHERE plan_id IS NULL").run(p100);
}

// Keep per-payment upstream_share at 0 so Upstream ISP payouts are tracked directly via Upstream ISP / RailWire expenses
db.exec('UPDATE payments SET upstream_share = 0 WHERE upstream_share != 0');

module.exports = { db, isServerless };
