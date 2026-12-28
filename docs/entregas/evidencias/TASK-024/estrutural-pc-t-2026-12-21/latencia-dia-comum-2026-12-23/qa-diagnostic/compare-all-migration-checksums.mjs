import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..', '..', '..', '..', '..', '..', '..');
const evidence = JSON.parse((await readFile(path.join(dir, 'migration-0051-checksum.json'), 'utf8')).replace(/^\uFEFF/, ''));
const migrationsDir = path.join(root, 'backend/migrations');
const names = (await readdir(migrationsDir)).filter(name => /^\d{4}_.+\.sql$/i.test(name)).sort();
const local = new Map();
for (const name of names) {
  const content = await readFile(path.join(migrationsDir, name));
  local.set(name.slice(0, -4), createHash('sha256').update(content).digest('hex'));
}
const applied = new Map(evidence.identity.migrationChecksums.map(row => [row.version, row.checksum]));
const records = [...new Set([...local.keys(), ...applied.keys()])].sort().map(version => ({
  version,
  applied: applied.get(version) ?? null,
  local: local.get(version) ?? null,
  status: !applied.has(version) ? 'local_not_applied' : !local.has(version) ? 'applied_file_missing' : applied.get(version) === local.get(version) ? 'match' : 'mismatch',
}));
const result = {
  generatedAtUtc: new Date().toISOString(),
  database: { port: evidence.identity.port, cluster: evidence.identity.cluster, name: evidence.identity.database,
    owner: evidence.identity.owner, marker: evidence.identity.marker },
  localMigrationFiles: local.size,
  appliedMigrations: applied.size,
  mismatches: records.filter(row => row.status === 'mismatch'),
  missing: records.filter(row => row.status !== 'match'),
  records,
};
await writeFile(path.join(dir, 'all-migration-checksums.json'), `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify({local: result.localMigrationFiles, applied: result.appliedMigrations,
  mismatches: result.mismatches, otherMissing: result.missing.filter(row => row.status !== 'mismatch')}, null, 2));
