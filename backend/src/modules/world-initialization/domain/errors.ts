export class DefinitiveWorldInitializationError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "DefinitiveWorldInitializationError";
  }
}
