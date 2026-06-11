function timestamp(): string {
  return new Date().toISOString();
}

const MAX_LOG_LENGTH = 600;

export function truncate(text: string): string {
  if (text.length <= MAX_LOG_LENGTH) return text;
  return text.slice(0, MAX_LOG_LENGTH) + `… (${text.length} chars)`;
}

export function apiLog(service: string, message: string): void {
  console.error(`${timestamp()} - INFO - [${service}] ${message}`);
}
