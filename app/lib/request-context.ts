import { AsyncLocalStorage } from "node:async_hooks";

type RequestContext = {
  request: Request;
  appendResponseCookie: (cookie: string) => void;
};

const requestContext = new AsyncLocalStorage<RequestContext>();

export function withRequestContext<T>(
  context: RequestContext,
  operation: () => T,
) {
  return requestContext.run(context, operation);
}

export function getRequestCookie(name: string) {
  const cookieHeader = requestContext.getStore()?.request.headers.get("cookie");
  if (!cookieHeader) return undefined;

  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    return part.slice(separator + 1).trim();
  }
  return undefined;
}

export function getRequestAuthorization() {
  return requestContext.getStore()?.request.headers.get("authorization") ?? undefined;
}

export function setResponseCookie(cookie: string) {
  const context = requestContext.getStore();
  if (!context) {
    throw new Error("Cannot set an authentication cookie outside an HTTP request.");
  }
  context.appendResponseCookie(cookie);
}
