export type AppErrorCode =
  | "BAD_REQUEST"
  | "NOT_FOUND"
  | "UNREADABLE"
  | "RATE_LIMITED"
  | "UPSTREAM_ERROR"
  | "LLM_INVALID_OUTPUT"
  | "LLM_TIMEOUT"
  | "INTERNAL";

const STATUS_BY_CODE: Record<AppErrorCode, number> = {
  BAD_REQUEST: 400,
  NOT_FOUND: 404,
  UNREADABLE: 422,
  RATE_LIMITED: 429,
  UPSTREAM_ERROR: 502,
  LLM_INVALID_OUTPUT: 502,
  LLM_TIMEOUT: 504,
  INTERNAL: 500,
};

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly statusCode: number;

  constructor(code: AppErrorCode, message: string) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.statusCode = STATUS_BY_CODE[code];
  }
}

