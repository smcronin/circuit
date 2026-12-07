const path = require('node:path');
const { spawnSync } = require('node:child_process');

// Capture diagnostics so even a scanner failure cannot print credential text.
const cli = path.join(path.dirname(require.resolve('secretlint/package.json')), 'bin/secretlint.js');
const bundle = process.argv.includes('--bundle');
const result = spawnSync(process.execPath, [cli, '--format', 'json',
  ...(bundle ? ['--no-gitignore', 'dist/**/*'] : ['**/*'])], {
  encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 120000,
});
if (result.status === 0) console.log(`Secretlint passed (${bundle ? 'public artifacts' : 'source'}).`);
else {
  try {
    for (const file of JSON.parse(result.stdout)) {
      for (const message of file.messages || []) {
        console.error(`${path.relative(process.cwd(), file.filePath)}:${message.line}: ${message.ruleId}`);
      }
    }
  } catch { /* Diagnostic content is intentionally suppressed. */ }
  console.error('Secretlint blocked this release. No matching values printed.');
  process.exitCode = 1;
}
