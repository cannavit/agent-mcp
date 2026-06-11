export function buildServiceAuthHeaders(
  additionalHeaders?: Record<string, string>,
  userToken?: string,
): Record<string, string> {
  const headers: Record<string, string> = {
    "Accept": "application/json",
    ...additionalHeaders,
  };

  headers["Authorization"] = `Bearer ${userToken}`;

  return headers;
}
