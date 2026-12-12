import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";

export interface CrestEntry {
  clubId: string; clube: string; pais: string; divisao: string;
  arquivo: string; largura: number; altura: number; sha256: string; origem: unknown;
}
export interface PendingCrest { clubId: string; clube: string; pais: string; divisao: string; motivo: string }
export interface CrestManifest {
  versao: number; catalogoSha256: string;
  escudos: CrestEntry[]; pendentes: PendingCrest[];
  creditos: unknown;
}
export const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
export function validateCrestLists(manifest: CrestManifest, officialIds: string[]): void {
  const all = [...manifest.escudos, ...manifest.pendentes].map(row => row.clubId);
  if (new Set(all).size !== all.length) throw new Error("Duplicate or overlapping clubId in crest manifest");
  if (all.length !== officialIds.length || new Set(officialIds).size !== officialIds.length ||
      all.some(id => !officialIds.includes(id))) throw new Error("Crest manifest does not cover the exact official club IDs");
}
export async function readVerifiedCrest(root: string, entry: CrestEntry): Promise<Buffer> {
  const path = resolve(root, entry.arquivo);
  if (!path.startsWith(resolve(root) + sep)) throw new Error(`${entry.clubId}: unsafe asset path`);
  const bytes = await readFile(path);
  if (sha256(bytes) !== entry.sha256) throw new Error(`${entry.clubId}: SHA-256 mismatch`);
  if (bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WEBP" || !entry.arquivo.endsWith(".webp")) {
    throw new Error(`${entry.clubId}: invalid WebP`);
  }
  return bytes;
}
