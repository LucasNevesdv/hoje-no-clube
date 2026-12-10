import { readdir, readFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import process from "node:process";

const repositoryRoot = process.cwd();
const backendRoot = resolve(repositoryRoot, "backend/src");
const errors = [];

async function sourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await sourceFiles(path)));
    } else if (entry.isFile() && /\.(?:ts|tsx)$/.test(entry.name)) {
      files.push(path);
    }
  }
  return files;
}

function importsOf(source) {
  return [...source.matchAll(/(?:from\s*|import\s*\()\s*["']([^"']+)["']/g)].map(
    (match) => match[1]
  );
}

function report(file, rule) {
  errors.push(`${relative(repositoryRoot, file)}: ${rule}`);
}

const modulesRoot = join(backendRoot, "modules");
const moduleDirectories = (await readdir(modulesRoot, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

for (const moduleName of moduleDirectories) {
  const domainFiles = await sourceFiles(join(modulesRoot, moduleName, "domain"));
  for (const file of domainFiles) {
    const source = await readFile(file, "utf8");
    for (const specifier of importsOf(source)) {
      if (!specifier.startsWith("./") && !specifier.startsWith("../")) {
        report(file, `domínio depende do pacote externo ${specifier}`);
      }
      if (/infrastructure|presentation|shared|workers/.test(specifier)) {
        report(file, `domínio aponta para camada externa: ${specifier}`);
      }
    }
    if (/Fastify|from\s+["']pg["']|process\.env|fetch\s*\(/.test(source)) {
      report(file, "domínio contém dependência de framework, ambiente ou I/O");
    }
  }

  const applicationFiles = await sourceFiles(
    join(modulesRoot, moduleName, "application")
  );
  for (const file of applicationFiles) {
    const source = await readFile(file, "utf8");
    for (const specifier of importsOf(source)) {
      if (!specifier.startsWith("./") && !specifier.startsWith("../")) {
        report(file, `aplicação depende do pacote externo ${specifier}`);
      }
      if (/infrastructure|presentation|shared|workers/.test(specifier)) {
        report(file, `aplicação depende da camada externa ${specifier}`);
      }
      if (specifier === "pg" || specifier === "fastify") {
        report(file, `aplicação depende do adaptador ${specifier}`);
      }
    }
    if (/process\.env|new\s+(?:Pool|Postgres\w*)\s*\(/.test(source)) {
      report(file, "aplicação lê ambiente ou instancia infraestrutura concreta");
    }
  }
}

const presentationFiles = await sourceFiles(join(backendRoot, "presentation"));
for (const file of presentationFiles) {
  const source = await readFile(file, "utf8");
  for (const specifier of importsOf(source)) {
    if (/infrastructure|postgres|database-pool/.test(specifier)) {
      report(file, `presentation importa persistência concreta: ${specifier}`);
    }
    if (/^pg$/.test(specifier)) {
      report(file, "presentation depende do driver PostgreSQL");
    }
  }
  if (/\b(?:SELECT\s+(?:\*|[A-Za-z_(])|INSERT\s+INTO\b|UPDATE\s+[\w.]+\s+SET\b|DELETE\s+FROM\b|CREATE\s+TABLE\b)/i.test(source)) {
    report(file, "presentation contém SQL");
  }
}

for (const moduleName of moduleDirectories) {
  const infrastructureFiles = await sourceFiles(
    join(modulesRoot, moduleName, "infrastructure")
  );
  for (const file of infrastructureFiles) {
    const source = await readFile(file, "utf8");
    if (/from\s+["'][^"']*presentation[^"']*["']/.test(source)) {
      report(file, "infraestrutura depende de presentation");
    }
  }
}

const workerFiles = await sourceFiles(join(backendRoot, "workers"));
for (const file of workerFiles) {
  const source = await readFile(file, "utf8");
  if (/infrastructure\/postgres|SELECT\s|INSERT\s|UPDATE\s|DELETE\s/i.test(source)) {
    report(file, "worker acessa infraestrutura ou contém regras SQL diretamente");
  }
}

const frontendFiles = await sourceFiles(resolve(repositoryRoot, "frontend/src"));
for (const file of frontendFiles) {
  const source = await readFile(file, "utf8");
  const frontendPath = relative(repositoryRoot, file).replaceAll("\\", "/");
  if (/@futebas\/backend|(?:\.\.\/)+backend\/|backend\/src\//.test(source)) {
    report(file, "frontend importa implementação do backend");
  }
  if (!frontendPath.startsWith("frontend/src/api/") && /\bfetch\s*\(|axios\./.test(source)) {
    report(file, "componente visual concentra acesso HTTP fora do adaptador de API");
  }
}

if (errors.length > 0) {
  process.stderr.write(errors.join("\n") + "\n");
  process.exitCode = 1;
} else {
  process.stdout.write(
    "Fronteiras Clean Architecture verificadas: domínio puro, aplicação via portas e adaptadores externos.\n"
  );
}
