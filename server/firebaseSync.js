const { initializeApp, getApps } = require('firebase/app');
const {
  getFirestore,
  collection,
  doc,
  getDocs,
  writeBatch,
} = require('firebase/firestore');

const firebaseConfig = {
  apiKey: 'AIzaSyAwgQzQpGd5c0MluV-dqFb1YS5pv2itC2c',
  authDomain: 'fiber-df6b4.firebaseapp.com',
  projectId: 'fiber-df6b4',
  storageBucket: 'fiber-df6b4.firebasestorage.app',
  messagingSenderId: '409243354571',
  appId: '1:409243354571:web:744c8f2aff5c445799624e',
  measurementId: 'G-KRJJ38EXZM',
};

let firestore = null;
function getDb() {
  if (firestore) return firestore;
  const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
  firestore = getFirestore(app);
  return firestore;
}

function slug(val, maxLen = 40) {
  return String(val || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
}

const SYNC_TABLES = [
  {
    table: 'settings',
    getDocId: (row) => slug(row.key, 80) || 'setting',
  },
  {
    table: 'plans',
    getDocId: (row) =>
      [ `plan-${row.id}`, slug(row.name, 30), row.speed_mbps ? `${row.speed_mbps}mbps` : '' ]
        .filter(Boolean)
        .join('-'),
  },
  {
    table: 'banners',
    getDocId: (row) => [`banner-${row.id}`, slug(row.title, 40)].filter(Boolean).join('-'),
  },
  {
    table: 'leads',
    getDocId: (row) =>
      [`lead-${row.id}`, slug(row.name, 25), slug(row.phone, 15)].filter(Boolean).join('-'),
  },
  {
    table: 'customers',
    getDocId: (row) =>
      [slug(row.customer_code, 20) || `cust-${row.id}`, slug(row.name, 30), slug(row.phone, 15)]
        .filter(Boolean)
        .join('-'),
  },
  {
    table: 'customer_equipment',
    getDocId: (row, ctx) => {
      const cust = ctx.customerById[row.customer_id];
      return [
        slug(cust?.customer_code, 20) || `cust-${row.customer_id}`,
        slug(cust?.name, 20),
        `eq-${row.id}`,
        slug(row.item_name, 25),
      ]
        .filter(Boolean)
        .join('-');
    },
  },
  {
    table: 'payments',
    getDocId: (row, ctx) => {
      const cust = ctx.customerById[row.customer_id];
      return [
        `INV-${String(row.id).padStart(6, '0')}`,
        slug(cust?.customer_code, 20) || `cust-${row.customer_id}`,
        slug(cust?.name, 25),
      ]
        .filter(Boolean)
        .join('-');
    },
  },
  {
    table: 'expenses',
    getDocId: (row) =>
      [`exp-${row.id}`, slug(row.expense_date, 12), slug(row.category, 20), slug(row.title, 25)]
        .filter(Boolean)
        .join('-'),
  },
  {
    table: 'support_tickets',
    getDocId: (row, ctx) => {
      const cust = ctx.customerById[row.customer_id];
      return [
        slug(row.ticket_number, 20) || `tkt-${row.id}`,
        slug(cust?.customer_code, 20) || slug(row.phone, 15),
        slug(row.name, 25),
      ]
        .filter(Boolean)
        .join('-');
    },
  },
  {
    table: 'inventory_items',
    getDocId: (row) =>
      [`stock-${row.id}`, slug(row.item_name, 30), slug(row.brand_model, 20)]
        .filter(Boolean)
        .join('-'),
  },
  {
    table: 'deposit_ledger',
    getDocId: (row, ctx) => {
      const cust = ctx.customerById[row.customer_id];
      return [
        slug(row.receipt_no, 20) || `dep-${row.id}`,
        slug(row.type, 15),
        slug(cust?.customer_code, 20) || `cust-${row.customer_id}`,
        slug(cust?.name, 25),
      ]
        .filter(Boolean)
        .join('-');
    },
  },
  {
    table: 'customer_accounts',
    getDocId: (row, ctx) => {
      const cust = ctx.customerById[row.customer_id];
      return [
        `acct-${row.id}`,
        slug(cust?.customer_code, 20),
        slug(row.email || row.phone, 35),
      ]
        .filter(Boolean)
        .join('-');
    },
  },
];

const syncState = {
  projectId: firebaseConfig.projectId,
  syncing: false,
  lastSyncAt: null,
  lastError: null,
  lastCounts: {},
};

let syncTimer = null;

async function syncAllToFirebase(sqliteDb) {
  if (syncState.syncing) return syncState;
  syncState.syncing = true;
  syncState.lastError = null;

  try {
    const fsDb = getDb();
    const counts = {};
    const allCustomers = sqliteDb.prepare('SELECT id, customer_code, name, phone FROM customers').all();
    const customerById = Object.fromEntries(allCustomers.map((c) => [c.id, c]));
    const ctx = { customerById };

    await Promise.all(
      SYNC_TABLES.map(async (cfg) => {
        const rows = sqliteDb.prepare(`SELECT * FROM ${cfg.table}`).all();
        const colRef = collection(fsDb, cfg.table);
        const existingSnap = await getDocs(colRef);
        const activeIds = new Set();

        let batch = writeBatch(fsDb);
        let opCount = 0;

        const commitIfNeeded = async (force = false) => {
          if (opCount >= 400 || (force && opCount > 0)) {
            await batch.commit();
            batch = writeBatch(fsDb);
            opCount = 0;
          }
        };

        for (const rawRow of rows) {
          const docId = cfg.getDocId(rawRow, ctx);
          activeIds.add(docId);
          const payload = cfg.sanitize ? cfg.sanitize(rawRow) : { ...rawRow };
          payload._synced_at = new Date().toISOString();
          batch.set(doc(fsDb, cfg.table, docId), payload);
          opCount += 1;
          await commitIfNeeded(false);
        }

        // Remove stale docs deleted from SQLite
        for (const snapDoc of existingSnap.docs) {
          if (!activeIds.has(snapDoc.id)) {
            batch.delete(doc(fsDb, cfg.table, snapDoc.id));
            opCount += 1;
            await commitIfNeeded(false);
          }
        }

        await commitIfNeeded(true);
        counts[cfg.table] = rows.length;
      })
    );

    syncState.lastSyncAt = new Date().toISOString();
    syncState.lastCounts = counts;
    syncState.lastError = null;
    return { ok: true, ...syncState };
  } catch (err) {
    syncState.lastError = err?.message || String(err);
    console.error('[Firebase Sync Error]', syncState.lastError);
    return { ok: false, ...syncState };
  } finally {
    syncState.syncing = false;
  }
}

async function loadFromFirebaseToSqlite(sqliteDb) {
  const fsDb = getDb();
  const snapshots = {};
  let hasAnyCoreData = false;

  const fetched = await Promise.all(
    SYNC_TABLES.map(async (cfg) => {
      const snap = await getDocs(collection(fsDb, cfg.table));
      return { table: cfg.table, docs: snap.docs.map((d) => d.data()) };
    })
  );

  for (const entry of fetched) {
    snapshots[entry.table] = entry.docs;
    if (['settings', 'plans', 'customers'].includes(entry.table) && entry.docs.length > 0) {
      hasAnyCoreData = true;
    }
  }

  if (!hasAnyCoreData) {
    return { loaded: false, counts: {} };
  }

  const counts = {};
  sqliteDb.exec('PRAGMA foreign_keys = OFF;');
  try {
    for (const cfg of SYNC_TABLES) {
      const docs = snapshots[cfg.table] || [];
      const tableCols = sqliteDb
        .prepare(`PRAGMA table_info(${cfg.table})`)
        .all()
        .map((c) => c.name);
      sqliteDb.exec(`DELETE FROM ${cfg.table};`);

      let maxId = 0;
      for (const item of docs) {
        if (cfg.table === 'customer_accounts' && item.password_hash === undefined) {
          item.password_hash = '';
        }
        const cols = tableCols.filter((col) => item[col] !== undefined);
        if (cols.length === 0) continue;
        const placeholders = cols.map(() => '?').join(', ');
        const values = cols.map((col) => (item[col] === undefined ? null : item[col]));
        sqliteDb
          .prepare(`INSERT OR REPLACE INTO ${cfg.table} (${cols.join(', ')}) VALUES (${placeholders})`)
          .run(...values);
        if (item.id && Number(item.id) > maxId) {
          maxId = Number(item.id);
        }
      }

      if (tableCols.includes('id') && maxId > 0) {
        try {
          sqliteDb
            .prepare('INSERT OR REPLACE INTO sqlite_sequence (name, seq) VALUES (?, ?)')
            .run(cfg.table, maxId);
        } catch {
          // sqlite_sequence may not exist yet for tables without autoincrement inserts
        }
      }
      counts[cfg.table] = docs.length;
    }
  } finally {
    sqliteDb.exec('PRAGMA foreign_keys = ON;');
  }

  syncState.lastSyncAt = new Date().toISOString();
  syncState.lastCounts = counts;
  syncState.lastError = null;
  return { loaded: true, counts };
}

function scheduleFirebaseSync(sqliteDb, delayMs = 1500) {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncAllToFirebase(sqliteDb).catch(() => {});
  }, delayMs);
}

function getFirebaseSyncStatus() {
  return { ...syncState };
}

module.exports = {
  firebaseConfig,
  syncAllToFirebase,
  loadFromFirebaseToSqlite,
  scheduleFirebaseSync,
  getFirebaseSyncStatus,
};
