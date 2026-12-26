"use client";

import {
  Activity,
  ArrowRight,
  ArrowUpDown,
  Bell,
  Box,
  Building2,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  CircleDollarSign,
  Clock3,
  Download,
  Eye,
  FileText,
  LogOut,
  LoaderCircle,
  MapPin,
  Menu,
  MoreHorizontal,
  Package,
  Plus,
  Printer,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Moon,
  PanelLeft,
  Truck,
  Users,
  Warehouse,
  X,
  Zap,
} from "lucide-react";
import {
  ChangeEvent,
  CSSProperties,
  FormEvent,
  MouseEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { useRouter } from "../lib/navigation";
import { getCountries, parsePhoneNumberFromString } from "libphonenumber-js";
import { AuthActionForm } from "./auth-forms";
import type { AuthenticatedUser } from "../lib/auth";
import ModuleWorkspace, { descriptionFor } from "./module-workspace";
import ConnectedDevicesView, { formatDeviceName } from "./connected-devices-view";
import ModalShell from "./modal-shell";
import OperationalWorkspace from "./operational-workspace";
import {
  defaultRolePermissions,
  defaultRoleWritePermissions,
  moduleByKey,
  moduleByTitle,
  moduleGroups,
  modules,
  slugForModule,
} from "../data/module-catalog";
import {
  hasTenantModulePermission,
  isStationLevelUser,
} from "../lib/tenant-permissions";
import { ModuleRecord, type InventoryStockLevel } from "../data/module-records";
import { parseCsv } from "../data/csv";
import ShipmentCreateModal, { SearchableSelect } from "./shipment-create-modal";
import ShipmentLabelModal, {
  type ShipmentLabelDetails,
} from "./shipment-label-modal";
import DataTable, { TableEmptyState, type DataTableTab } from "./data-table";
import { TenantSupportTickets } from "./tenant-support-tickets";
import StatCard from "./stat-card";
import {
  CashflowEntry,
  currencyCode,
  expenseCategories,
  formatKenyanDate,
  formatKenyanCurrency,
  incomeCategories,
  KenyaStation,
} from "../data/kenya";
import {
  DeliveryAssignment,
  DispatchVehicle,
  DispatchManifest,
  Shipment,
  StationBulkAction,
  StationBulkItem,
  ShipmentStatus,
  shipmentStatusTransitions,
  shipmentStatuses,
} from "../data/operations";

type Station = KenyaStation;
const statusOptions: ShipmentStatus[] = [...shipmentStatuses];

type Notice = {
  id: string;
  title: string;
  detail: string;
  time: string;
  unread: boolean;
  kind: "arrival" | "delay" | "delivery" | "general";
  waybill?: string;
};

function formatPhoneForShipmentLabel(phone: string, countryCode: string) {
  const country = getCountries().find((code) => code === countryCode) ?? "KE";
  return (
    parsePhoneNumberFromString(phone, country)?.formatInternational() ??
    phone.trim()
  );
}

type SidebarPreferenceCache = {
  sidebarWidth: number;
  sidebarCollapsed: boolean;
};

let sidebarPreferenceCache: SidebarPreferenceCache | null = null;
const sidebarCollapseThreshold = 180;

type AppearancePreferences = {
  theme: "light" | "dark";
  darkSidebar: boolean;
};

function readAppearancePreferences(): AppearancePreferences {
  try {
    const saved = window.localStorage.getItem("neno-ui-preferences");
    if (!saved) return { theme: "light", darkSidebar: false };
    const preferences = JSON.parse(saved) as {
      theme?: unknown;
      darkSidebar?: unknown;
    };
    return {
      theme: preferences.theme === "dark" ? "dark" : "light",
      darkSidebar: preferences.darkSidebar === true,
    };
  } catch (error) {
    console.error("Could not load Neno Courier appearance preferences.", error);
    return { theme: "light", darkSidebar: false };
  }
}

const legacyRouteKeys: Record<string, string> = {
  Overview: "command-centre",
  Shipments: "shipments-and-consignments",
  "Pickup stations": "all-stations",
  "Track shipment": "public-shipment-tracking",
  Analytics: "business-intelligence",
  Notifications: "notifications",
  Settings: "settings",
  "Support tickets": "support-tickets",
};

function routeForPage(page: string) {
  const moduleEntry = moduleByTitle.get(page);
  return `/${moduleEntry?.key ?? legacyRouteKeys[page] ?? slugForModule(page)}`;
}

function formatCurrency(value: number) {
  return formatKenyanCurrency(value);
}

function downloadJson(filename: string, value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type WorkspaceData = {
  shipments: Shipment[];
  stations: Station[];
  destinationStations: Pick<Station, "name" | "status">[];
  notices: Notice[];
  moduleRecords: ModuleRecord[];
  inventoryStockLevels: InventoryStockLevel[];
  cashflowEntries: CashflowEntry[];
  manifests: DispatchManifest[];
  deliveries: DeliveryAssignment[];
  currentStation: { id: string; name: string } | null;
  stationAssignmentError: string | null;
  vehicles: DispatchVehicle[];
};

type WorkspaceCacheEntry = {
  data: WorkspaceData;
  cachedAt: number;
};

const workspaceDataCache = new Map<string, WorkspaceCacheEntry>();
const workspaceCacheMaxAge = 5 * 60 * 1000;

function readWorkspaceCache(key: string) {
  const cached = workspaceDataCache.get(key);
  if (!cached) return null;
  if (Date.now() - cached.cachedAt > workspaceCacheMaxAge) {
    workspaceDataCache.delete(key);
    return null;
  }
  return cached.data;
}

type TenantTeamData = {
  members: Array<{
    id: string;
    full_name: string;
    email: string;
    role: string;
    status: string;
    created_at: string;
    station_id: string | null;
    station_name: string | null;
    station_scope: "headquarters" | "station" | null;
    permission_map: Record<string, string[]> | null;
  }>;
  invitations: Array<{
    id: string;
    email: string;
    full_name: string;
    tenant_role: string;
    expires_at: string;
    created_at: string;
    station_id: string | null;
    station_scope: "headquarters" | "station" | null;
    permission_map: Record<string, string[]> | null;
    station_name?: string | null;
  }>;
};

const tenantTeamRoles = [
  ["admin", "Organization Admin"],
  ["manager", "Manager"],
  ["operations", "Operations"],
  ["finance", "Finance"],
  ["station_agent", "Station agent"],
  ["rider", "Rider"],
  ["viewer", "Read only"],
] as const;

function tenantRoleLabel(role: string, stationScope?: string | null, stationId?: string | null) {
  if (role === "tenant_owner") return "Organization Admin";
  if (role === "admin") {
    return stationScope === "station" || stationId ? "Station Admin" : "Organization Admin";
  }
  if (role === "station_agent") return "Station Agent";
  if (role === "viewer") return "Viewer";
  return role.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

async function tenantApi<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    cache: "no-store",
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const payload = (await response.json()) as T | { error?: string };
  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && "error" in payload
        ? payload.error
        : "The request could not be completed.";
    throw new Error(
      typeof message === "string"
        ? message
        : "The request could not be completed.",
    );
  }
  return payload as T;
}

function WorkspacePageSkeleton({
  title,
  error,
  onRetry,
}: {
  title: string;
  error: string;
  onRetry: () => void;
}) {
  if (error) {
    return (
      <section className="workspace-load-error" role="alert">
        <ShieldCheck size={22} />
        <div>
          <h1>Workspace data could not be loaded</h1>
          <p>{error}</p>
        </div>
        <button className="button button-outline" onClick={onRetry}>
          Try again
        </button>
      </section>
    );
  }

  return (
    <section
      className="workspace-skeleton"
      aria-label={`Loading ${title}`}
      aria-busy="true"
    >
      <div className="workspace-skeleton-heading">
        <div className="workspace-skeleton-copy">
          <span className="workspace-skeleton-bar skeleton-eyebrow" />
          <span className="workspace-skeleton-bar skeleton-title" />
          <span className="workspace-skeleton-bar skeleton-description" />
        </div>
        <span className="workspace-skeleton-bar skeleton-action" />
      </div>
      <div className="workspace-skeleton-metrics">
        {[0, 1, 2, 3].map((item) => (
          <div className="workspace-skeleton-card" key={item}>
            <span className="workspace-skeleton-bar skeleton-icon" />
            <span className="workspace-skeleton-bar skeleton-metric-label" />
            <span className="workspace-skeleton-bar skeleton-metric-value" />
            <span className="workspace-skeleton-bar skeleton-caption" />
          </div>
        ))}
      </div>
      <div className="workspace-skeleton-table">
        <div className="workspace-skeleton-tabs">
          <span />
          <span />
          <span />
        </div>
        <div className="workspace-skeleton-toolbar">
          <span />
          <span />
        </div>
        <div className="workspace-skeleton-grid">
          <div className="workspace-skeleton-row workspace-skeleton-table-head">
            {[0, 1, 2, 3, 4].map((item) => (
              <span className="workspace-skeleton-bar" key={item} />
            ))}
          </div>
          {[0, 1, 2, 3, 4].map((row) => (
            <div className="workspace-skeleton-row" key={row}>
              {[0, 1, 2, 3, 4].map((cell) => (
                <span className="workspace-skeleton-bar" key={cell} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function IconBadge({
  children,
  tone = "blue",
}: {
  children: React.ReactNode;
  tone?: "blue" | "green" | "orange" | "red" | "purple";
}) {
  return <span className={`icon-badge ${tone}`}>{children}</span>;
}

function StatusBadge({ status }: { status: string }) {
  const className = status.toLowerCase().replaceAll(" ", "-");
  return (
    <span className={`status-badge ${className}`}>
      <span className="status-dot" />
      {status}
    </span>
  );
}

function initialFor(name: string) {
  return name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function isAwaitingCollection(status: ShipmentStatus) {
  return status === "At pickup station" || status === "Awaiting collection";
}

function defaultShipmentEventLocation(
  shipment: Shipment,
  nextStatus: ShipmentStatus,
) {
  const origin = shipment.originStation || shipment.from;
  const destination = shipment.destinationStation || shipment.to;
  if (
    [
      "Received",
      "Processing",
      "Sorted",
      "Ready for dispatch",
      "Dispatched",
    ].includes(nextStatus)
  ) {
    return origin;
  }
  if (
    [
      "Arrived at destination station",
      "Awaiting collection",
      "At pickup station",
    ].includes(nextStatus)
  ) {
    return destination;
  }
  if (
    ["Out for delivery", "Delivery attempted", "Delivered"].includes(nextStatus)
  ) {
    return shipment.deliveryMethod === "Home delivery" &&
      shipment.deliveryAddress
      ? shipment.deliveryAddress
      : destination;
  }
  return shipment.events[0]?.location || shipment.station;
}

function OrganizationWorkspaceLogo({
  tenantName,
  tenantSlug,
}: {
  tenantName: string;
  tenantSlug: string;
}) {
  const logoSrc = tenantSlug === "neno-courier" ? "/neno-app-icon.svg" : null;

  return (
    <span className="workspace-icon" aria-hidden="true">
      {logoSrc ? (
        <img src={logoSrc} alt="" width={36} height={36} />
      ) : (
        tenantName.charAt(0).toUpperCase()
      )}
    </span>
  );
}

export default function NenoApp({
  user,
  initialPage = "Command Centre",
  initialModuleKey,
  initialGroupKey,
}: {
  user: AuthenticatedUser;
  initialPage?: string;
  initialModuleKey?: string;
  initialGroupKey?: string;
}) {
  const router = useRouter();
  useEffect(() => {
    let active = true;
    let socket: WebSocket | null = null;
    let retryTimer = 0;
    let retryDelay = 1000;
    const connect = () => {
      if (!active) return;
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      socket = new WebSocket(`${protocol}//${window.location.host}/api/tenant/presence/socket`);
      socket.addEventListener("open", () => {
        retryDelay = 1000;
        socket?.send(JSON.stringify({
          type: "metadata",
          clientKind: "web",
          deviceName: formatDeviceName(navigator.userAgent, "web"),
          appVersion: "web",
        }));
      });
      socket.addEventListener("message", (messageEvent) => {
        if (typeof messageEvent.data !== "string" || messageEvent.data.length > 4096) return;
        try {
          const event: unknown = JSON.parse(messageEvent.data);
          if (!event || typeof event !== "object" || Array.isArray(event)) return;
          const type = (event as { type?: unknown }).type;
          if (type === "notification.created" || type === "payment.updated") {
            window.dispatchEvent(new CustomEvent("tenant-realtime", { detail: event }));
          }
        } catch {
          // Ignore malformed server messages and keep the authenticated connection alive.
        }
      });
      socket.addEventListener("close", () => {
        if (!active) return;
        retryTimer = window.setTimeout(connect, retryDelay);
        retryDelay = Math.min(retryDelay * 2, 30_000);
      });
    };
    connect();
    const heartbeat = window.setInterval(() => {
      if (socket?.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: "heartbeat" }));
      }
    }, 30_000);
    return () => {
      active = false;
      window.clearTimeout(retryTimer);
      window.clearInterval(heartbeat);
      socket?.close();
    };
  }, [user.id, user.tenantId]);
  const workspaceCacheKey = `${user.tenantPublicId}:${user.id}:${user.systemRole}:${user.tenantRole}:${user.stationScope ?? "legacy"}:${user.stationId ?? "hq"}`;
  const canCacheWorkspace =
    user.tenantRole !== "station_agent" && user.tenantRole !== "driver"
    && user.stationScope !== "station" && !user.stationId;
  const [initialWorkspaceData] = useState(() =>
    canCacheWorkspace ? readWorkspaceCache(workspaceCacheKey) : null,
  );
  const [appearance, setAppearance] = useState<AppearancePreferences>(
    readAppearancePreferences,
  );
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = appearance.theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute(
        "content",
        appearance.theme === "dark" ? "#09090b" : "#f5f5f2",
      );
  }, [appearance.theme]);
  const [activePage, setActivePage] = useState(initialPage);
  const [activeModuleKey, setActiveModuleKey] = useState(
    initialModuleKey ?? moduleByTitle.get(initialPage)?.key ?? "",
  );
  const [shipments, setShipments] = useState<Shipment[]>(
    () => initialWorkspaceData?.shipments ?? [],
  );
  const [stations, setStations] = useState<Station[]>(
    () => initialWorkspaceData?.stations ?? [],
  );
  const [destinationStations, setDestinationStations] = useState<
    WorkspaceData["destinationStations"]
  >(() => initialWorkspaceData?.destinationStations ?? []);
  const [currentStation, setCurrentStation] = useState<
    WorkspaceData["currentStation"]
  >(() => initialWorkspaceData?.currentStation ?? null);
  const [stationAssignmentError, setStationAssignmentError] = useState<
    string | null
  >(() => initialWorkspaceData?.stationAssignmentError ?? null);
  const [vehicles, setVehicles] = useState<DispatchVehicle[]>(
    () => initialWorkspaceData?.vehicles ?? [],
  );
  const [workspaceLoaded, setWorkspaceLoaded] = useState(
    Boolean(initialWorkspaceData),
  );
  const [workspaceLoadError, setWorkspaceLoadError] = useState("");
  const [notices, setNotices] = useState<Notice[]>(
    () => initialWorkspaceData?.notices ?? [],
  );
  const [moduleRecords, setModuleRecords] = useState<ModuleRecord[]>(
    () => initialWorkspaceData?.moduleRecords ?? [],
  );
  const [inventoryStockLevels, setInventoryStockLevels] = useState<
    InventoryStockLevel[]
  >(() => initialWorkspaceData?.inventoryStockLevels ?? []);
  const [cashflowEntries, setCashflowEntries] = useState<CashflowEntry[]>(
    () => initialWorkspaceData?.cashflowEntries ?? [],
  );
  const [manifests, setManifests] = useState<DispatchManifest[]>(
    () => initialWorkspaceData?.manifests ?? [],
  );
  const [deliveries, setDeliveries] = useState<DeliveryAssignment[]>(
    () => initialWorkspaceData?.deliveries ?? [],
  );
  const activeRole =
    user.systemRole === "super_admin"
      ? "Super Administrator"
      : ({
          tenant_owner: "Organization Admin",
          admin: tenantRoleLabel(user.tenantRole, user.stationScope, user.stationId),
          manager: "Operations Manager",
          operations: "Operations Officer",
          finance: "Finance Officer",
          station_agent: "Station Manager",
          rider: "Rider",
          driver: "Driver",
          viewer: "Auditor",
        }[user.tenantRole] ?? "Operations Officer");
  const isSuperAdmin = user.systemRole === "super_admin";
  const canManageTenantAccess = isSuperAdmin
    || user.tenantRole === "tenant_owner"
    || (user.tenantRole === "admin" && user.stationScope !== "station" && !user.stationId);
  const workspaceScopeLabel = isStationLevelUser(user)
    ? currentStation
      ? `Station · ${currentStation.name}`
      : "Station access"
    : "Headquarters";
  const [expandedGroup, setExpandedGroup] = useState(
    () =>
      initialGroupKey ??
      moduleByKey.get(initialModuleKey ?? "")?.groupKey ??
      moduleByTitle.get(initialPage)?.groupKey ??
      "workspace",
  );
  const [sidebarWidth, setSidebarWidth] = useState(
    () => sidebarPreferenceCache?.sidebarWidth ?? 280,
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => sidebarPreferenceCache?.sidebarCollapsed ?? false,
  );
  const [sidebarResizing, setSidebarResizing] = useState(false);
  const [sidebarPreferencesReady, setSidebarPreferencesReady] = useState(false);
  const [defaultRegion, setDefaultRegion] = useState("Kenya");
  const [displayCurrency, setDisplayCurrency] = useState(
    "KES · Kenyan Shilling",
  );
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<
    "General" | "Team & access" | "Notifications" | "Security"
  >("General");
  const [teamData, setTeamData] = useState<TenantTeamData>({
    members: [],
    invitations: [],
  });
  const [teamLoading, setTeamLoading] = useState(false);
  const [teamSaving, setTeamSaving] = useState(false);
  const [emailDispatching, setEmailDispatching] = useState(false);
  const [emailDispatchMessage, setEmailDispatchMessage] = useState("");
  const [teamError, setTeamError] = useState("");
  const [teamNotice, setTeamNotice] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] =
    useState<(typeof tenantTeamRoles)[number][0]>("operations");
  const [search, setSearch] = useState("");
  const [globalSearchQuery, setGlobalSearchQuery] = useState("");
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState("All status");
  const [shipmentCategoryFilter, setShipmentCategoryFilter] = useState("all");
  const [shipmentSortKey, setShipmentSortKey] = useState<
    "id" | "recipient" | "route" | "service" | "status" | "date" | "amount"
  >("date");
  const [shipmentSortDirection, setShipmentSortDirection] = useState<
    "asc" | "desc"
  >("desc");
  const [shipmentPage, setShipmentPage] = useState(1);
  const [shipmentPageSize, setShipmentPageSize] = useState(10);
  const [cashflowSearch, setCashflowSearch] = useState("");
  const [cashflowTypeFilter, setCashflowTypeFilter] = useState<
    "All types" | CashflowEntry["type"]
  >("All types");
  const [cashflowSortKey, setCashflowSortKey] = useState<
    "date" | "category" | "station" | "amount"
  >("date");
  const [cashflowSortDirection, setCashflowSortDirection] = useState<
    "asc" | "desc"
  >("desc");
  const [cashflowPage, setCashflowPage] = useState(1);
  const [cashflowPageSize, setCashflowPageSize] = useState(10);
  const [stationSearch, setStationSearch] = useState("");
  const [stationStatusFilter, setStationStatusFilter] = useState("all");
  const [selectedStationName, setSelectedStationName] = useState("");
  const [modal, setModal] = useState<
    "shipment" | "station" | "cashflow" | null
  >(null);
  const [isShipmentSubmitting, setIsShipmentSubmitting] = useState(false);
  const [shipmentLabel, setShipmentLabel] =
    useState<ShipmentLabelDetails | null>(null);
  const [cashflowType, setCashflowType] =
    useState<CashflowEntry["type"]>("Expense");
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(
    null,
  );
  const [openShipmentActions, setOpenShipmentActions] = useState<{
    waybill: string;
    top: number;
    left: number;
  } | null>(null);
  const [trackingNumber, setTrackingNumber] = useState("");
  const [trackingResult, setTrackingResult] = useState<Shipment | null>(null);
  const [trackingError, setTrackingError] = useState("");
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [toast, setToast] = useState("");
  const workspaceMenuRef = useRef<HTMLDivElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const noticeMenuRef = useRef<HTMLDivElement>(null);
  const globalSearchRef = useRef<HTMLDivElement>(null);
  const globalSearchInputRef = useRef<HTMLInputElement>(null);
  const shipmentActionsRef = useRef<HTMLDivElement>(null);
  const shipmentSubmissionInFlight = useRef(false);

  const hydrateWorkspace = useCallback((data: WorkspaceData) => {
    setShipments(data.shipments);
    setStations(data.stations);
    setDestinationStations(data.destinationStations);
    setCurrentStation(data.currentStation);
    setStationAssignmentError(data.stationAssignmentError);
    setVehicles(data.vehicles);
    setNotices(data.notices);
    setModuleRecords(data.moduleRecords);
    setInventoryStockLevels(data.inventoryStockLevels ?? []);
    setCashflowEntries(data.cashflowEntries);
    setManifests(data.manifests);
    setDeliveries(data.deliveries);
    setWorkspaceLoaded(true);
    setWorkspaceLoadError("");
  }, []);

  const refreshWorkspace = useCallback(async () => {
    const data = await tenantApi<WorkspaceData>("/api/tenant/workspace");
    hydrateWorkspace(data);
    if (canCacheWorkspace) {
      workspaceDataCache.set(workspaceCacheKey, { data, cachedAt: Date.now() });
    }
    return data;
  }, [canCacheWorkspace, hydrateWorkspace, workspaceCacheKey]);

  useEffect(() => {
    function handleRealtime(event: Event) {
      const payload = (event as CustomEvent<unknown>).detail;
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) return;
      const message = payload as Record<string, unknown>;
      if (message.type === "notification.created"
        && typeof message.title === "string" && typeof message.detail === "string") {
        void refreshWorkspace().catch(() => undefined);
        setToast(`New notification: ${message.title}`);
      } else if (message.type === "payment.updated"
        && typeof message.reference === "string"
        && typeof message.status === "string"
        && typeof message.amountKes === "number") {
        void refreshWorkspace().catch(() => undefined);
        setToast(`Payment ${message.reference}: KES ${message.amountKes.toLocaleString("en-KE")} · ${message.status}`);
      }
    }
    window.addEventListener("tenant-realtime", handleRealtime);
    return () => window.removeEventListener("tenant-realtime", handleRealtime);
  }, [refreshWorkspace]);

  useEffect(() => {
    if (!openShipmentActions) return;
    function dismissShipmentActions() {
      setOpenShipmentActions(null);
    }
    window.addEventListener("resize", dismissShipmentActions);
    window.addEventListener("scroll", dismissShipmentActions, true);
    return () => {
      window.removeEventListener("resize", dismissShipmentActions);
      window.removeEventListener("scroll", dismissShipmentActions, true);
    };
  }, [openShipmentActions]);

  const refreshTeam = useCallback(async () => {
    setTeamLoading(true);
    setTeamError("");
    try {
      setTeamData(await tenantApi<TenantTeamData>("/api/tenant/team"));
    } catch (error) {
      setTeamError(
        error instanceof Error
          ? error.message
          : "Workspace team could not be loaded.",
      );
    } finally {
      setTeamLoading(false);
    }
  }, []);

  useEffect(() => {
    if (settingsSection !== "Team & access") return;
    const timer = window.setTimeout(() => {
      void refreshTeam();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [settingsSection, refreshTeam]);

  async function inviteTeamMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTeamSaving(true);
    setTeamError("");
    setTeamNotice("");
    try {
      const result = await tenantApi<{ message: string }>("/api/tenant/team", {
        method: "POST",
        body: JSON.stringify({
          fullName: inviteName,
          email: inviteEmail,
          tenantRole: inviteRole,
        }),
      });
      setTeamNotice(result.message);
      setInviteName("");
      setInviteEmail("");
      await refreshTeam();
    } catch (error) {
      setTeamError(
        error instanceof Error
          ? error.message
          : "Invitation could not be sent.",
      );
    } finally {
      setTeamSaving(false);
    }
  }

  async function revokeTeamInvitation(invitationId: string) {
    setTeamSaving(true);
    setTeamError("");
    setTeamNotice("");
    try {
      await tenantApi("/api/tenant/team", {
        method: "DELETE",
        body: JSON.stringify({ invitationId }),
      });
      setTeamNotice("Invitation revoked.");
      await refreshTeam();
    } catch (error) {
      setTeamError(
        error instanceof Error
          ? error.message
          : "Invitation could not be revoked.",
      );
    } finally {
      setTeamSaving(false);
    }
  }

  async function assignStationMember(userId: string, stationId: string | null) {
    setTeamSaving(true);
    setTeamError("");
    setTeamNotice("");
    try {
      const result = await tenantApi<{ stationName: string | null }>(
        "/api/tenant/team",
        {
          method: "PATCH",
          body: JSON.stringify({ userId, stationId }),
        },
      );
      setTeamNotice(
        result.stationName
          ? `Station access assigned to ${result.stationName}.`
          : "Station assignment removed.",
      );
      await refreshTeam();
    } catch (error) {
      setTeamError(
        error instanceof Error
          ? error.message
          : "Station assignment could not be saved.",
      );
    } finally {
      setTeamSaving(false);
    }
  }

  async function dispatchQueuedEmail() {
    setEmailDispatching(true);
    setEmailDispatchMessage("");
    try {
      const result = await tenantApi<{ sent: number }>(
        "/api/tenant/notifications/dispatch",
        { method: "POST" },
      );
      setEmailDispatchMessage(
        result.sent
          ? `Delivered ${result.sent} queued email ${result.sent === 1 ? "notification" : "notifications"}.`
          : "No email notifications were ready to send.",
      );
    } catch (error) {
      setEmailDispatchMessage(
        error instanceof Error
          ? error.message
          : "Queued email could not be dispatched.",
      );
    } finally {
      setEmailDispatching(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem("neno-ui-preferences");
        let nextSidebarWidth = sidebarPreferenceCache?.sidebarWidth ?? 280;
        let nextSidebarCollapsed =
          sidebarPreferenceCache?.sidebarCollapsed ?? false;
        if (saved) {
          const preferences = JSON.parse(saved) as {
            sidebarWidth?: number;
            sidebarCollapsed?: boolean;
            defaultRegion?: string;
            displayCurrency?: string;
          };
          if (!sidebarPreferenceCache) {
            if (
              typeof preferences.sidebarWidth === "number" &&
              preferences.sidebarWidth >= sidebarCollapseThreshold &&
              preferences.sidebarWidth <= 380
            ) {
              nextSidebarWidth = preferences.sidebarWidth;
            }
            if (typeof preferences.sidebarCollapsed === "boolean")
              nextSidebarCollapsed = preferences.sidebarCollapsed;
          }
          if (preferences.defaultRegion === "Kenya") setDefaultRegion("Kenya");
          if (preferences.displayCurrency === "KES · Kenyan Shilling")
            setDisplayCurrency("KES · Kenyan Shilling");
        }
        sidebarPreferenceCache = {
          sidebarWidth: nextSidebarWidth,
          sidebarCollapsed: nextSidebarCollapsed,
        };
        setSidebarWidth(nextSidebarWidth);
        setSidebarCollapsed(nextSidebarCollapsed);
      } catch (error) {
        console.error(
          "Could not load Neno Courier display preferences.",
          error,
        );
      } finally {
        setSidebarPreferencesReady(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!sidebarPreferencesReady) return;
    sidebarPreferenceCache = { sidebarWidth, sidebarCollapsed };
    try {
      window.localStorage.setItem(
        "neno-ui-preferences",
        JSON.stringify({
          sidebarWidth,
          sidebarCollapsed,
          defaultRegion,
          displayCurrency,
          theme: appearance.theme,
          darkSidebar: appearance.darkSidebar,
        }),
      );
    } catch (error) {
      console.error("Could not save Neno Courier display preferences.", error);
    }
  }, [
    sidebarWidth,
    sidebarCollapsed,
    defaultRegion,
    displayCurrency,
    appearance,
    sidebarPreferencesReady,
  ]);

  useEffect(() => {
    if (!sidebarResizing) return;
    function resizeSidebar(event: PointerEvent) {
      if (event.clientX < sidebarCollapseThreshold) {
        setSidebarCollapsed(true);
        return;
      }
      setSidebarCollapsed(false);
      setSidebarWidth(
        Math.min(380, Math.max(sidebarCollapseThreshold, event.clientX)),
      );
    }
    function stopResize() {
      setSidebarResizing(false);
    }
    document.addEventListener("pointermove", resizeSidebar);
    document.addEventListener("pointerup", stopResize);
    document.addEventListener("pointercancel", stopResize);
    return () => {
      document.removeEventListener("pointermove", resizeSidebar);
      document.removeEventListener("pointerup", stopResize);
      document.removeEventListener("pointercancel", stopResize);
    };
  }, [sidebarResizing]);

  useEffect(() => {
    function dismissHeaderMenus(event: PointerEvent) {
      if (!(event.target instanceof Node)) return;
      if (!workspaceMenuRef.current?.contains(event.target))
        setWorkspaceMenuOpen(false);
      if (!accountMenuRef.current?.contains(event.target))
        setAccountMenuOpen(false);
      if (!noticeMenuRef.current?.contains(event.target)) setNoticeOpen(false);
      if (!globalSearchRef.current?.contains(event.target))
        setGlobalSearchOpen(false);
      if (!shipmentActionsRef.current?.contains(event.target))
        setOpenShipmentActions(null);
    }
    function handleHeaderKeyboard(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setWorkspaceMenuOpen(false);
        setAccountMenuOpen(false);
        setNoticeOpen(false);
        setGlobalSearchOpen(false);
        setOpenShipmentActions(null);
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setGlobalSearchOpen(true);
        window.requestAnimationFrame(() =>
          globalSearchInputRef.current?.focus(),
        );
      }
    }
    document.addEventListener("pointerdown", dismissHeaderMenus);
    document.addEventListener("keydown", handleHeaderKeyboard);
    return () => {
      document.removeEventListener("pointerdown", dismissHeaderMenus);
      document.removeEventListener("keydown", handleHeaderKeyboard);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      refreshWorkspace().catch((error: unknown) => {
        console.error("Could not load the Neno Courier workspace.", error);
        if (active) {
          const message =
            error instanceof Error
              ? error.message
              : "Could not load workspace data.";
          if (!initialWorkspaceData) setWorkspaceLoadError(message);
          setToast(message);
        }
      });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [initialWorkspaceData, refreshWorkspace]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const unreadCount = notices.filter((notice) => notice.unread).length;
  const filteredShipments = useMemo(
    () =>
      shipments.filter((shipment) => {
        const matchesSearch =
          `${shipment.id} ${shipment.sender} ${shipment.recipient} ${shipment.from} ${shipment.to} ${shipment.station}`
            .toLowerCase()
            .includes(search.toLowerCase());
        const matchesStatus =
          statusFilter === "All status" ||
          (statusFilter === "At pickup station" &&
            isAwaitingCollection(shipment.status)) ||
          shipment.status === statusFilter;
        const matchesCategory =
          shipmentCategoryFilter === "all" ||
          (shipmentCategoryFilter === "transit" &&
            shipment.status === "In transit") ||
          (shipmentCategoryFilter === "pickup" &&
            isAwaitingCollection(shipment.status)) ||
          (shipmentCategoryFilter === "delivered" &&
            shipment.status === "Delivered") ||
          (shipmentCategoryFilter === "exceptions" &&
            [
              "Delayed",
              "Delivery attempted",
              "On hold",
              "Lost",
              "Damaged",
            ].includes(shipment.status));
        return matchesSearch && matchesStatus && matchesCategory;
      }),
    [shipments, search, statusFilter, shipmentCategoryFilter],
  );
  const sortedShipments = useMemo(
    () =>
      [...filteredShipments].sort((a, b) => {
        const valueFor = (shipment: Shipment) => {
          if (shipmentSortKey === "route")
            return `${shipment.from} ${shipment.to}`;
          if (shipmentSortKey === "amount") return shipment.amount;
          return shipment[shipmentSortKey];
        };
        const aValue = valueFor(a);
        const bValue = valueFor(b);
        const comparison =
          typeof aValue === "number" && typeof bValue === "number"
            ? aValue - bValue
            : String(aValue).localeCompare(String(bValue), undefined, {
                numeric: true,
                sensitivity: "base",
              });
        return comparison * (shipmentSortDirection === "asc" ? 1 : -1);
      }),
    [filteredShipments, shipmentSortKey, shipmentSortDirection],
  );
  const shipmentPageCount = Math.max(
    1,
    Math.ceil(sortedShipments.length / shipmentPageSize),
  );
  const visibleShipmentPage = Math.min(shipmentPage, shipmentPageCount);
  const shipmentPageRows = sortedShipments.slice(
    (visibleShipmentPage - 1) * shipmentPageSize,
    visibleShipmentPage * shipmentPageSize,
  );
  const filteredCashflowEntries = useMemo(
    () =>
      cashflowEntries
        .filter((entry) => {
          const text =
            `${entry.date} ${entry.type} ${entry.category} ${entry.station} ${entry.reference} ${entry.description}`.toLowerCase();
          return (
            (cashflowTypeFilter === "All types" ||
              entry.type === cashflowTypeFilter) &&
            text.includes(cashflowSearch.trim().toLowerCase())
          );
        })
        .sort((a, b) => {
          const comparison =
            cashflowSortKey === "amount"
              ? a.amount - b.amount
              : a[cashflowSortKey].localeCompare(
                  b[cashflowSortKey],
                  undefined,
                  { numeric: true, sensitivity: "base" },
                );
          return comparison * (cashflowSortDirection === "asc" ? 1 : -1);
        }),
    [
      cashflowEntries,
      cashflowSearch,
      cashflowTypeFilter,
      cashflowSortKey,
      cashflowSortDirection,
    ],
  );
  const cashflowPageCount = Math.max(
    1,
    Math.ceil(filteredCashflowEntries.length / cashflowPageSize),
  );
  const visibleCashflowPage = Math.min(cashflowPage, cashflowPageCount);
  const cashflowPageRows = filteredCashflowEntries.slice(
    (visibleCashflowPage - 1) * cashflowPageSize,
    visibleCashflowPage * cashflowPageSize,
  );
  const globalSearchMatches = useMemo(() => {
    const query = globalSearchQuery.trim().toLowerCase();
    if (!workspaceLoaded || !query) return [];
    return shipments.filter((shipment) =>
      `${shipment.id} ${shipment.sender} ${shipment.recipient} ${shipment.from} ${shipment.to} ${shipment.station} ${shipment.status} ${shipment.service}`
        .toLowerCase()
        .includes(query),
    );
  }, [shipments, globalSearchQuery, workspaceLoaded]);
  const globalSearchResults = globalSearchMatches.slice(0, 5);
  const shipmentMetrics = useMemo(() => {
    const routeCounts = new Map<string, number>();
    for (const shipment of shipments) {
      const route = `${shipment.from} → ${shipment.to}`;
      routeCounts.set(route, (routeCounts.get(route) ?? 0) + 1);
    }
    const delivered = shipments.filter(
      (shipment) => shipment.status === "Delivered",
    ).length;
    const inTransit = shipments.filter(
      (shipment) => shipment.status === "In transit",
    ).length;
    const awaitingCollection = shipments.filter((shipment) =>
      isAwaitingCollection(shipment.status),
    ).length;
    const processing = shipments.filter(
      (shipment) => shipment.status === "Processing",
    ).length;
    return {
      total: shipments.length,
      delivered,
      inTransit,
      awaitingCollection,
      other:
        shipments.length -
        delivered -
        inTransit -
        awaitingCollection -
        processing,
      collectedToday: shipments.filter(
        (shipment) =>
          shipment.status === "Delivered" &&
          shipment.events[0]?.time.startsWith("Today"),
      ).length,
      routeCounts: Array.from(routeCounts.entries())
        .sort((left, right) => right[1] - left[1])
        .slice(0, 4),
      recentUpdates: shipments
        .flatMap((shipment) =>
          shipment.events[0] ? [{ shipment, event: shipment.events[0] }] : [],
        )
        .slice(0, 3),
    };
  }, [shipments]);
  const isStationAgent = user.tenantRole === "station_agent";
  const isStationScoped = isStationLevelUser(user);
  const stationMetrics = useMemo(
    () =>
      stations
        .filter(
          (station) => !isStationScoped || station.name === currentStation?.name,
        )
        .map((station) => {
          const stationShipments = shipments.filter(
            (shipment) => shipment.station === station.name,
          );
          const activeParcels = stationShipments.filter(
            (shipment) =>
              !["Delivered", "Cancelled", "Returned"].includes(shipment.status),
          ).length;
          const occupancy =
            station.capacity > 0
              ? Math.min(
                  100,
                  Math.round((activeParcels / station.capacity) * 100),
                )
              : 0;
          return {
            station,
            activeParcels,
            occupancy,
          };
        }),
    [currentStation?.name, isStationScoped, shipments, stations],
  );
  const filteredStationMetrics = useMemo(
    () =>
      stationMetrics.filter(({ station }) => {
        const query = stationSearch.trim().toLowerCase();
        const matchesSearch =
          `${station.name} ${station.location} ${station.code ?? ""} ${station.manager}`
            .toLowerCase()
            .includes(query);
        return (
          matchesSearch &&
          (stationStatusFilter === "all" ||
            station.status === stationStatusFilter)
        );
      }),
    [stationMetrics, stationSearch, stationStatusFilter],
  );
  const pickupCount = shipmentMetrics.awaitingCollection;
  const accessibleStationCapacity = stationMetrics.reduce(
    (sum, metric) => sum + metric.station.capacity,
    0,
  );
  const networkOccupancy =
    accessibleStationCapacity > 0
      ? Math.round(
          (stationMetrics.reduce(
            (sum, station) => sum + station.activeParcels,
            0,
          ) /
            accessibleStationCapacity) *
            1000,
        ) / 10
      : 0;
  const hasModulePermission = (title: string, action: "view" | "create" | "update" | "delete") => {
    const module = moduleByTitle.get(title);
    return module
      ? hasTenantModulePermission(user, module.key, action)
      : false;
  };
  const hasModuleAction = (title: string, actions: readonly ("create" | "update" | "delete")[]) =>
    actions.some((action) => hasModulePermission(title, action));
  const hasModuleWriteAccess = (title: string) =>
    hasModuleAction(title, ["create", "update", "delete"]);
  const renderPermissionDenied = (message: string) => (
    <section className="panel permission-denied">
      <ShieldCheck size={24} />
      <h1>Access not granted</h1>
      <p>{message}</p>
    </section>
  );
  const canWriteStations = hasModuleAction("All Stations", ["create", "update", "delete"]);
  const canCreateShipment =
    hasModuleAction("Shipments & Consignments", ["create"]) &&
    (!isStationScoped || (workspaceLoaded && currentStation !== null));

  const currentModule = activeModuleKey
    ? moduleByKey.get(activeModuleKey)
    : moduleByTitle.get(activePage);
  const workspaceBackedPage =
    Boolean(currentModule) ||
    [
      "Overview",
      "Shipments",
      "Pickup stations",
      "Track shipment",
      "Analytics",
      "Notifications",
    ].includes(activePage);

  function navigate(page: string, groupKey?: string) {
    const entry = modules.find(
      (module) =>
        module.title === page && (!groupKey || module.groupKey === groupKey),
    );
    router.push(
      `/${user.tenantPublicId}${entry ? `/${entry.key}` : routeForPage(page)}`,
    );
    setActivePage(page);
    setActiveModuleKey(entry?.key ?? moduleByTitle.get(page)?.key ?? "");
    if (page !== "Station Overview") setSelectedStationName("");
    if (entry) setExpandedGroup(entry.groupKey);
    setMobileNavOpen(false);
    setSelectedShipment(null);
    setOpenShipmentActions(null);
  }

  function openGlobalSearchResult(shipment: Shipment) {
    navigate("Shipments & Consignments");
    setSelectedShipment(shipment);
    setGlobalSearchQuery("");
    setGlobalSearchOpen(false);
  }

  function openNotice(notice: Notice) {
    setNoticeOpen(false);
    if (notice.waybill) {
      const shipment = shipments.find(
        (item) => item.id.toLowerCase() === notice.waybill?.toLowerCase(),
      );
      if (shipment) {
        openGlobalSearchResult(shipment);
        return;
      }
    }

    const destinationByKind: Record<Notice["kind"], string> = {
      arrival: "Incoming Shipments",
      delay: "Exceptions & Claims",
      delivery: "Deliveries",
      general: "Shipments & Consignments",
    };
    navigate(destinationByKind[notice.kind]);
  }

  function viewGlobalSearchResults() {
    const query = globalSearchQuery.trim();
    if (!query) return;
    setSearch(query);
    setShipmentPage(1);
    setStatusFilter("All status");
    setShipmentCategoryFilter("all");
    navigate("Shipments & Consignments");
    setGlobalSearchQuery("");
    setGlobalSearchOpen(false);
  }

  function toggleGroup(groupKey: string) {
    setExpandedGroup((current) => (current === groupKey ? "" : groupKey));
  }

  function showTracking(number = trackingNumber) {
    const found = shipments.find(
      (shipment) => shipment.id.toLowerCase() === number.trim().toLowerCase(),
    );
    setTrackingNumber(number);
    setTrackingResult(found ?? null);
    setTrackingError(
      found
        ? ""
        : "We couldn't find a shipment with that waybill. Check the number and try again.",
    );
    navigate("Track shipment");
    setActivePage("Public Shipment Tracking");
    setModal(null);
    setSelectedShipment(null);
  }

  function openShipmentLabel(shipment: Shipment) {
    const trackingUrl = new URL(
      `/${encodeURIComponent(user.tenantPublicId)}/track/${encodeURIComponent(shipment.id)}`,
      window.location.origin,
    ).toString();
    setShipmentLabel({
      waybill: shipment.id,
      trackingUrl,
      tenantName: user.tenantName,
      sender: shipment.sender,
      senderPhone: formatPhoneForShipmentLabel(
        shipment.senderPhone ?? "",
        "KE",
      ),
      recipient: shipment.recipient,
      recipientPhone: formatPhoneForShipmentLabel(
        shipment.recipientPhone ?? "",
        "KE",
      ),
      originStation: shipment.originStation || shipment.from,
      destinationStation: shipment.destinationStation || shipment.to,
      deliveryMethod: shipment.deliveryMethod ?? "Station pickup",
      deliveryAddress: shipment.deliveryAddress ?? "",
      category: shipment.category ?? "Parcel",
      description: shipment.description ?? "",
      quantity: shipment.quantity ?? 1,
      weightKg: shipment.weightKg ?? 0,
      createdAt: new Date().toISOString(),
    });
    setOpenShipmentActions(null);
  }

  function toggleShipmentActions(
    shipment: Shipment,
    event: MouseEvent<HTMLButtonElement>,
  ) {
    if (openShipmentActions?.waybill === shipment.id) {
      setOpenShipmentActions(null);
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    const menuWidth = 224;
    const menuHeight = 144;
    const top =
      rect.bottom + menuHeight + 8 > window.innerHeight
        ? Math.max(8, rect.top - menuHeight - 6)
        : rect.bottom + 6;
    const left = Math.max(
      8,
      Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8),
    );
    setOpenShipmentActions({ waybill: shipment.id, top, left });
  }

  async function updateShipmentStatus(
    id: string,
    nextStatus: ShipmentStatus,
    eventDetail?: string,
    eventLocation?: string,
    destinationStation?: string,
  ) {
    const shipment = shipments.find((item) => item.id === id);
    if (!shipment || (shipment.status === nextStatus && !destinationStation))
      return;
    const detail =
      eventDetail ??
      (nextStatus === "At pickup station" ||
      nextStatus === "Awaiting collection"
        ? "Parcel received at the destination station and ready for recipient collection."
        : nextStatus === "Arrived at destination station"
          ? "Manifest arrival recorded; station receipt is pending"
          : nextStatus === "Delivered"
            ? "Delivery marked complete."
            : nextStatus === "Delayed"
              ? "Delivery exception reported — operations team notified"
              : `Shipment status updated to ${nextStatus.toLowerCase()}`);
    try {
      await tenantApi(`/api/tenant/shipments/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: nextStatus,
          detail,
          location:
            eventLocation ?? defaultShipmentEventLocation(shipment, nextStatus),
          destinationStation,
        }),
      });
      const workspace = await refreshWorkspace();
      setSelectedShipment((current) =>
        current?.id === id
          ? (workspace.shipments.find((item) => item.id === id) ?? null)
          : current,
      );
      setToast(
        destinationStation
          ? `Shipment ${id} rerouted to ${destinationStation}.`
          : `Shipment ${id} marked ${nextStatus.toLowerCase()}.`,
      );
    } catch (error) {
      setToast(
        error instanceof Error
          ? error.message
          : "Could not update shipment status.",
      );
    }
  }

  async function updateStationShipments(
    action: StationBulkAction,
    items: StationBulkItem[],
  ) {
    try {
      const result = await tenantApi<{ updated: number }>(
        "/api/tenant/shipments/bulk",
        {
          method: "POST",
          body: JSON.stringify({ action, items }),
        },
      );
      await refreshWorkspace();
      setToast(
        action === "receive"
          ? `${result.updated} shipment${result.updated === 1 ? "" : "s"} received at the destination station.`
          : `${result.updated} collection${result.updated === 1 ? "" : "s"} recorded.`,
      );
      return true;
    } catch (error) {
      setToast(
        error instanceof Error
          ? error.message
          : "Could not update the selected shipments.",
      );
      return false;
    }
  }

  async function createManifest(
    manifest: Pick<
      DispatchManifest,
      "destination" | "shipmentIds" | "vehicle" | "route"
    >,
  ) {
    try {
      const created = await tenantApi<{ id: string }>("/api/tenant/manifests", {
        method: "POST",
        body: JSON.stringify({
          shipmentIds: manifest.shipmentIds,
          destination: manifest.destination,
          vehicle: manifest.vehicle,
          route: manifest.route,
        }),
      });
      await refreshWorkspace();
      setToast(`Manifest ${created.id} dispatched.`);
      return true;
    } catch (error) {
      setToast(
        error instanceof Error ? error.message : "Could not create manifest.",
      );
      return false;
    }
  }

  async function updateManifest(
    manifestId: string,
    action: "dispatch" | "arrive" | "close",
    detail?: string,
  ) {
    try {
      await tenantApi(
        `/api/tenant/manifests/${encodeURIComponent(manifestId)}`,
        {
          method: "PATCH",
          body: JSON.stringify({ action, discrepancy: detail }),
        },
      );
      await refreshWorkspace();
      setToast(
        `Manifest ${manifestId} ${action === "arrive" ? "arrival recorded" : `${action}ed`}.`,
      );
    } catch (error) {
      setToast(
        error instanceof Error
          ? error.message
          : `Could not ${action} manifest.`,
      );
    }
  }

  async function createDeliveryAssignment(
    assignment: DeliveryAssignment,
  ): Promise<boolean> {
    try {
      const created = await tenantApi<{ id: string }>(
        "/api/tenant/deliveries",
        {
          method: "POST",
          body: JSON.stringify({
            waybill: assignment.waybill,
            rider: assignment.rider,
            riderPhone: assignment.riderPhone,
            route: assignment.route,
            instructions: assignment.instructions,
            scheduledAt: assignment.scheduledAt,
          }),
        },
      );
      await refreshWorkspace();
      setToast(`Delivery ${created.id} assigned to ${assignment.rider}.`);
      return true;
    } catch (error) {
      setToast(
        error instanceof Error ? error.message : "Could not assign delivery.",
      );
      return false;
    }
  }

  async function updateDeliveryAssignment(
    assignmentId: string,
    nextStatus: DeliveryAssignment["status"],
    recipientName: string,
    proofNotes: string,
  ): Promise<boolean> {
    try {
      await tenantApi(
        `/api/tenant/deliveries/${encodeURIComponent(assignmentId)}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            status: nextStatus,
            recipientName,
            proofNotes,
          }),
        },
      );
      await refreshWorkspace();
      setToast(`Delivery ${assignmentId} updated: ${nextStatus}.`);
      return true;
    } catch (error) {
      setToast(
        error instanceof Error ? error.message : "Could not update delivery.",
      );
      return false;
    }
  }

  async function addShipment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (shipmentSubmissionInFlight.current) return;
    shipmentSubmissionInFlight.current = true;
    setIsShipmentSubmitting(true);

    try {
      const form = new FormData(event.currentTarget);
      const text = (name: string) => String(form.get(name) ?? "").trim();
      const number = (name: string, fallback = 0) => {
        const value = text(name);
        return value ? Number(value) : fallback;
      };
      const originStation = text("originStation");
      const destinationStation = text("destinationStation");
      const shipmentInput = {
        sender: text("sender"),
        recipient: text("recipient"),
        from: originStation,
        to: destinationStation,
        originStation,
        destinationStation,
        service: text("service"),
        category: text("category"),
        description: text("description"),
        quantity: number("quantity", 1),
        weightKg: number("weightKg"),
        dimensions: text("dimensions"),
        declaredValue: number("declaredValue"),
        deliveryMethod: text("deliveryMethod"),
        expectedDeliveryDate: text("expectedDeliveryDate"),
        shippingCharges: number("shippingCharges"),
        paymentMethod: text("paymentMethod"),
        paymentStatus: text("paymentStatus"),
        internalNotes: text("internalNotes"),
        senderPhone: text("senderPhone"),
        senderPhoneCountry: text("senderPhoneCountry"),
        senderEmail: text("senderEmail"),
        senderAddress: text("senderAddress"),
        recipientPhone: text("recipientPhone"),
        recipientPhoneCountry: text("recipientPhoneCountry"),
        recipientEmail: text("recipientEmail"),
        deliveryAddress: text("deliveryAddress"),
      };
      const created = await tenantApi<{ waybill: string }>(
        "/api/tenant/shipments",
        {
          method: "POST",
          body: JSON.stringify(shipmentInput),
        },
      );
      const trackingUrl = new URL(
        `/${encodeURIComponent(user.tenantPublicId)}/track/${encodeURIComponent(created.waybill)}`,
        window.location.origin,
      ).toString();
      setShipmentLabel({
        waybill: created.waybill,
        trackingUrl,
        tenantName: user.tenantName,
        sender: shipmentInput.sender,
        senderPhone: formatPhoneForShipmentLabel(
          shipmentInput.senderPhone,
          shipmentInput.senderPhoneCountry,
        ),
        recipient: shipmentInput.recipient,
        recipientPhone: formatPhoneForShipmentLabel(
          shipmentInput.recipientPhone,
          shipmentInput.recipientPhoneCountry,
        ),
        originStation,
        destinationStation,
        deliveryMethod: shipmentInput.deliveryMethod || "Station pickup",
        deliveryAddress: shipmentInput.deliveryAddress,
        category: shipmentInput.category || "Parcel",
        description: shipmentInput.description,
        quantity: shipmentInput.quantity,
        weightKg: shipmentInput.weightKg,
        createdAt: new Date().toISOString(),
      });
      setModal(null);
      setActivePage("Shipments & Consignments");
      navigate("Shipments & Consignments");
      setSearch("");
      setStatusFilter("All status");
      setShipmentPage(1);
      setToast("");
      try {
        await refreshWorkspace();
      } catch (error) {
        const detail =
          error instanceof Error ? error.message : "Unknown refresh error.";
        setToast(
          `Shipment ${created.waybill} was created, but the shipment list could not be refreshed: ${detail}`,
        );
      }
    } catch (error) {
      setToast(
        error instanceof Error ? error.message : "Could not create shipment.",
      );
    } finally {
      shipmentSubmissionInFlight.current = false;
      setIsShipmentSubmitting(false);
    }
  }

  async function importShipmentCsv(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;

    try {
      const rows = parseCsv(await file.text());
      if (rows.length < 2) {
        setToast(
          "The CSV must include a header row and at least one shipment.",
        );
        return;
      }

      const headers = rows[0].map((header) =>
        header
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]/g, ""),
      );
      const indexes = new Map(headers.map((header, index) => [header, index]));
      const requiredHeaders = [
        "sender",
        "recipient",
        "from",
        "to",
        "shippingcharges",
      ];
      const missingHeaders = requiredHeaders.filter(
        (header) => !indexes.has(header),
      );
      if (missingHeaders.length) {
        setToast(
          `CSV is missing required columns: ${missingHeaders.join(", ")}.`,
        );
        return;
      }

      const getCell = (row: string[], key: string, fallback = "") =>
        row[indexes.get(key) ?? -1]?.trim() ?? fallback;
      const getNumber = (row: string[], key: string, fallback: number) => {
        const value = getCell(row, key);
        return value ? Number(value) : fallback;
      };
      const imported: Record<string, unknown>[] = [];
      let skipped = 0;

      for (const row of rows.slice(1)) {
        const sender = getCell(row, "sender");
        const recipient = getCell(row, "recipient");
        const from = getCell(row, "from");
        const to = getCell(row, "to");
        const shippingCharges = getNumber(row, "shippingcharges", Number.NaN);
        const additionalCharges = getNumber(row, "additionalcharges", 0);
        const discount = getNumber(row, "discount", 0);
        const taxRate = getNumber(row, "taxrate", 0);
        const quantity = getNumber(row, "quantity", 1);
        const weightKg = getNumber(row, "weightkg", 0);
        const subtotal = shippingCharges + additionalCharges - discount;
        if (
          !sender ||
          !recipient ||
          !from ||
          !to ||
          !Number.isFinite(shippingCharges) ||
          !Number.isFinite(additionalCharges) ||
          !Number.isFinite(discount) ||
          !Number.isFinite(taxRate) ||
          !Number.isFinite(quantity) ||
          !Number.isFinite(weightKg) ||
          shippingCharges < 0 ||
          additionalCharges < 0 ||
          discount < 0 ||
          subtotal < 0 ||
          taxRate < 0 ||
          taxRate > 100 ||
          quantity < 1 ||
          weightKg < 0
        ) {
          skipped += 1;
          continue;
        }

        const originStation = getCell(row, "originstation", from);
        const destinationStation = getCell(row, "destinationstation", to);
        if (!originStation || !destinationStation || subtotal < 0) {
          skipped += 1;
          continue;
        }
        imported.push({
          sender,
          recipient,
          from,
          to,
          originStation,
          destinationStation,
          service: getCell(row, "service", "Standard"),
          category: getCell(row, "category", "Parcel"),
          deliveryMethod: getCell(row, "deliverymethod", "Station pickup"),
          expectedDeliveryDate: getCell(row, "expecteddeliverydate"),
          senderAddress: getCell(row, "senderaddress"),
          senderPhone: getCell(row, "senderphone"),
          senderEmail: getCell(row, "senderemail"),
          recipientEmail: getCell(row, "recipientemail"),
          recipientPhone: getCell(row, "recipientphone"),
          description: getCell(row, "description"),
          quantity,
          weightKg,
          dimensions: getCell(row, "dimensions"),
          declaredValue: getNumber(row, "declaredvalue", 0),
          shippingCharges,
          additionalCharges,
          discount,
          taxRate,
          paymentMethod: getCell(row, "paymentmethod"),
          paymentStatus: "Awaiting payment",
          internalNotes: `Imported from ${file.name}.`,
          deliveryAddress: getCell(row, "deliveryaddress"),
        });
      }

      if (!imported.length) {
        setToast(`No shipments imported; ${skipped} row(s) need correction.`);
        return;
      }
      const result = await tenantApi<{ shipments: { waybill: string }[] }>(
        "/api/tenant/shipments/import",
        {
          method: "POST",
          body: JSON.stringify({ shipments: imported }),
        },
      );
      await refreshWorkspace();
      setActivePage("Shipments & Consignments");
      navigate("Shipments & Consignments");
      setSearch("");
      setStatusFilter("All status");
      setShipmentPage(1);
      setToast(
        `${result.shipments.length} shipment(s) imported${skipped ? `; ${skipped} invalid row(s) skipped` : ""}.`,
      );
    } catch (error) {
      setToast(
        error instanceof Error
          ? error.message
          : "Unable to read the selected CSV file.",
      );
    }
  }

  async function addStation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("stationName")).trim();
    const code = String(form.get("stationCode")).trim().toUpperCase();
    if (
      stations.some(
        (station) =>
          station.name.toLowerCase() === name.toLowerCase() ||
          station.code?.toLowerCase() === code.toLowerCase(),
      )
    ) {
      setToast("A station with that name or station code already exists.");
      return;
    }
    try {
      await tenantApi("/api/tenant/stations", {
        method: "POST",
        body: JSON.stringify({
          code,
          name,
          location: String(form.get("stationLocation")).trim(),
          county: String(form.get("stationCounty")).trim(),
          phone: String(form.get("stationPhone")).trim(),
          email: String(form.get("stationEmail")).trim(),
          manager: String(form.get("stationManager")).trim(),
          capacity: Number(form.get("stationCapacity")),
          operatingHours: String(form.get("operatingHours")).trim(),
          mpesaTill: String(form.get("mpesaTill")).trim(),
        }),
      });
      await refreshWorkspace();
      setModal(null);
      setToast(`${name} added to your pickup network.`);
    } catch (error) {
      setToast(
        error instanceof Error ? error.message : "Could not add station.",
      );
    }
  }

  async function addCashflowEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const amount = Number(form.get("amount"));
    const category = String(form.get("category")).trim();
    const date = String(form.get("date")).trim();
    const description = String(form.get("description")).trim();
    const station = String(form.get("station")).trim();
    const reference = String(form.get("reference")).trim();
    const allowedCategories: readonly string[] =
      cashflowType === "Income" ? incomeCategories : expenseCategories;
    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      !allowedCategories.includes(category) ||
      !date ||
      !description ||
      !station
    ) {
      setToast(
        "Enter a valid amount, category, date, station and description.",
      );
      return;
    }
    try {
      await tenantApi("/api/tenant/finance", {
        method: "POST",
        body: JSON.stringify({
          type: cashflowType,
          category,
          amount,
          date,
          station,
          reference,
          description,
        }),
      });
      await refreshWorkspace();
      setModal(null);
      setToast(`${cashflowType} entry recorded.`);
    } catch (error) {
      setToast(
        error instanceof Error
          ? error.message
          : "Could not record financial entry.",
      );
    }
  }

  async function markAllRead() {
    try {
      await tenantApi("/api/tenant/notifications", { method: "PATCH" });
      await refreshWorkspace();
      setToast("All notifications marked as read.");
    } catch (error) {
      setToast(
        error instanceof Error
          ? error.message
          : "Could not update notifications.",
      );
    }
  }

  async function updateStationStatus(
    station: Station,
    status: Station["status"],
  ) {
    if (!station.id) {
      setToast("This station does not have a valid system identifier.");
      return;
    }
    try {
      await tenantApi(
        `/api/tenant/stations/${encodeURIComponent(station.id)}`,
        {
          method: "PATCH",
          body: JSON.stringify({ status }),
        },
      );
      await refreshWorkspace();
    } catch (error) {
      setToast(
        error instanceof Error ? error.message : "Could not update station.",
      );
    }
  }

  async function saveModuleRecord(
    record: ModuleRecord,
    method: "POST" | "PATCH",
  ) {
    try {
      const saved = await tenantApi<{ platformAccessStatus?: string }>(
        method === "POST"
          ? "/api/tenant/modules"
          : `/api/tenant/modules/${encodeURIComponent(record.id)}`,
        {
          method,
          body: JSON.stringify(record),
        },
      );
      await refreshWorkspace();
      const accessMessage = saved.platformAccessStatus === "invited"
        ? " Platform invitation sent by email."
        : saved.platformAccessStatus === "pending"
          ? " Invitation remains pending."
          : saved.platformAccessStatus === "updated"
            ? " Workspace access updated."
            : saved.platformAccessStatus === "disabled"
              ? " Workspace access disabled."
              : "";
      setToast(`${method === "POST" ? "Record created." : "Record updated."}${accessMessage}`);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not save this record.";
      setToast(message);
      throw new Error(message);
    }
  }

  async function createInvoiceFromQuotation(quotationId: string) {
    try {
      const result = await tenantApi<{
        created: boolean;
        id: string;
        reference: string;
      }>(`/api/tenant/quotations/${encodeURIComponent(quotationId)}/invoice`, {
        method: "POST",
      });
      await refreshWorkspace();
      setToast(
        result.created
          ? `Invoice ${result.reference} created from the accepted quotation.`
          : `This quotation already has invoice ${result.reference}.`,
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Could not create an invoice from this quotation.";
      setToast(message);
      throw new Error(message);
    }
  }

  async function deleteModuleRecord(recordId: string) {
    try {
      await tenantApi(`/api/tenant/modules/${encodeURIComponent(recordId)}`, {
        method: "DELETE",
      });
      await refreshWorkspace();
      setToast("Record deleted.");
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Could not delete this record.";
      setToast(message);
      throw new Error(message);
    }
  }

  async function inviteDriver(employeeId: string) {
    const result = await tenantApi<{ message: string }>(
      `/api/tenant/employees/${encodeURIComponent(employeeId)}/invite-driver`,
      { method: "POST" },
    );
    setToast(result.message);
    return result.message;
  }

  function exportShipments() {
    downloadJson("neno-shipments.json", shipments);
    setToast("Shipment export downloaded");
  }

  function exportAnalytics() {
    downloadJson("neno-analytics.json", {
      generatedAt: new Date().toISOString(),
      source: `${user.tenantName} workspace`,
      shipmentCount: shipments.length,
      deliveryCount: shipments.filter(
        (shipment) => shipment.status === "Delivered",
      ).length,
      delayedCount: shipments.filter(
        (shipment) => shipment.status === "Delayed",
      ).length,
      totalShipmentValue: shipments.reduce(
        (sum, shipment) => sum + shipment.amount,
        0,
      ),
      currency: currencyCode,
      incomeTotal: cashflowEntries
        .filter((entry) => entry.type === "Income")
        .reduce((sum, entry) => sum + entry.amount, 0),
      expenseTotal: cashflowEntries
        .filter((entry) => entry.type === "Expense")
        .reduce((sum, entry) => sum + entry.amount, 0),
      cashflowEntries,
      shipments,
    });
    setToast("Analytics report downloaded");
  }

  function renderShipmentTable(
    rows: Shipment[],
    startIndex = 0,
    sortable = false,
    tableOptions: {
      tabs?: DataTableTab[];
      activeTab?: string;
      onTabChange?: (value: string) => void;
      toolbar?: ReactNode;
    } = {},
  ) {
    function sortHeading(label: string, key: typeof shipmentSortKey) {
      if (!sortable) return label;
      return (
        <button
          className="sort-heading"
          onClick={() => {
            if (shipmentSortKey === key)
              setShipmentSortDirection((value) =>
                value === "asc" ? "desc" : "asc",
              );
            else {
              setShipmentSortKey(key);
              setShipmentSortDirection("asc");
            }
            setShipmentPage(1);
          }}
        >
          {label}
          <ArrowUpDown size={12} />
        </button>
      );
    }

    return (
      <DataTable
        activeTab={tableOptions.activeTab}
        ariaLabel="Shipment records"
        onTabChange={tableOptions.onTabChange}
        tabs={tableOptions.tabs}
        toolbar={tableOptions.toolbar}
        tableClassName="shipment-table"
      >
        <thead>
          <tr>
            <th>#</th>
            <th>{sortHeading("Waybill", "id")}</th>
            <th>{sortHeading("Recipient", "recipient")}</th>
            <th>{sortHeading("Route", "route")}</th>
            <th>{sortHeading("Service", "service")}</th>
            <th>{sortHeading("Status", "status")}</th>
            <th>{sortHeading("Created", "date")}</th>
            <th>{sortHeading("Amount", "amount")}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((shipment, index) => (
            <tr key={shipment.id}>
              <td>{startIndex + index + 1}</td>
              <td>
                <button
                  className="waybill-link"
                  onClick={() => setSelectedShipment(shipment)}
                >
                  {shipment.id}
                </button>
                <span className="cell-caption">From {shipment.sender}</span>
              </td>
              <td className="strong-cell">{shipment.recipient}</td>
              <td>
                <span className="route-text">
                  {shipment.from} <ArrowRight size={13} /> {shipment.to}
                </span>
              </td>
              <td>
                <span className="service-cell">{shipment.service}</span>
              </td>
              <td>
                <StatusBadge status={shipment.status} />
              </td>
              <td className="muted-cell">{shipment.date}</td>
              <td className="strong-cell">{formatCurrency(shipment.amount)}</td>
              <td>
                <div
                  className="shipment-row-action-wrap"
                  ref={
                    openShipmentActions?.waybill === shipment.id
                      ? shipmentActionsRef
                      : null
                  }
                >
                  <button
                    className="icon-button table-more"
                    aria-label={`Shipment actions for ${shipment.id}`}
                    aria-haspopup="menu"
                    aria-expanded={openShipmentActions?.waybill === shipment.id}
                    onClick={(event) => toggleShipmentActions(shipment, event)}
                  >
                    <MoreHorizontal size={18} />
                  </button>
                  {openShipmentActions?.waybill === shipment.id && (
                    <div
                      className="shipment-row-actions"
                      role="menu"
                      aria-label={`Actions for ${shipment.id}`}
                      style={{
                        top: openShipmentActions.top,
                        left: openShipmentActions.left,
                      }}
                    >
                      <button
                        className="dropdown-action"
                        role="menuitem"
                        onClick={() => {
                          setOpenShipmentActions(null);
                          setSelectedShipment(shipment);
                        }}
                      >
                        <Eye size={15} /> View details
                      </button>
                      <button
                        className="dropdown-action"
                        role="menuitem"
                        onClick={() => openShipmentLabel(shipment)}
                      >
                        <Printer size={15} /> Generate shipping label
                      </button>
                      <button
                        className="dropdown-action"
                        role="menuitem"
                        onClick={() => showTracking(shipment.id)}
                      >
                        <MapPin size={15} /> Track shipment
                      </button>
                    </div>
                  )}
                </div>
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td className="empty-row" colSpan={9}>
                <TableEmptyState
                  icon={Package}
                  title="No shipments found"
                  description="Try another waybill, sender, recipient, or status."
                />
              </td>
            </tr>
          )}
        </tbody>
      </DataTable>
    );
  }

  function renderOverview() {
    const statusDistribution = [
      {
        label: "Delivered",
        count: shipmentMetrics.delivered,
        color: "var(--brand-green)",
      },
      {
        label: "In transit",
        count: shipmentMetrics.inTransit,
        color: "#efa85f",
      },
      {
        label: "Awaiting collection",
        count: shipmentMetrics.awaitingCollection,
        color: "#9b8bd3",
      },
      {
        label: "Other statuses",
        count: shipmentMetrics.other,
        color: "var(--theme-chart-neutral, #d9deea)",
      },
    ];
    let statusOffset = 0;
    const donutGradient =
      shipmentMetrics.total > 0
        ? `conic-gradient(${statusDistribution
            .map((status) => {
              const start = statusOffset;
              statusOffset += (status.count / shipmentMetrics.total) * 100;
              return `${status.color} ${start}% ${statusOffset}%`;
            })
            .join(", ")})`
        : "conic-gradient(var(--theme-chart-neutral, #e9edf3) 0% 100%)";
    const maxRouteCount = Math.max(
      1,
      ...shipmentMetrics.routeCounts.map(([, count]) => count),
    );
    return (
      <>
        <div className="welcome-row">
          <div>
            <p className="eyebrow">{formatKenyanDate()}</p>
            <h1>Operations overview</h1>
            <p className="page-intro">
              A live summary of shipment and finance records in this workspace.
            </p>
          </div>
          <div className="welcome-actions">
            <button className="button button-outline" onClick={exportAnalytics}>
              <Download size={16} /> Export report
            </button>
            {canCreateShipment && (
              <button
                className="button button-primary"
                onClick={() => setModal("shipment")}
              >
                <Plus size={17} /> New shipment
              </button>
            )}
          </div>
        </div>
        <section className="metrics-grid">
          <StatCard
            icon={Package}
            tag="Current records"
            label="Total shipments"
            value={shipmentMetrics.total}
            unit="in workspace"
            caption="Saved shipment records"
            href="#recent-shipments"
          />
          <StatCard
            icon={Truck}
            tone="orange"
            tag="Current status"
            label="In transit"
            value={shipmentMetrics.inTransit}
            unit="shipments"
            caption="Marked in transit"
            href="#recent-shipments"
          />
          <StatCard
            icon={Check}
            tone="green"
            tag="Current status"
            label="Delivered"
            value={shipmentMetrics.delivered}
            unit="shipments"
            caption="Marked delivered"
            href="#recent-shipments"
          />
          <StatCard
            icon={Warehouse}
            tone="purple"
            tag="Current status"
            label="Awaiting collection"
            value={shipmentMetrics.awaitingCollection}
            unit="shipments"
            caption="At pickup stations"
            href="#station-summary"
          />
        </section>

        <section className="dashboard-grid">
          <article className="panel volume-panel">
            <div className="panel-heading">
              <div>
                <h2>Shipments by route</h2>
                <p>Route counts from the current shipment records</p>
              </div>
              <span className="analytics-period">
                Top {shipmentMetrics.routeCounts.length} routes
              </span>
            </div>
            <div className="route-bars">
              {shipmentMetrics.routeCounts.map(([route, count], index) => (
                <div className="route-bar-row" key={route}>
                  <div className="route-bar-label">
                    <span>{route}</span>
                    <strong>{count}</strong>
                  </div>
                  <div className="load-track">
                    <i
                      className={index === 0 ? "route-bar-primary" : ""}
                      style={{ width: `${(count / maxRouteCount) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
              {shipmentMetrics.routeCounts.length === 0 && (
                <p className="empty-chart">
                  Create a shipment to see route activity here.
                </p>
              )}
            </div>
          </article>
          <article className="panel status-panel">
            <div className="panel-heading">
              <div>
                <h2>Shipment status</h2>
                <p>Distribution of current workspace records</p>
              </div>
            </div>
            <div className="donut-wrap">
              <div
                className="donut-chart"
                style={{ background: donutGradient }}
              >
                <div className="donut-center">
                  <strong>{shipmentMetrics.total}</strong>
                  <span>Total</span>
                </div>
              </div>
              <div className="donut-side">
                {statusDistribution.map((status, index) => (
                  <div key={status.label}>
                    <i
                      className={`dot ${["dot-blue", "dot-orange", "dot-purple", "dot-gray"][index]}`}
                    />
                    <span>{status.label}</span>
                    <b>{status.count}</b>
                  </div>
                ))}
              </div>
            </div>
            <div className="status-foot">
              <span>
                <span className="small-green-dot" /> Counts update with shipment
                records
              </span>
              <button
                className="text-button"
                onClick={() => navigate("Shipments")}
              >
                View all <ArrowRight size={13} />
              </button>
            </div>
          </article>
        </section>
        <section className="panel recent-panel" id="recent-shipments">
          <div className="panel-heading">
            <div>
              <h2>Recent shipments</h2>
              <p>A quick look at the latest activity across your network</p>
            </div>
            <button
              className="button button-outline button-small"
              onClick={() => navigate("Shipments")}
            >
              View all shipments <ArrowRight size={14} />
            </button>
          </div>
          {renderShipmentTable(shipments.slice(0, 5))}
        </section>
        <section className="bottom-grid">
          <article className="panel station-summary" id="station-summary">
            <div className="panel-heading">
              <div>
                <h2>Pickup stations</h2>
                <p>Linked shipment load against configured capacity</p>
              </div>
              <button
                className="text-button"
                onClick={() => navigate("Pickup stations")}
              >
                All stations <ArrowRight size={13} />
              </button>
            </div>
            <div className="station-list">
              {stationMetrics
                .slice(0, 3)
                .map(({ station, activeParcels, occupancy }) => (
                  <div className="station-row" key={station.name}>
                    <span className="station-pin">
                      <MapPin size={16} />
                    </span>
                    <div className="station-name">
                      <strong>{station.name}</strong>
                      <span>{station.location}</span>
                    </div>
                    <div className="station-load">
                      <div>
                        <span>{activeParcels} active parcels</span>
                        <span>{occupancy}%</span>
                      </div>
                      <div className="load-track">
                        <i style={{ width: `${occupancy}%` }} />
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          </article>
          <article className="panel activity-panel">
            <div className="panel-heading">
              <div>
                <h2>Latest shipment updates</h2>
                <p>Most recent event saved on each listed shipment</p>
              </div>
            </div>
            <div className="activity-feed">
              {shipmentMetrics.recentUpdates.map(({ shipment, event }) => (
                <div className="activity-item" key={shipment.id}>
                  <span
                    className={`activity-icon ${shipment.status === "Delivered" ? "green" : shipment.status === "Delayed" ? "orange" : "blue"}`}
                  >
                    {shipment.status === "Delivered" ? (
                      <Check size={14} />
                    ) : shipment.status === "In transit" ? (
                      <Truck size={14} />
                    ) : (
                      <Package size={14} />
                    )}
                  </span>
                  <div>
                    <p>
                      <strong>{event.status}</strong> ·{" "}
                      <button
                        className="inline-link"
                        onClick={() => setSelectedShipment(shipment)}
                      >
                        {shipment.id}
                      </button>
                    </p>
                    <span>
                      {event.location} · {event.time}
                    </span>
                  </div>
                </div>
              ))}
              {shipmentMetrics.recentUpdates.length === 0 && (
                <p className="empty-chart">Shipment events will appear here.</p>
              )}
            </div>
          </article>
        </section>
      </>
    );
  }

  function renderShipments() {
    const inTransitCount = shipments.filter(
      (item) => item.status === "In transit",
    ).length;
    const exceptionCount = shipments.filter(
      (item) => item.status === "Delayed",
    ).length;
    const shipmentTabs: DataTableTab[] = [
      { value: "all", label: "All shipments", count: shipments.length },
      { value: "transit", label: "In transit", count: inTransitCount },
      {
        value: "pickup",
        label: "At pickup",
        count: shipments.filter((item) => isAwaitingCollection(item.status))
          .length,
      },
      {
        value: "exceptions",
        label: "Needs attention",
        count: shipments.filter((item) =>
          [
            "Delayed",
            "Delivery attempted",
            "On hold",
            "Lost",
            "Damaged",
          ].includes(item.status),
        ).length,
      },
      {
        value: "delivered",
        label: "Delivered",
        count: shipments.filter((item) => item.status === "Delivered").length,
      },
    ];
    return (
      <>
        <div className="welcome-row page-title-row">
          <div>
            <p className="eyebrow">Operations / Shipments</p>
            <h1>Shipments</h1>
            <p className="page-intro">
              Create, track and manage every parcel in your network.
            </p>
          </div>
          {canCreateShipment && (
            <button
              className="button button-primary"
              onClick={() => setModal("shipment")}
            >
              <Plus size={17} /> New shipment
            </button>
          )}
        </div>
        <section className="metrics-grid">
          <StatCard
            icon={Package}
            tag="All routes"
            label="All shipments"
            value={shipments.length}
            caption="Across all routes"
            href="#shipment-records"
          />
          <StatCard
            icon={Truck}
            tone="orange"
            tag="Current status"
            label="In transit"
            value={inTransitCount}
            unit={inTransitCount === 1 ? "shipment" : "shipments"}
            caption="Currently moving"
            href="#shipment-records"
          />
          <StatCard
            icon={Warehouse}
            tone="purple"
            tag="Current status"
            label="At pickup"
            value={pickupCount}
            unit={pickupCount === 1 ? "shipment" : "shipments"}
            caption="Awaiting collection"
            href="#shipment-records"
          />
          <StatCard
            icon={Clock3}
            tone="red"
            tag="Follow-up"
            label="Exceptions"
            value={exceptionCount}
            caption="Need attention"
            href="#shipment-records"
            valueClassName="orange-number"
          />
        </section>
        <section className="panel full-table-panel" id="shipment-records">
          {renderShipmentTable(
            shipmentPageRows,
            (visibleShipmentPage - 1) * shipmentPageSize,
            true,
            {
              activeTab: shipmentCategoryFilter,
              onTabChange: (value) => {
                setShipmentCategoryFilter(value);
                setShipmentPage(1);
              },
              tabs: shipmentTabs,
              toolbar: (
                <div className="table-toolbar">
                  <div className="search-field">
                    <Search size={16} />
                    <input
                      placeholder="Search waybill, sender or recipient..."
                      value={search}
                      onChange={(event) => {
                        setSearch(event.target.value);
                        setShipmentPage(1);
                      }}
                    />
                    <kbd>⌘ K</kbd>
                  </div>
                  <div className="toolbar-actions">
                    <SearchableSelect
                      className="filter-select"
                      hideLabel
                      label="Filter shipments by status"
                      name="shipment-status-filter"
                      onChange={(value) => {
                        setStatusFilter(value);
                        setShipmentPage(1);
                      }}
                      options={[
                        { value: "All status", label: "All status" },
                        ...statusOptions.map((status) => ({
                          value: status,
                          label: status,
                        })),
                      ]}
                      value={statusFilter}
                    />
                    {canCreateShipment && (
                      <label className="button button-outline button-small csv-import-button">
                        <FileText size={15} /> Import CSV
                        <input
                          className="csv-import-input"
                          type="file"
                          accept=".csv,text/csv"
                          aria-label="Import shipments from CSV"
                          onChange={importShipmentCsv}
                        />
                      </label>
                    )}
                    <button
                      className="button button-outline button-small"
                      onClick={exportShipments}
                    >
                      <Download size={15} /> Export
                    </button>
                  </div>
                </div>
              ),
            },
          )}
          <div className="table-pagination">
            <span>
              Showing{" "}
              <strong>
                {sortedShipments.length
                  ? (visibleShipmentPage - 1) * shipmentPageSize + 1
                  : 0}
                –
                {Math.min(
                  visibleShipmentPage * shipmentPageSize,
                  sortedShipments.length,
                )}
              </strong>{" "}
              of <strong>{sortedShipments.length}</strong> results
            </span>
            <div>
              <SearchableSelect
                className="page-size-select"
                hideLabel
                label="Rows per page"
                name="shipment-page-size"
                onChange={(value) => {
                  setShipmentPageSize(Number(value));
                  setShipmentPage(1);
                }}
                options={[10, 25, 50].map((size) => ({
                  value: String(size),
                  label: String(size),
                }))}
                value={String(shipmentPageSize)}
              />
              <button
                className="pagination-button"
                disabled={visibleShipmentPage === 1}
                onClick={() => setShipmentPage(visibleShipmentPage - 1)}
              >
                <ChevronLeft size={15} /> Previous
              </button>
              <span className="page-count">
                {visibleShipmentPage} / {shipmentPageCount}
              </span>
              <button
                className="pagination-button"
                disabled={visibleShipmentPage === shipmentPageCount}
                onClick={() => setShipmentPage(visibleShipmentPage + 1)}
              >
                Next <ChevronRight size={15} />
              </button>
            </div>
          </div>
        </section>
      </>
    );
  }

  function renderStations() {
    const activeStationCount = stationMetrics.filter(
      (metric) => metric.station.status !== "Closed",
    ).length;
    const activeParcelCount = stationMetrics.reduce(
      (total, metric) => total + metric.activeParcels,
      0,
    );
    const focusedStationName =
      selectedStationName ||
      (isStationScoped ? (currentStation?.name ?? "") : "");
    const focusedStation = stations.find(
      (station) => station.name === focusedStationName,
    );
    const focusedMetric = stationMetrics.find(
      (metric) => metric.station.name === focusedStation?.name,
    );

    function openStationDashboard(station: Station) {
      setSelectedStationName(station.name);
      navigate("Station Overview", "station-management");
    }

    function stationStatusSelect(station: Station) {
      return (
        <SearchableSelect
          className={`station-status-select ${station.status.toLowerCase()}`}
          disabled={!canWriteStations}
          hideLabel
          label={`Set ${station.name} status`}
          name={`station-status-${station.id ?? station.name}`}
          value={station.status}
          onChange={(value) =>
            updateStationStatus(station, value as Station["status"])
          }
          options={["Open", "Busy", "Closed"].map((status) => ({
            value: status,
            label: status,
          }))}
        />
      );
    }

    if (activePage === "Station Overview" && focusedStation && focusedMetric) {
      return (
        <>
          <div className="welcome-row page-title-row">
            <div>
              <p className="eyebrow">Station Management / Dashboard</p>
              <h1>{focusedStation.name}</h1>
              <p className="page-intro">
                {focusedStation.location} ·{" "}
                {focusedStation.code || "Station dashboard"}
              </p>
            </div>
            <div className="toolbar-actions">
              <button
                className="button button-outline"
                onClick={() => navigate("All Stations", "station-management")}
              >
                <ChevronLeft size={15} /> All stations
              </button>
              {stationStatusSelect(focusedStation)}
            </div>
          </div>
          <section className="metrics-grid">
            <StatCard
              icon={Package}
              tag="Operations"
              label="Active parcels"
              value={focusedMetric.activeParcels}
              unit="parcels"
              caption="Linked, non-terminal shipments"
              href="#station-details"
            />
            <StatCard
              icon={Activity}
              tone="orange"
              tag="Capacity"
              label="Occupancy"
              value={`${focusedMetric.occupancy}%`}
              caption={`${focusedMetric.activeParcels} of ${focusedStation.capacity} parcel spaces`}
              href="#station-details"
            />
            <StatCard
              icon={Warehouse}
              tone="purple"
              tag="Station"
              label="Capacity"
              value={focusedStation.capacity}
              unit="parcels"
              caption="Configured station capacity"
              href="#station-details"
            />
            <StatCard
              icon={Check}
              tone="green"
              tag="Status"
              label="Station status"
              value={focusedStation.status}
              caption={
                focusedStation.operatingHours ||
                "Operating hours not configured"
              }
              href="#station-details"
            />
          </section>
          <section
            className="panel station-dashboard-details"
            id="station-details"
          >
            <div className="panel-heading">
              <div>
                <h2>Station details</h2>
                <p>Operational and contact information for this location.</p>
              </div>
            </div>
            <div className="station-dashboard-detail-grid">
              <div>
                <span>Station manager</span>
                <strong>{focusedStation.manager || "Not assigned"}</strong>
              </div>
              <div>
                <span>Location</span>
                <strong>{focusedStation.location}</strong>
              </div>
              <div>
                <span>County</span>
                <strong>{focusedStation.county || "Not configured"}</strong>
              </div>
              <div>
                <span>Phone</span>
                <strong>{focusedStation.phone || "Not configured"}</strong>
              </div>
              <div>
                <span>Email</span>
                <strong>{focusedStation.email || "Not configured"}</strong>
              </div>
              <div>
                <span>M-Pesa till</span>
                <strong>{focusedStation.mpesaTill || "Not configured"}</strong>
              </div>
            </div>
          </section>
        </>
      );
    }

    return (
      <>
        <div className="welcome-row page-title-row">
          <div>
            <p className="eyebrow">Station Management / Network</p>
            <h1>All stations</h1>
            <p className="page-intro">
              Review station capacity, status and operational activity across
              the network.
            </p>
          </div>
          {canWriteStations && !isStationScoped && (
            <button
              className="button button-primary"
              onClick={() => setModal("station")}
            >
              <Plus size={17} /> Add station
            </button>
          )}
        </div>
        <section className="metrics-grid">
          <StatCard
            icon={Warehouse}
            tag="Network"
            label="Active stations"
            value={activeStationCount}
            caption="Not marked closed"
            href="#station-list"
          />
          <StatCard
            icon={Building2}
            tone="blue"
            tag="Network"
            label="Total stations"
            value={stationMetrics.length}
            caption="Configured locations"
            href="#station-list"
          />
          <StatCard
            icon={Package}
            tone="purple"
            tag="Operations"
            label="Active parcels"
            value={activeParcelCount}
            unit="parcels"
            caption="Linked, non-terminal shipments"
            href="#station-list"
          />
          <StatCard
            icon={Activity}
            tone="orange"
            tag="Network capacity"
            label="Station occupancy"
            value={`${networkOccupancy}%`}
            caption="Based on linked active parcels"
            href="#station-list"
          />
        </section>
        {stationMetrics.length > 4 ? (
          <section className="panel full-table-panel" id="station-list">
            <DataTable
              ariaLabel="All stations"
              tableClassName="shipment-table station-network-table"
              toolbar={
                <div className="table-toolbar">
                  <label className="search-field module-search">
                    <Search size={15} />
                    <input
                      aria-label="Search stations"
                      placeholder="Search station, location, code or manager..."
                      value={stationSearch}
                      onChange={(event) => setStationSearch(event.target.value)}
                    />
                  </label>
                  <div className="toolbar-actions">
                    <SearchableSelect
                      className="filter-select"
                      hideLabel
                      label="Filter stations by status"
                      name="station-network-status-filter"
                      value={stationStatusFilter}
                      onChange={setStationStatusFilter}
                      options={[
                        { value: "all", label: "All statuses" },
                        ...(["Open", "Busy", "Closed"] as const).map(
                          (status) => ({ value: status, label: status }),
                        ),
                      ]}
                    />
                  </div>
                </div>
              }
            >
              <thead>
                <tr>
                  <th>#</th>
                  <th>Station</th>
                  <th>Location</th>
                  <th>Manager</th>
                  <th>Status</th>
                  <th>Active parcels / capacity</th>
                  <th>Occupancy</th>
                  <th>Dashboard</th>
                </tr>
              </thead>
              <tbody>
                {filteredStationMetrics.map(
                  ({ station, activeParcels, occupancy }, index) => (
                    <tr key={station.id ?? station.name}>
                      <td>{index + 1}</td>
                      <td>
                        <strong>{station.name}</strong>
                        {station.code && (
                          <span className="cell-caption">{station.code}</span>
                        )}
                      </td>
                      <td>{station.location}</td>
                      <td>{station.manager || "—"}</td>
                      <td>{stationStatusSelect(station)}</td>
                      <td>
                        {activeParcels} / {station.capacity}
                      </td>
                      <td>{occupancy}%</td>
                      <td>
                        <button
                          className="button button-outline button-small"
                          onClick={() => openStationDashboard(station)}
                        >
                          Open dashboard <ArrowRight size={13} />
                        </button>
                      </td>
                    </tr>
                  ),
                )}
                {filteredStationMetrics.length === 0 && (
                  <tr>
                    <td className="empty-row" colSpan={8}>
                      <TableEmptyState
                        icon={Warehouse}
                        title={
                          stationMetrics.length
                            ? "No station matches these filters"
                            : "No stations configured"
                        }
                        description={
                          stationMetrics.length
                            ? "Try another search or status."
                            : "Stations will appear here when they are configured."
                        }
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </DataTable>
          </section>
        ) : filteredStationMetrics.length ? (
          <section className="station-cards" id="station-list">
            {filteredStationMetrics.map(
              ({ station, activeParcels, occupancy }) => (
                <article
                  className="panel station-card"
                  key={station.id ?? station.name}
                >
                  <div className="station-card-top">
                    <span className="large-station-icon">
                      <Warehouse size={20} />
                    </span>
                    {stationStatusSelect(station)}
                  </div>
                  <div className="station-card-title">
                    <div>
                      <h2>{station.name}</h2>
                      <p>
                        <MapPin size={13} />
                        {station.location}
                      </p>
                    </div>
                  </div>
                  <div className="station-manager">
                    <span className="avatar avatar-small">
                      {initialFor(station.manager)}
                    </span>
                    <span>
                      Managed by{" "}
                      <strong>{station.manager || "Not assigned"}</strong>
                    </span>
                  </div>
                  <div className="station-capacity">
                    <div>
                      <span>Active linked parcels</span>
                      <strong>
                        {activeParcels} <small>/ {station.capacity}</small>
                      </strong>
                    </div>
                    <div className="load-track">
                      <i style={{ width: `${occupancy}%` }} />
                    </div>
                  </div>
                  <div className="station-card-footer">
                    <span className="station-open">
                      <i />
                      {station.status === "Closed"
                        ? "Currently closed"
                        : station.operatingHours || "Hours not configured"}
                    </span>
                    <button
                      className="text-button"
                      onClick={() => openStationDashboard(station)}
                    >
                      Open dashboard <ArrowRight size={13} />
                    </button>
                  </div>
                </article>
              ),
            )}
          </section>
        ) : (
          <section className="panel station-empty-state" id="station-list">
            <TableEmptyState
              icon={Warehouse}
              title={
                stations.length
                  ? "No station matches these filters"
                  : "No stations configured"
              }
              description={
                stations.length
                  ? "Try another search or status."
                  : "Stations will appear here when they are configured."
              }
            />
          </section>
        )}
      </>
    );
  }

  function renderTracking() {
    const trackingStatuses = new Set(
      trackingResult
        ? [trackingResult.status, ...trackingResult.events.map((event) => event.status)]
        : [],
    );
    const transitReached = [
      "Dispatched",
      "In transit",
      "Arrived at destination station",
      "Awaiting collection",
      "At pickup station",
      "Out for delivery",
      "Delivery attempted",
      "Delivered",
    ].some((status) => trackingStatuses.has(status));
    const stationReached = [
      "Arrived at destination station",
      "Awaiting collection",
      "At pickup station",
      "Out for delivery",
      "Delivery attempted",
      "Delivered",
    ].some((status) => trackingStatuses.has(status));
    const deliveryCompleted = trackingStatuses.has("Delivered");

    return (
      <>
        <div className="tracking-hero">
          <span className="tracking-orb orb-one" />
          <span className="tracking-orb orb-two" />
          <div className="tracking-hero-content">
            <span className="tracking-kicker">
              <Activity size={14} /> REAL-TIME TRACKING
            </span>
            <h1>
              Your delivery,
              <br />
              every step of the way.
            </h1>
            <p>
              Enter your waybill number to see the latest updates on your
              shipment.
            </p>
            <form
              className="tracking-search"
              onSubmit={(event) => {
                event.preventDefault();
                showTracking();
              }}
            >
              <Package size={18} />
              <input
                aria-label="Waybill number"
                placeholder="Enter your waybill number"
                value={trackingNumber}
                onChange={(event) => {
                  setTrackingNumber(event.target.value);
                  setTrackingError("");
                }}
              />
              <button className="button button-primary">
                Track parcel <ArrowRight size={16} />
              </button>
            </form>
            <span className="tracking-hint">
              <ShieldCheck size={14} /> Your shipment information is safe and
              secure
            </span>
          </div>
          <div className="tracking-illustration">
            <div className="route-dash" />
            <span className="map-pin pin-a">
              <MapPin size={21} />
            </span>
            <span className="map-pin pin-b">
              <MapPin size={21} />
            </span>
            <div className="parcel-illustration">
              <Box size={46} strokeWidth={1.4} />
            </div>
            <span className="floating-label label-left">
              On the move <i />
            </span>
            <span className="floating-label label-right">
              <Check size={13} /> Secure delivery
            </span>
          </div>
        </div>
        <section
          className={`tracking-result-wrap ${trackingResult || trackingError ? "has-result" : ""}`}
        >
          {trackingError && (
            <div className="tracking-error">
              <CircleHelp size={18} />
              <div>
                <strong>Shipment not found</strong>
                <span>{trackingError}</span>
              </div>
              <button
                className="icon-button"
                onClick={() => setTrackingError("")}
              >
                <X size={17} />
              </button>
            </div>
          )}
          {trackingResult && (
            <article className="panel tracking-result">
              <div className="tracking-result-head">
                <div>
                  <span className="eyebrow">SHIPMENT DETAILS</span>
                  <h2>{trackingResult.id}</h2>
                  <p>
                    {trackingResult.from} <ArrowRight size={13} />{" "}
                    {trackingResult.to} <span>·</span> {trackingResult.service}
                  </p>
                </div>
                <StatusBadge status={trackingResult.status} />
              </div>
              <div className="tracking-progress">
                <div className="progress-stages">
                  <span className="completed">
                    <i>
                      <Check size={12} />
                    </i>
                    Booked
                  </span>
                  <span
                    className={transitReached ? "completed" : ""}
                  >
                    <i>
                      {transitReached ? (
                        <Check size={12} />
                      ) : (
                        "2"
                      )}
                    </i>
                    In transit
                  </span>
                  <span
                    className={stationReached ? "completed" : ""}
                  >
                    <i>
                      {stationReached ? (
                        <Check size={12} />
                      ) : (
                        "3"
                      )}
                    </i>
                    At station
                  </span>
                  <span
                    className={deliveryCompleted ? "completed" : ""}
                  >
                    <i>
                      {deliveryCompleted ? (
                        <Check size={12} />
                      ) : (
                        "4"
                      )}
                    </i>
                    Delivered
                  </span>
                </div>
                <div className="progress-line">
                  <i
                    style={{
                      width:
                        deliveryCompleted
                          ? "100%"
                          : stationReached
                            ? "68%"
                            : transitReached
                              ? "36%"
                              : "8%",
                    }}
                  />
                </div>
              </div>
              <div className="tracking-columns">
                <div>
                  <h3>Tracking history</h3>
                  <div className="timeline">
                    {trackingResult.events.map((event, index) => (
                      <div
                        className={`timeline-event ${index === 0 ? "latest" : ""}`}
                        key={`${event.status}-${event.time}`}
                      >
                        <span className="timeline-dot">
                          {index === 0 && <i />}
                        </span>
                        <div>
                          <div className="timeline-event-heading">
                            <strong>{event.status}</strong>
                            <span>{event.time}</span>
                          </div>
                          <p>{event.detail}</p>
                          <span className="timeline-location">
                            <MapPin size={12} />
                            {event.location}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <aside className="delivery-card">
                  <span className="delivery-card-icon">
                    <Package size={18} />
                  </span>
                  <h3>Delivery information</h3>
                  <div>
                    <span>Recipient</span>
                    <strong>{trackingResult.recipient}</strong>
                  </div>
                  <div>
                    <span>Pickup location</span>
                    <strong>{trackingResult.station}</strong>
                  </div>
                  <div>
                    <span>Sender</span>
                    <strong>{trackingResult.sender}</strong>
                  </div>
                </aside>
              </div>
            </article>
          )}
          {!trackingResult && !trackingError && (
            <div className="tracking-help">
              <span>
                <Zap size={17} />
              </span>
              <div>
                <strong>Need a hand?</strong>
                <p>
                  Your waybill number can be found on your receipt or in your
                  shipment confirmation.
                </p>
              </div>
              <button
                className="text-button"
                onClick={() =>
                  setToast("Support is available at support@nenocourier.com")
                }
              >
                Contact support <ArrowRight size={13} />
              </button>
            </div>
          )}
        </section>
        <div className="tracking-feature-row">
          <div>
            <IconBadge>
              <Activity size={17} />
            </IconBadge>
            <span>
              <strong>Live updates</strong>
              <small>Know the moment anything changes</small>
            </span>
          </div>
          <div>
            <IconBadge tone="green">
              <ShieldCheck size={17} />
            </IconBadge>
            <span>
              <strong>Secure & reliable</strong>
              <small>Your parcel is in safe hands</small>
            </span>
          </div>
          <div>
            <IconBadge tone="orange">
              <MapPin size={17} />
            </IconBadge>
            <span>
              <strong>Across Kenya</strong>
              <small>Pickup and delivery through local stations</small>
            </span>
          </div>
        </div>
      </>
    );
  }

  function renderAnalytics() {
    function cashflowSortHeading(label: string, key: typeof cashflowSortKey) {
      return (
        <button
          className="sort-heading"
          onClick={() => {
            if (cashflowSortKey === key)
              setCashflowSortDirection((value) =>
                value === "asc" ? "desc" : "asc",
              );
            else {
              setCashflowSortKey(key);
              setCashflowSortDirection("asc");
            }
            setCashflowPage(1);
          }}
        >
          {label}
          <ArrowUpDown size={12} />
        </button>
      );
    }

    const exceptionCount = shipments.filter((shipment) =>
      ["Delayed", "Delivery attempted", "On hold", "Lost", "Damaged"].includes(
        shipment.status,
      ),
    ).length;
    const maxRouteCount = Math.max(
      1,
      ...shipmentMetrics.routeCounts.map(([, count]) => count),
    );
    const incomeEntries = cashflowEntries.filter(
      (entry) => entry.type === "Income",
    );
    const expenseEntries = cashflowEntries.filter(
      (entry) => entry.type === "Expense",
    );
    const totalIncome = incomeEntries.reduce(
      (sum, entry) => sum + entry.amount,
      0,
    );
    const totalExpenses = expenseEntries.reduce(
      (sum, entry) => sum + entry.amount,
      0,
    );
    const netOperatingResult = totalIncome - totalExpenses;
    const incomeByCategory = incomeCategories.map((category) => ({
      category,
      total: incomeEntries
        .filter((entry) => entry.category === category)
        .reduce((sum, entry) => sum + entry.amount, 0),
    }));
    const expensesByCategory = expenseCategories.map((category) => ({
      category,
      total: expenseEntries
        .filter((entry) => entry.category === category)
        .reduce((sum, entry) => sum + entry.amount, 0),
    }));
    const maxIncome = Math.max(
      1,
      ...incomeByCategory.map((entry) => entry.total),
    );
    const maxExpense = Math.max(
      1,
      ...expensesByCategory.map((entry) => entry.total),
    );
    const canRecordIncome = hasModuleAction("Income", ["create"]);
    const canRecordExpenses = hasModuleAction("Expenses", ["create"]);
    const cashflowTabs: DataTableTab[] = [
      {
        value: "All types",
        label: "All entries",
        count: cashflowEntries.length,
      },
      { value: "Income", label: "Income", count: incomeEntries.length },
      { value: "Expense", label: "Expenses", count: expenseEntries.length },
    ];
    return (
      <>
        <div className="welcome-row page-title-row">
          <div>
            <p className="eyebrow">Insights / Reports · Kenya · KES</p>
            <h1>Analytics & reports</h1>
            <p className="page-intro">
              Review Kenyan network activity, recorded income and operating
              expenses.
            </p>
          </div>
          <button className="button button-primary" onClick={exportAnalytics}>
            <Download size={16} /> Export report
          </button>
        </div>
        <section className="metrics-grid">
          <StatCard
            icon={Package}
            tag="Current records"
            label="Shipments processed"
            value={shipmentMetrics.total}
            unit="in workspace"
            caption="All saved shipment records"
            href="#analytics-summary"
          />
          <StatCard
            icon={Check}
            tone="green"
            tag="Current status"
            label="Delivered"
            value={shipmentMetrics.delivered}
            unit="shipments"
            caption="Marked delivered"
            href="#analytics-summary"
          />
          <StatCard
            icon={Truck}
            tone="orange"
            tag="Current status"
            label="In transit"
            value={shipmentMetrics.inTransit}
            unit="shipments"
            caption="Marked in transit"
            href="#analytics-summary"
          />
          <StatCard
            icon={Activity}
            tone="purple"
            tag="Current status"
            label="Exceptions"
            value={exceptionCount}
            unit="shipments"
            caption="Need operations follow-up"
            href="#analytics-summary"
          />
        </section>
        <section className="dashboard-grid analytics-grid">
          <article className="panel route-panel analytics-routes">
            <div className="panel-heading">
              <div>
                <h2>Route distribution</h2>
                <p>Shipment volume grouped by origin and destination</p>
              </div>
            </div>
            {shipmentMetrics.routeCounts.map(([route, count], index) => (
              <div className="route-performance" key={route}>
                <div className="route-rank">
                  {String(index + 1).padStart(2, "0")}
                </div>
                <div className="route-detail">
                  <div>
                    <strong>{route}</strong>
                    <span>
                      {count} {count === 1 ? "shipment" : "shipments"}
                    </span>
                  </div>
                  <div className="load-track">
                    <i style={{ width: `${(count / maxRouteCount) * 100}%` }} />
                  </div>
                </div>
                <strong className="route-percent">
                  {shipmentMetrics.total
                    ? `${Math.round((count / shipmentMetrics.total) * 100)}%`
                    : "0%"}
                </strong>
              </div>
            ))}
            {shipmentMetrics.routeCounts.length === 0 && (
              <p className="empty-chart">
                Route analysis will appear after shipments are added.
              </p>
            )}
          </article>
          <article className="panel analytics-status">
            <div className="panel-heading">
              <div>
                <h2>Operational status</h2>
                <p>Shipment counts for statuses in use</p>
              </div>
            </div>
            {shipmentStatuses
              .filter((status) =>
                shipments.some((shipment) => shipment.status === status),
              )
              .map((status) => {
                const count = shipments.filter(
                  (shipment) => shipment.status === status,
                ).length;
                return (
                  <div className="analytics-status-row" key={status}>
                    <span>
                      <StatusBadge status={status} />
                    </span>
                    <strong>{count}</strong>
                    <div className="load-track">
                      <i
                        style={{
                          width: `${(count / shipmentMetrics.total) * 100}%`,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            {shipmentMetrics.total === 0 && (
              <p className="empty-chart">
                Status insights will appear after shipments are added.
              </p>
            )}
          </article>
        </section>
        <section className="panel recent-panel" id="analytics-summary">
          <div className="panel-heading">
            <div>
              <h2>Shipment summary</h2>
              <p>
                Shipment charges are operational values and are not the same as
                confirmed income.
              </p>
            </div>
            <span className="analytics-period">Current records</span>
          </div>
          <div className="report-summary-grid">
            <div>
              <span>Total shipments</span>
              <strong>{shipmentMetrics.total}</strong>
              <small>Workspace records</small>
            </div>
            <div>
              <span>Delivered shipments</span>
              <strong>{shipmentMetrics.delivered}</strong>
              <small>Current status count</small>
            </div>
            <div>
              <span>Listed shipment value</span>
              <strong>
                {formatCurrency(
                  shipments.reduce((sum, item) => sum + item.amount, 0),
                )}
              </strong>
              <small>Sum of shipment charges</small>
            </div>
            <div>
              <span>Exceptions</span>
              <strong className="orange-number">{exceptionCount}</strong>
              <small>Need operations follow-up</small>
            </div>
          </div>
        </section>
        <section className="panel recent-panel cashflow-panel">
          <div className="panel-heading">
            <div>
              <h2>Income & operating expenses</h2>
              <p>
                Record and review income and standard operating costs in Kenyan
                shillings.
              </p>
            </div>
            {(canRecordIncome || canRecordExpenses) && (
              <div className="cashflow-actions">
                {canRecordIncome && (
                  <button
                    className="button button-outline button-small"
                    onClick={() => {
                      setCashflowType("Income");
                      setModal("cashflow");
                    }}
                  >
                    <Plus size={14} /> Add income
                  </button>
                )}
                {canRecordExpenses && (
                  <button
                    className="button button-primary button-small"
                    onClick={() => {
                      setCashflowType("Expense");
                      setModal("cashflow");
                    }}
                  >
                    <Plus size={14} /> Record expense
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="report-summary-grid cashflow-summary-grid">
            <div>
              <span>Recorded income</span>
              <strong>{formatCurrency(totalIncome)}</strong>
              <small>{incomeEntries.length} income entries</small>
            </div>
            <div>
              <span>Operating expenses</span>
              <strong>{formatCurrency(totalExpenses)}</strong>
              <small>{expenseEntries.length} expense entries</small>
            </div>
            <div>
              <span>Net operating result</span>
              <strong className={netOperatingResult < 0 ? "orange-number" : ""}>
                {formatCurrency(netOperatingResult)}
              </strong>
              <small>Income less recorded expenses</small>
            </div>
            <div>
              <span>Currency</span>
              <strong>KES</strong>
              <small>Kenyan shilling</small>
            </div>
          </div>
          <div className="cashflow-breakdown-grid">
            <article>
              <h3>Income by source</h3>
              {incomeByCategory.map(({ category, total }) => (
                <div className="cashflow-category-row" key={category}>
                  <div>
                    <span>{category}</span>
                    <strong>{formatCurrency(total)}</strong>
                  </div>
                  <i>
                    <b style={{ width: `${(total / maxIncome) * 100}%` }} />
                  </i>
                </div>
              ))}
            </article>
            <article>
              <h3>Standard expense categories</h3>
              {expensesByCategory.map(({ category, total }) => (
                <div className="cashflow-category-row" key={category}>
                  <div>
                    <span>{category}</span>
                    <strong>{formatCurrency(total)}</strong>
                  </div>
                  <i>
                    <b style={{ width: `${(total / maxExpense) * 100}%` }} />
                  </i>
                </div>
              ))}
            </article>
          </div>
          <div className="table-note">
            {filteredCashflowEntries.length} matching income and expense entries
          </div>
          <DataTable
            activeTab={cashflowTypeFilter}
            ariaLabel="Income and expense records"
            onTabChange={(value) => {
              setCashflowTypeFilter(value as typeof cashflowTypeFilter);
              setCashflowPage(1);
            }}
            tabs={cashflowTabs}
            toolbar={
              <div className="table-toolbar">
                <label className="search-field module-search">
                  <Search size={15} />
                  <input
                    aria-label="Search income and expense records"
                    placeholder="Search category, station or reference..."
                    value={cashflowSearch}
                    onChange={(event) => {
                      setCashflowSearch(event.target.value);
                      setCashflowPage(1);
                    }}
                  />
                </label>
                <div className="toolbar-actions">
                  <SearchableSelect
                    className="page-size-select"
                    hideLabel
                    label="Cashflow rows per page"
                    name="cashflow-page-size"
                    onChange={(value) => {
                      setCashflowPageSize(Number(value));
                      setCashflowPage(1);
                    }}
                    options={[10, 25, 50].map((size) => ({
                      value: String(size),
                      label: String(size),
                    }))}
                    value={String(cashflowPageSize)}
                  />
                </div>
              </div>
            }
            tableClassName="shipment-table cashflow-table"
          >
            <thead>
              <tr>
                <th>#</th>
                <th>{cashflowSortHeading("Date", "date")}</th>
                <th>Type</th>
                <th>{cashflowSortHeading("Category", "category")}</th>
                <th>{cashflowSortHeading("Station", "station")}</th>
                <th>Reference</th>
                <th>Description</th>
                <th>{cashflowSortHeading("Amount", "amount")}</th>
              </tr>
            </thead>
            <tbody>
              {cashflowPageRows.map((entry, index) => (
                <tr key={entry.id}>
                  <td>
                    {(visibleCashflowPage - 1) * cashflowPageSize + index + 1}
                  </td>
                  <td>{entry.date}</td>
                  <td>
                    <span
                      className={`cashflow-type ${entry.type.toLowerCase()}`}
                    >
                      {entry.type}
                    </span>
                  </td>
                  <td>{entry.category}</td>
                  <td>{entry.station}</td>
                  <td>{entry.reference}</td>
                  <td>{entry.description}</td>
                  <td className="strong-cell">
                    {formatCurrency(entry.amount)}
                  </td>
                </tr>
              ))}
              {!cashflowPageRows.length && (
                <tr>
                  <td className="empty-row" colSpan={8}>
                    <TableEmptyState
                      icon={CircleDollarSign}
                      title="No entries match these filters"
                      description="Try adjusting the date, category, station, or search filters."
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </DataTable>
          <div className="table-pagination">
            <span>
              Showing{" "}
              <strong>
                {filteredCashflowEntries.length
                  ? (visibleCashflowPage - 1) * cashflowPageSize + 1
                  : 0}
                –
                {Math.min(
                  visibleCashflowPage * cashflowPageSize,
                  filteredCashflowEntries.length,
                )}
              </strong>{" "}
              of <strong>{filteredCashflowEntries.length}</strong> entries
            </span>
            <div>
              <button
                className="pagination-button"
                disabled={visibleCashflowPage === 1}
                onClick={() => setCashflowPage(visibleCashflowPage - 1)}
              >
                <ChevronLeft size={14} /> Previous
              </button>
              <span className="page-count">
                {visibleCashflowPage} / {cashflowPageCount}
              </span>
              <button
                className="pagination-button"
                disabled={visibleCashflowPage === cashflowPageCount}
                onClick={() => setCashflowPage(visibleCashflowPage + 1)}
              >
                Next <ChevronRight size={14} />
              </button>
            </div>
          </div>
          <p className="cashflow-disclaimer">
            Financial entries are managed by this workspace. Manually recorded
            shipment payments have not been independently verified by a payment provider.
          </p>
        </section>
      </>
    );
  }

  function renderNotifications() {
    return (
      <>
        <div className="welcome-row page-title-row">
          <div>
            <p className="eyebrow">Workspace / Updates</p>
            <h1>Notifications</h1>
            <p className="page-intro">
              Stay on top of shipment activity and things that need your
              attention.
            </p>
          </div>
          <button className="button button-outline" onClick={markAllRead}>
            <CheckCheck size={16} /> Mark all as read
          </button>
        </div>
        <section className="panel notifications-panel">
          <div className="notifications-head">
            <span>
              Today <i>{notices.length}</i>
            </span>
            <button className="text-button" onClick={markAllRead}>
              Clear unread <ArrowRight size={13} />
            </button>
          </div>
          {notices.map((notice) => (
            <button
              type="button"
              className={`notification-row ${notice.unread ? "unread" : ""}`}
              key={notice.id}
              onClick={() => openNotice(notice)}
              aria-label={`Open notification: ${notice.title}`}
            >
              <IconBadge
                tone={
                  notice.kind === "arrival"
                    ? "blue"
                    : notice.kind === "delay"
                      ? "orange"
                      : "green"
                }
              >
                {notice.kind === "arrival" ? (
                  <Package size={17} />
                ) : notice.kind === "delay" ? (
                  <Clock3 size={17} />
                ) : (
                  <Check size={17} />
                )}
              </IconBadge>
              <div className="notification-content">
                <strong>{notice.title}</strong>
                <p>{notice.detail}</p>
                <span>{notice.time}</span>
              </div>
              {notice.unread && <i className="unread-dot" />}
            </button>
          ))}
          {notices.length === 0 && (
            <div className="empty-notices">
              <Bell size={24} />
              <strong>You&apos;re all caught up</strong>
              <span>New updates will appear here.</span>
            </div>
          )}
        </section>
      </>
    );
  }

  function renderRolesPermissions() {
    const assignedRoleLabel = tenantRoleLabel(user.tenantRole, user.stationScope, user.stationId);
    const permittedGroups = isSuperAdmin || canManageTenantAccess
      ? moduleGroups.map((group) => group.key)
      : (defaultRolePermissions[activeRole] ?? []);
    const writableGroups = isSuperAdmin || canManageTenantAccess
      ? moduleGroups.map((group) => group.key)
      : (defaultRoleWritePermissions[activeRole] ?? []);
    const hasCustomPermissions = user.permissionMap !== null;
    return (
      <>
        <div className="welcome-row page-title-row">
          <div>
            <p className="eyebrow">Administration / Access control</p>
            <h1>Roles & permissions</h1>
            <p className="page-intro">
              Review your role, organization or station scope, and resource actions.
            </p>
          </div>
          <span className="select-button role-selector">
            <Users size={15} />
            Signed in as {assignedRoleLabel}
            {user.stationScope === "station" && currentStation
              ? ` · ${currentStation.name}`
              : user.stationScope === "headquarters"
                ? " · HQ / organization-wide"
                : ""}
          </span>
        </div>
        <div className="permission-warning">
          <ShieldCheck size={17} />
          <div>
            <strong>Role access is managed by the organization</strong>
            <span>
              This page is read-only. Organization administrators can edit per-resource access
              from an employee profile; authorization controls enforce every permitted action.
            </span>
          </div>
        </div>
        <section className="panel permission-panel">
          <div className="panel-heading">
            <div>
              <h2>{assignedRoleLabel} · workspace access</h2>
              <p>
                {hasCustomPermissions
                  ? "Explicit resource permissions are authoritative for your account."
                  : "No custom map is set; this account uses the existing role preset."}
              </p>
            </div>
            <StatusBadge status={hasCustomPermissions ? "Custom access" : "Role preset"} />
          </div>
          <div className="permission-table">
            {hasCustomPermissions
              ? modules.map((resource) => (
                <div className="permission-row" key={resource.key}>
                  <span>
                    <strong>{resource.title}</strong>
                    <small>{moduleGroups.find((group) => group.key === resource.groupKey)?.title}</small>
                  </span>
                  {(["view", "create", "update", "delete"] as const).map((action) => (
                    <label className="permission-toggle" key={action}>
                      {action[0].toUpperCase() + action.slice(1)}
                      <input
                        type="checkbox"
                        checked={user.permissionMap?.[resource.key]?.includes(action) ?? false}
                        disabled
                        readOnly
                      />
                    </label>
                  ))}
                </div>
              ))
              : moduleGroups.map((group) => (
              <div className="permission-row" key={group.key}>
                <span>
                  <strong>{group.title}</strong>
                  <small>{group.items.length} pages</small>
                </span>
                <label className="permission-toggle">
                  Read
                  <input
                    type="checkbox"
                    checked={permittedGroups.includes(group.key)}
                    disabled
                    readOnly
                  />
                </label>
                <label className="permission-toggle">
                  Write
                  <input
                    type="checkbox"
                    checked={writableGroups.includes(group.key)}
                    disabled
                    readOnly
                  />
                </label>
              </div>
            ))}
          </div>
          {isSuperAdmin && (
            <div className="modal-info">
              <ShieldCheck size={15} />
              <span>Super administrators retain full workspace access.</span>
            </div>
          )}
        </section>
      </>
    );
  }

  function renderSettings() {
    const settingsSections = [
      {
        title: "General" as const,
        icon: Settings,
        description: "Workspace profile and preferences",
      },
      {
        title: "Team & access" as const,
        icon: Users,
        description: "People and permissions",
      },
      {
        title: "Notifications" as const,
        icon: Bell,
        description: "In-app and delivery channels",
      },
      {
        title: "Security" as const,
        icon: ShieldCheck,
        description: "Access and account security",
      },
    ];
    return (
      <>
        <div className="welcome-row page-title-row">
          <div>
            <p className="eyebrow">Workspace / Preferences</p>
            <h1>Settings</h1>
            <p className="page-intro">
              Manage workspace preferences, access and notifications.
            </p>
          </div>
        </div>
        <div className="settings-layout settings-shell">
          <aside className="panel settings-menu" aria-label="Settings sections">
            <span className="settings-menu-label">PREFERENCES</span>
            {settingsSections.map(
              ({ title, icon: SectionIcon, description }) => (
                <button
                  key={title}
                  className={`settings-link ${settingsSection === title ? "selected" : ""}`}
                  aria-current={settingsSection === title ? "page" : undefined}
                  onClick={() => setSettingsSection(title)}
                  title={description}
                >
                  <SectionIcon size={18} />
                  <span>
                    <strong>{title}</strong>
                    <small>{description}</small>
                  </span>
                  <ChevronRight size={15} />
                </button>
              ),
            )}
            <div className="settings-menu-note">
              <ShieldCheck size={16} />
              <span>
                Workspace preferences
                <br />
                Saved on this device.
              </span>
            </div>
          </aside>
          <section className="panel settings-content">
            {settingsSection === "General" && (
              <>
                <div className="settings-section-head">
                  <span className="eyebrow">GENERAL</span>
                  <h2>Workspace profile</h2>
                  <p>Company details and regional display preferences.</p>
                </div>
                <div className="company-profile">
                  <div className="company-mark">
                    {user.tenantName.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <strong>{user.tenantName}</strong>
                    <span>Business workspace · Kenya</span>
                  </div>
                  <span className="settings-status">Active</span>
                </div>
                <div className="settings-section-head settings-subhead">
                  <h2>Regional preferences</h2>
                  <p>
                    Defaults used to format dates and shipment values in this
                    browser.
                  </p>
                </div>
                <div className="settings-two-fields">
                  <SearchableSelect
                    className="settings-field"
                    name="settings-region"
                    label="Default region"
                    value={defaultRegion}
                    disabled
                    options={[{ value: "Kenya", label: "Kenya" }]}
                  />
                  <SearchableSelect
                    className="settings-field"
                    name="settings-currency"
                    label="Currency display"
                    value={displayCurrency}
                    disabled
                    options={[
                      {
                        value: "KES · Kenyan Shilling",
                        label: "KES · Kenyan Shilling",
                      },
                    ]}
                  />
                </div>
                <div className="settings-info-card">
                  <span className="settings-info-icon">
                    <Building2 size={18} />
                  </span>
                  <div>
                    <strong>Workspace data is securely managed</strong>
                    <p>
                      Shipment, station, finance and operational records are
                      managed securely for {user.tenantName}. Regional preferences
                      and panel layout stay in this browser.
                    </p>
                  </div>
                </div>
              </>
            )}
            {settingsSection === "Team & access" && (
              <>
                <div className="settings-section-head">
                  <span className="eyebrow">TEAM & ACCESS</span>
                  <h2>Workspace members</h2>
                  <p>
                    Invite real users to this workspace and manage access by
                    role.
                  </p>
                </div>
                {teamError && (
                  <div className="form-message form-message-error" role="alert">
                    {teamError}
                  </div>
                )}
                {teamNotice && (
                  <div
                    className="form-message form-message-success"
                    role="status"
                  >
                    {teamNotice}
                  </div>
                )}
                {["tenant_owner", "admin"].includes(user.tenantRole) ||
                isSuperAdmin ? (
                  <form
                    className="team-invite-form"
                    onSubmit={(event) => void inviteTeamMember(event)}
                  >
                    <label>
                      Full name
                      <input
                        value={inviteName}
                        onChange={(event) => setInviteName(event.target.value)}
                        minLength={2}
                        maxLength={120}
                        required
                        placeholder="Team member name"
                      />
                    </label>
                    <label>
                      Email address
                      <input
                        type="email"
                        value={inviteEmail}
                        onChange={(event) => setInviteEmail(event.target.value)}
                        required
                        placeholder="name@company.com"
                      />
                    </label>
                    <SearchableSelect
                      className="team-role-select"
                      label="Workspace role"
                      name="invite-role"
                      onChange={(value) =>
                        setInviteRole(value as typeof inviteRole)
                      }
                      options={tenantTeamRoles.map(([value, label]) => ({
                        value,
                        label,
                      }))}
                      value={inviteRole}
                    />
                    <button
                      className="button button-primary"
                      type="submit"
                      disabled={teamSaving}
                    >
                      {teamSaving ? <Clock3 size={15} /> : <Plus size={15} />}{" "}
                      Send invitation
                    </button>
                  </form>
                ) : (
                  <div className="settings-info-card">
                    <span className="settings-info-icon">
                      <ShieldCheck size={18} />
                    </span>
                    <div>
                      <strong>Administrator access required</strong>
                      <p>
                        Ask a workspace administrator to invite team members.
                      </p>
                    </div>
                  </div>
                )}
                <div className="settings-team-section-title">
                  <h3>Active workspace members</h3>
                  <button
                    className="text-button"
                    onClick={() => void refreshTeam()}
                    disabled={teamLoading}
                  >
                    Refresh
                  </button>
                </div>
                <div className="settings-team-list">
                  {teamData.members.map((person) => (
                    <div className="team-row" key={person.id}>
                      <span className="avatar">
                        {initialFor(person.full_name)}
                      </span>
                      <div>
                        <strong>{person.full_name}</strong>
                        <span>{person.email}</span>
                      </div>
                      <span
                        className={`role-pill ${person.status !== "active" ? "inactive" : ""}`}
                      >
                        {tenantRoleLabel(person.role, person.station_scope, person.station_id)}
                        {person.station_name ? ` · ${person.station_name}` : ""}
                        {" · "}{person.status}
                      </span>
                      {person.role === "station_agent" && (
                        <SearchableSelect
                          className="team-station-assignment"
                          label={`Station for ${person.full_name}`}
                          name={`station-assignment-${person.id}`}
                          placeholder="Unassigned"
                          disabled={teamSaving || person.status !== "active"}
                          value={person.station_id ?? ""}
                          onChange={(stationId) =>
                            void assignStationMember(
                              person.id,
                              stationId || null,
                            )
                          }
                          options={stations.flatMap((station) =>
                            station.id && station.status !== "Closed"
                              ? [{ value: station.id, label: station.name }]
                              : [],
                          )}
                        />
                      )}
                    </div>
                  ))}
                  {!teamLoading && !teamData.members.length && (
                    <div className="empty-notices">
                      <Users size={20} />
                      <span>No workspace members were returned.</span>
                    </div>
                  )}
                  {teamLoading && (
                    <div className="empty-notices">
                      <Clock3 size={20} />
                      <span>Loading workspace members...</span>
                    </div>
                  )}
                </div>
                <div className="settings-team-section-title">
                  <h3>Pending invitations</h3>
                </div>
                <div className="settings-team-list">
                  {teamData.invitations.map((invite) => (
                    <div className="team-row" key={invite.id}>
                      <span className="avatar invite-avatar">
                        <Clock3 size={15} />
                      </span>
                      <div>
                        <strong>{invite.full_name}</strong>
                        <span>
                          {invite.email} · Expires{" "}
                          {formatKenyanDate(new Date(invite.expires_at))}
                        </span>
                      </div>
                      <span className="role-pill pending">
                        {tenantRoleLabel(invite.tenant_role, invite.station_scope, invite.station_id)}
                        {invite.station_name ? ` · ${invite.station_name}` : ""}
                        {" · pending"}
                      </span>
                      {(["tenant_owner", "admin"].includes(user.tenantRole) ||
                        isSuperAdmin) && (
                        <button
                          className="icon-button team-revoke-button"
                          aria-label={`Revoke invitation for ${invite.email}`}
                          title="Revoke invitation"
                          disabled={teamSaving}
                          onClick={() => void revokeTeamInvitation(invite.id)}
                        >
                          <X size={15} />
                        </button>
                      )}
                    </div>
                  ))}
                  {!teamLoading && !teamData.invitations.length && (
                    <p className="settings-empty-copy">
                      No pending invitations.
                    </p>
                  )}
                </div>
                <div className="settings-action-card">
                  <div>
                    <strong>Role-based access</strong>
                    <p>Review which workspaces each role can read or update.</p>
                  </div>
                  <button
                    className="button button-primary"
                    onClick={() => navigate("Roles & Permissions")}
                  >
                    View role access <ArrowRight size={15} />
                  </button>
                </div>
              </>
            )}
            {settingsSection === "Notifications" && (
              <>
                <div className="settings-section-head">
                  <span className="eyebrow">NOTIFICATIONS</span>
                  <h2>Notification channels</h2>
                  <p>Delivery status for workspace notification channels.</p>
                </div>
                <div className="settings-channel-list">
                  <article>
                    <span className="settings-channel-icon">
                      <Bell size={18} />
                    </span>
                    <div>
                      <strong>In-app notifications</strong>
                      <p>
                        Shipment arrivals, delays and delivery updates appear in
                        the workspace.
                      </p>
                    </div>
                    <span className="settings-status">Available</span>
                  </article>
                  <article>
                    <span className="settings-channel-icon muted">
                      <Zap size={18} />
                    </span>
                    <div>
                      <strong>Email and SMS</strong>
                      <p>
                        Email notices are sent through Resend when configured.
                        SMS notices remain safely queued until an SMS provider
                        is connected.
                      </p>
                    </div>
                    <span className="settings-status">Email via Resend</span>
                  </article>
                </div>
                {emailDispatchMessage && (
                  <div className="form-message" role="status">
                    {emailDispatchMessage}
                  </div>
                )}
                {(["tenant_owner", "admin", "manager", "operations"].includes(
                  user.tenantRole,
                ) ||
                  isSuperAdmin) && (
                  <button
                    className="button button-outline settings-notice-action"
                    onClick={() => void dispatchQueuedEmail()}
                    disabled={emailDispatching}
                  >
                    <Zap size={16} />
                    {emailDispatching
                      ? "Sending queued email..."
                      : "Send pending email notices"}
                  </button>
                )}
                <button
                  className="button button-outline settings-notice-action"
                  onClick={markAllRead}
                >
                  <CheckCheck size={16} /> Mark all notifications as read
                </button>
              </>
            )}
            {settingsSection === "Security" && (
              <>
                <div className="settings-section-head">
                  <span className="eyebrow">SECURITY</span>
                  <h2>Access and account security</h2>
                  <p>
                    Review the account protections and access policy for this
                    workspace.
                  </p>
                </div>
                <div className="settings-security-card">
                  <span className="settings-security-icon">
                    <ShieldCheck size={20} />
                  </span>
                  <div>
                    <strong>Server-enforced sign-in is active</strong>
                    <p>
                      Workspace sessions, role checks and password recovery are
                      managed by Cargo360. Role access is displayed in a
                      read-only policy view.
                    </p>
                  </div>
                </div>
                <div className="settings-action-card">
                  <div>
                    <strong>Permission controls</strong>
                    <p>
                      Review the workspace access associated with your role.
                    </p>
                  </div>
                  <button
                    className="button button-primary"
                    onClick={() => navigate("Roles & Permissions")}
                  >
                    Review permissions <ArrowRight size={15} />
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      </>
    );
  }

  function renderPage() {
    const requestedModule = activeModuleKey
      ? moduleByKey.get(activeModuleKey)
      : moduleByTitle.get(activePage);
    if (
      requestedModule?.groupKey === "driver-workspace" &&
      user.tenantRole !== "driver"
    ) {
      return (
        <section className="panel permission-denied">
          <ShieldCheck size={24} />
          <h1>Driver account required</h1>
          <p>Driver Workspace is available only to driver accounts.</p>
          <button
            className="button button-outline"
            onClick={() => navigate("Command Centre", "workspace")}
          >
            Return to workspace
          </button>
        </section>
      );
    }

    if (selectedShipment) {
      const shipment =
        shipments.find((item) => item.id === selectedShipment.id) ??
        selectedShipment;
      return (
        <section className="panel detail-panel">
          <button
            className="back-link"
            onClick={() => setSelectedShipment(null)}
          >
            <ChevronLeft size={16} /> Back to{" "}
            {activePage === "Overview" ? "overview" : "shipments"}
          </button>
          <div className="detail-heading">
            <div>
              <span className="eyebrow">SHIPMENT DETAILS</span>
              <h1>{shipment.id}</h1>
              <p>Created {shipment.date}</p>
            </div>
            <StatusBadge status={shipment.status} />
          </div>
          <div className="detail-route">
            <div>
              <span>FROM</span>
              <strong>{shipment.from}</strong>
              <small>{shipment.sender}</small>
            </div>
            <div className="route-line">
              <i />
              <ArrowRight size={16} />
              <i />
            </div>
            <div>
              <span>TO</span>
              <strong>{shipment.to}</strong>
              <small>{shipment.recipient}</small>
            </div>
          </div>
          <div className="detail-summary">
            <div>
              <span>Service</span>
              <strong>{shipment.service}</strong>
            </div>
            <div>
              <span>Amount</span>
              <strong>{formatCurrency(shipment.amount)}</strong>
            </div>
            <div>
              <span>Pickup station</span>
              <strong>{shipment.station}</strong>
            </div>
            <div>
              <span>Waybill</span>
              <strong>{shipment.id}</strong>
            </div>
          </div>
          <div className="detail-actions">
            <button
              className="button button-outline"
              onClick={() => showTracking(shipment.id)}
            >
              <Eye size={16} /> Public tracking view
            </button>
            <button
              className="button button-outline"
              onClick={() => openShipmentLabel(shipment)}
            >
              <Printer size={16} /> Generate shipping label
            </button>
            {!isStationAgent ? (
              <SearchableSelect
                className="detail-status-select"
                disabled={!hasModuleAction("Shipments & Consignments", ["update"])}
                hideLabel
                label="Update shipment status"
                name={`shipment-status-${shipment.id}`}
                onChange={(value) =>
                  void updateShipmentStatus(
                    shipment.id,
                    value as ShipmentStatus,
                  )
                }

                options={[
                  shipment.status,
                  ...shipmentStatusTransitions[shipment.status],
                ].map((status) => ({ value: status, label: status }))}
                value={shipment.status}
              />
            ) : (
              <span className="muted-cell">
                Use the station workflow to update this shipment.
              </span>
            )}
          </div>
          <div className="detail-history">
            <h2>Shipment history</h2>
            <div className="timeline">
              {shipment.events.map((event, index) => (
                <div
                  className={`timeline-event ${index === 0 ? "latest" : ""}`}
                  key={`${event.status}-${event.time}`}
                >
                  <span className="timeline-dot">{index === 0 && <i />}</span>
                  <div>
                    <div className="timeline-event-heading">
                      <strong>{event.status}</strong>
                      <span>{event.time}</span>
                    </div>
                    <p>{event.detail}</p>
                    <span className="timeline-location">
                      <MapPin size={12} />
                      {event.location}
                      {event.actor ? ` · ${event.actor}` : ""}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      );
    }
    if ((activePage === "Overview" || activePage === "Command Centre")
      && !hasModulePermission("Command Centre", "view")) {
      return renderPermissionDenied(
        "This account has no Command Centre access. Ask an organization administrator to configure your resource permissions.",
      );
    }
    if (activePage === "Overview" || activePage === "Command Centre")
      return renderOverview();
    if (activePage === "Shipments" || activePage === "Shipments & Consignments") {
      return hasModulePermission("Shipments & Consignments", "view")
        ? renderShipments()
        : renderPermissionDenied("Ask an organization administrator to grant shipment access.");
    }
    if (
      ["Pickup stations", "All Stations", "Station Overview"].includes(
        activePage,
      )
    ) {
      const stationResource = activePage === "Station Overview" ? "Station Overview" : "All Stations";
      return hasModulePermission(stationResource, "view")
        ? renderStations()
        : renderPermissionDenied("Ask an organization administrator to grant station access.");
    }
    if (
      activePage === "Track shipment" ||
      activePage === "Public Shipment Tracking"
    ) {
      return hasModulePermission("Public Shipment Tracking", "view")
        ? renderTracking()
        : renderPermissionDenied("Ask an organization administrator to grant tracking access.");
    }
    if (activePage === "Analytics" || activePage === "Business Intelligence") {
      return hasModulePermission("Business Intelligence", "view")
        ? renderAnalytics()
        : renderPermissionDenied("Ask an organization administrator to grant analytics access.");
    }
    if (activePage === "Notifications") {
      return isStationLevelUser(user) || hasModulePermission("Notification Settings", "view")
        ? renderNotifications()
        : renderPermissionDenied("Ask an organization administrator to configure notification access.");
    }
    if (activePage === "Settings") return renderSettings();
    if (activePage === "Support tickets") {
      return hasModulePermission("Complaints & Support", "view")
        ? <TenantSupportTickets tenantName={user.tenantName} />
        : renderPermissionDenied("Ask an organization administrator to configure support access.");
    }
    if (activePage === "Roles & Permissions" && canManageTenantAccess) return renderRolesPermissions();

    const entry = activeModuleKey
      ? moduleByKey.get(activeModuleKey)
      : moduleByTitle.get(activePage);
    if (!entry) {
      return hasModulePermission("Command Centre", "view")
        ? renderOverview()
        : renderPermissionDenied("Ask an organization administrator to grant workspace access.");
    }
    const mayViewEntry = hasModulePermission(entry.title, "view");
    if (!mayViewEntry) {
      return (
        <section className="panel permission-denied">
          <ShieldCheck size={24} />
          <h1>Access not granted</h1>
          <p>
            The {activeRole} role does not currently have access to{" "}
            {entry.groupTitle}.
          </p>
          {canManageTenantAccess && (
            <button
              className="button button-outline"
              onClick={() => navigate("Roles & Permissions")}
            >
              Review role permissions
            </button>
          )}
        </section>
      );
    }

    if (
      [
        "Dispatch & Manifests",
        "Receivable",
        "Collection",
        "Inter-Station Transfers",
        "Deliveries",
        "Exceptions & Claims",
        "Returns Management",
        "Station Reconciliation",
      ].includes(entry.title)
    ) {
      return (
        <OperationalWorkspace
          key={entry.key}
          module={entry}
          shipments={shipments}
          stations={stations}
          manifests={manifests}
          deliveries={deliveries}
          canWrite={
            hasModuleWriteAccess(entry.title)
              && (!isStationAgent
                || [
                  "Dispatch & Manifests",
                  "Receivable",
                  "Collection",
                  "Inter-Station Transfers",
                  "Returns Management",
                ].includes(entry.title))
          }
          activeRole={activeRole}
          stationScoped={isStationScoped}
          currentStation={currentStation}
          stationAssignmentError={stationAssignmentError}
          vehicles={vehicles}
          onTransition={updateShipmentStatus}
          onCreateManifest={createManifest}
          onManifestAction={updateManifest}
          onBulkStationAction={updateStationShipments}
          onCreateDelivery={createDeliveryAssignment}
          onDeliveryAction={updateDeliveryAssignment}
          onNotify={setToast}
        />
      );
    }

    if (entry.title === "Connected Devices") {
      return <ConnectedDevicesView />;
    }

    return (
      <ModuleWorkspace
        key={entry.key}
        module={entry}
        records={moduleRecords}
        inventoryStockLevels={inventoryStockLevels}
        cashflowEntries={cashflowEntries}
        stations={stations}
        shipments={shipments}
        manifests={manifests}
        canWrite={hasModuleWriteAccess(entry.title)}
        canManagePermissions={canManageTenantAccess}
        onCreate={(record) => saveModuleRecord(record, "POST")}
        onUpdate={(record) => saveModuleRecord(record, "PATCH")}
        onDelete={deleteModuleRecord}
        onCreateInvoiceFromQuotation={createInvoiceFromQuotation}
        onRecordCashflow={(type) => {
          setCashflowType(type);
          setModal("cashflow");
        }}
        onInviteDriver={inviteDriver}
        onManifestAction={updateManifest}
        onNotify={setToast}
        onTrack={(waybill) =>
          router.push(
            `/${user.tenantPublicId}/track/${encodeURIComponent(waybill.trim().toUpperCase())}`,
          )
        }
      />
    );
  }

  const navIcons: Record<string, typeof Activity> = {
    workspace: Activity,
    "courier-operations": Truck,
    "station-management": Warehouse,
    "customers-crm": Users,
    "fleet-transport": Truck,
    "sales-billing": FileText,
    "finance-accounting": Activity,
    procurement: Box,
    "inventory-assets": Package,
    "human-resources": Users,
    payroll: FileText,
    "documents-workflows": FileText,
    "reports-analytics": Activity,
    integrations: Zap,
    administration: ShieldCheck,
  };
  const visibleNavGroups = moduleGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        const navModule = modules.find((module) =>
          module.title === item && module.groupKey === group.key,
        );
        if (canManageTenantAccess) return true;
        return navModule ? hasModulePermission(navModule.title, "view") : false;
      }),
    }))
    .filter((group) =>
      !group.standalone
      && group.items.length > 0
      && (group.key !== "driver-workspace" || user.tenantRole === "driver"),
    );
  const canViewDevicePresence = hasModulePermission("Connected Devices", "view");
  const workspaceCrumb = {
    label: "Home",
    onClick: () => navigate("Command Centre", "workspace"),
  };
  const currentPageCrumb = {
    label: activePage,
    onClick: selectedShipment
      ? () => navigate(activePage, currentModule?.groupKey)
      : undefined,
  };
  const breadcrumbItems: { label: string; onClick?: () => void }[] =
    selectedShipment
      ? [
          workspaceCrumb,
          {
            label: currentModule
              ? currentModule.groupTitle
              : "Courier Ops",
          },
          currentPageCrumb,
          { label: "Shipment details" },
        ]
      : currentModule
        ? [
            workspaceCrumb,
            ...(currentModule.groupKey === "workspace"
              ? []
              : [
                  {
                    label:
                      currentModule.groupTitle,
                  },
                ]),
            {
              label: currentModule.title,
            },
          ]
        : [workspaceCrumb, { label: activePage }];
  const shellStyle = {
    "--sidebar-width": `${sidebarCollapsed ? 76 : sidebarWidth}px`,
  } as CSSProperties;

  if (moduleByKey.get(initialModuleKey ?? "")?.standalone) {
    return (
      <div
        className={`standalone-portal-page ${appearance.theme === "dark" ? "theme-dark" : ""}`}
      >
        {isStationScoped && workspaceLoaded && !currentStation && (
          <div className="form-message form-message-error" role="status">
            {stationAssignmentError ??
              "This station account is not assigned to a station. Ask a workspace administrator to assign one."}
          </div>
        )}
        {renderPage()}
        {modal === "shipment" && (
          <ShipmentCreateModal
            stations={destinationStations}
            isSubmitting={isShipmentSubmitting}
            fixedOriginStation={isStationScoped ? currentStation?.name : undefined}
            stationAssignmentRequired={isStationScoped && !currentStation}
            onClose={() => setModal(null)}
            onSubmit={addShipment}
          />
        )}
        {shipmentLabel && (
          <ShipmentLabelModal
            shipment={shipmentLabel}
            onClose={() => setShipmentLabel(null)}
          />
        )}
        {toast && (
          <div className="toast-message" role="status">
            <span>
              <Check size={15} />
            </span>
            {toast}
            <button aria-label="Dismiss message" onClick={() => setToast("")}>
              <X size={15} />
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`app-shell flex min-h-screen min-w-0 ${mobileNavOpen ? "nav-open" : ""} ${sidebarCollapsed ? "sidebar-collapsed" : ""} ${sidebarResizing ? "sidebar-resizing" : ""} ${appearance.theme === "dark" ? "theme-dark" : ""} ${appearance.darkSidebar || appearance.theme === "dark" ? "sidebar-dark" : ""}`}
      style={shellStyle}
    >
      {mobileNavOpen && (
        <button
          className="mobile-backdrop"
          aria-label="Close navigation"
          onClick={() => setMobileNavOpen(false)}
        />
      )}
      <aside className="sidebar fixed inset-y-0 left-0 z-20 flex shrink-0 flex-col">
        <div className="brand-lockup">
          <img
            className="brand-lockup-mark"
            src="/cargo360-icon.svg"
            alt=""
            width={34}
            height={34}
          />
          <div>
            <strong>Cargo360</strong>
            <small>BY SILVA VALLEY TECHNOLOGIES</small>
          </div>
          <button
            className="sidebar-collapse"
            aria-label={
              sidebarCollapsed ? "Expand navigation" : "Collapse navigation"
            }
            title={
              sidebarCollapsed ? "Expand navigation" : "Collapse navigation"
            }
            onClick={() => setSidebarCollapsed((current) => !current)}
          >
            {sidebarCollapsed ? (
              <ChevronRight size={18} />
            ) : (
              <ChevronLeft size={18} />
            )}
          </button>
        </div>
        <nav className="primary-nav flex min-h-0 flex-1 flex-col overflow-y-auto">
          {visibleNavGroups.map((group) => {
            const GroupIcon = navIcons[group.key] ?? Activity;
            const isExpanded = expandedGroup === group.key;
            return (
              <div
                className="nav-group"
                key={group.key}
                onMouseLeave={() => {
                  if (sidebarCollapsed)
                    setExpandedGroup((current) =>
                      current === group.key ? "" : current,
                    );
                }}
              >
                <button
                  className={`nav-group-toggle ${isExpanded ? "expanded" : ""}`}
                  aria-expanded={isExpanded}
                  title={group.title}
                  onClick={() => toggleGroup(group.key)}
                >
                  <GroupIcon size={16} />
                  <span>{group.title}</span>
                  <ChevronDown size={14} />
                </button>
                {isExpanded && (
                  <div className="nav-group-items">
                    {group.items
                      .filter((item) => item !== "Connected Devices" || canViewDevicePresence)
                      .map((item) => {
                      const navModule = modules.find(
                        (module) =>
                          module.title === item &&
                          module.groupKey === group.key,
                      );
                      const selected =
                        (navModule
                          ? activeModuleKey === navModule.key
                          : activePage === item) && !selectedShipment;
                      return (
                        <button
                          key={`${group.key}-${item}`}
                          title={navModule ? descriptionFor(navModule) : item}
                          className={`nav-item ${selected ? "active" : ""}`}
                          onClick={() => navigate(item, group.key)}
                        >
                          <span>{item}</span>
                          {item === "Shipments & Consignments" && (
                            <i className="nav-count">{shipments.length}</i>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
          <div className="nav-group utility-nav">
            <span className="nav-label">WORKSPACE TOOLS</span>
            <button
              className={`nav-item ${activePage === "Support tickets" ? "active" : ""}`}
              title="View support requests and service conversations"
              onClick={() => navigate("Support tickets")}
            >
              <CircleHelp size={16} />
              <span>Support tickets</span>
            </button>
            <button
              className={`nav-item ${activePage === "Settings" ? "active" : ""}`}
              title="Manage workspace preferences and configuration"
              onClick={() => navigate("Settings")}
            >
              <Settings size={16} />
              <span>Settings</span>
            </button>
          </div>
        </nav>
        <div
          className="sidebar-resize-handle"
          role="separator"
          aria-label="Resize navigation panel"
          aria-orientation="vertical"
          aria-valuemin={sidebarCollapsed ? 76 : sidebarCollapseThreshold}
          aria-valuemax={380}
          aria-valuenow={sidebarCollapsed ? 76 : sidebarWidth}
          aria-valuetext={
            sidebarCollapsed ? "Collapsed" : `${sidebarWidth} pixels`
          }
          tabIndex={0}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            setSidebarResizing(true);
          }}
          onPointerUp={() => setSidebarResizing(false)}
          onPointerCancel={() => setSidebarResizing(false)}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft" && !sidebarCollapsed) {
              if (sidebarWidth <= sidebarCollapseThreshold + 12)
                setSidebarCollapsed(true);
              else
                setSidebarWidth((current) =>
                  Math.max(sidebarCollapseThreshold, current - 12),
                );
            }
            if (event.key === "ArrowRight") {
              if (sidebarCollapsed) setSidebarCollapsed(false);
              setSidebarWidth((current) =>
                Math.min(
                  380,
                  Math.max(
                    sidebarCollapseThreshold,
                    current + (sidebarCollapsed ? 0 : 12),
                  ),
                ),
              );
            }
          }}
        />
      </aside>
      <main className="main-column min-w-0">
        <header className="topbar sticky top-0 z-10 flex min-w-0 items-center">
          <div className="topbar-left">
            <button
              className="mobile-menu icon-button"
              aria-label="Open navigation"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu size={20} />
            </button>
            <div className="workspace-menu-wrap" ref={workspaceMenuRef}>
              <button
                className="header-workspace-switch"
                aria-haspopup="menu"
                aria-expanded={workspaceMenuOpen}
                onClick={() => setWorkspaceMenuOpen((current) => !current)}
              >
                <OrganizationWorkspaceLogo
                  tenantName={user.tenantName}
                  tenantSlug={user.tenantSlug}
                />
                <span>
                  <strong>{user.tenantName}</strong>
                  <small>{workspaceScopeLabel}</small>
                </span>
                <ChevronDown size={15} />
              </button>
              {workspaceMenuOpen && (
                <div
                  className="header-dropdown workspace-dropdown"
                  role="menu"
                  aria-label="Select workspace"
                >
                  <span className="dropdown-kicker">YOUR WORKSPACE</span>
                  <button
                    className="workspace-option selected"
                    role="menuitem"
                    onClick={() => setWorkspaceMenuOpen(false)}
                  >
                    <OrganizationWorkspaceLogo
                      tenantName={user.tenantName}
                      tenantSlug={user.tenantSlug}
                    />
                    <span>
                      <strong>{user.tenantName}</strong>
                      <small>{workspaceScopeLabel}</small>
                    </span>
                    <Check size={16} />
                  </button>
                  <div className="dropdown-divider" />
                  <button
                    className="dropdown-action"
                    role="menuitem"
                    onClick={() => {
                      setWorkspaceMenuOpen(false);
                      router.push("/access");
                    }}
                  >
                    <Building2 size={16} /> Switch organization{" "}
                    <ArrowRight size={14} />
                  </button>
                  <button
                    className="dropdown-action"
                    role="menuitem"
                    onClick={() => {
                      setWorkspaceMenuOpen(false);
                      navigate("Settings");
                    }}
                  >
                    <Building2 size={16} /> Workspace settings{" "}
                    <ArrowRight size={14} />
                  </button>
                  <p className="dropdown-footnote">
                    Choose from the organizations and platform services assigned
                    to your account.
                  </p>
                </div>
              )}
            </div>
          </div>
          <div className="topbar-actions flex min-w-0 items-center">
            <div
              className="global-search-wrap min-w-0 flex-1"
              ref={globalSearchRef}
            >
              <div
                className={`global-search ${globalSearchOpen ? "is-open" : ""}`}
              >
                <Search size={16} />
                <input
                  ref={globalSearchInputRef}
                  aria-label="Search workspace shipments"
                  aria-autocomplete="list"
                  aria-controls="global-search-results"
                  aria-expanded={globalSearchOpen}
                  role="combobox"
                  placeholder="Search waybill, sender or recipient..."
                  value={globalSearchQuery}
                  onFocus={() => setGlobalSearchOpen(true)}
                  onChange={(event) => {
                    setGlobalSearchQuery(event.target.value);
                    setGlobalSearchOpen(true);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setGlobalSearchOpen(false);
                    if (event.key === "Enter" && globalSearchResults[0]) {
                      event.preventDefault();
                      openGlobalSearchResult(globalSearchResults[0]);
                    }
                  }}
                />
                {globalSearchQuery ? (
                  <button
                    className="global-search-clear"
                    aria-label="Clear search"
                    onClick={() => {
                      setGlobalSearchQuery("");
                      setGlobalSearchOpen(true);
                      globalSearchInputRef.current?.focus();
                    }}
                  >
                    <X size={14} />
                  </button>
                ) : (
                  <kbd>⌘ K</kbd>
                )}
              </div>
              {globalSearchOpen && (
                <div
                  className="global-search-dropdown"
                  id="global-search-results"
                  role="listbox"
                  aria-label="Shipment search results"
                >
                  <div className="global-search-heading">
                    <span>WORKSPACE SHIPMENT SEARCH</span>
                    <kbd>Esc</kbd>
                  </div>
                  {globalSearchResults.map((shipment) => (
                    <button
                      className="global-search-result"
                      key={shipment.id}
                      role="option"
                      aria-selected="false"
                      onClick={() => openGlobalSearchResult(shipment)}
                    >
                      <span className="global-search-result-icon">
                        <Package size={16} />
                      </span>
                      <span className="global-search-result-copy">
                        <strong>{shipment.id}</strong>
                        <small>
                          {shipment.from} <ArrowRight size={11} /> {shipment.to}{" "}
                          · {shipment.recipient}
                        </small>
                      </span>
                      <StatusBadge status={shipment.status} />
                    </button>
                  ))}
                  {globalSearchResults.length === 0 && (
                    <div className="global-search-empty">
                      {!workspaceLoaded ? (
                        <>
                          <LoaderCircle size={17} />
                          <span>
                            <strong>Loading workspace shipments</strong>
                            <small>
                              Search results will appear when the latest records
                              are ready.
                            </small>
                          </span>
                        </>
                      ) : !globalSearchQuery.trim() ? (
                        <>
                          <Search size={17} />
                          <span>
                            <strong>Search current workspace shipments</strong>
                            <small>
                              Enter a waybill, sender, recipient, route or
                              station.
                            </small>
                          </span>
                        </>
                      ) : (
                        <>
                          <Search size={17} />
                          <span>
                            <strong>No matching shipments</strong>
                            <small>
                              Try a waybill, sender, recipient, route, status or
                              service.
                            </small>
                          </span>
                        </>
                      )}
                    </div>
                  )}
                  <div className="global-search-footer">
                    <span>Search uses current workspace records</span>
                    {globalSearchMatches.length > 0 && (
                      <button onClick={viewGlobalSearchResults}>
                        View all {globalSearchMatches.length}{" "}
                        {globalSearchMatches.length === 1
                          ? "result"
                          : "results"}{" "}
                        <ArrowRight size={13} />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
            <span className="topbar-divider" />
            <button
              className="icon-button topbar-help"
              aria-label="Help and support tickets"
              onClick={() => navigate("Support tickets")}
            >
              <CircleHelp size={18} />
            </button>
            <div className="notice-wrapper" ref={noticeMenuRef}>
              <button
                className="icon-button notification-button"
                aria-label="Notifications"
                aria-expanded={noticeOpen}
                onClick={() => setNoticeOpen((open) => !open)}
              >
                <Bell size={18} />
                {unreadCount > 0 && <i />}
              </button>
              {noticeOpen && (
                <div className="notice-popover">
                  <div className="notice-popover-head">
                    <strong>Notifications</strong>
                    <button onClick={markAllRead}>Mark all read</button>
                  </div>
                  {notices.slice(0, 3).map((notice) => (
                    <button
                      className="notice-popover-row"
                      key={notice.id}
                      onClick={() => openNotice(notice)}
                    >
                      <span className={`notice-mini-icon ${notice.kind}`}>
                        <Bell size={14} />
                      </span>
                      <span>
                        <strong>{notice.title}</strong>
                        <small>{notice.time}</small>
                      </span>
                      {notice.unread && <i />}
                    </button>
                  ))}
                  <button
                    className="notice-view-all"
                    onClick={() => {
                      navigate("Notifications");
                      setNoticeOpen(false);
                    }}
                  >
                    View all notifications <ArrowRight size={13} />
                  </button>
                </div>
              )}
            </div>
            <span className="topbar-divider" />
            <div className="account-menu-wrap" ref={accountMenuRef}>
              <button
                className="topbar-user"
                aria-label="Open account menu"
                aria-haspopup="menu"
                aria-expanded={accountMenuOpen}
                onClick={() => setAccountMenuOpen((current) => !current)}
              >
                <span className="avatar topbar-avatar">
                  {initialFor(user.fullName)}
                </span>
                <ChevronDown size={14} />
              </button>
              {accountMenuOpen && (
                <div
                  className="header-dropdown account-dropdown"
                  role="menu"
                  aria-label="Account menu"
                >
                  <div className="account-summary">
                    <span className="avatar user-avatar">
                      {initialFor(user.fullName)}
                    </span>
                    <span>
                      <strong>{user.fullName}</strong>
                      <small>{user.email}</small>
                    </span>
                  </div>
                  <div className="account-role-control">
                    <span>Workspace role</span>
                    <strong>{activeRole}</strong>
                  </div>
                  <div className="account-appearance">
                    <span
                      className={`text-[10px] font-semibold ${appearance.theme === "dark" ? "text-neutral-400" : "text-app-muted"}`}
                    >
                      Appearance
                    </span>
                    <div
                      className={`grid grid-cols-2 gap-1 rounded-full border p-[3px] ${appearance.theme === "dark" ? "border-neutral-800 bg-neutral-950" : "border-neutral-200 bg-stone-100"}`}
                      role="group"
                      aria-label="Color theme"
                    >
                      <button
                        type="button"
                        className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-md text-[9px] font-semibold transition-colors ${appearance.theme === "light" ? "bg-white text-neutral-900 shadow-sm" : "bg-transparent text-neutral-400 hover:bg-neutral-900"}`}
                        aria-pressed={appearance.theme === "light"}
                        onClick={() =>
                          setAppearance((current) => ({
                            ...current,
                            theme: "light",
                          }))
                        }
                      >
                        <Sun size={15} /> Light
                      </button>
                      <button
                        type="button"
                        className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-md text-[9px] font-semibold transition-colors ${appearance.theme === "dark" ? "bg-neutral-800 text-neutral-50" : "bg-transparent text-neutral-500 hover:bg-stone-200"}`}
                        aria-pressed={appearance.theme === "dark"}
                        onClick={() =>
                          setAppearance((current) => ({
                            ...current,
                            theme: "dark",
                          }))
                        }
                      >
                        <Moon size={15} /> Dark
                      </button>
                    </div>
                    {appearance.theme === "light" && (
                      <button
                        type="button"
                        className="account-appearance-sidebar flex min-h-[34px] w-full items-center justify-between gap-2 bg-transparent px-px py-0.5 text-left text-[11px] font-semibold text-neutral-700 hover:bg-stone-100"
                        aria-pressed={appearance.darkSidebar}
                        onClick={() =>
                          setAppearance((current) => ({
                            ...current,
                            darkSidebar: !current.darkSidebar,
                          }))
                        }
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <PanelLeft size={15} className="text-neutral-500" />{" "}
                          Dark sidebar
                        </span>
                        <span
                          className={`inline-flex h-[18px] w-[31px] items-center rounded-full p-0.5 transition-colors ${appearance.darkSidebar ? "bg-neutral-700" : "bg-neutral-300"}`}
                          aria-hidden="true"
                        >
                          <i
                            className={`h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${appearance.darkSidebar ? "translate-x-[13px]" : "translate-x-0"}`}
                          />
                        </span>
                      </button>
                    )}
                  </div>
                  {activeRole === "Rider" && (
                    <button
                      className="dropdown-action"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        router.push(
                          `/${user.tenantPublicId}/rider-mobile-portal`,
                        );
                      }}
                    >
                      <Truck size={16} /> Open rider workspace{" "}
                      <ArrowRight size={14} />
                    </button>
                  )}
                  {["Corporate Customer", "Individual Customer"].includes(
                    activeRole,
                  ) && (
                    <button
                      className="dropdown-action"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        router.push(`/${user.tenantPublicId}/customer-portal`);
                      }}
                    >
                      <Package size={16} /> Open customer portal{" "}
                      <ArrowRight size={14} />
                    </button>
                  )}
                  {isSuperAdmin && (
                    <button
                      className="dropdown-action"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        router.push("/platform-admin");
                      }}
                    >
                      <ShieldCheck size={16} /> Platform administration{" "}
                      <ArrowRight size={14} />
                    </button>
                  )}
                  <button
                    className="dropdown-action"
                    role="menuitem"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      navigate("Roles & Permissions");
                    }}
                  >
                    <ShieldCheck size={16} /> Access & permissions{" "}
                    <ArrowRight size={14} />
                  </button>
                  <button
                    className="dropdown-action"
                    role="menuitem"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      navigate("Settings");
                    }}
                  >
                    <Settings size={16} /> Workspace settings{" "}
                    <ArrowRight size={14} />
                  </button>
                  <div className="dropdown-divider" />
                  <AuthActionForm action="logout">
                    <button
                      className="dropdown-action account-signout"
                      role="menuitem"
                      type="submit"
                    >
                      <LogOut size={16} /> Sign out
                    </button>
                  </AuthActionForm>
                </div>
              )}
            </div>
          </div>
        </header>
        <div
          className={`page-content min-w-0 ${activePage === "Track shipment" || activePage === "Public Shipment Tracking" ? "tracking-page-content" : ""}`}
        >
          <nav
            className="breadcrumbs page-breadcrumbs flex min-w-0 flex-wrap items-center"
            aria-label="Breadcrumb"
          >
            {breadcrumbItems.map((item, index) => (
              <span
                className="breadcrumb-segment"
                key={`${item.label}-${index}`}
              >
                {index > 0 && <ChevronRight size={14} aria-hidden="true" />}
                {item.onClick ? (
                  <button className="breadcrumb-link" onClick={item.onClick}>
                    {item.label}
                  </button>
                ) : (
                  <span
                    className="breadcrumb-current"
                    aria-current={
                      index === breadcrumbItems.length - 1 ? "page" : undefined
                    }
                  >
                    {item.label}
                  </span>
                )}
              </span>
            ))}
          </nav>
          {isStationScoped && workspaceLoaded && !currentStation && (
            <div className="form-message form-message-error" role="status">
              {stationAssignmentError ??
                "This station account is not assigned to a station. Ask a workspace administrator to assign one."}
            </div>
          )}
          {!workspaceLoaded && workspaceBackedPage ? (
            <WorkspacePageSkeleton
              title={activePage}
              error={workspaceLoadError}
              onRetry={() => {
                setWorkspaceLoadError("");
                refreshWorkspace().catch((error: unknown) => {
                  const message =
                    error instanceof Error
                      ? error.message
                      : "Could not load workspace data.";
                  setWorkspaceLoadError(message);
                  setToast(message);
                });
              }}
            />
          ) : (
            renderPage()
          )}
          <footer className="app-footer border-t mt-3 border-neutral-200 dark:border-neutral-800">
            <span>
              © {new Date().getFullYear()} Cargo360 a Product of Silva Valley
              Technologies
            </span>
            <span>
              <i /> Logistic Workspace - {user.tenantName}
            </span>
            <button
              className="hover:underline text-normal"
              onClick={() => navigate("System Monitoring")}
            >
              System monitoring
            </button>
          </footer>
        </div>
      </main>
      {modal === "shipment" && (
        <ShipmentCreateModal
          stations={destinationStations}
          isSubmitting={isShipmentSubmitting}
          fixedOriginStation={isStationScoped ? currentStation?.name : undefined}
          stationAssignmentRequired={isStationScoped && !currentStation}
          onClose={() => setModal(null)}
          onSubmit={addShipment}
        />
      )}
      {shipmentLabel && (
        <ShipmentLabelModal
          shipment={shipmentLabel}
          onClose={() => setShipmentLabel(null)}
        />
      )}
      {modal === "cashflow" && (
        <ModalShell
          titleId="cashflow-entry-title"
          eyebrow="FINANCE · KES"
          title={`Record ${cashflowType.toLowerCase()}`}
          description="Save an income or expense entry to the organization ledger."
          onClose={() => setModal(null)}
          closeLabel="Close cashflow form"
          footer={
            <div className="modal-actions">
              <button
                type="button"
                className="button button-outline"
                onClick={() => setModal(null)}
              >
                Cancel
              </button>
              <button
                type="submit"
                form="cashflow-entry-form"
                className="button button-primary"
              >
                <Plus size={16} /> Save {cashflowType.toLowerCase()}
              </button>
            </div>
          }
        >
          <form id="cashflow-entry-form" onSubmit={addCashflowEntry}>
            <div className="form-grid">
              <SearchableSelect
                label="Category"
                name="category"
                required
                defaultValue={
                  (cashflowType === "Income"
                    ? incomeCategories
                    : expenseCategories)[0]
                }
                options={(cashflowType === "Income"
                  ? incomeCategories
                  : expenseCategories
                ).map((category) => ({ value: category, label: category }))}
              />
              <label>
                Amount (KES)
                <input
                  name="amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  placeholder="e.g. 1,250"
                />
              </label>
              <label>
                Date
                <input
                  name="date"
                  type="date"
                  defaultValue={new Date().toISOString().slice(0, 10)}
                  required
                />
              </label>
              <SearchableSelect
                label="Station"
                name="station"
                defaultValue="Network-wide"
                required
                options={[
                  { value: "Network-wide", label: "Network-wide" },
                  ...stations.map((station) => ({
                    value: station.name,
                    label: station.name,
                  })),
                ]}
              />
              <label>
                Reference
                <input
                  name="reference"
                  placeholder="Optional receipt or source reference"
                />
              </label>
              <label className="full-field">
                Description
                <input
                  name="description"
                  required
                  placeholder="Short explanation for this entry"
                />
              </label>
            </div>
            <div className="modal-info">
              <CircleDollarSign size={16} />
              <span>
                This financial entry is audit-recorded, but does not connect to
                bank or M-Pesa settlement.
              </span>
            </div>
          </form>
        </ModalShell>
      )}
      {modal === "station" && (
        <ModalShell
          titleId="create-station-title"
          eyebrow="NETWORK MANAGEMENT"
          title="Add pickup station"
          description="Set up station identity, contacts, operating hours and till reference."
          onClose={() => setModal(null)}
          closeLabel="Close station form"
          className="station-setup-modal"
          footer={
            <div className="modal-actions">
              <button
                type="button"
                className="button button-outline"
                onClick={() => setModal(null)}
              >
                Cancel
              </button>
              <button
                type="submit"
                form="create-station-form"
                className="button button-primary"
              >
                <Plus size={16} /> Add station
              </button>
            </div>
          }
        >
          <form id="create-station-form" onSubmit={addStation}>
            <div className="form-grid">
              <label>
                Station code
                <input name="stationCode" required placeholder="e.g. NBO-01" />
              </label>
              <label>
                Station name
                <input name="stationName" required placeholder="e.g. Nairobi" />
              </label>
              <label>
                Physical address
                <input
                  name="stationLocation"
                  required
                  placeholder="Town, neighbourhood, Kenya"
                />
              </label>
              <label>
                County
                <input
                  name="stationCounty"
                  required
                  placeholder="e.g. Nairobi County"
                />
              </label>
              <label>
                Station manager
                <input name="stationManager" required placeholder="Full name" />
              </label>
              <label>
                Parcel capacity
                <input
                  name="stationCapacity"
                  type="number"
                  min="1"
                  required
                  placeholder="e.g. 60"
                />
              </label>
              <label>
                Contact phone
                <input
                  name="stationPhone"
                  type="tel"
                  required
                  placeholder="+254 ..."
                />
              </label>
              <label>
                Contact email
                <input
                  name="stationEmail"
                  type="email"
                  placeholder="station@nenocourier.com"
                />
              </label>
              <label>
                Operating hours
                <input
                  name="operatingHours"
                  required
                  placeholder="e.g. Mon–Sat 8:00–20:00"
                />
              </label>
              <label>
                M-Pesa Till reference
                <input
                  name="mpesaTill"
                  placeholder="Till identifier; not a credential"
                />
              </label>
            </div>
            <div className="modal-info">
              <Warehouse size={16} />
              <span>
                Bank credentials and payment secrets must only be configured in
                a secured backend.
              </span>
            </div>
          </form>
        </ModalShell>
      )}
      {toast && (
        <div className="toast-message">
          <span>
            <Check size={15} />
          </span>
          {toast}
          <button aria-label="Dismiss message" onClick={() => setToast("")}>
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
