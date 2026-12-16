import type { Pool } from "pg";
import { LoginAlreadyExistsError } from "../../application/errors.js";
import type { AuthStore } from "../../application/ports.js";
import type { AuthenticatedPrincipal, LoginCredential } from "../../domain/model.js";

export class PostgresAuthStore implements AuthStore {
  constructor(private readonly pool: Pool) {}

  async isSaveProcessing(accountId: string, saveId: string): Promise<boolean> {
    const result = await this.pool.query<{ active: boolean }>(`SELECT EXISTS(SELECT 1 FROM save_world_advance_jobs
      WHERE account_id=$1 AND save_id=$2 AND processing_date IS NOT NULL AND status IN ('accepted','running','recoverable','diagnostic')) AS active`, [accountId, saveId]);
    return result.rows[0]?.active ?? false;
  }
  async isAccountProcessing(accountId: string): Promise<boolean> {
    const result = await this.pool.query<{ active: boolean }>(`SELECT EXISTS(SELECT 1 FROM save_world_advance_jobs
      WHERE account_id=$1 AND processing_date IS NOT NULL AND status IN ('accepted','running','recoverable','diagnostic')) AS active`, [accountId]);
    return result.rows[0]?.active ?? false;
  }

  async findCredential(loginNormalized: string): Promise<LoginCredential | null> {
    const result = await this.pool.query<{
      account_id: string;
      login: string;
      password_hash: string;
    }>(
      "SELECT account_id, login, password_hash FROM account_credentials WHERE login_normalized = $1",
      [loginNormalized]
    );
    const row = result.rows[0];
    return row
      ? { accountId: row.account_id, login: row.login, passwordHash: row.password_hash }
      : null;
  }

  async createAccountCredential(input: {
    accountId: string;
    login: string;
    loginNormalized: string;
    passwordHash: string;
  }): Promise<void> {
    const client = await this.pool.connect();
    let inTransaction = false;
    try {
      await client.query("BEGIN");
      inTransaction = true;
      await client.query("INSERT INTO accounts (id) VALUES ($1)", [input.accountId]);
      await client.query(
        "INSERT INTO account_credentials (account_id, login, login_normalized, password_hash) VALUES ($1, $2, $3, $4)",
        [input.accountId, input.login, input.loginNormalized, input.passwordHash]
      );
      await client.query("COMMIT");
      inTransaction = false;
    } catch (error) {
      if (inTransaction) {
        await client.query("ROLLBACK");
      }
      if (isUniqueViolation(error)) {
        throw new LoginAlreadyExistsError();
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async recordLoginAttempt(input: {
    keyHash: string;
    windowSeconds: number;
    maxFailures: number;
  }): Promise<{ blocked: boolean }> {
    const result = await this.pool.query<{ blocked: boolean }>(
      `INSERT INTO auth_login_attempts (key_hash, failure_count, window_started_at)
       VALUES ($1, 1, clock_timestamp())
       ON CONFLICT (key_hash) DO UPDATE SET
         failure_count = CASE
           WHEN auth_login_attempts.window_started_at <= clock_timestamp() - ($2 * interval '1 second') THEN 1
           WHEN auth_login_attempts.blocked_until > clock_timestamp() THEN auth_login_attempts.failure_count
           ELSE auth_login_attempts.failure_count + 1
         END,
         window_started_at = CASE
           WHEN auth_login_attempts.window_started_at <= clock_timestamp() - ($2 * interval '1 second') THEN clock_timestamp()
           ELSE auth_login_attempts.window_started_at
         END,
         blocked_until = CASE
           WHEN auth_login_attempts.window_started_at <= clock_timestamp() - ($2 * interval '1 second') THEN NULL
           WHEN auth_login_attempts.blocked_until > clock_timestamp() THEN auth_login_attempts.blocked_until
           WHEN auth_login_attempts.failure_count + 1 >= $3 THEN clock_timestamp() + ($2 * interval '1 second')
           ELSE NULL
         END
       RETURNING blocked_until > clock_timestamp() AS blocked`,
      [input.keyHash, input.windowSeconds, input.maxFailures]
    );
    return { blocked: result.rows[0]?.blocked ?? false };
  }

  async clearLoginAttempts(keyHash: string): Promise<void> {
    await this.pool.query("DELETE FROM auth_login_attempts WHERE key_hash = $1", [keyHash]);
  }

  async createSession(input: {
    tokenHash: string;
    accountId: string;
    expiresAt: Date;
  }): Promise<void> {
    await this.pool.query(
      "INSERT INTO auth_sessions (token_hash, account_id, expires_at) VALUES ($1, $2, $3)",
      [input.tokenHash, input.accountId, input.expiresAt]
    );
  }

  async findActiveSession(tokenHash: string): Promise<AuthenticatedPrincipal | null> {
    const result = await this.pool.query<{ account_id: string; login: string }>(
      `SELECT s.account_id, c.login
       FROM auth_sessions s
       JOIN account_credentials c ON c.account_id = s.account_id
       WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > clock_timestamp()`,
      [tokenHash]
    );
    const row = result.rows[0];
    return row ? { accountId: row.account_id, login: row.login } : null;
  }

  async revokeSession(tokenHash: string): Promise<void> {
    await this.pool.query(
      "UPDATE auth_sessions SET revoked_at = clock_timestamp() WHERE token_hash = $1 AND revoked_at IS NULL",
      [tokenHash]
    );
  }

  async ownsSave(accountId: string, saveId: string): Promise<boolean> {
    const result = await this.pool.query(
      "SELECT 1 FROM saves WHERE account_id = $1 AND id = $2",
      [accountId, saveId]
    );
    return (result.rowCount ?? 0) > 0;
  }
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}
