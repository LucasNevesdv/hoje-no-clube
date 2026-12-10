export class LoginAlreadyExistsError extends Error {
  constructor() {
    super("Esse login já está em uso.");
    this.name = "LoginAlreadyExistsError";
  }
}

export class SaveAccessDeniedError extends Error {
  constructor() {
    super("O save não foi encontrado.");
    this.name = "SaveAccessDeniedError";
  }
}
