export class AppError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
    this.name = 'AppError';
  }
}

export function createError(message: string, statusCode: number): AppError {
  return new AppError(message, statusCode);
}

export function errorHandler(err: any, _req: any, res: any, _next: any) {
  const statusCode = err.statusCode || 500;
  const message = err.statusCode ? err.message : 'Internal server error';
  console.error('[Error]', err);
  res.status(statusCode).json({ success: false, error: message });
}

export function notFoundHandler(_req: any, res: any) {
  res.status(404).json({ success: false, error: 'Route not found' });
}
