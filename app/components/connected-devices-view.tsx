"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  Clock3,
  LoaderCircle,
  MapPin,
  MonitorSmartphone,
  RefreshCw,
  Search,
  Wifi,
  WifiOff,
} from "lucide-react";

type Device = {
  id: string;
  tenant_name: string;
  full_name: string;
  email: string;
  station_id: string | null;
  station_name: string;
  client_kind: string;
  device_name: string;
  app_version: string;
  connected_at: string;
  last_seen_at: string;
  disconnected_at: string | null;
  socket_connected: boolean;
};

type StatusFilter = "all" | "connected" | "disconnected";

const dateTimeFormatter = new Intl.DateTimeFormat("en-KE", {
  dateStyle: "medium",
  timeStyle: "short",
});

export function formatDeviceName(value: string, clientKind: string) {
  const name = value.trim();
  if (!name) {
    return ({
      web: "Web browser",
      mobile: "Mobile app",
      desktop: "Desktop app",
      other: "Other device",
    } as Record<string, string>)[clientKind] ?? "Unknown device";
  }
  if (!/Mozilla\/|AppleWebKit\/|Chrome\/|Firefox\/|Safari\//i.test(name)) return name;

  const browser = /Edg\//i.test(name) ? "Microsoft Edge"
    : /OPR\//i.test(name) ? "Opera"
      : /Firefox\//i.test(name) ? "Firefox"
        : /Chrome\//i.test(name) ? "Chrome"
          : /Safari\//i.test(name) ? "Safari"
            : "Web browser";
  const platform = /Android/i.test(name) ? "Android"
    : /iPhone|iPad|iPod/i.test(name) ? "iOS"
      : /Windows/i.test(name) ? "Windows"
        : /Mac OS X|Macintosh/i.test(name) ? "macOS"
          : /Linux/i.test(name) ? "Linux"
            : "device";
  return `${browser} on ${platform}`;
}

function formatTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dateTimeFormatter.format(date);
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase() || "?";
}

export default function ConnectedDevicesView() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await fetch("/api/tenant/presence", { cache: "no-store" });
        const result = await response.json() as { devices?: Device[]; error?: string };
        if (!response.ok) throw new Error(result.error ?? "Connected devices could not be loaded.");
        if (active) {
          setDevices(result.devices ?? []);
          setError("");
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Connected devices could not be loaded.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(() => {
      setLoading(true);
      setRefreshKey((value) => value + 1);
    }, 20_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [refreshKey]);

  const normalizedSearch = search.trim().toLowerCase();
  const liveCount = devices.filter((device) => device.socket_connected).length;
  const disconnectedCount = devices.length - liveCount;
  const liveLocations = new Set(
    devices
      .filter((device) => device.socket_connected)
      .map((device) => device.station_name || "Headquarters / network-wide"),
  ).size;
  const filteredDevices = devices.filter((device) => {
    if (statusFilter === "connected" && !device.socket_connected) return false;
    if (statusFilter === "disconnected" && device.socket_connected) return false;
    if (!normalizedSearch) return true;
    return [
      device.full_name,
      device.email,
      device.tenant_name,
      formatDeviceName(device.device_name, device.client_kind),
      device.client_kind,
      device.station_name,
    ].some((value) => value?.toLowerCase().includes(normalizedSearch));
  });

  return (
    <div className="workspace-page connected-devices-page" aria-busy={loading}>
      <header className="connected-devices-heading">
        <div>
          <span className="eyebrow"><Activity size={15} /> DEVICE PRESENCE</span>
          <h1>Connected devices</h1>
          <p>Live status follows the device&apos;s WebSocket connection. Closed sessions stay visible for five minutes.</p>
        </div>
        <button
          className="button button-secondary connected-devices-refresh"
          type="button"
          disabled={loading}
          onClick={() => {
            setLoading(true);
            setRefreshKey((value) => value + 1);
          }}
        >
          <RefreshCw size={15} className={loading ? "connected-devices-refreshing" : undefined} />
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </header>

      {error && <div className="form-error" role="alert">{error}</div>}

      <section className="connected-device-summary" aria-label="Device presence summary">
        <article className="connected-device-stat">
          <span className="connected-device-stat-icon is-live"><Wifi size={18} /></span>
          <div><span>Live sockets</span><strong>{liveCount}</strong><small>Currently connected</small></div>
        </article>
        <article className="connected-device-stat">
          <span className="connected-device-stat-icon"><MonitorSmartphone size={18} /></span>
          <div><span>Recent sessions</span><strong>{devices.length}</strong><small>Seen in the last five minutes</small></div>
        </article>
        <article className="connected-device-stat">
          <span className="connected-device-stat-icon is-muted"><MapPin size={18} /></span>
          <div><span>Locations online</span><strong>{liveLocations}</strong><small>HQ and active stations</small></div>
        </article>
      </section>

      <section className="connected-device-panel" aria-label="Device sessions">
        <div className="connected-device-panel-heading">
          <div>
            <h2>Device sessions</h2>
            <p>{disconnectedCount} disconnected session{disconnectedCount === 1 ? "" : "s"} in recent activity</p>
          </div>
          <label className="connected-device-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              aria-label="Search device sessions"
              placeholder="Search people, devices, or stations"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
        </div>

        <div className="connected-device-filters" role="group" aria-label="Filter device sessions">
          {([
            ["all", "All sessions", devices.length],
            ["connected", "Socket open", liveCount],
            ["disconnected", "Socket closed", disconnectedCount],
          ] as const).map(([value, label, count]) => (
            <button
              key={value}
              type="button"
              className={statusFilter === value ? "active" : ""}
              aria-pressed={statusFilter === value}
              onClick={() => setStatusFilter(value)}
            >
              {label}<span>{count}</span>
            </button>
          ))}
          <span className="connected-device-result-count" aria-live="polite">
            Showing {filteredDevices.length} of {devices.length}
          </span>
        </div>

        {loading && devices.length === 0 ? (
          <div className="connected-device-empty" role="status">
            <LoaderCircle size={22} className="platform-spin" />
            <strong>Loading device sessions</strong>
            <span>Checking active socket connections…</span>
          </div>
        ) : filteredDevices.length === 0 ? (
          <div className="connected-device-empty">
            {devices.length === 0 ? <WifiOff size={22} /> : <Search size={22} />}
            <strong>{devices.length === 0 ? "No recent device sessions" : "No sessions match your filters"}</strong>
            <span>
              {devices.length === 0
                ? "A signed-in browser or mobile app will appear here when its socket connects."
                : "Try another search or choose a different connection status."}
            </span>
          </div>
        ) : (
          <div className="connected-device-list">
            {filteredDevices.map((device) => (
              <article className="connected-device-card" key={device.id}>
                <div className="connected-device-card-head">
                  <div className="connected-device-person">
                    <span className="connected-device-avatar" aria-hidden="true">{initials(device.full_name)}</span>
                    <div>
                      <h3>{device.full_name}</h3>
                      <p>{device.email}{device.tenant_name ? ` · ${device.tenant_name}` : ""}</p>
                    </div>
                  </div>
                  <span className={`connected-device-status ${device.socket_connected ? "is-connected" : "is-disconnected"}`}>
                    <i aria-hidden="true" />
                    {device.socket_connected ? "Socket connected" : "Socket closed"}
                  </span>
                </div>
                <dl className="connected-device-details">
                  <div>
                    <dt><MonitorSmartphone size={14} /> Device</dt>
                    <dd>
                      {formatDeviceName(device.device_name, device.client_kind)}
                      {device.app_version && device.app_version.toLowerCase() !== device.client_kind.toLowerCase()
                        ? ` · v${device.app_version}`
                        : ""}
                    </dd>
                  </div>
                  <div>
                    <dt><MapPin size={14} /> Location</dt>
                    <dd>{device.station_name || (device.station_id ? "Assigned station unavailable" : "Headquarters / network-wide")}</dd>
                  </div>
                  <div>
                    <dt><Clock3 size={14} /> Socket connected since</dt>
                    <dd>{formatTime(device.connected_at)}</dd>
                  </div>
                  <div>
                    <dt><Activity size={14} /> Last heartbeat</dt>
                    <dd>{formatTime(device.last_seen_at)}</dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
