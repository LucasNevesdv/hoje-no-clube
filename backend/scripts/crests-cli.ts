import { readFile, writeFile, mkdir, copyFile, access, rename } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { chromium } from "@playwright/test";
import { createPostgresPool } from "../src/modules/save-context/infrastructure/postgres/database-pool.js";
import { readRuntimeDatabaseUrl } from "../src/shared/config/database-config.js";
import { verifyDatabaseIdentity } from "../src/modules/save-context/infrastructure/postgres/migration-runner.js";
import { sha256, validateCrestLists, readVerifiedCrest, type CrestManifest } from "./crest-package.js";

const preparing = process.argv[2] === "prepare";
const registryPath = "frontend/src/features/club-crest/registry.json";
const registry: Record<string, string> = preparing ? {} : JSON.parse(await readFile(registryPath, "utf8"));
const sourceRoot = preparing ? resolve(process.argv[3] ?? "missing-package") : "";
const manifestPath = preparing ? resolve(sourceRoot, "imagens/manifesto.json") : `data/catalog/crests/${Object.values(registry)[0]}.json`;
const bytes = await readFile(manifestPath);
const manifest = JSON.parse(bytes.toString("utf8")) as CrestManifest;
const bundle = sha256(bytes);
const destination = `frontend/public/club-crests/${bundle}`;
const root = preparing ? sourceRoot : destination;
const pool = createPostgresPool(readRuntimeDatabaseUrl("development"), 1);
const browser = await chromium.launch();
try {
  await verifyDatabaseIdentity(pool, "development", "futebas_app");
  const clubs = (await pool.query<{ id: string; name: string; country: string; division: string }>(
    `SELECT c.id,c.name,p.name AS country,d.name AS division FROM catalog_clubs c
     JOIN catalog_countries p ON p.source_sha256=c.source_sha256 AND p.id=c.country_id
     JOIN catalog_divisions d ON d.source_sha256=c.source_sha256 AND d.id=c.division_id
     WHERE c.source_sha256=$1 ORDER BY p.name,d.name,c.id`, [manifest.catalogoSha256])).rows;
  validateCrestLists(manifest, clubs.map(c => c.id));
  if (clubs.length !== 3326 || manifest.escudos.length !== 3305 || manifest.pendentes.length !== 21 || new Set(clubs.map(c => c.country)).size !== 96) throw new Error("Official crest coverage changed");
  const rows = [...manifest.escudos, ...manifest.pendentes];
  for (const club of clubs) {
    const row = rows.find(e => e.clubId === club.id)!;
    if (row.clube !== club.name || row.pais !== club.country || row.divisao !== club.division) throw new Error(`${club.id}: catalog identity/context mismatch`);
  }
  const page = await browser.newPage();
  const index: Record<string, string | null> = Object.fromEntries(manifest.pendentes.map(e => [e.clubId, null]));
  let totalBytes = 0;
  const hashes: Record<string, string[]> = {};
  for (let offset = 0; offset < manifest.escudos.length; offset += 40) {
    const batch = manifest.escudos.slice(offset, offset + 40);
    const assets = await Promise.all(batch.map(async entry => {
      const buffer = await readVerifiedCrest(root, entry);
      totalBytes += buffer.length;
      index[entry.clubId] = entry.arquivo;
      (hashes[entry.sha256] ??= []).push(entry.clubId);
      return { id: entry.clubId, width: entry.largura, height: entry.altura, data: buffer.toString("base64") };
    }));
    await page.evaluate(async assets => {
      for (const asset of assets) {
        const image = new Image(); image.src = `data:image/webp;base64,${asset.data}`;
        await image.decode();
        if (image.naturalWidth !== asset.width || image.naturalHeight !== asset.height) throw new Error(`${asset.id}: decoded dimensions differ`);
      }
    }, assets);
  }
  const sortedIndex = Object.fromEntries(Object.entries(index).sort(([a],[b]) => a.localeCompare(b)));
  const indexBytes = JSON.stringify({ catalogVersion: manifest.catalogoSha256, bundle, clubs: sortedIndex }) + "\n";
  const creditsBytes = JSON.stringify(manifest.creditos, null, 2) + "\n";
  const groups = new Map<string, {country: string; division: string; total: number; integrated: number; pending: number}>();
  for (const c of clubs) {
    const key = `${c.country}/${c.division}`;
    const group = groups.get(key) ?? {country:c.country,division:c.division,total:0,integrated:0,pending:0};
    group.total++; if (index[c.id]) group.integrated++; else group.pending++;
    groups.set(key,group);
  }
  const pendingText = `# Escudos pendentes — decisão de Lucas de 12/12/2026\n\n21 pendências de dados adiadas; não impedem a revisão da integração de 3.305 escudos. Fonte: [manifesto técnico](../../data/catalog/crests/${bundle}.json), catálogo \`${manifest.catalogoSha256}\`.\n\nPara concluir cada item: confirmar identidade e procedência, incluir o arquivo pelo mesmo clubId em nova versão do acervo, atualizar inventário e testar o vínculo. Não sobrescrever versões anteriores.\n\n| País | Nome de catálogo | Divisão | clubId | Motivo conhecido | Situação |\n|---|---|---|---|---|---|\n` + manifest.pendentes.map(p => `| ${p.pais} | ${p.clube} | ${p.divisao} | \`${p.clubId}\` | ${p.motivo} | PENDENTE |`).join("\n") + "\n";
  const inventory = { catalogVersion:manifest.catalogoSha256, manifestSha256:bundle, clubs:clubs.length, countries:96, integrated:3305, pending:21, totalBytes, indexBytes:Buffer.byteLength(indexBytes), indexSha256:sha256(Buffer.from(indexBytes)), groups:[...groups.values()], sharedContent:Object.entries(hashes).filter(([,ids]) => ids.length>1).map(([hash,ids]) => ({hash,clubIds:ids})) };
  if (preparing) {
    // Validate all bytes and identities before publishing a content-addressed directory.
    const exists = await access(destination).then(() => true).catch(() => false);
    if (!exists) {
      const staging = `${destination}.staging`;
      for (const entry of manifest.escudos) {
        const target = resolve(staging,entry.arquivo); await mkdir(dirname(target),{recursive:true});
        await copyFile(resolve(sourceRoot,entry.arquivo),target);
      }
      await writeFile(resolve(staging,"index.json"),indexBytes);
      await writeFile(resolve(staging,"credits.json"),creditsBytes);
      await rename(staging,destination);
    } else {
      for (const entry of manifest.escudos) await readVerifiedCrest(destination,entry);
      if (await readFile(resolve(destination,"index.json"),"utf8") !== indexBytes) throw new Error("Immutable index differs");
      // Credits accompany distributions without entering the application's initial payload.
      const creditsPath = resolve(destination,"credits.json");
      if (!await access(creditsPath).then(()=>true).catch(()=>false)) await writeFile(creditsPath,creditsBytes);
      if (await readFile(creditsPath,"utf8") !== creditsBytes) throw new Error("Credits differ");
    }
    await mkdir("data/catalog/crests",{recursive:true}); await writeFile(`data/catalog/crests/${bundle}.json`,bytes);
    await mkdir(dirname(registryPath),{recursive:true});
    const previous = await readFile(registryPath,"utf8").then(JSON.parse).catch(() => ({}));
    if (previous[manifest.catalogoSha256] && previous[manifest.catalogoSha256] !== bundle) throw new Error("Catalog already pinned to a different crest collection");
    await writeFile(registryPath,JSON.stringify({...previous,[manifest.catalogoSha256]:bundle},null,2)+"\n");
    await mkdir("docs/dados",{recursive:true}); await writeFile("docs/dados/escudos-pendentes.md",pendingText);
    await writeFile("data/catalog/crests/inventory.json",JSON.stringify(inventory,null,2)+"\n");
  } else {
    if (registry[manifest.catalogoSha256] !== bundle) throw new Error("Registry does not pin this manifest");
    if (await readFile(resolve(destination,"index.json"),"utf8") !== indexBytes) throw new Error("Published index differs");
    if (await readFile(resolve(destination,"credits.json"),"utf8") !== creditsBytes) throw new Error("Published credits differ");
    if (await readFile("docs/dados/escudos-pendentes.md","utf8") !== pendingText) throw new Error("Pending register differs from manifest");
    if (await readFile("data/catalog/crests/inventory.json","utf8") !== JSON.stringify(inventory,null,2)+"\n") throw new Error("Inventory differs");
  }
  console.log(JSON.stringify({ ...inventory, groups: inventory.groups.length, sharedContent: inventory.sharedContent.length }));
} finally { await browser.close(); await pool.end(); }
