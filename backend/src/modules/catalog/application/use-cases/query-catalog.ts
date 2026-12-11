import type {
  CatalogClubCalendarReference,
  CatalogCountrySummary,
  CatalogPlayerSearch,
  CatalogPlayerSummary,
  CatalogQueryStore,
  ClubListFilters,
  CatalogClubSummary
} from "../ports.js";
import { formatDivisionDisplayName } from "../../domain/display-names.js";
import type { Page, PlayerSearchFilters, SourceObject } from "../../domain/model.js";

function pageValue(value: number | undefined, fallback: number, label: string): number {
  const result = value ?? fallback;
  if (!Number.isInteger(result) || result < 1) {
    throw new Error(`${label} deve ser um inteiro positivo.`);
  }
  return result;
}

function pagination(filters: PlayerSearchFilters): { page: number; pageSize: number } {
  const page = pageValue(filters.page, 1, "page");
  const pageSize = pageValue(filters.pageSize, 25, "pageSize");
  if (pageSize > 100) throw new Error("pageSize não pode exceder 100.");
  return { page, pageSize };
}

export class QueryCatalog {
  constructor(private readonly store: CatalogQueryStore) {}

  getActiveCatalogVersion(): Promise<string | null> {
    return this.store.getActiveCatalogVersion();
  }

  listCountriesWithDivisions(): Promise<CatalogCountrySummary[]> {
    return this.store.listCountriesWithDivisions().then((countries) => countries.map((country) => ({
      ...country,
      divisions: country.divisions.map((division) => ({
        ...division,
        name: formatDivisionDisplayName(division.name)
      }))
    })));
  }

  listClubs(filters: {
    countryId: string;
    divisionId?: string;
    nameContains?: string;
    page?: number;
    pageSize?: number;
  }): Promise<Page<CatalogClubSummary>> {
    if (!filters.countryId.trim()) throw new Error("countryId é obrigatório.");
    const paging = pagination(filters);
    const request: ClubListFilters = {
      countryId: filters.countryId,
      divisionId: filters.divisionId,
      nameContains: filters.nameContains?.trim() || undefined,
      ...paging
    };
    if (request.nameContains && request.nameContains.length > 80) {
      throw new Error("search não pode exceder 80 caracteres.");
    }
    return this.store.listClubs(request);
  }

  getClubCalendarReference(clubId: string): Promise<CatalogClubCalendarReference | null> {
    if (!clubId.trim()) throw new Error("clubId é obrigatório.");
    return this.store.getClubCalendarReference(clubId).then((reference) => reference
      ? { ...reference, divisionName: formatDivisionDisplayName(reference.divisionName) }
      : null);
  }

  getClubProfile(clubId: string): Promise<SourceObject | null> {
    if (!clubId.trim()) throw new Error("clubId é obrigatório.");
    return this.store.getClubProfile(clubId);
  }

  getPlayerById(playerId: string): Promise<CatalogPlayerSummary | null> {
    if (!playerId.trim()) throw new Error("playerId é obrigatório.");
    return this.store.getPlayerById(playerId);
  }

  searchPlayers(
    filters: PlayerSearchFilters
  ): Promise<Page<CatalogPlayerSummary>> {
    const paging = pagination(filters);
    const request: CatalogPlayerSearch = {
      ...filters,
      ...paging,
      namePrefix: filters.namePrefix?.trim() || undefined
    };
    if (request.namePrefix && request.namePrefix.length > 80) {
      throw new Error("namePrefix não pode exceder 80 caracteres.");
    }
    if (
      request.minimumOverall !== undefined &&
      request.maximumOverall !== undefined &&
      request.minimumOverall > request.maximumOverall
    ) {
      throw new Error("minimumOverall não pode ser maior que maximumOverall.");
    }
    if (
      request.minimumBaseAge2026 !== undefined &&
      request.maximumBaseAge2026 !== undefined &&
      request.minimumBaseAge2026 > request.maximumBaseAge2026
    ) {
      throw new Error("A faixa de idade base está invertida.");
    }
    return this.store.searchPlayers(request);
  }

  listFreePlayers(
    filters: Omit<PlayerSearchFilters, "isFree">
  ): Promise<Page<CatalogPlayerSummary>> {
    return this.searchPlayers({ ...filters, isFree: true });
  }
}
