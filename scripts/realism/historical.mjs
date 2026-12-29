import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import process from "node:process";
const source=process.argv[2], revision="d2e7f3a19cc33c927bc094a6206e6251475cfa20";
assert.equal(execFileSync("git",["-C",source,"rev-parse","HEAD"],{encoding:"utf8"}).trim(),revision);
const total={games:0,home21:0,home60:0,away60:0,margin6:0,margin10:0,max:0};
const strata=[0,1,2].map(()=>({n:0,w:0,d:0,l:0,margin6:0,zero:0})), editions=[];
for(const league of ["en","de","es","it","fr"]) {
  const ratings=new Map(),rating=id=>ratings.get(id)??1500;
  for(let year=2020;year<=2024;year++){
    const file=(year+"-"+String(year+1).slice(2))+"/"+league+".1.json";
    const sourceRows=JSON.parse(readFileSync(join(source,file),"utf8")).matches;
    const rows=sourceRows.filter(g=>Array.isArray(g.score?.ft)).sort((a,b)=>a.date.localeCompare(b.date));
    editions.push({file,scored:rows.length,total:sourceRows.length,used:rows.length===sourceRows.length});
    if(rows.length!==sourceRows.length){assert.equal(file,"2024-25/it.1.json");continue;}
    for(let i=0;i<rows.length;){
      const day=rows[i].date,changes=new Map();
      while(i<rows.length && rows[i].date===day){
        const {team1,team2,score:{ft:[a,b]}}=rows[i++];
        const margin=Math.abs(a-b),diff=rating(team1)+60-rating(team2);
        const expected=1/(1+10**(-diff/400)), actual=a===b?.5:Number(a>b);
        const swing=20*(actual-expected);
        for(const [t,d] of [[team1,swing],[team2,-swing]])changes.set(t,(changes.get(t)??0)+d);
        const s=strata[Math.abs(diff)<60?0:Math.abs(diff)<150?1:2];s.n++;
        if(a===b)s.d++;else if((a>b)===(diff>=0))s.w++;else s.l++;
        if(margin>=6)s.margin6++;if(!a&&!b)s.zero++;
        total.games++;if(a===2&&b===1)total.home21++;if(a===6&&!b)total.home60++;if(!a&&b===6)total.away60++;
        if(margin>=6)total.margin6++;if(margin>=10)total.margin10++;total.max=Math.max(total.max,margin);
      }
      for(const [id,delta] of changes)ratings.set(id,rating(id)+delta);
    }
  }
}
assert.equal(total.games,8602);
process.stdout.write(JSON.stringify({revision,source:"OpenFootball football.json",total,strata,editions},null,2)+"\n");

