/* global TextEncoder */
import { performance } from 'node:perf_hooks';
import { writeFile } from 'node:fs/promises';
import { drawOtherClubContractYears } from '../../../../../backend/src/modules/world-initialization/domain/initial-contracts.ts';
import { compareFinanceText } from '../../../../../backend/src/modules/finance/domain/obligations.ts';
import { compareFinanceUtf8 } from '../../../../../backend/src/modules/finance/domain/daily-due-plan.ts';

const oldDraw = (seed,club,player) => {
  let value=0xcbf29ce484222325n;
  for (const character of `${seed}:other-player:${club}:${player}`) {
    value ^= BigInt(character.codePointAt(0) ?? 0);
    value = (value*0x100000001b3n)&0xffffffffffffffffn;
  }
  return 2+Number(value%3n);
};
const oldText = (a,b) => {
  const left=Array.from(a,value=>value.codePointAt(0));
  const right=Array.from(b,value=>value.codePointAt(0));
  for(let i=0;i<Math.min(left.length,right.length);i++) {
    if(left[i]<right[i]) return -1;
    if(left[i]>right[i]) return 1;
  }
  return left.length-right.length;
};
const encoder=new TextEncoder();
const oldUtf8=(a,b)=>{
  const left=encoder.encode(a),right=encoder.encode(b);
  for(let i=0;i<Math.min(left.length,right.length);i++) {
    if(left[i]<right[i]) return -1;
    if(left[i]>right[i]) return 1;
  }
  return left.length-right.length;
};
const values=Array.from({length:78328},(_,i)=>[`seed-${i%17}`,`club-${i%3325}`,`player-${i}`]);
const names=Array.from({length:13323},(_,i)=>
  `${i%4===0?'Folha salarial de jogadores':i%4===1?'Direitos de transmissão':i%4===2?'Patrocínio':'São João'} ${String((i*37)%13323).padStart(5,'0')}`);
const clubs=Array.from({length:3325},(_,i)=>`clube-${String(i).padStart(5,'0')}-á`);
const run=(work)=>{const started=performance.now();const value=work();return {ms:performance.now()-started,value};};
const report={at:new Date().toISOString(),rounds:[]};
for(let round=0;round<3;round++) {
  let oldHash=0,newHash=0;
  const old=run(()=>{for(const [seed,club,player] of values) oldHash+=oldDraw(seed,club,player);return oldHash;});
  const current=run(()=>{for(const [seed,club,player] of values) newHash+=drawOtherClubContractYears(seed,club,player);return newHash;});
  if(old.value!==current.value)throw new Error('Hash oracle mismatch');
  const oldOrder=run(()=>[...names].sort(oldText));
  const newOrder=run(()=>[...names].sort(compareFinanceText));
  if(oldOrder.value.some((name,i)=>name!==newOrder.value[i]))throw new Error('Text order mismatch');
  const oldClubs=run(()=>[...clubs].sort(oldUtf8));
  const newClubs=run(()=>[...clubs].sort(compareFinanceUtf8));
  if(oldClubs.value.some((name,i)=>name!==newClubs.value[i]))throw new Error('UTF8 order mismatch');
  report.rounds.push({oldHashMs:old.ms,newHashMs:current.ms,
    oldTextSortMs:oldOrder.ms,newTextSortMs:newOrder.ms,
    oldUtf8SortMs:oldClubs.ms,newUtf8SortMs:newClubs.ms});
}
await writeFile('docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/e4b-pure-hotloop-benchmark.json',
  JSON.stringify(report,null,2));
