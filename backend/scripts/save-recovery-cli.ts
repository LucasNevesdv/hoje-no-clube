import { createPostgresPool } from "../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { verifyDatabaseIdentity } from "../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { PostgresSaveRecovery } from "../src/modules/save-context/infrastructure/postgres/postgres-save-recovery.js";
import { readMigratorDatabaseUrl, type DatabaseTarget } from "../src/shared/config/database-config.js";

async function main(): Promise<void> {
  const [operation,...args]=process.argv.slice(2);
  let target:DatabaseTarget="development";let saveId="";let destination="";
  for(const arg of args){
    if(arg==="--target=test")target="test";
    else if(arg==="--target=development")target="development";
    else if(arg.startsWith("--save-id="))saveId=arg.slice(10);
    else if(arg.startsWith("--destination="))destination=arg.slice(14);
    else throw new Error("Opção desconhecida. Use diagnose, copy ou read-copy, --save-id=UUID, --destination=NOME e --target=test|development.");
  }
  if(!["diagnose","copy","read-copy"].includes(operation??""))throw new Error("Use diagnose, copy ou read-copy.");
  if(operation!=="read-copy"&&!/^[0-9a-f-]{36}$/i.test(saveId))throw new Error("Informe --save-id=UUID.");
  if(operation!=="diagnose"&&!destination)throw new Error("Informe --destination=NOME.");
  const pool=createPostgresPool(readMigratorDatabaseUrl(target),1);
  try{
    await verifyDatabaseIdentity(pool,target,"futebas_migrator");
    const recovery=new PostgresSaveRecovery(pool);
    if(operation==="read-copy"){
      const snapshot=await recovery.loadCopy(destination);
      console.info(JSON.stringify({destination,usable:true,saveId:snapshot.save.id,revision:snapshot.save.revision,formatVersion:snapshot.formatVersion},null,2));
    }else{
      const report=operation==="diagnose"?await recovery.diagnose(saveId):await recovery.copy(saveId,destination);
      console.info(JSON.stringify(report,null,2));if(!report.usable)process.exitCode=2;
    }
  }finally{await pool.end();}
}
void main().catch(error=>{console.error(error instanceof Error?error.message:"Falha de recuperação.");process.exitCode=1;});
