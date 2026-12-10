export class DatabaseIdentityError extends Error {
  readonly code = "DATABASE_IDENTITY_INVALID";

  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}
