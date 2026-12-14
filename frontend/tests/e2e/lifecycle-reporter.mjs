import {appendFileSync, mkdirSync} from "node:fs";
import {dirname, resolve} from "node:path";
import {Buffer} from "node:buffer";
import console from "node:console";
import process from "node:process";

const outputPath=resolve(process.env.E2E_DIAGNOSTICS_FILE??"test-results/e2e-lifecycle.ndjson");
mkdirSync(dirname(outputPath),{recursive:true});

function write(event,details={}){
  mkdirSync(dirname(outputPath),{recursive:true});
  appendFileSync(outputPath,`${JSON.stringify({at:new Date().toISOString(),event,...details})}\n`,"utf8");
}

function testName(test){return test.titlePath().join(" › ");}

export default class LifecycleReporter{
  onBegin(config,suite){
    write("suite-start",{total:suite.allTests().length,workers:config.workers,projectNames:config.projects.map(project=>project.name)});
    console.info(`[e2e] suíte iniciada: ${suite.allTests().length} cenários; ${config.workers} worker(s).`);
  }

  onTestBegin(test){
    write("test-start",{test:testName(test),file:test.location.file,line:test.location.line});
    console.info(`[e2e] iniciando: ${testName(test)}`);
  }

  onTestEnd(test,result){
    write("test-end",{test:testName(test),status:result.status,durationMs:result.duration,retry:result.retry});
    console.info(`[e2e] ${result.status} (${(result.duration/1000).toFixed(1)} s): ${testName(test)}`);
  }

  onStdOut(chunk){
    const text=Buffer.isBuffer(chunk)?chunk.toString("utf8"):String(chunk);
    for(const line of text.split(/\r?\n/)){
      const prefix="FUTEBAS_E2E_PROGRESS ";
      if(!line.startsWith(prefix))continue;
      try{write("progress",JSON.parse(line.slice(prefix.length)));}catch{write("progress-parse-error");}
    }
  }

  onEnd(result){
    write("suite-end",{status:result.status,durationMs:result.duration??null});
  }
}
