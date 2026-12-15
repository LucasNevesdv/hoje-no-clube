import pg from 'pg';
import { writeFile } from 'node:fs/promises';
import process from 'node:process';

const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 });
const client = await pool.connect();
try {
  await client.query('BEGIN READ ONLY');
  const { rows: identity } = await client.query(`
    SELECT inet_server_port() AS port, current_database() AS database,
      (SELECT system_identifier::text FROM pg_control_system()) AS system_id`);
  if (identity[0].port !== 5433 || identity[0].database !== 'gestor_futebol_test' || identity[0].system_id !== '7719575185206327136') {
    throw new Error('QA database identity mismatch');
  }
  const { rows: versions } = await client.query("SELECT source_sha256, status FROM catalog_import_versions WHERE source_sha256 = 'd57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987'");
  if (versions.length !== 1 || versions[0].status !== 'complete') throw new Error('Official catalog missing');
  const { rows: clubs } = await client.query(`
    SELECT c.id, c.name, k.name AS country, d.name AS division, d.pyramid_level,
      c.reputation, c.financial_data,
      COALESCE(p.player_count, 0)::int AS player_count,
      COALESCE(p.monthly_payroll, 0)::text AS monthly_payroll,
      coach.monthly_salary::text AS coach_monthly_salary
    FROM catalog_clubs c
    JOIN catalog_countries k ON k.source_sha256=c.source_sha256 AND k.id=c.country_id
    JOIN catalog_divisions d ON d.source_sha256=c.source_sha256 AND d.id=c.division_id
    LEFT JOIN (
      SELECT source_sha256, club_id, count(*) AS player_count,
        sum((financial_data->>'salario_mensal')::numeric) AS monthly_payroll
      FROM catalog_players WHERE source_sha256=$1 AND club_id IS NOT NULL
      GROUP BY source_sha256, club_id
    ) p ON p.source_sha256=c.source_sha256 AND p.club_id=c.id
    LEFT JOIN catalog_coaches coach ON coach.source_sha256=c.source_sha256 AND coach.club_id=c.id
    WHERE c.source_sha256=$1
    ORDER BY c.id`, [versions[0].source_sha256]);
  const summary = clubs.map((club) => {
    const tv = Number(club.financial_data.televisao.valor_anual);
    const sponsors = club.financial_data.patrocinios_iniciais.reduce((sum, s) => sum + Number(s.valor_anual), 0);
    const playerPayroll = Number(club.monthly_payroll) * 12;
    return { id: club.id, club: club.name, country: club.country, division: club.division,
      level: club.pyramid_level, reputation: Number(club.reputation), players: club.player_count,
      tv, sponsors, playerPayroll, staffEffectivePayroll: 0,
      coachProjection: Number(club.coach_monthly_salary ?? 0) * 12,
      partialResult: tv + sponsors - playerPayroll,
      coverage: playerPayroll === 0 ? null : Number(((tv + sponsors) / playerPayroll).toFixed(3)) };
  });
  const sorted = [...summary].sort((a,b) => a.coverage - b.coverage);
  const coveragePercentile = (p) => sorted[Math.floor((sorted.length - 1) * p)]?.coverage;
  const sampleCountries = ['Brasil', 'Inglaterra', 'Alemanha', 'Japão', 'Nigéria', 'África do Sul', 'Estados Unidos', 'Argentina', 'Austrália'];
  const samples = sampleCountries.flatMap((country) => {
    const matches = summary.filter((club) => club.country === country).sort((a,b) => b.tv - a.tv);
    if (!matches.length) return [];
    return [matches[0], matches[Math.floor((matches.length - 1)/2)], matches[matches.length-1]];
  });
  const report = { at: new Date().toISOString(), identity: identity[0], sourceSha256: versions[0].source_sha256,
    clubCount: summary.length, players: summary.reduce((n,c)=>n+c.players,0),
    countries: new Set(summary.map(c=>c.country)).size,
    totalTv: summary.reduce((n,c)=>n+c.tv,0),
    totalSponsors: summary.reduce((n,c)=>n+c.sponsors,0),
    totalPlayerPayroll: summary.reduce((n,c)=>n+c.playerPayroll,0),
    partialDeficitClubs: summary.filter(c=>c.partialResult<0).length,
    coveragePercentiles: {p0:coveragePercentile(0),p10:coveragePercentile(.1),p25:coveragePercentile(.25),p50:coveragePercentile(.5),p75:coveragePercentile(.75),p90:coveragePercentile(.9),p100:coveragePercentile(1)},
    samples, lowestCoverage: sorted.slice(0,10), highestCoverage: sorted.slice(-10) };
  const json = JSON.stringify(report, null, 2) + '\n';
  if (process.argv[2]) await writeFile(process.argv[2], json);
  else process.stdout.write(json);
  await client.query('ROLLBACK');
} finally {
  client.release();
  await pool.end();
}
