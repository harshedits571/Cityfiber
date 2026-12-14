const { app, ensureDbReady } = require('../server/index');

module.exports = async (req, res) => {
  await ensureDbReady();
  return app(req, res);
};
