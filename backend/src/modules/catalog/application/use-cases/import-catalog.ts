import {
  OFFICIAL_CATALOG_COUNTS,
  type CatalogDocument,
  type CatalogImportMetadata
} from "../../domain/model.js";
import { validateCatalog } from "../../domain/validate-catalog.js";
import type {
  CatalogImportResult,
  CatalogImportStore
} from "../ports.js";

export class ImportCatalog {
  constructor(private readonly store: CatalogImportStore) {}

  async execute(
    metadata: Omit<CatalogImportMetadata, "counts">,
    input: unknown,
    requireOfficialCounts = true
  ): Promise<CatalogImportResult> {
    const validated = validateCatalog(input);
    const format = validated.document.formato;
    if (format !== metadata.format) {
      throw new Error("O formato declarado não corresponde ao conteúdo do catálogo.");
    }
    if (requireOfficialCounts) {
      for (const [key, expected] of Object.entries(OFFICIAL_CATALOG_COUNTS)) {
        const actual = validated.counts[key as keyof typeof OFFICIAL_CATALOG_COUNTS];
        if (actual !== expected) {
          throw new Error(
            `Contagem oficial divergente em ${key}: esperado ${expected}, recebido ${actual}.`
          );
        }
      }
    }

    const completeMetadata: CatalogImportMetadata = {
      ...metadata,
      counts: validated.counts
    };
    const alreadyImported = await this.store.beginImport(completeMetadata);
    if (alreadyImported) {
      return {
        sourceSha256: completeMetadata.sourceSha256,
        counts: completeMetadata.counts,
        alreadyImported: true
      };
    }

    try {
      await this.store.writeCatalog(
        completeMetadata,
        validated.document as CatalogDocument
      );
      await this.store.publishImport(completeMetadata);
      return {
        sourceSha256: completeMetadata.sourceSha256,
        counts: completeMetadata.counts,
        alreadyImported: false
      };
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Erro não identificado.";
      try {
        await this.store.failImport(completeMetadata.sourceSha256, detail);
      } catch (markError) {
        throw new AggregateError(
          [error, markError],
          "A importação falhou e não foi possível registrar o estado incompleto.",
          { cause: markError }
        );
      }
      throw error;
    }
  }
}
