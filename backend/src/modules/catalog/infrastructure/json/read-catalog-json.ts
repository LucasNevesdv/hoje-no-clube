import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";

export interface ReadCatalogResult {
  document: unknown;
  sourceSha256: string;
  sourceBytes: number;
}

export async function readCatalogJson(filePath: string): Promise<ReadCatalogResult> {
  const storedBytes = await readFile(filePath);
  const bytes = filePath.toLowerCase().endsWith(".gz")
    ? gunzipSync(storedBytes)
    : storedBytes;
  const sourceSha256 = createHash("sha256").update(bytes).digest("hex");
  let document: unknown;
  try {
    document = JSON.parse(bytes.toString("utf8")) as unknown;
  } catch (error) {
    const detail = error instanceof Error ? error.message : "erro JSON desconhecido";
    throw new Error(`JSON inválido em ${filePath}: ${detail}`, { cause: error });
  }
  return { document, sourceSha256, sourceBytes: bytes.byteLength };
}
