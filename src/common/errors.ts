export function createError(message: string, status: number): Error {
  const err = new Error(message);
  (err as any).status = status;
  return err;
}
