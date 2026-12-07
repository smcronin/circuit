// The Expo compiler receives no private environment values. The parent keeps
// them only to compare against every exported file after compilation.
const { spawnSync } = require('node:child_process');
const { scan } = require('./check-secrets.cjs');

function gate(bundle) {
  const result = scan(process.cwd(), bundle);
  for (const finding of result.findings) console.error(`${finding.file}:${finding.line}: ${finding.rule}`);
  if (result.findings.length) throw new Error('Security gate blocked this release.');
  console.log(`Security gate passed (${result.files} ${bundle ? 'public artifacts' : 'source files'}).`);
}

try {
  gate();
  const env = { ...process.env, EXPO_NO_DOTENV: '1' };
  for (const name of Object.keys(env)) {
    if (/SECRET|PASSWORD|PRIVATE_KEY|API_KEY|TOKEN|DATABASE_URL|POSTGRES_URL/i.test(name)) delete env[name];
  }
  function check(script, args = []) {
    const result = spawnSync(process.execPath, [script, ...args], { env, stdio: 'inherit' });
    if (result.status !== 0) throw new Error('Release check failed.');
  }
  check('scripts/test-security.cjs');
  check('scripts/test-ai.cjs');
  check('scripts/scan-maintained.cjs');
  check('scripts/check-dependencies.cjs');
  const expo = require.resolve('expo/bin/cli');
  const build = spawnSync(process.execPath, [expo, 'export', '--platform', 'web'], { env, stdio: 'inherit' });
  if (build.status !== 0) throw new Error('Expo web export failed.');
  gate('dist');
  check('scripts/scan-maintained.cjs', ['--bundle']);
} catch {
  console.error('Secure web build failed. Release blocked.');
  process.exitCode = 1;
}
