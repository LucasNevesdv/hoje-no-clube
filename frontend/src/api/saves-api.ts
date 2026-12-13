export interface SaveView {
  saveSchemaVersion: number;
  compatibilityDiagnostic: string | null;
  id: string;
  managerName: string;
  /** Legacy read alias preserved for older clients. */
  name: string;
  club: { id: string; name: string };
  clubCashCents: string | null;
  catalogVersion: string;
  status: "initializing" | "ready" | "failed" | "deleted";
  revision: string;
  worldDate: string | null;
  initializationCompletedAt: string | null;
  lastPersistedAt: string;
  failureCode: string | null;
  slotNumber: number | null;
  initializationStage: string | null;
  createdAt: string;
  canLoadAsReady: boolean;
}

export interface CatalogDivision {
  id: string;
  name: string;
  competitionSeason: string | number;
}

export interface CatalogCountry {
  id: string;
  name: string;
  divisions: CatalogDivision[];
}

export interface CatalogCountryResponse {
  catalogVersion: string | null;
  countries: CatalogCountry[];
}

export interface ClubPageResponse {
  catalogVersion: string | null;
  items: Array<{ id: string; name: string }>;
  page: number;
  pageSize: number;
  total: number;
}

export interface ClubCalendarPreview {
  catalogVersion: string;
  club: {
    id: string;
    name: string;
    countryId: string;
    countryName: string;
    divisionId: string;
    divisionName: string;
  };
  calendarType: "annual" | "crossed";
  worldDate: string;
  availability: string;
}

export class SavesApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number | null,
    readonly serverMessage?: string,
    readonly details?: unknown
  ) {
    super(code);
    this.name = "SavesApiError";
  }
}

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:3000";

export async function listSaves(signal?: AbortSignal): Promise<SaveView[]> {
  const value = await request<{ saves: SaveView[] }>("/saves", { signal });
  return value.saves;
}

export async function getSave(saveId: string, signal?: AbortSignal): Promise<SaveView> {
  const value = await request<{ save: SaveView }>(`/saves/${encodeURIComponent(saveId)}`, { signal });
  return value.save;
}

export async function getCatalogCountries(signal?: AbortSignal): Promise<CatalogCountryResponse> {
  return request<CatalogCountryResponse>("/catalog/selection/countries", { signal });
}

export async function searchCatalogClubs(input: {
  countryId: string;
  divisionId: string;
  search: string;
  page: number;
  signal?: AbortSignal;
}): Promise<ClubPageResponse> {
  const query = new URLSearchParams({
    countryId: input.countryId,
    divisionId: input.divisionId,
    page: String(input.page),
    pageSize: "20"
  });
  if (input.search.trim()) query.set("search", input.search.trim());
  return request<ClubPageResponse>(`/catalog/selection/clubs?${query.toString()}`, { signal: input.signal });
}

export async function previewClubCalendar(clubId: string, signal?: AbortSignal): Promise<ClubCalendarPreview> {
  return request<ClubCalendarPreview>(
    `/catalog/selection/clubs/${encodeURIComponent(clubId)}/preview`,
    { signal }
  );
}

export async function createSave(
  body: { managerName: string; catalogVersion: string; clubId: string; slotNumber: number },
  idempotencyKey: string
): Promise<SaveView> {
  const value = await request<{ save: SaveView }>("/saves", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(body)
  });
  return value.save;
}

export async function renameSave(
  saveId: string,
  body: { managerName: string; expectedRevision: string },
  idempotencyKey: string
): Promise<SaveView> {
  const value = await request<{ save: SaveView }>(`/saves/${encodeURIComponent(saveId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(body)
  });
  return value.save;
}

export async function retrySave(saveId: string, expectedRevision: string, idempotencyKey: string): Promise<SaveView> {
  const value = await request<{ save: SaveView }>(`/saves/${encodeURIComponent(saveId)}/retry`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
    body: JSON.stringify({ expectedRevision })
  });
  return value.save;
}

export async function deleteSave(saveId: string, expectedRevision: string, idempotencyKey: string): Promise<void> {
  await request<{ save: { id: string; status: "deleted"; revision: string } }>(
    `/saves/${encodeURIComponent(saveId)}`,
    {
      method: "DELETE",
      headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({ confirm: true, expectedRevision })
    }
  );
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}${path}`, {
      ...init,
      credentials: "include",
      cache: "no-store"
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new SavesApiError("network_unavailable", null);
  }

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    value = null;
  }
  if (response.status === 401) {
    window.dispatchEvent(new Event("futebas:session-expired"));
    throw new SavesApiError("authentication_required", response.status);
  }
  if (!response.ok) {
    const body = typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
    throw new SavesApiError(
      typeof body.error === "string" ? body.error : "request_failed",
      response.status,
      typeof body.message === "string" ? body.message : undefined,
      body.details
    );
  }
  if (value === null || typeof value !== "object") throw new SavesApiError("invalid_response", response.status);
  return value as T;
}
