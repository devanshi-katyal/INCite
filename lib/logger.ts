export type LogFields = Record<
  string,
  string | number | boolean | null | undefined
>;

export function logInfo(message: string, fields?: LogFields): void {
  if (fields) {
    console.info(`[INFO] ${message}`, JSON.stringify(fields));
  } else {
    console.info(`[INFO] ${message}`);
  }
}

export function logWarn(message: string, fields?: LogFields): void {
  if (fields) {
    console.warn(`[WARN] ${message}`, JSON.stringify(fields));
  } else {
    console.warn(`[WARN] ${message}`);
  }
}

export function logError(message: string, fields?: LogFields): void {
  if (fields) {
    console.error(`[ERROR] ${message}`, JSON.stringify(fields));
  } else {
    console.error(`[ERROR] ${message}`);
  }
}
