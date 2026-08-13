export function log(
  level: "info" | "warn" | "error",
  event: string,
  details: Record<string, unknown> = {},
) {
  const write = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
  write(JSON.stringify({ timestamp: new Date().toISOString(), level, event, ...details }));
}

export function errorDetails(error: unknown) {
  return error instanceof Error
    ? { error: error.message, stack: error.stack }
    : { error: String(error) };
}
