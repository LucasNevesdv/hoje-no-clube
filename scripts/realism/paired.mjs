// The input rows are signs of the final 90-minute margins for the very same seeds.
// A paired home-win difference is -1, 0 or +1. Resampling the empirical category
// frequencies samples entire game pairs without retaining any event as an independent trial.
export function pairedWins(before,after,comparisonCount=1) {
  if(before.length!==after.length || !before.length)throw Error("pares incompletos");
  const n=before.length, counts=[0,0,0];
  for(let i=0;i<n;i++)counts[1+Number(after[i]>0)-Number(before[i]>0)]++;
  let state=2463534242;
  function random(){state^=state<<13;state^=state>>>17;state^=state<<5;return (state>>>0)/4294967296;}
  const draws=[];
  const low=counts[0]/n,high=(counts[0]+counts[1])/n;
  for(let b=0;b<500;b++){
    let d=0;
    for(let i=0;i<n;i++){const r=random();d+=r<low?-1:r>=high?1:0;}
    draws.push(d/n);
  }
  draws.sort((a,b)=>a-b);
  // Hoeffding for an entire paired match difference in [-1,1], with Bonferroni across the declared family.
  const mean=(counts[2]-counts[0])/n;
  const halfWidth=Math.sqrt(2*Math.log(2*comparisonCount/.05)/n);
  return {familywise95:[Math.max(-1,mean-halfWidth),Math.min(1,mean+halfWidth)],comparisonCount,n,discordant:counts[0]+counts[2],homeWinDelta:(counts[2]-counts[0])/n,
    low:draws[12],high:draws[487],method:"percentile bootstrap 500 paired resamples, by seed"};
}

