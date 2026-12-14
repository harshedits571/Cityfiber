module.exports = (req, res) => {
  let hasSqlite = false;
  let sqliteErr = null;
  try {
    require('node:sqlite');
    hasSqlite = true;
  } catch (e) {
    sqliteErr = e?.message || String(e);
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');
  res.end(
    JSON.stringify({
      ok: true,
      node: process.version,
      hasSqlite,
      sqliteErr,
      vercel: process.env.VERCEL || null,
    })
  );
};
