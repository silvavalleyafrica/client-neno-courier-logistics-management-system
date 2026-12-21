import "dotenv/config";
import express from "express";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { withRequestContext } from "../app/lib/request-context";

type RouteHandler = (
  request: Request,
  context?: { params: Promise<Record<string, string>> },
) => Response | Promise<Response>;

type ApiRoute = {
  path: string;
  pattern: RegExp;
  parameterNames: string[];
  handlers: Record<string, RouteHandler>;
};

function routePattern(routePath: string) {
  const parameterNames: string[] = [];
  const segments = routePath.split("/").filter(Boolean);
  const expression = segments.map((segment) => {
    if (segment.startsWith("[...") && segment.endsWith("]")) {
      parameterNames.push(segment.slice(4, -1));
      return "(.+)";
    }
    if (segment.startsWith("[") && segment.endsWith("]")) {
      parameterNames.push(segment.slice(1, -1));
      return "([^/]+)";
    }
    return segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  });
  return {
    pattern: new RegExp(`^/${expression.join("/")}/?$`),
    parameterNames,
  };
}

async function findRouteFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) return findRouteFiles(entryPath);
      return entry.name === "route.ts" ? [entryPath] : [];
    }),
  );
  return nested.flat();
}

async function loadApiRoutes() {
  const apiRoot = path.resolve(process.cwd(), "app", "api");
  const routeFiles = await findRouteFiles(apiRoot);
  const routes = await Promise.all(routeFiles.map(async (filePath) => {
    const relativePath = path.relative(apiRoot, path.dirname(filePath));
    const routePath = `/api/${relativePath.split(path.sep).join("/")}`;
    const module = await import(pathToFileURL(filePath).href) as Record<string, unknown>;
    const handlers = Object.fromEntries(
      ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"]
        .filter((method) => typeof module[method] === "function")
        .map((method) => [method, module[method] as RouteHandler]),
    );
    return {
      path: routePath,
      ...routePattern(routePath),
      handlers,
    } satisfies ApiRoute;
  }));
  return routes.sort((left, right) => {
    const leftStaticSegments = left.path.split("/").filter((segment) => !segment.startsWith("[")).length;
    const rightStaticSegments = right.path.split("/").filter((segment) => !segment.startsWith("[")).length;
    return rightStaticSegments - leftStaticSegments;
  });
}

async function main() {
  const app = express();
  const port = Number(process.env.API_PORT ?? 3002);
  const routes = await loadApiRoutes();

  app.use(express.raw({ type: () => true, limit: "10mb" }));
  app.use(async (request, response, next) => {
    if (!request.path.startsWith("/api/")) {
      next();
      return;
    }

    const route = routes.find((candidate) => candidate.pattern.test(request.path));
    if (!route) {
      response.status(404).json({ error: "API endpoint not found." });
      return;
    }

    const handler = route.handlers[request.method];
    if (!handler) {
      response.status(405).json({ error: "Method not allowed." });
      return;
    }

    const match = route.pattern.exec(request.path);
    const params: Record<string, string> = {};
    route.parameterNames.forEach((name, index) => {
      try {
        params[name] = decodeURIComponent(match?.[index + 1] ?? "");
      } catch {
        params[name] = "";
      }
    });

    const protocol = request.get("x-forwarded-proto")?.split(",")[0]?.trim()
      ?? request.protocol;
    const host = request.get("x-forwarded-host")?.split(",")[0]?.trim()
      ?? request.get("host");
    if (!host) {
      response.status(400).json({ error: "Request host is unavailable." });
      return;
    }

    const headers = new Headers();
    Object.entries(request.headers).forEach(([name, value]) => {
      if (typeof value === "string") headers.set(name, value);
      else if (Array.isArray(value)) headers.set(name, value.join(", "));
    });
    const body = Buffer.isBuffer(request.body)
      ? request.body.toString("utf8")
      : undefined;
    const webRequest = new Request(`${protocol}://${host}${request.originalUrl}`, {
      method: request.method,
      headers,
      ...(body && request.method !== "GET" && request.method !== "HEAD" ? { body } : {}),
    });
    const responseCookies: string[] = [];

    try {
      const apiResponse = await withRequestContext(
        {
          request: webRequest,
          appendResponseCookie: (cookie) => responseCookies.push(cookie),
        },
        () => handler(webRequest, { params: Promise.resolve(params) }),
      );
      apiResponse.headers.forEach((value, name) => {
        if (name.toLowerCase() !== "content-length" && name.toLowerCase() !== "set-cookie") {
          response.setHeader(name, value);
        }
      });
      if (responseCookies.length) response.setHeader("Set-Cookie", responseCookies);
      const responseBody = Buffer.from(await apiResponse.arrayBuffer());
      response.status(apiResponse.status).send(responseBody);
    } catch (error) {
      console.error("API request failed.", error instanceof Error ? error.name : "Unknown error");
      response.status(500).json({ error: "The request could not be completed." });
    }
  });

  const staticDirectory = path.resolve(process.cwd(), "dist");
  app.use(express.static(staticDirectory));
  app.use((_request, response) => {
    response.sendFile(path.join(staticDirectory, "index.html"), (error) => {
      if (error) response.status(404).send("Application build not found. Run npm run build first.");
    });
  });

  const host = process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1";
  app.listen(port, host, () => {
    console.log(`Cargo360 API and web server listening on port ${port}.`);
  });
}

main().catch((error: unknown) => {
  console.error("Cargo360 server could not start.", error);
  process.exitCode = 1;
});
