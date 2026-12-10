import type { JsonValue } from "../domain/model.js";

function canonicalValue(value: JsonValue): string {
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error("O conteúdo do comando só pode conter números JSON finitos.");
    }
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "[" + value.map((entry) => canonicalValue(entry)).join(",") + "]";
  }

  const keys = Object.keys(value).sort();
  return (
    "{" +
    keys
      .map((key) => JSON.stringify(key) + ":" + canonicalValue(value[key]))
      .join(",") +
    "}"
  );
}

export function canonicalJson(value: JsonValue): string {
  return canonicalValue(value);
}
