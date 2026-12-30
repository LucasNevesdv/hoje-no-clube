import assert from 'node:assert/strict';
import console from 'node:console';
import process from 'node:process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const [rootArg, outArg] = process.argv.slice(2); assert.ok(rootArg && outArg);
const root = resolve(rootArg), out = resolve(outArg), hash = bytes => createHash('sha256').update(bytes).digest('hex');
const files = [];
const load = (directory, name) => { const file = join(root, directory, name + '.json'), bytes = readFileSync(file); files.push({ file: file.slice(root.length + 1).replaceAll('\\', '/'), sha256: hash(bytes) }); return JSON.parse(bytes); };
const sum = values => values.reduce((a, b) => a + b, 0), mean = values => values.length ? sum(values) / values.length : null;
const quantile = (values, q) => values[Math.min(values.length - 1, Math.floor(q * (values.length - 1)))];
const primaryNames = ['70-70', '70-70-home', '70-70-away', '80-65', '85-35', '85-35-counter', 'bayern-mirassol', 'guadalajara-pachuca'];
const confirmation = primaryNames.map(name => load('confirmation-v4', name));
const recoveries = [0, 1, 3, 7].map(days => load('confirmation-v4', `70-70-recovery-${days}`));
const arms = ['control','endurance25','endurance90','tempo-controlled','tempo-fast','style-reactive','overload','recovery3-neutral','recovery3-physio','remove-gk5','remove-gk85','remove-st5','remove-st85'];
const comparisons = [
  ['control','overload','injuryRate','Carga/condição baixa: risco'],
  ['overload','recovery3-neutral','goalDifference','Três dias: desempenho'],
  ['recovery3-neutral','recovery3-physio','goalDifference','Fisioterapia vigente: desempenho'],
  ['endurance25','endurance90','injuryRate','Resistência: risco'],
  ['endurance25','endurance90','wear','Resistência: desgaste'],
  ['tempo-controlled','tempo-fast','fouls','Ritmo: faltas por jogo'],
  ['control','style-reactive','fouls','Estilo reativo: faltas por jogo'],
  ['remove-gk5','remove-gk85','goalDifference','Goleiro: saída tardia versus cedo'],
  ['remove-st5','remove-st85','goalDifference','Atacante: saída tardia versus cedo']
];
const scalar = (row, metric) => metric === 'goalDifference' ? row[0]-row[1] : metric === 'wear' ? row[12] : metric === 'fouls' ? row[2] : null;
function paired(a, b, metric, salt) {
  assert.equal(a.attempted, b.attempted); const pairs = [];
  for (let i = 0; i < a.metrics.length; i++) {
    assert.equal(a.attempts[i].seedHex, b.attempts[i].seedHex);
    if (a.metrics[i] && b.metrics[i]) pairs.push([a.metrics[i], b.metrics[i]]);
  }
  assert.ok(pairs.length > 100);
  const point = (selected) => {
    if (metric !== 'injuryRate') return mean(selected.map(([x,y]) => scalar(y, metric)-scalar(x, metric)));
    let ia=0, ib=0, ea=0, eb=0;
    for (const [x,y] of selected) { ia+=x[6]; ib+=y[6]; ea+=x[8]; eb+=y[8]; }
    return ib/(eb/3600)*1000 - ia/(ea/3600)*1000;
  };
  let state = Number.parseInt(hash(salt).slice(0,8),16) || 1;
  const random = () => { state ^= state<<13; state ^= state>>>17; state ^= state<<5; return (state>>>0)/4294967296; };
  const samples = [], repetitions = 9999;
  for (let repeat=0;repeat<repetitions;repeat++) {
    let total=0, ia=0, ib=0, ea=0, eb=0;
    for (let i=0;i<pairs.length;i++) { const [x,y] = pairs[Math.floor(random()*pairs.length)];
      if (metric === 'injuryRate') { ia+=x[6]; ib+=y[6]; ea+=x[8]; eb+=y[8]; }
      else total += scalar(y,metric)-scalar(x,metric);
    }
    samples.push(metric==='injuryRate' ? ib/(eb/3600)*1000-ia/(ea/3600)*1000 : total/pairs.length);
  }
  samples.sort((x,y)=>x-y); const tail=.05/(2*comparisons.length);
  return { metric, jointlyCompleted:pairs.length, attempted:a.attempted, excludedDiagnosticPairs:a.attempted-pairs.length,
    differenceBMinusA:point(pairs), low95:quantile(samples,.025), high95:quantile(samples,.975),
    bonferroniFamilyBand:{familySize:comparisons.length, nominalFamilyCoverage:.95, low:quantile(samples,tail), high:quantile(samples,1-tail)},
    bootstrap:{method:'Percentile bootstrap of paired whole completed matches; ratio of summed exposure for injury rate', repetitions,seed:salt,
      limitation:'Conditional on jointly completed matches. Percentile Monte Carlo intervals are estimates, not exact finite-sample guarantees; diagnostic trajectories remain excluded explicitly.'} };
}
const causal = [];
for (const family of ['discovery','confirm']) {
  const data = new Map(arms.map(arm => [arm, load(`causal-${family}-v4`,arm)]));
  const rows = [...data.values()].map(r => {
    const completed = r.metrics.filter(Boolean), exposure=sum(completed.map(x=>x[8]));
    return {arm:r.arm,attempted:r.attempted,completed:r.completed,diagnostics:r.diagnostics.length,
      homeWin:mean(completed.map(x=>Number(x[0]>x[1]))),homeGoalDifference:mean(completed.map(x=>x[0]-x[1])),
      homeInjuriesPer1000Hours:sum(completed.map(x=>x[6]))/(exposure/3600)*1000,
      homeFouls:mean(completed.map(x=>x[2])),homeWearBps:mean(completed.map(x=>x[12])),homeConditionBps:mean(completed.map(x=>x[10])),
      naturalInjuries:r.recovery.naturalInjuries,recoveryChecks:r.recovery.checks,neutralRecoveryDays:mean(r.recovery.neutralDays),staffRecoveryDays:mean(r.recovery.staffDays),bySeverity:r.recovery.bySeverity};
  });
  const effects = comparisons.map(([a,b,metric,label])=>({a,b,label,...paired(data.get(a),data.get(b),metric,`task030-root-report|${family}|${a}|${b}|${metric}`)}));
  causal.push({family,rows,effects}); console.log(JSON.stringify({family,arms:rows.length,pairs:effects.length}));
}
const chains = [];
for (const family of ['discovery','confirm']) for (const spacing of [1,3,7]) {
  const r=load(`chain-${family}-v4`,`spacing-${spacing}`), injury=sum(r.summaries.map(x=>x.injuries)), exposure=sum(r.summaries.map(x=>x.exposureSeconds));
  chains.push({family,spacing,episodes:r.episodes,completed:r.completed,maximum:r.attemptedMaximum,stoppedEpisodes:r.stops.length,
    injuries:injury,exposureHours:exposure/3600,injuriesPer1000Hours:injury/(exposure/3600)*1000,
    meanPostConditionBps:sum(r.summaries.map(x=>x.conditionBps))/sum(r.summaries.map(x=>x.players)),
    servedSuspensions:sum(r.summaries.map(x=>x.served)),servedWhileInjured:sum(r.summaries.map(x=>x.servedWhileInjured)),rounds:r.rounds});
}
const datasetCounts = ['discovery-v4','recovery-discovery-v4','confirmation-v4','causal-discovery-v4','causal-confirm-v4','chain-discovery-v4','chain-confirm-v4'].map(directory=>({directory,files:readdirSync(join(root,directory)).filter(name=>name.endsWith('.json')).length}));
const result={confirmation:confirmation.map(r=>({scenario:r.scenario,attempted:r.attempted,completed:r.completed,diagnostics:r.diagnostics.length,outcomes:r.outcomes,goals:r.goals,margins:r.margins,injuriesPer1000Hours:r.natural.injuriesPer1000Hours,injuryRateInterval95:r.natural.injuryRateInterval95})),
  recovery:recoveries.map(r=>({scenario:r.scenario,completed:r.completed,diagnostics:r.diagnostics.length,outcomes:r.outcomes,injuriesPer1000Hours:r.natural.injuriesPer1000Hours})),causal,chains,datasetCounts,files,
  limits:'Statistics are domain laboratory observations, not click latency. V4 diagnostics are retained; conditional estimates cannot establish a result for abandoned matches. No target percentages were tuned from confirmation.'};
mkdirSync(out,{recursive:true}); writeFileSync(join(out,'analysis.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});
const f=x=>Number.isFinite(x)?x.toFixed(3):'N/A';
let md='# TASK-030 — confirmação e contrastes causais\n\nSementes e planos foram declarados antes das rodadas. Os arquivos brutos contêm entradas, hashes, quatro blocos, todas as tentativas, diagnósticos e denominadores. A confirmação usa família reservada. Estes tempos não qualificam C20.\n\n|Confirmação|Tentativas|Concluídas|Diagnósticos|V/E/D|Lesões / 1000 h|IC95% lesões|\n|---|---:|---:|---:|---|---:|---|\n';
for(const r of result.confirmation)md+=`|${r.scenario}|${r.attempted}|${r.completed}|${r.diagnostics}|${r.outcomes.map(x=>x.count).join('/')}|${f(r.injuriesPer1000Hours)}|${f(r.injuryRateInterval95.low95)} a ${f(r.injuryRateInterval95.high95)}|\n`;
for(const family of causal){md+=`\n## Causal ${family.family}\n\nDiferença B menos A, com reamostragem de 9.999 pares de jogos completos. IC95% pontual e banda conservadora de Bonferroni para a família de nove contrastes. Tentativas com diagnóstico não são substituídas; os contrastes são condicionais ao conjunto de pares completos.\n\n|Contraste|Pares|Pares com diagnóstico|Diferença|IC95%|Banda família|\n|---|---:|---:|---:|---|---|\n`;for(const e of family.effects)md+=`|${e.label} (${e.metric})|${e.jointlyCompleted}|${e.excludedDiagnosticPairs}|${f(e.differenceBMinusA)}|${f(e.low95)} a ${f(e.high95)}|${f(e.bonferroniFamilyBand.low)} a ${f(e.bonferroniFamilyBand.high)}|\n`;}
md+='\n## Séries encadeadas\n\nMil trajetórias por braço e doze jogos previstos por trajetória. Saúde e D01 realmente acumulam; o ano civil não zera a edição. Disponibilidade insuficiente ou diagnóstico encerra aquela trajetória e permanece no relatório. Resultados descritivos, sem inferência de jogos independentes entre si.\n\n|Família|Dias entre jogos|Jogos / máximo|Séries interrompidas|Lesões / 1000 h|Condição média pós-jogo|Penas cumpridas por lesionados|\n|---|---:|---|---:|---:|---:|---:|\n';
for(const r of chains)md+=`|${r.family}|${r.spacing}|${r.completed}/${r.maximum}|${r.stoppedEpisodes}|${f(r.injuriesPer1000Hours)}|${f(r.meanPostConditionBps/100)}%|${r.servedWhileInjured}|\n`;
md+='\nA fisioterapia é um contrato de intervalos efetivos, com ausência neutra; não há tela nova de contratação. Recuperação foi projetada a partir das lesões naturais, com igualdade diária versus intervalo e entrada imutável. O mínimo de jogadores é diagnóstico explícito permitido pelo roteiro, sem resultado inventado ou publicação parcial. O ensaio encadeado não implementa a IA do técnico da TASK-031. A primeira execução smoke deste harness rejeitou sua própria lista por incluir atletas lesionados fora da escalação; a fixture foi corrigida para transmitir somente elegíveis, conforme o contrato existente, sem alterar produto.\n';
writeFileSync(join(out,'resultado.md'),md,{flag:'wx'});console.log(JSON.stringify({written:join(out,'resultado.md'),files:files.length}));
