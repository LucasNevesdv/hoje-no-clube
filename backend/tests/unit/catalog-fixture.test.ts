import { createHash } from "node:crypto";
import { mkdtemp, readFile, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { expect, it } from "vitest";
import { validateCatalog } from "../../src/modules/catalog/domain/validate-catalog.js";
import { readCatalogJson } from "../../src/modules/catalog/infrastructure/json/read-catalog-json.js";

const fixturePath = resolve("backend/tests/fixtures/catalog/catalog-small-v1.json");

it("mantém um catálogo sintético fixo, identificável e menor que o catálogo oficial", async () => {
  const bytes = await readFile(fixturePath);
  const document: unknown = JSON.parse(bytes.toString("utf8"));
  const validated = validateCatalog(document);
  const fixture = validated.document._fixture as Record<string, unknown>;
  const country = validated.document.paises[0] as Record<string, unknown>;
  const divisions = country.divisoes as Array<Record<string, unknown>>;
  const annual = divisions.find((division) => division.id === "fixture-division-annual");
  const crossed = divisions.find((division) => division.id === "fixture-division-crossed");
  const homonyms = divisions.flatMap((division) =>
    (division.clubes as Array<Record<string, unknown>>).flatMap((club) =>
      club.jogadores as Array<Record<string, unknown>>
    )
  ).filter((player) => player.nome === "Alex Example");

  expect(fixture).toMatchObject({
    id: "catalog-small-v1",
    kind: "synthetic-test-only",
    fullCatalogEligible: false
  });
  expect(validated.counts).toMatchObject({
    countries: 1,
    divisions: 2,
    clubs: 3,
    linkedPlayers: 4,
    freePlayers: 1,
    playerOccurrences: 5,
    stadiums: 3,
    coaches: 3
  });
  expect(annual?.temporada_competicao).toBe("2027");
  expect(annual?.tipo_calendario_teste).toBe("annual");
  expect(crossed?.temporada_competicao).toBe("2026/2027");
  expect(crossed?.tipo_calendario_teste).toBe("crossed");
  expect(crossed?.mes_inicio_temporada).toBe(7);
  expect(homonyms).toHaveLength(2);
  expect(homonyms[0]?.id).not.toBe(homonyms[1]?.id);
  expect((homonyms.find((player) => player.id === "fixture-player-homonym-a"))?.data_nascimento).toBe("2000-12-30");
});

it("calcula o hash do JSON original ao ler uma cópia gzip", async () => {
  const json = Buffer.from(JSON.stringify({ fixture: "gzip-reader-check", value: 7 }));
  const temporaryDirectory = await mkdtemp(join(tmpdir(), "futebas-catalog-fixture-"));
  const gzipPath = join(temporaryDirectory, "source.json.gz");
  try {
    await writeFile(gzipPath, gzipSync(json));
    const read = await readCatalogJson(gzipPath);
    expect(read.document).toEqual({ fixture: "gzip-reader-check", value: 7 });
    expect(read.sourceBytes).toBe(json.byteLength);
    expect(read.sourceSha256).toBe(createHash("sha256").update(json).digest("hex"));
  } finally {
    await unlink(gzipPath).catch(() => undefined);
    await rmdir(temporaryDirectory).catch(() => undefined);
  }
});
