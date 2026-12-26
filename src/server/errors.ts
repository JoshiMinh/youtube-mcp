export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function publicError(error: unknown) {
  return error instanceof AppError
    ? { error: error.code, message: error.message }
    : {
        error: "internal_error",
        message:
          "The request could not be completed. Retry or contact the operator with the request time.",
      };
}
