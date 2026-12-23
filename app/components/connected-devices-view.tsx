"use client";

import { useEffect, useState } from "react";
import { Activity, LoaderCircle, MonitorSmartphone, RefreshCw, WifiOff } from "lucide-react";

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
};

function formatTime(value: string) {
  return new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export default function ConnectedDevicesView() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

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
    const timer = window.setInterval(() => setRefreshKey((value) => value + 1), 20_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [refreshKey]);

  return (
    <div className="workspace-page">
      <header className="page-heading">
        <div><span className="eyebrow"><Activity size={15} /> DEVICE PRESENCE</span><h1>Connected devices</h1>
          <p className="page-intro">Authenticated browser and mobile sessions seen in the last five minutes. Presence expires automatically after disconnect.</p></div>
        <button className="button button-secondary" type="button" onClick={() => { setLoading(true); setRefreshKey((value) => value + 1); }}>
          <RefreshCw size={15} /> Refresh
        </button>
      </header>
      {error && <div className="form-error" role="alert">{error}</div>}
      <section className="panel full-table-panel">
        <div className="panel-heading"><div><h2>Recent sessions</h2><p>{devices.length} device session{devices.length === 1 ? "" : "s"} · Credentials and session tokens are never displayed.</p></div></div>
        <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th>USER</th><th>DEVICE</th><th>STATION SCOPE</th><th>CONNECTED</th><th>LAST SEEN</th><th>STATUS</th></tr></thead>
            <tbody>
              {devices.map((device) => {
                const connected = !device.disconnected_at
                  && Date.now() - new Date(device.last_seen_at).getTime() < 120_000;
                return <tr key={device.id}>
                  <td><strong>{device.full_name}</strong><small>{device.email}</small>{device.tenant_name && <small>{device.tenant_name}</small>}</td>
                  <td><span className="device-type"><MonitorSmartphone size={15} />{device.device_name || device.client_kind}</span><small>{device.client_kind}{device.app_version ? ` · ${device.app_version}` : ""}</small></td>
                  <td>{device.station_name || (device.station_id ? "Assigned station unavailable" : "Headquarters / network-wide")}</td>
                  <td>{formatTime(device.connected_at)}</td>
                  <td>{formatTime(device.last_seen_at)}</td>
                  <td><span className={`status-badge ${connected ? "active" : "inactive"}`}><i className="status-dot" />{connected ? "Connected" : "Recently disconnected"}</span></td>
                </tr>;
              })}
              {loading && devices.length === 0 && <tr><td className="empty-row" colSpan={6}><LoaderCircle size={18} className="platform-spin" /> Loading presence…</td></tr>}
              {!loading && devices.length === 0 && <tr><td className="empty-row" colSpan={6}><WifiOff size={20} /><strong>No recent device sessions</strong><span>Open the workspace on a signed-in device to start reporting presence.</span></td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
