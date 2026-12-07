const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { inspectText, scan } = require('./check-secrets.cjs');

(async () => {
  const fakeKey = ['sk', 'or', 'v1', 'a'.repeat(64)].join('-');
  const badName = ['EXPO', 'PUBLIC', 'OPENROUTER', 'API', 'KEY'].join('_');
  assert.equal(inspectText(fakeKey, 'app.js').length, 1);
  assert.equal(inspectText(`process.env.${badName}`, 'app.js', true).length, 1);
  assert.equal(inspectText('process.env.EXPO_PUBLIC_API_URL', 'app.js', true).length, 0);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'circuit-security-'));
  try {
    fs.mkdirSync(path.join(root, 'dist'));
    fs.writeFileSync(path.join(root, '.env.local'), `${badName}=${fakeKey}`);
    fs.writeFileSync(path.join(root, 'dist', 'app.js'), `const value = "${fakeKey}";`);
    const result = scan(root, 'dist');
    assert(result.findings.some(x => x.rule.startsWith('Public secret variable')));
    assert(result.findings.some(x => x.rule === 'OpenRouter credential'));
    assert(result.findings.some(x => x.rule === 'Configured private environment value in bundle'));
    assert(!JSON.stringify(result).includes(fakeKey));
    fs.writeFileSync(path.join(root, '.env.local'), '');
    fs.writeFileSync(path.join(root, 'dist', 'app.js'), 'console.log("safe")');
    assert.equal(scan(root, 'dist').findings.length, 0);
    fs.writeFileSync(path.join(root, '.env.local'), `OPENROUTER_API_KEY=${fakeKey}`);
    fs.writeFileSync(path.join(root, 'dist', 'app.js.map'), Buffer.from(fakeKey).toString('base64'));
    assert(scan(root, 'dist').findings.some(x => x.rule === 'Configured private environment value in bundle'));
    fs.unlinkSync(path.join(root, 'dist', 'app.js.map'));
    fs.mkdirSync(path.join(root, 'src'));
    fs.mkdirSync(path.join(root, 'server'));
    fs.writeFileSync(path.join(root, 'server', 'example.ts'), 'export const safe = 1;');
    fs.writeFileSync(path.join(root, 'src', 'example.ts'), "export { safe } from '../server/example';");
    assert(scan(root).findings.some(x => x.rule === 'Server module imported by frontend'));
    assert.throws(() => scan(root, 'missing'));
  } finally {
    // Only the exact temporary test directory created above; no project data.
    assert.equal(path.dirname(fs.realpathSync(root)), fs.realpathSync(os.tmpdir()));
    assert(path.basename(root).startsWith('circuit-security-'));
    fs.rmSync(root, { recursive: true, force: true });
  }
  console.log('Security regression checks passed: source, env, bundle and redacted diagnostics.');
})().catch(error => { console.error(error.message); process.exitCode = 1; });
