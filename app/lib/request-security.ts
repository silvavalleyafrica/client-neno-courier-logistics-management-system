export function isSameOriginRequest(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  let providedOrigin: URL;
  try {
    providedOrigin = new URL(origin);
  } catch {
    return false;
  }
  const requestOrigin = new URL(request.url);
  const host = request.headers.get("host");
  if (host) requestOrigin.host = host;
  return providedOrigin.origin === requestOrigin.origin;
}
