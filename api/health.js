const fs = require('node:fs');
const path = require('node:path');

module.exports = async (req, res) => {
  const info = { ok: true, node: process.version };
  try {
    const serverDir = path.join(__dirname, '..', 'server');
    info.serverDirExists = fs.existsSync(serverDir);
    info.serverFiles = info.serverDirExists ? fs.readdirSync(serverDir) : [];
    const { db } = require('../server/db');
    info.dbOk = Boolean(db);
    const { app, ensureDbReady } = require('../server/index');
    info.appOk = Boolean(app);
    await ensureDbReady();
    info.hydrated = true;
    info.plansCount = db.prepare('SELECT COUNT(*) AS c FROM plans').get().c;
  } catch (e) {
    info.ok = false;
    info.err = e?.message || String(e);
    info.code = e?.code || null;
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(info));
};
