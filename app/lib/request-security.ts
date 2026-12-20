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
  const protocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (host) requestOrigin.host = host;
  if (protocol === "http" || protocol === "https") {
    requestOrigin.protocol = `${protocol}:`;
  }
  return providedOrigin.origin === requestOrigin.origin;
}
