const path = require('node:path');

let handlerCache = null;

module.exports = async (req, res) => {
  try {
    if (!handlerCache) {
      const serverEntry = path.join(__dirname, '..', 'server', 'index.js');
      handlerCache = require(serverEntry);
    }
    await handlerCache.ensureDbReady();
    await new Promise((resolve, reject) => {
      res.once('finish', resolve);
      res.once('close', resolve);
      handlerCache.app(req, res, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  } catch (err) {
    console.error('[VERCEL_API_BOOT_ERROR]', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          error: err?.message || String(err),
          code: err?.code || 'BOOT_ERROR',
        })
      );
    }
  }
};
