import type { LoginCredential, AuthenticatedPrincipal } from "../domain/model.js";

export interface AuthStore {
  findCredential(loginNormalized: string): Promise<LoginCredential | null>;
  createAccountCredential(input: {
    accountId: string;
    login: string;
    loginNormalized: string;
    passwordHash: string;
  }): Promise<void>;
  recordLoginAttempt(input: {
    keyHash: string;
    windowSeconds: number;
    maxFailures: number;
  }): Promise<{ blocked: boolean }>;
  clearLoginAttempts(keyHash: string): Promise<void>;
  createSession(input: {
    tokenHash: string;
    accountId: string;
    expiresAt: Date;
  }): Promise<void>;
  findActiveSession(tokenHash: string): Promise<AuthenticatedPrincipal | null>;
  revokeSession(tokenHash: string): Promise<void>;
  ownsSave(accountId: string, saveId: string): Promise<boolean>;
  isSaveProcessing?(accountId: string, saveId: string): Promise<boolean>;
  isAccountProcessing?(accountId: string): Promise<boolean>;
}

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(password: string, encodedHash: string): Promise<boolean>;
}

export interface AuthCrypto {
  newId(): string;
  newSessionToken(): string;
  hashToken(token: string): string;
  hashAttemptKey(loginNormalized: string, remoteAddress: string): string;
}
