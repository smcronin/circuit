const { spawnSync } = require('node:child_process');

// The legacy Expo tree still has high-severity denial-of-service advisories.
// Report them explicitly. Block all critical issues and high issues in the
// server's database dependency tree. See docs/SECURITY.md for the residual scope.
const result = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['audit','--omit=dev','--json'], {
  encoding: 'utf8', shell: process.platform === 'win32', timeout: 60000, maxBuffer: 8 * 1024 * 1024,
});
try {
  const report = JSON.parse(result.stdout);
  if (report.error || !report.metadata?.vulnerabilities || result.error) throw new Error();
  const vulnerabilities = report.vulnerabilities || {};
  const serverIssue = vulnerabilities['@neondatabase/serverless'];
  const counts = report.metadata.vulnerabilities;
  console.log(`Dependency audit: ${counts.critical} critical, ${counts.high} high, ${counts.moderate} moderate.`);
  if (counts.high) console.log('Existing high findings: ' + Object.values(vulnerabilities)
    .filter(item => item.severity === 'high').map(item => item.name).sort().join(', '));
  if (counts.critical || serverIssue && ['critical','high'].includes(serverIssue.severity)) throw new Error();
  console.log('Dependency release gate passed.');
} catch {
  console.error('Dependency audit unavailable or release-blocking findings present.');
  process.exitCode = 1;
}
