// Supply the existing database connection via stdin, never command arguments.
const fs = require('node:fs');
const path = require('node:path');
const { neon } = require('@neondatabase/serverless');

process.stdin.setEncoding('utf8');
let input = '';
async function migrate() {
  try {
    const { databaseUrl } = JSON.parse(input);
    const sql = neon(databaseUrl);
    const [account] = await sql`SELECT count(*)::integer AS count FROM circuit_app_state WHERE singleton`;
    if (account.count !== 1) throw new Error('Missing owner');
    const migration = fs.readFileSync(path.join(__dirname, '../db/ai.sql'), 'utf8');
    await sql.transaction(migration.split('-- next statement').map(statement => sql.query(statement)));
    const [budget] = await sql`SELECT reserved_micros,daily_requests FROM circuit_ai_budget WHERE singleton`;
    const [devices] = await sql`SELECT count(*)::integer AS count FROM circuit_weight_devices`;
    console.log(JSON.stringify({ migration: 'applied', budget, approvedDevices: devices.count }));
  } catch { console.error('AI migration failed. No credentials printed.'); process.exitCode = 1; }
}
if (process.stdin.isTTY) {
  process.stdin.setRawMode(true);
}
process.stdout.write('Ready for private database configuration on stdin.\n');
let started = false;
process.stdin.on('data', chunk => {
  input += chunk;
  if (started || !input.trimEnd().endsWith('}')) return;
  try { JSON.parse(input); } catch { return; }
  started = true;
  if (process.stdin.isTTY) process.stdin.setRawMode(false);
  process.stdin.pause();
  void migrate();
});
