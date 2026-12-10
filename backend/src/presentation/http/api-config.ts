const logLevels = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;

export type ApiLogLevel = (typeof logLevels)[number];

export interface ApiConfig {
  host: string;
  port: number;
  logLevel: ApiLogLevel;
}

export function parseApiConfig(env: NodeJS.ProcessEnv): ApiConfig {
  const host = env.API_HOST?.trim() || "127.0.0.1";
  const portText = env.API_PORT ?? "3000";
  const logLevelText = env.API_LOG_LEVEL ?? "info";

  if (!/^[1-9]\d{0,4}$/.test(portText)) {
    throw new Error("API_PORT precisa ser um inteiro entre 1 e 65535.");
  }

  const port = Number(portText);
  if (port > 65_535) {
    throw new Error("API_PORT precisa ser um inteiro entre 1 e 65535.");
  }

  if (!logLevels.includes(logLevelText as ApiLogLevel)) {
    throw new Error("API_LOG_LEVEL inválido: " + logLevelText + ".");
  }

  return {
    host,
    port,
    logLevel: logLevelText as ApiLogLevel
  };
}
