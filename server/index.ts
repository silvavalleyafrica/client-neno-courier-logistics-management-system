import "dotenv/config";
import express from "express";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { WebSocket, WebSocketServer } from "ws";
import { createServer as createViteServer } from "vite";
import { getMasterDatabase, getTenantDatabase } from "../app/lib/database";
import { getCurrentUser } from "../app/lib/auth";
import { withRequestContext } from "../app/lib/request-context";
import { configureTenantRealtimePublisher } from "../app/lib/realtime";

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
  const trustProxy = process.env.TRUST_PROXY;
  app.set("trust proxy", trustProxy === "false" ? false : trustProxy || "loopback");
  app.disable("x-powered-by");
  const server = createServer(app);
  const port = Number(process.env.API_PORT ?? 3002);
  const isProduction = process.env.NODE_ENV === "production";
  const routes = await loadApiRoutes();
  const presenceSockets = new WebSocketServer({ noServer: true, maxPayload: 2048 });
  const connectionsByUser = new Map<string, number>();
  const presenceAuthRequests = new WeakMap<WebSocket, Request>();
  const presenceAuthChecks = new WeakMap<WebSocket, number>();
  const trustProxyAddress = app.get("trust proxy fn") as (address: string, index: number) => boolean;

  server.on("upgrade", (request, socket, head) => {
    let requestUrl: URL;
    try {
      requestUrl = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
    } catch {
      socket.destroy();
      return;
    }
    if (requestUrl.pathname !== "/api/tenant/presence/socket") {
      return;
    }
    void (async () => {
      const host = request.headers.host;
      if (!host) throw new Error("invalid_host");
      const transportEncrypted = Boolean((request.socket as typeof request.socket & { encrypted?: boolean }).encrypted);
      const proxyTrusted = Boolean(
        request.socket.remoteAddress
        && trustProxyAddress(request.socket.remoteAddress, 0),
      );
      const forwardedProtocol = proxyTrusted
        ? request.headers["x-forwarded-proto"]?.toString().split(",")[0].trim()
        : undefined;
      const protocol = forwardedProtocol === "https" || transportEncrypted ? "https" : "http";
      if (isProduction && protocol !== "https") {
        throw new Error("secure_transport_required");
      }
      const expectedOrigin = `${protocol}://${host}`;
      const origin = request.headers.origin;
      if (origin && new URL(origin).origin !== expectedOrigin) throw new Error("invalid_origin");
      const authRequest = new Request(`${expectedOrigin}${request.url ?? "/"}`, {
        headers: {
          cookie: request.headers.cookie ?? "",
          authorization: request.headers.authorization ?? "",
        },
      });
      const user = await withRequestContext(
        { request: authRequest, appendResponseCookie: () => undefined },
        () => getCurrentUser(),
      );
      if (!user || user.tenantStatus !== "active" || user.membershipStatus !== "active") {
        throw new Error("unauthorized");
      }
      if ((connectionsByUser.get(user.id) ?? 0) >= 8) throw new Error("connection_limit");
      presenceSockets.handleUpgrade(request, socket, head, (webSocket) => {
        presenceAuthRequests.set(webSocket, authRequest);
        presenceSockets.emit("connection", webSocket, user);
      });
    })().catch((error: unknown) => {
      if (socket.destroyed) return;
      const status = error instanceof Error && error.message === "unauthorized" ? "401 Unauthorized"
        : error instanceof Error && error.message === "connection_limit" ? "429 Too Many Requests"
          : error instanceof Error && error.message === "secure_transport_required" ? "426 Upgrade Required"
          : "403 Forbidden";
      socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
      socket.destroy();
    });
  });

  presenceSockets.on("connection", (webSocket: WebSocket, user: Awaited<ReturnType<typeof getCurrentUser>>) => {
    if (!user) {
      webSocket.close(1008, "Authentication required");
      return;
    }
    const connectionId = randomUUID();
    const identitySocket = webSocket as WebSocket & {
      userId?: string;
      tenantId?: string;
      stationId?: string | null;
      stationScope?: "headquarters" | "station" | null;
      authStationId?: string | null;
      authStationScope?: "headquarters" | "station" | null;
      tenantRole?: string;
      readyForEvents?: boolean;
    };
    identitySocket.userId = user.id;
    identitySocket.tenantId = user.tenantId;
    identitySocket.stationId = user.stationId;
    identitySocket.stationScope = user.stationScope;
    identitySocket.authStationId = user.stationId;
    identitySocket.authStationScope = user.stationScope;
    identitySocket.tenantRole = user.tenantRole;
    connectionsByUser.set(user.id, (connectionsByUser.get(user.id) ?? 0) + 1);
    let deviceKind = "web";
    let deviceName = "";
    let appVersion = "";
    let persisted = false;
    let lastDbTouch = 0;
    let stationId = user.stationId;
    let stationName = "";
    let stationScopeResolved = false;
    const database = getMasterDatabase();
    const saveConnection = async () => {
      if (!stationScopeResolved) {
        if (user.stationScope === "station" && !stationId
          && user.tenantRole !== "station_agent") {
          throw new Error("station_assignment_invalid");
        }
        if (stationId) {
          const assignedStation = await getTenantDatabase(user.tenantSlug).query<{ id: string; name: string }>(
            `SELECT id, name FROM stations WHERE id = $1 AND status <> 'closed'`,
            [stationId],
          );
          if (!assignedStation.rows[0]) throw new Error("station_assignment_invalid");
          stationName = assignedStation.rows[0].name;
        } else if (user.tenantRole === "station_agent" && user.stationScope !== "headquarters") {
          const assignments = await getTenantDatabase(user.tenantSlug).query<{ station_id: string; name: string }>(
            `SELECT station.id AS station_id, station.name
             FROM station_staff staff
             JOIN stations station ON station.id = staff.station_id
             WHERE staff.platform_user_id = $1 AND staff.status = 'active'`,
            [user.id],
          );
          if (assignments.rows.length !== 1) throw new Error("station_assignment_invalid");
          stationId = assignments.rows[0].station_id;
          stationName = assignments.rows[0].name;
        }
        stationScopeResolved = true;
        identitySocket.stationId = stationId;
        identitySocket.stationScope = stationId ? "station" : "headquarters";
      }
      await database.query(
        `INSERT INTO device_presence
           (id, tenant_id, user_id, station_id, station_name, client_kind, device_name, app_version)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO UPDATE SET
           station_id = EXCLUDED.station_id,
           station_name = EXCLUDED.station_name,
           client_kind = EXCLUDED.client_kind,
           device_name = EXCLUDED.device_name,
           app_version = EXCLUDED.app_version,
           last_seen_at = NOW(), disconnected_at = NULL`,
        [connectionId, user.tenantId, user.id, stationId, stationName, deviceKind, deviceName, appVersion],
      );
      persisted = true;
      lastDbTouch = Date.now();
      identitySocket.readyForEvents = true;
    };
    void saveConnection().then(() => {
      if (webSocket.readyState === WebSocket.OPEN) {
        webSocket.send(JSON.stringify({ type: "ready", heartbeatSeconds: 30 }));
      }
    }).catch(() => webSocket.close(1011, "Presence service unavailable"));

    const touch = () => {
      if (Date.now() - lastDbTouch < 20_000) return;
      lastDbTouch = Date.now();
      void database.query(
        "UPDATE device_presence SET last_seen_at = NOW(), disconnected_at = NULL WHERE id = $1",
        [connectionId],
      ).catch(() => undefined);
    };
    webSocket.on("pong", () => {
      touch();
    });
    webSocket.on("message", (data) => {
      let payload: unknown;
      try {
        payload = JSON.parse(data.toString());
      } catch {
        webSocket.close(1003, "Expected JSON presence metadata");
        return;
      }
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        webSocket.close(1003, "Invalid presence metadata");
        return;
      }
      const message = payload as Record<string, unknown>;
      if (message.type === "heartbeat") {
        touch();
        return;
      }
      if (message.type !== "metadata") {
        webSocket.close(1008, "Unsupported presence message");
        return;
      }
      const kinds = new Set(["web", "mobile", "desktop", "other"]);
      if (typeof message.clientKind === "string" && kinds.has(message.clientKind)) {
        deviceKind = message.clientKind;
      }
      const safeText = (value: unknown, maximum: number) => typeof value === "string"
        ? value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, maximum)
        : "";
      deviceName = safeText(message.deviceName, 80);
      appVersion = safeText(message.appVersion, 40);
      void saveConnection().catch(() => webSocket.close(1011, "Presence service unavailable"));
    });
    webSocket.on("close", () => {
      const activeConnections = Math.max(0, (connectionsByUser.get(user.id) ?? 1) - 1);
      if (activeConnections === 0) connectionsByUser.delete(user.id);
      else connectionsByUser.set(user.id, activeConnections);
      if (persisted) {
        void database.query(
          "UPDATE device_presence SET disconnected_at = NOW(), last_seen_at = NOW() WHERE id = $1 AND disconnected_at IS NULL",
          [connectionId],
        ).catch(() => undefined);
      }
    });
    webSocket.on("error", () => undefined);
  });
  const presenceHeartbeat = setInterval(() => {
    for (const webSocket of presenceSockets.clients) {
      if (webSocket.readyState !== WebSocket.OPEN) continue;
      const state = webSocket as WebSocket & { presenceAlive?: boolean };
      if (state.presenceAlive === false) {
        webSocket.terminate();
        continue;
      }
      state.presenceAlive = false;
      webSocket.ping();
      if (Date.now() - (presenceAuthChecks.get(webSocket) ?? 0) > 60_000) {
        presenceAuthChecks.set(webSocket, Date.now());
        const authRequest = presenceAuthRequests.get(webSocket);
        if (authRequest) {
          void withRequestContext(
            { request: authRequest, appendResponseCookie: () => undefined },
            () => getCurrentUser(),
          ).then(async (currentUser) => {
            const authenticatedSocket = webSocket as WebSocket & {
              userId?: string;
              tenantId?: string;
              authStationId?: string | null;
              authStationScope?: "headquarters" | "station" | null;
              stationId?: string | null;
              tenantRole?: string;
            };
            if (!currentUser || currentUser.id !== authenticatedSocket.userId
              || currentUser.tenantId !== authenticatedSocket.tenantId
              || currentUser.stationId !== authenticatedSocket.authStationId
              || currentUser.stationScope !== authenticatedSocket.authStationScope
              || currentUser.tenantRole !== authenticatedSocket.tenantRole) {
              webSocket.close(1008, "Session expired");
              return;
            }
            let activeStationId = currentUser.stationId;
            if (!activeStationId && currentUser.tenantRole === "station_agent"
              && currentUser.stationScope !== "headquarters") {
              const assignments = await getTenantDatabase(currentUser.tenantSlug).query<{ station_id: string }>(
                `SELECT staff.station_id
                 FROM station_staff staff
                 JOIN stations station ON station.id = staff.station_id
                 WHERE staff.platform_user_id = $1 AND staff.status = 'active'
                   AND station.status <> 'closed'`,
                [currentUser.id],
              );
              activeStationId = assignments.rows.length === 1 ? assignments.rows[0].station_id : null;
            } else if (activeStationId) {
              const assignedStation = await getTenantDatabase(currentUser.tenantSlug).query<{ id: string }>(
                "SELECT id FROM stations WHERE id = $1 AND status <> 'closed'",
                [activeStationId],
              );
              if (!assignedStation.rows[0]) activeStationId = null;
            }
            if (activeStationId !== authenticatedSocket.stationId) {
              webSocket.close(1008, "Station assignment changed");
            }
          }).catch(() => webSocket.close(1011, "Session verification failed"));
        }
      }
    }
    void getMasterDatabase().query(
      `UPDATE device_presence
       SET disconnected_at = COALESCE(disconnected_at, last_seen_at)
       WHERE disconnected_at IS NULL AND last_seen_at < NOW() - INTERVAL '2 minutes'`,
    ).catch(() => undefined);
  }, 30_000);
  presenceSockets.on("connection", (webSocket: WebSocket) => {
    webSocket.on("pong", () => {
      (webSocket as WebSocket & { presenceAlive?: boolean }).presenceAlive = true;
    });
    (webSocket as WebSocket & { presenceAlive?: boolean }).presenceAlive = true;
  });
  configureTenantRealtimePublisher((tenantId, event) => {
    for (const webSocket of presenceSockets.clients) {
      if (webSocket.readyState !== WebSocket.OPEN) continue;
      const state = webSocket as WebSocket & {
        tenantId?: string;
        stationId?: string | null;
        stationScope?: "headquarters" | "station" | null;
        tenantRole?: string;
        readyForEvents?: boolean;
      };
      if (state.tenantId !== tenantId || !state.readyForEvents) continue;
      if (event.stationId && state.stationScope === "station"
        && state.stationId !== event.stationId) continue;
      if (event.type === "payment.updated"
        && !["tenant_owner", "admin", "manager", "finance", "viewer"].includes(state.tenantRole ?? "")) continue;
      try {
        webSocket.send(JSON.stringify(event));
      } catch {
        webSocket.terminate();
      }
    }
  });

  const vite = isProduction
    ? null
    : await createViteServer({
        appType: "spa",
        server: {
          middlewareMode: true,
          hmr: { server },
        },
      });

  app.use(express.raw({ type: () => true, limit: "10mb" }));
  app.use((request, response, next) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("X-Frame-Options", "DENY");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("Cache-Control", "no-store");
    if (request.secure) {
      response.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
  });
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

    const protocol = request.protocol;
    const host = request.get("host");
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

  if (vite) {
    app.use(vite.middlewares);
  } else {
    const staticDirectory = path.resolve(process.cwd(), "dist");
    app.use(express.static(staticDirectory));
    app.use((_request, response) => {
      response.sendFile(path.join(staticDirectory, "index.html"), (error) => {
        if (error) response.status(404).send("Application build not found. Run npm run build first.");
      });
    });
  }

  server.listen(port, "0.0.0.0", () => {
    console.log(`Cargo360 API and web server listening on port ${port}.`);
  });
  server.on("close", () => {
    clearInterval(presenceHeartbeat);
    void vite?.close();
  });
}

main().catch((error: unknown) => {
  console.error("Cargo360 server could not start.", error);
  process.exitCode = 1;
});
