import assert from 'node:assert/strict';
import console from 'node:console';
import process from 'node:process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { expandSportsQaRoster } from '../../../frontend/tests/manual/task028-sports-fixture.ts';
const document = JSON.parse(readFileSync('backend/tests/fixtures/catalog/catalog-alignment-v1.json', 'utf8'));
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const before = hash(document);
assert.equal(expandSportsQaRoster(document), document);
assert.equal(hash(document), before);
const expanded = expandSportsQaRoster(globalThis.structuredClone(document), 22);
const clubs = expanded.paises.flatMap(country => country.divisoes.flatMap(division => division.clubes));
const ids = new Set();
for (const club of clubs) {
  assert.equal(club.jogadores.length, 22);
  assert.equal(club.jogadores.filter(player => player.posicao === 'GK').length, 2);
  for (const player of club.jogadores) { assert.equal(player.clube_id, club.id); assert.ok(!ids.has(player.id)); ids.add(player.id); }
}
assert.equal(hash(document), before, 'Expansion of cloned input must not change default input');
const report = { defaultBeforeSha256: before, defaultAfterSha256: hash(document), defaultUnchanged: true, expandedClubs: clubs.length, playersPerClub: 22, expandedPlayers: ids.size, goalkeeperPerClub: 2 };
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify(report));
