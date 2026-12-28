import {appendFileSync, existsSync, mkdirSync, readFileSync} from "node:fs";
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
    let status = result.status;
    const path = process.env.FUTEBAS_E2E_HTTP_LOG;
    if (path) {
      try {
        const errors = readFileSync(path, "utf8").split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
        const expectedPath = path + ".expected";
        const expected = new Set(existsSync(expectedPath)
          ? readFileSync(expectedPath, "utf8").split(/\r?\n/).filter(Boolean) : []);
        const unexpected = errors.filter(entry => !expected.has(entry.id));
        const byRoute = Object.fromEntries([...new Set(unexpected.map(entry => entry.method + " " + entry.route))]
          .map(route => [route, unexpected.filter(entry => entry.method + " " + entry.route === route).length]));
        write("backend-http-summary", { expected: errors.length - unexpected.length, unexpected: unexpected.length, byRoute });
        console.info(`[e2e] HTTP 5xx no backend: ${errors.length - unexpected.length} esperado(s), ${unexpected.length} inesperado(s).`);
        if (unexpected.length) {
          console.error("[e2e] HTTP 5xx inesperado no backend:", JSON.stringify(unexpected));
          if (status === "passed") status = "failed";
        }
      } catch (error) {
        console.error("[e2e] Falha ao verificar log sanitizado do backend:", error instanceof Error ? error.name : "unknown");
        if (status === "passed") status = "failed";
      }
    }
    write("suite-end",{status,durationMs:result.duration??null});
    return { status };
  }
}
