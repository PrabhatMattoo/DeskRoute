type RefusalStatus = 400 | 401 | 404 | 409 | 413 | 503;

/** Where in the request a value was refused: a JSON pointer in a body, a name in a query. */
export type FieldLocation = { pointer: string } | { parameter: string };

export type FieldError = { detail: string } & FieldLocation;

/** A refusal whose message the person reads, so it follows the rules for people. */
export class ApiError extends Error {
  readonly status: RefusalStatus;
  readonly errors: FieldError[] | undefined;

  constructor(status: RefusalStatus, detail: string, errors?: FieldError[]) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.errors = errors;
  }
}
