// Uses the Chrome already on the machine (also on ubuntu-latest), so no browser is downloaded.
const { defineConfig } = require('@playwright/test');

const { execFileSync } = require('node:child_process');

// A free port, so a running `npm start` or a second test run is not in the way. It goes into the
// environment, where the server and the workers (which load this file again) read it.
const FREE_PORT = "const s = require('node:net').createServer().listen(0, '127.0.0.1', () => { process.stdout.write(String(s.address().port)); s.close(); });";
process.env.PORT ||= String(execFileSync(process.execPath, ['-e', FREE_PORT]));
const port = Number(process.env.PORT);

module.exports = defineConfig({
  testDir: 'tests',
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: 'line',
  use: { channel: 'chrome', baseURL: `http://localhost:${port}` },
  webServer: { command: 'node tests/server.js', port, reuseExistingServer: false },
});
