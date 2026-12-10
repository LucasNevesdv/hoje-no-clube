export class SaveNotFoundError extends Error {
  readonly code = "SAVE_NOT_FOUND";

  constructor() {
    super("Save não encontrado para o contexto informado.");
    this.name = new.target.name;
  }
}

export class SaveRevisionConflictError extends Error {
  readonly code = "SAVE_REVISION_CONFLICT";

  constructor(
    public readonly expectedRevision: string,
    public readonly actualRevision: string
  ) {
    super("A revisão do save mudou; recarregue o estado antes de tentar novamente.");
    this.name = new.target.name;
  }
}

export class IdempotencyConflictError extends Error {
  readonly code = "IDEMPOTENCY_CONFLICT";

  constructor() {
    super("A chave idempotente já foi usada com um comando diferente.");
    this.name = new.target.name;
  }
}
