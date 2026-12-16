import {
  isValidLogin,
  isValidPassword,
  normalizeLogin,
  saveIdPattern,
  type AuthenticatedPrincipal,
  type AuthorizedSaveContext,
  type SaveAccessOperation
} from "../domain/model.js";
import type { AuthCrypto, AuthStore, PasswordHasher } from "./ports.js";
import { LoginAlreadyExistsError, SaveAccessDeniedError } from "./errors.js";

export interface AuthApplication {
  createInitialAccount(login: string, password: string): Promise<void>;
  login(input: {
    login: string;
    password: string;
    remoteAddress: string;
  }): Promise<
    | { kind: "authenticated"; token: string; expiresAt: Date; principal: AuthenticatedPrincipal }
    | { kind: "invalid_credentials" }
    | { kind: "rate_limited" }
  >;
  resolveSession(token: string): Promise<AuthenticatedPrincipal | null>;
  logout(token: string): Promise<void>;
  authorizeSaveAccess(
    principal: AuthenticatedPrincipal,
    saveId: string,
    operation: SaveAccessOperation
  ): Promise<AuthorizedSaveContext>;
  isSaveProcessing(accountId: string, saveId: string): Promise<boolean>;
  isAccountProcessing(accountId: string): Promise<boolean>;
}

export interface AuthApplicationOptions {
  sessionTtlSeconds: number;
  loginWindowSeconds: number;
  loginMaxFailures: number;
  now?: () => Date;
}

export function createAuthApplication(
  store: AuthStore,
  passwordHasher: PasswordHasher,
  crypto: AuthCrypto,
  options: AuthApplicationOptions
): AuthApplication {
  const now = options.now ?? (() => new Date());

  return {
    isSaveProcessing(accountId, saveId) { return store.isSaveProcessing?.(accountId, saveId) ?? Promise.resolve(false); },
    isAccountProcessing(accountId) { return store.isAccountProcessing?.(accountId) ?? Promise.resolve(false); },
    async createInitialAccount(login, password) {
      const displayLogin = login.normalize("NFC").trim();
      const loginNormalized = normalizeLogin(displayLogin);
      if (!isValidLogin(loginNormalized)) {
        throw new Error("O login deve ter de 3 a 64 letras, números, pontos, hífens ou sublinhados.");
      }
      if (!isValidPassword(password)) {
        throw new Error("A senha deve ter entre 12 e 1024 caracteres.");
      }

      const passwordHash = await passwordHasher.hash(password);
      try {
        await store.createAccountCredential({
          accountId: crypto.newId(),
          login: displayLogin,
          loginNormalized,
          passwordHash
        });
      } catch (error) {
        if (error instanceof LoginAlreadyExistsError) {
          throw error;
        }
        throw error;
      }
    },

    async login({ login, password, remoteAddress }) {
      const loginNormalized = normalizeLogin(login);
      const keyHash = crypto.hashAttemptKey(loginNormalized || "invalid-login", remoteAddress);
      const attempt = await store.recordLoginAttempt({
        keyHash,
        windowSeconds: options.loginWindowSeconds,
        maxFailures: options.loginMaxFailures
      });
      if (attempt.blocked) {
        return { kind: "rate_limited" };
      }

      const credential = isValidLogin(loginNormalized)
        ? await store.findCredential(loginNormalized)
        : null;
      const verified = await passwordHasher.verify(password, credential?.passwordHash ?? dummyPasswordHash);
      if (!credential || !verified || !isValidPassword(password)) {
        return { kind: "invalid_credentials" };
      }

      await store.clearLoginAttempts(keyHash);
      const token = crypto.newSessionToken();
      const expiresAt = new Date(now().getTime() + options.sessionTtlSeconds * 1000);
      await store.createSession({
        tokenHash: crypto.hashToken(token),
        accountId: credential.accountId,
        expiresAt
      });
      return {
        kind: "authenticated",
        token,
        expiresAt,
        principal: { accountId: credential.accountId, login: credential.login }
      };
    },

    resolveSession(token) {
      if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)) {
        return Promise.resolve(null);
      }
      return store.findActiveSession(crypto.hashToken(token));
    },

    async logout(token) {
      if (/^[A-Za-z0-9_-]{40,64}$/.test(token)) {
        await store.revokeSession(crypto.hashToken(token));
      }
    },

    async authorizeSaveAccess(principal, saveId, operation) {
      if (
        !principal?.accountId ||
        !saveIdPattern.test(saveId) ||
        (operation !== "read" && operation !== "mutate")
      ) {
        throw new SaveAccessDeniedError();
      }
      const owned = await store.ownsSave(principal.accountId, saveId);
      if (!owned) {
        throw new SaveAccessDeniedError();
      }
      return { accountId: principal.accountId, saveId };
    }
  };
}

const dummyPasswordHash = "$scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

export type { AuthenticatedPrincipal, AuthorizedSaveContext, SaveAccessOperation } from "../domain/model.js";
export { LoginAlreadyExistsError, SaveAccessDeniedError } from "./errors.js";
