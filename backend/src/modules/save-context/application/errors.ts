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

export class SaveLimitReachedError extends Error {
  readonly code = "SAVE_LIMIT_REACHED";

  constructor() {
    super("A conta já ocupa as cinco vagas de save disponíveis.");
    this.name = new.target.name;
  }
}

export class SaveSlotAlreadyTakenError extends Error {
  readonly code = "SAVE_SLOT_ALREADY_TAKEN";

  constructor(public readonly slotNumber: number) {
    super(`A vaga ${slotNumber} acabou de ser ocupada. Escolha outra vaga.`);
    this.name = new.target.name;
  }
}

export class CatalogReferenceNotFoundError extends Error {
  readonly code = "CATALOG_REFERENCE_NOT_FOUND";

  constructor() {
    super("A versão do catálogo ou o clube informado não está disponível.");
    this.name = new.target.name;
  }
}

export class CatalogWorldBaseNotReadyError extends Error {
  readonly code = "CATALOG_WORLD_BASE_NOT_READY";

  constructor() {
    super("A preparação publicada desta versão do catálogo ainda não está disponível.");
    this.name = new.target.name;
  }
}

export class SaveLifecycleConflictError extends Error {
  readonly code = "SAVE_LIFECYCLE_CONFLICT";

  constructor(message = "O estado atual do save não permite esta operação.") {
    super(message);
    this.name = new.target.name;
  }
}

export class SaveInputValidationError extends Error {
  readonly code = "SAVE_INPUT_INVALID";

  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class SaveDeleteConfirmationRequiredError extends Error {
  readonly code = "SAVE_DELETE_CONFIRMATION_REQUIRED";

  constructor() {
    super("Confirme a exclusão do save para continuar.");
    this.name = new.target.name;
  }
}
