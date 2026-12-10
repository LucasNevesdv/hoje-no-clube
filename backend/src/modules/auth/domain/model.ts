export interface InitialAccount {
  accountId: string;
  login: string;
}

export interface AuthenticatedPrincipal {
  accountId: string;
  login: string;
}

export interface LoginCredential {
  accountId: string;
  login: string;
  passwordHash: string;
}

export type SaveAccessOperation = "read" | "mutate";

export interface AuthorizedSaveContext {
  accountId: string;
  saveId: string;
}

export function normalizeLogin(value: string): string {
  return value.normalize("NFC").trim().toLocaleLowerCase("en-US");
}

export function isValidLogin(value: string): boolean {
  return /^[\p{L}\p{N}._-]{3,64}$/u.test(value);
}

export function isValidPassword(value: string): boolean {
  const length = [...value].length;
  return length >= 12 && length <= 1024;
}

export const accountIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const saveIdPattern = accountIdPattern;
