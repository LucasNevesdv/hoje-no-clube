import { it, expect } from "vitest";
import { readFile, mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { readVerifiedCrest, validateCrestLists, type CrestManifest } from "../../scripts/crest-package.js";
import { resolveCrest, type CrestIndex } from "../../../frontend/src/features/club-crest/crest-index.js";
import registry from "../../../frontend/src/features/club-crest/registry.json" with { type: "json" };

const [version,bundle] = Object.entries(registry)[0];
it("keeps pending/unknown versions explicit and preserves IDs when content or names are shared", async () => {
  const index = JSON.parse(await readFile(`frontend/public/club-crests/${bundle}/index.json`,"utf8")) as CrestIndex;
  expect(resolveCrest(index,version,"c_0d3e36219f68c165")).toEqual({status:"pending",url:null});
  expect(resolveCrest(index,"another-version","c_958561530db5b3b2")).toEqual({status:"unmapped",url:null});
  expect(resolveCrest(index,version,"c_958561530db5b3b2").url).toContain("/imagens/Brasil/c_958561530db5b3b2.webp");
  const ids = ["c_ed25557bae05a919","c_3da22baad980da21"];
  const before = Object.fromEntries(ids.map(id=>[id,resolveCrest(index,version,id)]));
  expect(Object.fromEntries([...ids].reverse().map(id=>[id,resolveCrest(index,version,id)]))).toEqual(before);
  expect(before[ids[0]].url).not.toBe(before[ids[1]].url);
  const manifest = JSON.parse(await readFile(`data/catalog/crests/${bundle}.json`,"utf8")) as CrestManifest;
  const principal = manifest.escudos.find(e=>e.clubId===ids[0])!;
  const reserve = manifest.escudos.find(e=>e.clubId===ids[1])!;
  expect(principal.sha256).toBe(reserve.sha256);
  expect(await readVerifiedCrest(`frontend/public/club-crests/${bundle}`,principal))
    .toEqual(await readVerifiedCrest(`frontend/public/club-crests/${bundle}`,reserve));
});
it("rejects swapped bytes, an invalid hash, overlap and incomplete official coverage", async () => {
  const manifest = JSON.parse(await readFile(`data/catalog/crests/${bundle}.json`,"utf8")) as CrestManifest;
  const ids = [...manifest.escudos,...manifest.pendentes].map(e=>e.clubId);
  expect(()=>validateCrestLists(manifest,ids)).not.toThrow();
  expect(()=>validateCrestLists({...manifest,pendentes:[...manifest.pendentes,manifest.pendentes[0]]},ids)).toThrow(/Duplicate/);
  expect(()=>validateCrestLists(manifest,ids.slice(1))).toThrow(/exact/);
  const root = await mkdtemp(join(tmpdir(),"crest-corruption-"));
  try {
    const entry = manifest.escudos.find(e=>e.clubId==="c_958561530db5b3b2")!;
    const bytes = await readVerifiedCrest(`frontend/public/club-crests/${bundle}`,entry);
    await mkdir(dirname(join(root,entry.arquivo)),{recursive:true});
    await writeFile(join(root,entry.arquivo),bytes);
    await expect(readVerifiedCrest(root,{...entry,sha256:"0".repeat(64)})).rejects.toThrow(/SHA-256/);
    await writeFile(join(root,entry.arquivo),await readVerifiedCrest(`frontend/public/club-crests/${bundle}`,manifest.escudos[0]));
    await expect(readVerifiedCrest(root,entry)).rejects.toThrow(/SHA-256/);
  } finally { await rm(root,{recursive:true,force:true}); }
});
