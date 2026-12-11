import { spawn } from "node:child_process";
import { createInterface, emitKeypressEvents } from "node:readline";
import process from "node:process";
import { clearTimeout, setTimeout } from "node:timers";

const isWindows = process.platform === "win32";
const processSpecs = [
  { name: "backend", script: "dev:backend" },
  { name: "frontend", script: "dev:frontend" },
  {
    name: "worker",
    command: process.execPath,
    args: ["--env-file-if-exists=.env", "--import", "tsx", "backend/src/workers/main.ts"],
    gracefulShutdown: true
  }
];
const children = new Map();
let shuttingDown = false;
let exitCode = 0;

function logLines(stream, output, name) {
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  lines.on("line", (line) => output.write(`[${name}] ${line}\n`));
}

function start(spec) {
  const child = spec.command
    ? spawn(spec.command, spec.args, {
        cwd: process.cwd(),
        env: process.env,
        stdio: spec.gracefulShutdown ? ["ignore", "pipe", "pipe", "ipc"] : ["ignore", "pipe", "pipe"],
        windowsHide: true
      })
    : isWindows
    ? spawn(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", `npm run ${spec.script}`], {
        cwd: process.cwd(),
        env: process.env,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
        detached: true
      })
    : spawn("npm", ["run", spec.script], {
        cwd: process.cwd(),
        env: process.env,
        stdio: ["ignore", "pipe", "pipe"]
      });

  children.set(spec.name, child);
  logLines(child.stdout, process.stdout, spec.name);
  logLines(child.stderr, process.stderr, spec.name);
  child.on("error", (error) => {
    process.stderr.write(`[${spec.name}] Não foi possível iniciar: ${error.message}\n`);
    void shutdown(1);
  });
  child.on("exit", (code, signal) => {
    if (shuttingDown) return;
    const failureCode = code === 0 && signal === null ? 1 : code ?? 1;
    process.stderr.write(
      `[${spec.name}] O processo encerrou inesperadamente (código ${code ?? "n/a"}, sinal ${signal ?? "n/a"}).\n`
    );
    void shutdown(failureCode);
  });
  process.stdout.write(spec.command
    ? `[${spec.name}] Iniciando worker.\n`
    : `[${spec.name}] Iniciando com npm run ${spec.script}.\n`);
}

async function waitForExit(child, timeoutMs) {
  if (child.exitCode !== null || child.signalCode !== null) return true;
  return await new Promise((resolve) => {
    let finished = false;
    const finish = (exited) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      child.removeListener("exit", onExit);
      resolve(exited);
    };
    const onExit = () => finish(true);
    const timer = setTimeout(() => finish(false), timeoutMs);
    timer.unref();
    child.once("exit", onExit);
  });
}

async function terminate(name, child) {
  if (child.exitCode !== null || child.signalCode !== null) return;

  if (name === "worker" && child.connected) {
    child.send({ type: "shutdown" });
    if (await waitForExit(child, 5_000)) return;
  }

  if (!isWindows) {
    child.kill("SIGTERM");
    if (await waitForExit(child, 3_000)) return;
    child.kill("SIGKILL");
    await waitForExit(child, 5_000);
    return;
  }

  if (child.pid === undefined) {
    child.kill();
    await waitForExit(child, 5_000);
    return;
  }
  const killer = spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
    stdio: "ignore",
    windowsHide: true
  });
  killer.once("error", () => child.kill());
  await new Promise((resolve) => killer.once("close", resolve));
  if (child.exitCode === null && child.signalCode === null) child.kill();
  await waitForExit(child, 5_000);
}

async function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (process.stdin.isTTY) {
    process.stdin.setRawMode(false);
    process.stdin.pause();
  }
  exitCode = code;
  await Promise.all([...children.entries()].map(([name, child]) => terminate(name, child)));
  process.stdout.write("[dev] Backend, frontend e worker encerrados.\n");
  process.exitCode = exitCode;
}

process.once("SIGINT", () => void shutdown(0));
process.once("SIGTERM", () => void shutdown(0));

// Windows terminal hosts may pass Ctrl+C as a key instead of a console signal.
if (process.stdin.isTTY) {
  emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdin.on("keypress", (_text, key) => {
    if (key?.ctrl && key.name === "c") void shutdown(0);
  });
}

for (const spec of processSpecs) start(spec);
