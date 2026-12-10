import { createHash, createHmac, randomBytes, randomUUID, scrypt as nodeScrypt, timingSafeEqual } from "node:crypto";
import type { AuthCrypto, PasswordHasher } from "../application/ports.js";

const scryptOptions = { N: 32_768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const keyLength = 64;

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    nodeScrypt(password, salt, keyLength, scryptOptions, (error, derivedKey) => {
      if (error) {
        reject(error);
      } else {
        resolve(derivedKey);
      }
    });
  });
}

export function createNodeAuthCrypto(keyMaterial = randomBytes(32).toString("base64url")): AuthCrypto {
  const attemptKeySecret = createHash("sha256").update(keyMaterial).digest();
  return {
    newId: randomUUID,
    newSessionToken: () => randomBytes(32).toString("base64url"),
    hashToken: (token) => createHash("sha256").update(token).digest("hex"),
    hashAttemptKey: (login, remoteAddress) =>
      createHmac("sha256", attemptKeySecret).update(login).update("\0").update(remoteAddress).digest("hex")
  };
}

export const nodeAuthCrypto = createNodeAuthCrypto();

export const nodePasswordHasher: PasswordHasher = {
  async hash(password) {
    const salt = randomBytes(16);
    const derived = await deriveKey(password, salt);
    return `$scrypt$${scryptOptions.N}$${scryptOptions.r}$${scryptOptions.p}$${salt.toString("base64url")}$${derived.toString("base64url")}`;
  },

  async verify(password, encodedHash) {
    const parsed = parseHash(encodedHash);
    const salt = parsed?.salt ?? Buffer.alloc(16, 0x5a);
    const expected = parsed?.digest ?? Buffer.alloc(keyLength);
    const derived = await deriveKey(password, salt);
    return parsed !== null && timingSafeEqual(derived, expected);
  }
};

function parseHash(value: string): { salt: Buffer; digest: Buffer } | null {
  const match = /^\$scrypt\$32768\$8\$1\$([A-Za-z0-9_-]{22})\$([A-Za-z0-9_-]{86})$/.exec(value);
  if (!match?.[1] || !match[2]) {
    return null;
  }
  const salt = Buffer.from(match[1], "base64url");
  const digest = Buffer.from(match[2], "base64url");
  return salt.length === 16 && digest.length === keyLength ? { salt, digest } : null;
}
