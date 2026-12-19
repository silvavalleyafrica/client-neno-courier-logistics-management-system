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
  Filter,
  MapPin,
  Menu,
  MoreHorizontal,
  Package,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Truck,
  Users,
  Warehouse,
  X,
  Zap,
} from "lucide-react";
import { ChangeEvent, CSSProperties, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ModuleWorkspace, { DemoBanner } from "./module-workspace";
import OperationalWorkspace from "./operational-workspace";
import {
  availableRoles,
  defaultRolePermissions,
  defaultRoleWritePermissions,
  moduleByKey,
  moduleByTitle,
  moduleGroups,
  modules,
  slugForModule,
} from "../data/module-catalog";
import { createDemoRecords, ModuleRecord } from "../data/module-records";
import { parseCsv } from "../data/csv";
import ShipmentCreateModal from "./shipment-create-modal";
import StatCard from "./stat-card";
import {
  CashflowEntry,
  currencyCode,
  expenseCategories,
  formatKenyanDate,
  formatKenyanDateTime,
  formatKenyanCurrency,
  formatKenyanTime,
  incomeCategories,
  initialCashflowEntries,
  initialStations,
  KenyaStation,
} from "../data/kenya";
import {
  DeliveryAssignment,
  DispatchManifest,
  Shipment,
  ShipmentEvent,
  ShipmentStatus,
  shipmentStatuses,
} from "../data/operations";

type Station = KenyaStation;

type Notice = {
  id: number;
  title: string;
  detail: string;
  time: string;
  unread: boolean;
  kind: "arrival" | "delay" | "delivery";
};

type SidebarPreferenceCache = {
  sidebarWidth: number;
  sidebarCollapsed: boolean;
};

let sidebarPreferenceCache: SidebarPreferenceCache | null = null;
const sidebarCollapseThreshold = 180;

const initialShipments: Shipment[] = [
  {
    id: "NNC-2026-08421",
    sender: "Amina Wanjiku",
    recipient: "Brian Kamau",
    from: "Nairobi",
    to: "Embu",
    service: "Express",
    status: "In transit",
    date: "Today, 10:42 AM",
    amount: 850,
    station: "Embu Main",
    events: [
      { status: "In transit", detail: "Departed Nairobi station", location: "Nairobi, Kenya", time: "Today, 10:42 AM" },
      { status: "Processed", detail: "Shipment scanned and sorted", location: "Nairobi, Kenya", time: "Today, 8:16 AM" },
      { status: "Shipment created", detail: "Package accepted at origin", location: "Nairobi, Kenya", time: "Yesterday, 4:32 PM" },
    ],
  },
  {
    id: "NNC-2026-08420",
    sender: "Kevin Mutua",
    recipient: "Grace Muthoni",
    from: "Thika",
    to: "Mombasa",
    service: "Standard",
    status: "At pickup station",
    date: "Today, 9:18 AM",
    amount: 1250,
    station: "Mombasa",
    events: [
      { status: "At pickup station", detail: "Ready for collection — recipient notification queued", location: "Mombasa, Kenya", time: "Today, 9:18 AM" },
      { status: "In transit", detail: "Arrived at Mombasa station", location: "Mombasa, Kenya", time: "Yesterday, 6:20 PM" },
      { status: "Shipment created", detail: "Package accepted at origin", location: "Thika, Kenya", time: "Yesterday, 8:10 AM" },
    ],
  },
  {
    id: "NNC-2026-08419",
    sender: "Faith Njeri",
    recipient: "Peter Mwangi",
    from: "Mwea 1",
    to: "Nairobi",
    service: "Same day",
    status: "Delivered",
    date: "Today, 8:54 AM",
    amount: 500,
    station: "Nairobi",
    events: [
      { status: "Delivered", detail: "Handed to recipient — delivery recorded in the demo", location: "Nairobi, Kenya", time: "Today, 8:54 AM" },
      { status: "In transit", detail: "Out for delivery", location: "Nairobi, Kenya", time: "Today, 7:12 AM" },
      { status: "Shipment created", detail: "Package accepted at origin", location: "Mwea 1, Kenya", time: "Yesterday, 5:32 PM" },
    ],
  },
  {
    id: "NNC-2026-08418",
    sender: "David Ochieng",
    recipient: "Mercy Atieno",
    from: "Mombasa",
    to: "Kitui",
    service: "Standard",
    status: "Processing",
    date: "Today, 8:30 AM",
    amount: 980,
    station: "Kitui",
    events: [
      { status: "Processing", detail: "Shipment sorted at origin facility", location: "Mombasa, Kenya", time: "Today, 8:30 AM" },
      { status: "Shipment created", detail: "Package accepted at origin", location: "Mombasa, Kenya", time: "Yesterday, 2:14 PM" },
    ],
  },
  {
    id: "NNC-2026-08417",
    sender: "Mary Wairimu",
    recipient: "James Kilonzo",
    from: "Embu Main",
    to: "Mombasa",
    service: "Express",
    status: "Delayed",
    date: "Yesterday, 6:45 PM",
    amount: 1500,
    station: "Mombasa",
    events: [
      { status: "Delayed", detail: "Road delay reported — revised arrival time pending", location: "Voi, Kenya", time: "Today, 7:05 AM" },
      { status: "In transit", detail: "Departed Embu station", location: "Embu Main, Kenya", time: "Yesterday, 6:45 PM" },
      { status: "Shipment created", detail: "Package accepted at origin", location: "Embu Main, Kenya", time: "Yesterday, 11:20 AM" },
    ],
  },
  {
    id: "NNC-2026-08416",
    sender: "Joseph Maina",
    recipient: "Esther Wambui",
    from: "Chuka",
    to: "Nairobi",
    service: "Standard",
    status: "At pickup station",
    date: "Yesterday, 4:12 PM",
    amount: 650,
    station: "Nairobi",
    events: [
      { status: "At pickup station", detail: "Ready for collection — recipient notification queued", location: "Nairobi, Kenya", time: "Yesterday, 4:12 PM" },
      { status: "In transit", detail: "Arrived at Nairobi station", location: "Nairobi, Kenya", time: "Yesterday, 1:15 PM" },
      { status: "Shipment created", detail: "Package accepted at origin", location: "Chuka, Kenya", time: "Yesterday, 9:02 AM" },
    ],
  },
];

const initialNotices: Notice[] = [
  { id: 1, title: "Parcels arrived at Embu Main", detail: "Station team has been notified to receive incoming items.", time: "8 min ago", unread: true, kind: "arrival" },
  { id: 2, title: "Delivery exception reported", detail: "NNC-2026-08417 · Road delay on the Voi route.", time: "24 min ago", unread: true, kind: "delay" },
  { id: 3, title: "Shipment successfully delivered", detail: "NNC-2026-08419 · Delivery status recorded in the demo.", time: "1 hour ago", unread: false, kind: "delivery" },
];

const legacyShipmentIds = [
  "NNC-2025-08421",
  "NNC-2025-08420",
  "NNC-2025-08419",
  "NNC-2025-08418",
  "NNC-2025-08417",
  "NNC-2025-08416",
];

const statusOptions: ShipmentStatus[] = [...shipmentStatuses];

const legacyRouteKeys: Record<string, string> = {
  Overview: "command-centre",
  Shipments: "shipments-and-consignments",
  "Pickup stations": "all-stations",
  "Track shipment": "public-shipment-tracking",
  Analytics: "business-intelligence",
  Notifications: "notifications",
  Settings: "settings",
};

const navigationGroupLabels: Record<string, string> = {
  "courier-operations": "Courier Ops",
  "station-management": "Stations",
  "customers-crm": "Customers",
  "fleet-transport": "Fleet",
  "sales-billing": "Sales & Billing",
  "finance-accounting": "Finance",
  "inventory-assets": "Inventory",
  "human-resources": "People",
  "documents-workflows": "Workflows",
  "reports-analytics": "Reports",
  integrations: "Integrations",
  administration: "Admin",
};

const navigationItemLabels: Record<string, string> = {
  "Shipments & Consignments": "Shipments",
  "Dispatch & Manifests": "Dispatch",
  "Inter-Station Transfers": "Transfers",
  "Pickup & Collection": "Collections",
  "Exceptions & Claims": "Exceptions",
  "Returns Management": "Returns",
  "Public Shipment Tracking": "Track Shipment",
  "Incoming Shipments": "Incoming",
  "Outgoing Shipments": "Outgoing",
  "Station Reconciliation": "Reconciliation",
  "Customer Communication History": "Communication Log",
  "Rate Cards & Pricing": "Rates & Pricing",
  "Chart of Accounts": "Accounts",
  "General Ledger": "Ledger",
  "M-Pesa Reconciliation": "M-Pesa Recon",
  "Financial Statements": "Statements",
  "Purchase Requisitions": "Requisitions",
  "Purchase Approvals": "Approvals",
  "Goods Received": "Receipts",
  "Supplier Payments": "Supplier Payments",
  "Products & Items": "Products",
  "Reorder Management": "Reorder",
  "Shifts & Scheduling": "Shifts",
  "Employee Loans & Advances": "Loans & Advances",
  "Performance Management": "Performance",
  "Employee Exit Management": "Offboarding",
  "Document Repository": "Documents",
  "Custom Report Builder": "Report Builder",
  "Integration Overview": "Overview",
  "SellaExpress Integration": "SellaExpress",
  "Email Configuration": "Email",
  "Teams & Departments": "Teams",
  "Approval Policies": "Approval Rules",
  "System Configuration": "System Setup",
  "Backup & Recovery": "Backups",
};

function routeForPage(page: string) {
  const moduleEntry = moduleByTitle.get(page);
  return `/${moduleEntry?.key ?? legacyRouteKeys[page] ?? slugForModule(page)}`;
}

function pageForRoute(route: string | null) {
  if (!route) return "Overview";
  if (route === slugForModule("Procurement Reports")) return "Procurement Reports";
  if (route === slugForModule("Customer Statements")) return "Customer Statements";
  return moduleByKey.get(route)?.title
    ?? Object.entries(legacyRouteKeys).find(([, key]) => key === route)?.[0]
    ?? "Overview";
}

function formatCurrency(value: number) {
  return formatKenyanCurrency(value);
}

function downloadJson(filename: string, value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function IconBadge({ children, tone = "blue" }: { children: React.ReactNode; tone?: "blue" | "green" | "orange" | "red" | "purple" }) {
  return <span className={`icon-badge ${tone}`}>{children}</span>;
}

function StatusBadge({ status }: { status: string }) {
  const className = status.toLowerCase().replaceAll(" ", "-");
  return <span className={`status-badge ${className}`}><span className="status-dot" />{status}</span>;
}

function initialFor(name: string) {
  return name.split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase();
}

function isAwaitingCollection(status: ShipmentStatus) {
  return status === "At pickup station" || status === "Awaiting collection";
}

export default function NenoApp({
  initialPage = "Command Centre",
  initialModuleKey,
  initialGroupKey,
}: {
  initialPage?: string;
  initialModuleKey?: string;
  initialGroupKey?: string;
}) {
  const router = useRouter();
  const [activePage, setActivePage] = useState(initialPage);
  const [activeModuleKey, setActiveModuleKey] = useState(initialModuleKey ?? moduleByTitle.get(initialPage)?.key ?? "");
  const [shipments, setShipments] = useState(initialShipments);
  const [stations, setStations] = useState(initialStations);
  const [notices, setNotices] = useState(initialNotices);
  const [moduleRecords, setModuleRecords] = useState<ModuleRecord[]>(createDemoRecords);
  const [cashflowEntries, setCashflowEntries] = useState(initialCashflowEntries);
  const [manifests, setManifests] = useState<DispatchManifest[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryAssignment[]>([]);
  const [activeRole, setActiveRole] = useState("Super Administrator");
  const [rolePermissions, setRolePermissions] = useState(defaultRolePermissions);
  const [roleWritePermissions, setRoleWritePermissions] = useState(defaultRoleWritePermissions);
  const [expandedGroup, setExpandedGroup] = useState(() => initialGroupKey ?? moduleByKey.get(initialModuleKey ?? "")?.groupKey ?? moduleByTitle.get(initialPage)?.groupKey ?? "workspace");
  const [sidebarWidth, setSidebarWidth] = useState(() => sidebarPreferenceCache?.sidebarWidth ?? 280);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => sidebarPreferenceCache?.sidebarCollapsed ?? false);
  const [sidebarResizing, setSidebarResizing] = useState(false);
  const [sidebarPreferencesReady, setSidebarPreferencesReady] = useState(false);
  const [defaultRegion, setDefaultRegion] = useState("Kenya");
  const [displayCurrency, setDisplayCurrency] = useState("KES · Kenyan Shilling");
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<"General" | "Team & access" | "Notifications" | "Security">("General");
  const [search, setSearch] = useState("");
  const [globalSearchQuery, setGlobalSearchQuery] = useState("");
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState("All status");
  const [shipmentSortKey, setShipmentSortKey] = useState<"id" | "recipient" | "route" | "service" | "status" | "date" | "amount">("date");
  const [shipmentSortDirection, setShipmentSortDirection] = useState<"asc" | "desc">("desc");
  const [shipmentPage, setShipmentPage] = useState(1);
  const [shipmentPageSize, setShipmentPageSize] = useState(10);
  const [cashflowSearch, setCashflowSearch] = useState("");
  const [cashflowTypeFilter, setCashflowTypeFilter] = useState<"All types" | CashflowEntry["type"]>("All types");
  const [cashflowSortKey, setCashflowSortKey] = useState<"date" | "category" | "station" | "amount">("date");
  const [cashflowSortDirection, setCashflowSortDirection] = useState<"asc" | "desc">("desc");
  const [cashflowPage, setCashflowPage] = useState(1);
  const [cashflowPageSize, setCashflowPageSize] = useState(10);
  const [arrivalSearch, setArrivalSearch] = useState("");
  const [arrivalStation, setArrivalStation] = useState("All stations");
  const [arrivalSortKey, setArrivalSortKey] = useState<"id" | "recipient" | "station" | "date">("date");
  const [arrivalSortDirection, setArrivalSortDirection] = useState<"asc" | "desc">("desc");
  const [arrivalPage, setArrivalPage] = useState(1);
  const [arrivalPageSize, setArrivalPageSize] = useState(10);
  const [modal, setModal] = useState<"shipment" | "station" | "cashflow" | null>(null);
  const [cashflowType, setCashflowType] = useState<CashflowEntry["type"]>("Expense");
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);
  const [trackingNumber, setTrackingNumber] = useState("");
  const [trackingResult, setTrackingResult] = useState<Shipment | null>(null);
  const [trackingError, setTrackingError] = useState("");
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [toast, setToast] = useState("");
  const workspaceMenuRef = useRef<HTMLDivElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const noticeMenuRef = useRef<HTMLDivElement>(null);
  const globalSearchRef = useRef<HTMLDivElement>(null);
  const globalSearchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem("neno-ui-preferences");
        let nextSidebarWidth = sidebarPreferenceCache?.sidebarWidth ?? 280;
        let nextSidebarCollapsed = sidebarPreferenceCache?.sidebarCollapsed ?? false;
        if (saved) {
          const preferences = JSON.parse(saved) as {
            sidebarWidth?: number;
            sidebarCollapsed?: boolean;
            defaultRegion?: string;
            displayCurrency?: string;
          };
          if (!sidebarPreferenceCache) {
            if (typeof preferences.sidebarWidth === "number" && preferences.sidebarWidth >= sidebarCollapseThreshold && preferences.sidebarWidth <= 380) {
              nextSidebarWidth = preferences.sidebarWidth;
            }
            if (typeof preferences.sidebarCollapsed === "boolean") nextSidebarCollapsed = preferences.sidebarCollapsed;
          }
          if (preferences.defaultRegion === "Kenya") setDefaultRegion("Kenya");
          if (preferences.displayCurrency === "KES · Kenyan Shilling") setDisplayCurrency("KES · Kenyan Shilling");
        }
        sidebarPreferenceCache = { sidebarWidth: nextSidebarWidth, sidebarCollapsed: nextSidebarCollapsed };
        setSidebarWidth(nextSidebarWidth);
        setSidebarCollapsed(nextSidebarCollapsed);
      } catch (error) {
        console.error("Could not load Neno Courier display preferences.", error);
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
      window.localStorage.setItem("neno-ui-preferences", JSON.stringify({ sidebarWidth, sidebarCollapsed, defaultRegion, displayCurrency }));
    } catch (error) {
      console.error("Could not save Neno Courier display preferences.", error);
    }
  }, [sidebarWidth, sidebarCollapsed, defaultRegion, displayCurrency, sidebarPreferencesReady]);

  useEffect(() => {
    if (!sidebarResizing) return;
    function resizeSidebar(event: PointerEvent) {
      if (event.clientX < sidebarCollapseThreshold) {
        setSidebarCollapsed(true);
        return;
      }
      setSidebarCollapsed(false);
      setSidebarWidth(Math.min(380, Math.max(sidebarCollapseThreshold, event.clientX)));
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
      if (!workspaceMenuRef.current?.contains(event.target)) setWorkspaceMenuOpen(false);
      if (!accountMenuRef.current?.contains(event.target)) setAccountMenuOpen(false);
      if (!noticeMenuRef.current?.contains(event.target)) setNoticeOpen(false);
      if (!globalSearchRef.current?.contains(event.target)) setGlobalSearchOpen(false);
    }
    function handleHeaderKeyboard(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setWorkspaceMenuOpen(false);
        setAccountMenuOpen(false);
        setNoticeOpen(false);
        setGlobalSearchOpen(false);
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setGlobalSearchOpen(true);
        window.requestAnimationFrame(() => globalSearchInputRef.current?.focus());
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
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem("neno-courier-data");
        if (saved) {
          const data = JSON.parse(saved) as {
            shipments?: Shipment[];
            stations?: Station[];
            notices?: Notice[];
            moduleRecords?: ModuleRecord[];
            cashflowEntries?: CashflowEntry[];
            manifests?: DispatchManifest[];
            deliveries?: DeliveryAssignment[];
            activeRole?: string;
            rolePermissions?: Record<string, string[]>;
            roleWritePermissions?: Record<string, string[]>;
          };
          if (data.shipments) {
            setShipments(data.shipments.map((shipment) => {
              const legacyIndex = legacyShipmentIds.indexOf(shipment.id);
              return legacyIndex < 0 ? shipment : initialShipments[legacyIndex];
            }));
          }
          if (data.stations) {
            const stationNames = new Set(initialStations.map((station) => station.name));
            const savedByName = new Map(data.stations.map((station) => [station.name, station]));
            const localizedStations = initialStations.map((station) => ({
              ...station,
              ...savedByName.get(station.name),
            }));
            const customStations = data.stations.filter((station) =>
              !stationNames.has(station.name)
              && !["Accra Central", "Lagos Island", "Kumasi Market", "Tema Harbour"].includes(station.name),
            );
            setStations([...localizedStations, ...customStations]);
          }
          if (data.notices) {
            const localizedNotices = new Map(initialNotices.map((notice) => [notice.id, notice]));
            setNotices(data.notices.map((notice) => localizedNotices.get(notice.id) ?? notice));
          }
          if (data.moduleRecords) {
            const retainedRecords = data.moduleRecords.filter((record) => !/-demo-\d+$/.test(record.id));
            setModuleRecords([...retainedRecords, ...createDemoRecords()]);
          }
          if (data.cashflowEntries) setCashflowEntries(data.cashflowEntries);
          if (data.manifests) setManifests(data.manifests);
          if (data.deliveries) setDeliveries(data.deliveries);
          if (data.activeRole && availableRoles.includes(data.activeRole)) setActiveRole(data.activeRole);
          if (data.rolePermissions) {
            const savedPermissions = { ...data.rolePermissions };
            for (const role of ["Super Administrator", "Managing Director"]) {
              const rolePermissions = savedPermissions[role];
              if (rolePermissions && !rolePermissions.includes("rider-portal")) {
                savedPermissions[role] = [...rolePermissions, "rider-portal"];
              }
            }
            const savedRiderPermissions = savedPermissions.Rider;
            if (savedRiderPermissions?.includes("courier-operations") && !savedRiderPermissions.includes("rider-portal")) {
              savedPermissions.Rider = [...savedRiderPermissions.filter((key) => key !== "courier-operations"), "rider-portal"];
            }
            setRolePermissions(savedPermissions);
          }
          if (data.roleWritePermissions) {
            const savedWritePermissions = { ...data.roleWritePermissions };
            for (const role of ["Super Administrator", "Managing Director"]) {
              const rolePermissions = savedWritePermissions[role];
              if (rolePermissions && !rolePermissions.includes("rider-portal")) {
                savedWritePermissions[role] = [...rolePermissions, "rider-portal"];
              }
            }
            const savedRiderWritePermissions = savedWritePermissions.Rider;
            if (savedRiderWritePermissions?.includes("courier-operations") && !savedRiderWritePermissions.includes("rider-portal")) {
              savedWritePermissions.Rider = [...savedRiderWritePermissions.filter((key) => key !== "courier-operations"), "rider-portal"];
            }
            setRoleWritePermissions(savedWritePermissions);
          }
        }
      } catch (error) {
        console.error("Could not load saved Neno Courier data.", error);
      } finally {
        setHydrated(true);
      }
    }, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (window.location.pathname !== "/") return;
    const legacyRoute = new URLSearchParams(window.location.search).get("workspace");
    if (legacyRoute) router.replace(routeForPage(pageForRoute(legacyRoute)));
  }, [router]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem("neno-courier-data", JSON.stringify({
        shipments,
        stations,
        notices,
        moduleRecords,
        cashflowEntries,
        manifests,
        deliveries,
        activeRole,
        rolePermissions,
        roleWritePermissions,
      }));
    } catch (error) {
      console.error("Could not save Neno Courier data in this browser.", error);
    }
  }, [shipments, stations, notices, moduleRecords, cashflowEntries, manifests, deliveries, activeRole, rolePermissions, roleWritePermissions, hydrated]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const unreadCount = notices.filter((notice) => notice.unread).length;
  const filteredShipments = useMemo(() => shipments.filter((shipment) => {
    const matchesSearch = `${shipment.id} ${shipment.sender} ${shipment.recipient} ${shipment.from} ${shipment.to} ${shipment.station}`.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === "All status"
      || (statusFilter === "At pickup station" && isAwaitingCollection(shipment.status))
      || shipment.status === statusFilter;
    return matchesSearch && matchesStatus;
  }), [shipments, search, statusFilter]);
  const sortedShipments = useMemo(() => [...filteredShipments].sort((a, b) => {
    const valueFor = (shipment: Shipment) => {
      if (shipmentSortKey === "route") return `${shipment.from} ${shipment.to}`;
      if (shipmentSortKey === "amount") return shipment.amount;
      return shipment[shipmentSortKey];
    };
    const aValue = valueFor(a);
    const bValue = valueFor(b);
    const comparison = typeof aValue === "number" && typeof bValue === "number"
      ? aValue - bValue
      : String(aValue).localeCompare(String(bValue), undefined, { numeric: true, sensitivity: "base" });
    return comparison * (shipmentSortDirection === "asc" ? 1 : -1);
  }), [filteredShipments, shipmentSortKey, shipmentSortDirection]);
  const shipmentPageCount = Math.max(1, Math.ceil(sortedShipments.length / shipmentPageSize));
  const visibleShipmentPage = Math.min(shipmentPage, shipmentPageCount);
  const shipmentPageRows = sortedShipments.slice((visibleShipmentPage - 1) * shipmentPageSize, visibleShipmentPage * shipmentPageSize);
  const filteredArrivals = useMemo(() => shipments.filter((shipment) => {
    const matchesSearch = `${shipment.id} ${shipment.recipient} ${shipment.station} ${shipment.date}`.toLowerCase().includes(arrivalSearch.trim().toLowerCase());
    const matchesStation = arrivalStation === "All stations" || shipment.station === arrivalStation;
    return isAwaitingCollection(shipment.status) && matchesSearch && matchesStation;
  }).sort((a, b) => a[arrivalSortKey].localeCompare(b[arrivalSortKey], undefined, { numeric: true, sensitivity: "base" }) * (arrivalSortDirection === "asc" ? 1 : -1)), [shipments, arrivalSearch, arrivalStation, arrivalSortKey, arrivalSortDirection]);
  const arrivalPageCount = Math.max(1, Math.ceil(filteredArrivals.length / arrivalPageSize));
  const visibleArrivalPage = Math.min(arrivalPage, arrivalPageCount);
  const arrivalPageRows = filteredArrivals.slice((visibleArrivalPage - 1) * arrivalPageSize, visibleArrivalPage * arrivalPageSize);
  const filteredCashflowEntries = useMemo(() => cashflowEntries.filter((entry) => {
    const text = `${entry.date} ${entry.type} ${entry.category} ${entry.station} ${entry.reference} ${entry.description}`.toLowerCase();
    return (cashflowTypeFilter === "All types" || entry.type === cashflowTypeFilter)
      && text.includes(cashflowSearch.trim().toLowerCase());
  }).sort((a, b) => {
    const comparison = cashflowSortKey === "amount"
      ? a.amount - b.amount
      : a[cashflowSortKey].localeCompare(b[cashflowSortKey], undefined, { numeric: true, sensitivity: "base" });
    return comparison * (cashflowSortDirection === "asc" ? 1 : -1);
  }), [cashflowEntries, cashflowSearch, cashflowTypeFilter, cashflowSortKey, cashflowSortDirection]);
  const cashflowPageCount = Math.max(1, Math.ceil(filteredCashflowEntries.length / cashflowPageSize));
  const visibleCashflowPage = Math.min(cashflowPage, cashflowPageCount);
  const cashflowPageRows = filteredCashflowEntries.slice((visibleCashflowPage - 1) * cashflowPageSize, visibleCashflowPage * cashflowPageSize);
  const globalSearchResults = useMemo(() => {
    const query = globalSearchQuery.trim().toLowerCase();
    return shipments.filter((shipment) => {
      if (!query) return true;
      return `${shipment.id} ${shipment.sender} ${shipment.recipient} ${shipment.from} ${shipment.to} ${shipment.station}`
        .toLowerCase()
        .includes(query);
    }).slice(0, 4);
  }, [shipments, globalSearchQuery]);
  const shipmentMetrics = useMemo(() => {
    const routeCounts = new Map<string, number>();
    for (const shipment of shipments) {
      const route = `${shipment.from} → ${shipment.to}`;
      routeCounts.set(route, (routeCounts.get(route) ?? 0) + 1);
    }
    const delivered = shipments.filter((shipment) => shipment.status === "Delivered").length;
    const inTransit = shipments.filter((shipment) => shipment.status === "In transit").length;
    const awaitingCollection = shipments.filter((shipment) => isAwaitingCollection(shipment.status)).length;
    const processing = shipments.filter((shipment) => shipment.status === "Processing").length;
    return {
      total: shipments.length,
      delivered,
      inTransit,
      awaitingCollection,
      other: shipments.length - delivered - inTransit - awaitingCollection - processing,
      collectedToday: shipments.filter((shipment) => shipment.status === "Delivered" && shipment.events[0]?.time.startsWith("Today")).length,
      routeCounts: Array.from(routeCounts.entries()).sort((left, right) => right[1] - left[1]).slice(0, 4),
      recentUpdates: shipments.flatMap((shipment) => shipment.events[0] ? [{ shipment, event: shipment.events[0] }] : []).slice(0, 3),
    };
  }, [shipments]);
  const stationMetrics = useMemo(() => stations.map((station) => {
    const stationShipments = shipments.filter((shipment) => shipment.station === station.name);
    const activeParcels = stationShipments.filter((shipment) => !["Delivered", "Cancelled", "Returned"].includes(shipment.status)).length;
    const occupancy = station.capacity > 0 ? Math.min(100, Math.round(activeParcels / station.capacity * 100)) : 0;
    return {
      station,
      activeParcels,
      occupancy,
      awaitingCollection: stationShipments.filter((shipment) => isAwaitingCollection(shipment.status)).length,
      collectedToday: stationShipments.filter((shipment) => shipment.status === "Delivered" && shipment.events[0]?.time.startsWith("Today")).length,
    };
  }), [shipments, stations]);
  const pickupCount = shipmentMetrics.awaitingCollection;
  const totalStationCapacity = stations.reduce((sum, station) => sum + station.capacity, 0);
  const networkOccupancy = totalStationCapacity > 0
    ? Math.round(stationMetrics.reduce((sum, station) => sum + station.activeParcels, 0) / totalStationCapacity * 100)
    : 0;
  const canWriteOperations = (roleWritePermissions[activeRole] ?? []).includes("courier-operations");
  const canWriteStations = (roleWritePermissions[activeRole] ?? []).includes("station-management");

  const currentModule = activeModuleKey ? moduleByKey.get(activeModuleKey) : moduleByTitle.get(activePage);

  function navigate(page: string, groupKey?: string) {
    const entry = modules.find((module) => module.title === page && (!groupKey || module.groupKey === groupKey));
    router.push(entry ? `/${entry.key}` : routeForPage(page));
    setActivePage(page);
    setActiveModuleKey(entry?.key ?? moduleByTitle.get(page)?.key ?? "");
    if (entry) setExpandedGroup(entry.groupKey);
    setMobileNavOpen(false);
    setSelectedShipment(null);
  }

  function openGlobalSearchResult(shipment: Shipment) {
    navigate("Shipments & Consignments");
    setSelectedShipment(shipment);
    setGlobalSearchQuery("");
    setGlobalSearchOpen(false);
  }

  function viewGlobalSearchResults() {
    const query = globalSearchQuery.trim();
    if (!query) return;
    setSearch(query);
    setShipmentPage(1);
    navigate("Shipments & Consignments");
    setGlobalSearchQuery("");
    setGlobalSearchOpen(false);
  }

  function toggleGroup(groupKey: string) {
    setExpandedGroup((current) => current === groupKey ? "" : groupKey);
  }

  function showTracking(number = trackingNumber) {
    const found = shipments.find((shipment) => shipment.id.toLowerCase() === number.trim().toLowerCase());
    setTrackingNumber(number);
    setTrackingResult(found ?? null);
    setTrackingError(found ? "" : "We couldn't find a shipment with that waybill. Check the number and try again.");
    navigate("Track shipment");
    setActivePage("Public Shipment Tracking");
    setModal(null);
    setSelectedShipment(null);
  }

  function updateShipmentStatus(id: string, nextStatus: ShipmentStatus, eventDetail?: string, eventLocation?: string) {
    const shipment = shipments.find((item) => item.id === id);
    if (!shipment || shipment.status === nextStatus) return;
    const detail = eventDetail ?? (nextStatus === "At pickup station" || nextStatus === "Awaiting collection"
      ? "Arrived at destination station — in-app notifications queued for recipient and operations"
      : nextStatus === "Arrived at destination station"
        ? "Manifest arrival recorded; station receipt is pending"
      : nextStatus === "Delivered"
        ? "Delivery marked complete in the demo; verified proof of delivery is not connected"
        : nextStatus === "Delayed"
          ? "Delivery exception reported — operations team notified"
          : `Shipment status updated to ${nextStatus.toLowerCase()}`);
    const event: ShipmentEvent = {
      status: nextStatus,
      detail,
      location: eventLocation ?? (["At pickup station", "Awaiting collection", "Arrived at destination station", "Delivered"].includes(nextStatus) ? shipment.station : shipment.to),
      time: `Today, ${formatKenyanTime()}`,
      actor: activeRole,
    };
    setShipments((current) => current.map((item) => item.id === id ? { ...item, status: nextStatus, date: event.time, events: [event, ...item.events] } : item));
    if (["At pickup station", "Awaiting collection"].includes(nextStatus)) {
      setNotices((current) => [{ id: Date.now(), title: "Parcel arrived at destination", detail: `${id} · In-app notifications queued for transporter and recipient.`, time: "Just now", unread: true, kind: "arrival" }, ...current]);
    } else if (nextStatus === "Delayed") {
      setNotices((current) => [{ id: Date.now(), title: "Delivery exception reported", detail: `${id} · Operations team has been notified.`, time: "Just now", unread: true, kind: "delay" }, ...current]);
    } else if (nextStatus === "Delivered") {
      setNotices((current) => [{ id: Date.now(), title: "Shipment successfully delivered", detail: `${id} · Proof of delivery is available.`, time: "Just now", unread: true, kind: "delivery" }, ...current]);
    }
    if (nextStatus === "Delivered" && ["At pickup station", "Awaiting collection"].includes(shipment.status)) {
      setStations((current) => current.map((station) => station.name === shipment.station
        ? { ...station, parcels: Math.max(0, station.parcels - 1) }
        : station));
    }
    setSelectedShipment((current) => current?.id === id ? { ...current, status: nextStatus, events: [event, ...current.events] } : current);
    setToast(["At pickup station", "Awaiting collection"].includes(nextStatus) ? "Station arrival saved · in-app notifications queued" : `Shipment marked ${nextStatus.toLowerCase()}`);
  }

  function createManifest(manifest: DispatchManifest) {
    const conflictingShipment = manifest.shipmentIds.find((waybill) => manifests.some((existing) =>
      existing.shipmentIds.includes(waybill) && ["Draft", "Dispatched"].includes(existing.status),
    ));
    if (conflictingShipment) {
      setToast(`${conflictingShipment} is already assigned to an active manifest.`);
      return;
    }
    setManifests((current) => [manifest, ...current]);
    setShipments((current) => current.map((shipment) => {
      if (!manifest.shipmentIds.includes(shipment.id)) return shipment;
      const event: ShipmentEvent = {
        status: "Ready for dispatch",
        detail: `Added to manifest ${manifest.id} for ${manifest.destination}.`,
        location: shipment.station,
        time: "Just now",
        actor: activeRole,
      };
      return { ...shipment, status: "Ready for dispatch", manifestId: manifest.id, events: [event, ...shipment.events] };
    }));
    setToast(`Draft manifest ${manifest.id} created with ${manifest.shipmentIds.length} parcel(s).`);
  }

  function updateManifest(manifestId: string, action: "dispatch" | "arrive" | "close", detail?: string) {
    const manifest = manifests.find((item) => item.id === manifestId);
    if (!manifest) {
      setToast(`Manifest ${manifestId} was not found.`);
      return;
    }
    if (action === "dispatch" && manifest.status === "Draft") {
      setManifests((current) => current.map((item) => item.id === manifestId ? { ...item, status: "Dispatched" } : item));
      manifest.shipmentIds.forEach((waybill) => updateShipmentStatus(waybill, "Dispatched", `Departed on manifest ${manifest.id} with ${manifest.vehicle} and driver ${manifest.driver}.`, manifest.route));
      setToast(`Manifest ${manifest.id} dispatched. Station arrival is still pending.`);
      return;
    }
    if (action === "arrive" && manifest.status === "Dispatched") {
      setManifests((current) => current.map((item) => item.id === manifestId ? { ...item, status: "Arrived", receivedBy: activeRole, discrepancyNotes: detail || "" } : item));
      manifest.shipmentIds.forEach((waybill) => updateShipmentStatus(waybill, "Arrived at destination station", `Manifest ${manifest.id} received at ${manifest.destination}${detail ? `; discrepancy: ${detail}` : "; no discrepancy recorded"}.`, manifest.destination));
      setStations((current) => current.map((station) => station.name === manifest.destination
        ? { ...station, parcels: station.parcels + manifest.shipmentIds.length }
        : station));
      setNotices((current) => [{
        id: Date.now(),
        title: `Manifest arrived at ${manifest.destination}`,
        detail: `${manifest.id} · ${manifest.shipmentIds.length} parcel(s) need receiving verification.`,
        time: "Just now",
        unread: true,
        kind: "arrival",
      }, ...current]);
      setToast(`Arrival recorded for ${manifest.id}; verify each parcel at the station.`);
      return;
    }
    if (action === "close" && manifest.status === "Arrived") {
      setManifests((current) => current.map((item) => item.id === manifestId ? { ...item, status: "Closed" } : item));
      setToast(`Manifest ${manifest.id} closed.`);
      return;
    }
    setToast(`Cannot ${action} a manifest in ${manifest.status} status.`);
  }

  function createDeliveryAssignment(assignment: DeliveryAssignment) {
    if (deliveries.some((item) => item.waybill === assignment.waybill && ["Assigned", "Out for delivery"].includes(item.status))) {
      setToast(`${assignment.waybill} already has an active delivery assignment.`);
      return;
    }
    setDeliveries((current) => [assignment, ...current]);
    setToast(`Delivery ${assignment.id} assigned to ${assignment.rider}.`);
  }

  function updateDeliveryAssignment(assignmentId: string, nextStatus: DeliveryAssignment["status"], recipientName: string, proofNotes: string) {
    const assignment = deliveries.find((item) => item.id === assignmentId);
    if (!assignment) {
      setToast(`Delivery assignment ${assignmentId} was not found.`);
      return;
    }
    if (nextStatus === "Delivered" && (!recipientName || !proofNotes)) {
      setToast("Enter the recipient name and handover notes before recording delivery.");
      return;
    }
    const attemptCount = assignment.attemptCount + (nextStatus === "Delivery attempted" ? 1 : 0);
    setDeliveries((current) => current.map((item) => item.id === assignmentId ? {
      ...item,
      status: nextStatus,
      attemptCount,
      recipientName: recipientName || item.recipientName,
      proofNotes: proofNotes || item.proofNotes,
      completedAt: ["Delivered", "Returned to station"].includes(nextStatus) ? formatKenyanDateTime() : item.completedAt,
    } : item));
    if (nextStatus === "Out for delivery") {
      updateShipmentStatus(assignment.waybill, "Out for delivery", `Assigned to rider ${assignment.rider}; route ${assignment.route}.`);
    } else if (nextStatus === "Delivered") {
      updateShipmentStatus(assignment.waybill, "Delivered", `Recipient ${recipientName} confirmed handover. Demo note: ${proofNotes}. No verified signature or photo was captured.`);
    } else if (nextStatus === "Delivery attempted") {
      updateShipmentStatus(assignment.waybill, "Delivery attempted", `Delivery attempt ${attemptCount} by ${assignment.rider}${proofNotes ? `: ${proofNotes}` : ""}.`);
    } else if (nextStatus === "Returned to station") {
      updateShipmentStatus(assignment.waybill, "Returned", `Returned to station by ${assignment.rider}${proofNotes ? `: ${proofNotes}` : ""}.`);
    }
    setToast(`Delivery ${assignment.id} updated: ${nextStatus}.`);
  }

  function addShipment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const sender = String(form.get("sender")).trim();
    const recipient = String(form.get("recipient")).trim();
    const from = String(form.get("from")).trim();
    const to = String(form.get("to")).trim();
    const originStation = String(form.get("originStation")).trim();
    const destinationStation = String(form.get("destinationStation")).trim();
    const shippingCharges = Number(form.get("shippingCharges"));
    const additionalCharges = Number(form.get("additionalCharges") || 0);
    const discount = Number(form.get("discount") || 0);
    const taxRate = Number(form.get("taxRate") || 0);
    const subtotal = shippingCharges + additionalCharges - discount;
    if (subtotal < 0 || !Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) {
      setToast("Check the shipment discounts and tax rate before saving.");
      return;
    }
    const tax = subtotal * taxRate / 100;
    const total = Number((subtotal + tax).toFixed(2));
    const paymentStatus = String(form.get("paymentStatus")) as Shipment["paymentStatus"];
    const year = new Date().getFullYear();
    let sequence = 8422 + Math.max(0, shipments.length - initialShipments.length);
    let id = `NNC-${year}-${String(sequence).padStart(5, "0")}`;
    while (shipments.some((shipment) => shipment.id === id)) {
      sequence += 1;
      id = `NNC-${year}-${String(sequence).padStart(5, "0")}`;
    }
    const shipment: Shipment = {
      id,
      sender,
      recipient,
      from,
      to,
      station: destinationStation,
      service: String(form.get("service")),
      status: "Booked",
      date: "Just now",
      amount: total,
      originStation,
      destinationStation,
      senderPhone: String(form.get("senderPhone")).trim(),
      senderEmail: String(form.get("senderEmail")).trim(),
      senderAddress: String(form.get("senderAddress")).trim(),
      recipientPhone: String(form.get("recipientPhone")).trim(),
      recipientEmail: String(form.get("recipientEmail")).trim(),
      deliveryAddress: String(form.get("deliveryAddress")).trim(),
      category: String(form.get("category")),
      description: String(form.get("description")).trim(),
      quantity: Number(form.get("quantity") || 1),
      weightKg: Number(form.get("weightKg") || 0),
      dimensions: String(form.get("dimensions")).trim(),
      declaredValue: Number(form.get("declaredValue") || 0),
      deliveryMethod: String(form.get("deliveryMethod")) as Shipment["deliveryMethod"],
      expectedDeliveryDate: String(form.get("expectedDeliveryDate")),
      shippingCharges,
      additionalCharges,
      discount,
      tax,
      paymentMethod: String(form.get("paymentMethod")),
      paymentStatus,
      internalNotes: String(form.get("internalNotes")).trim(),
      events: [{ status: "Booked", detail: "Shipment booking created; waybill assigned. Financial entries are local demo records.", location: originStation || from, time: "Just now", actor: activeRole }],
    };
    setShipments((current) => [shipment, ...current]);
    const invoiceStatus = paymentStatus === "Paid — manually recorded" ? paymentStatus : paymentStatus === "Pay on collection" ? paymentStatus : "Awaiting payment";
    const invoice: ModuleRecord = {
      id: `invoice-${id}`,
      moduleKey: slugForModule("Invoices"),
      name: `Shipment invoice · ${id}`,
      reference: id,
      status: invoiceStatus,
      owner: sender,
      location: destinationStation,
      amount: total,
      notes: "Generated with shipment booking in the local browser demo. No payment processor is connected.",
      updatedAt: formatKenyanDateTime(),
      fields: { customer: sender, waybill: id, service: shipment.service, subtotal: String(subtotal), tax: String(tax), total: String(total), paymentStatus: invoiceStatus },
    };
    const linkedRecords: ModuleRecord[] = [invoice];
    if (paymentStatus === "Paid — manually recorded") {
      const paymentReference = `DEMO-PAY-${id}`;
      linkedRecords.push(
        {
          id: `payment-${id}`,
          moduleKey: slugForModule("Payments"),
          name: `Manual booking payment · ${id}`,
          reference: paymentReference,
          status: "Paid — manually recorded",
          owner: sender,
          location: destinationStation,
          amount: total,
          notes: "Recorded as paid by a user in the demo; no money movement or provider confirmation occurred.",
          updatedAt: formatKenyanDateTime(),
          fields: { waybill: id, invoice: id, method: String(form.get("paymentMethod")), sourceReference: id, evidence: "Manual demo entry — unverified" },
        },
        {
          id: `journal-${id}`,
          moduleKey: slugForModule("Journal Entries"),
          name: `Shipment revenue · ${id}`,
          reference: paymentReference,
          status: "Draft",
          owner: activeRole,
          location: destinationStation,
          amount: total,
          notes: "Balanced illustrative journal draft: debit cash clearing, credit courier revenue. Not posted to a live ledger.",
          updatedAt: formatKenyanDateTime(),
          fields: { name: `Shipment revenue · ${id}`, reference: paymentReference, debit: String(total), credit: String(total), owner: activeRole, status: "Draft", notes: "Debit: Demo cash clearing; credit: Demo courier revenue.", sourceReference: id },
        },
      );
    }
    setModuleRecords((current) => [...linkedRecords, ...current]);
    if (paymentStatus === "Paid — manually recorded") {
      setCashflowEntries((current) => [{
        id: `cashflow-shipment-${id}`,
        type: "Income",
        category: "Shipment charges",
        amount: total,
        date: new Date().toISOString().slice(0, 10),
        station: destinationStation,
        reference: id,
        description: `Manual demo payment recorded for ${id}; unverified.`,
      }, ...current]);
    }
    setModal(null);
    setActivePage("Shipments & Consignments");
    navigate("Shipments & Consignments");
    setSearch("");
    setStatusFilter("All status");
    setShipmentPage(1);
    setToast(paymentStatus === "Paid — manually recorded"
      ? `Shipment ${id} booked; demo invoice, payment note and unposted journal draft were created.`
      : `Shipment ${id} booked; invoice ${invoice.reference} created with ${invoice.status.toLowerCase()} status.`);
  }

  async function importShipmentCsv(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;

    try {
      const rows = parseCsv(await file.text());
      if (rows.length < 2) {
        setToast("The CSV must include a header row and at least one shipment.");
        return;
      }

      const headers = rows[0].map((header) => header.trim().toLowerCase().replace(/[^a-z0-9]/g, ""));
      const indexes = new Map(headers.map((header, index) => [header, index]));
      const requiredHeaders = ["sender", "recipient", "from", "to", "shippingcharges"];
      const missingHeaders = requiredHeaders.filter((header) => !indexes.has(header));
      if (missingHeaders.length) {
        setToast(`CSV is missing required columns: ${missingHeaders.join(", ")}.`);
        return;
      }

      const getCell = (row: string[], key: string, fallback = "") =>
        row[indexes.get(key) ?? -1]?.trim() ?? fallback;
      const getNumber = (row: string[], key: string, fallback: number) => {
        const value = getCell(row, key);
        return value ? Number(value) : fallback;
      };
      const year = new Date().getFullYear();
      let sequence = 8422 + Math.max(0, shipments.length - initialShipments.length);
      const imported: Shipment[] = [];
      const invoices: ModuleRecord[] = [];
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
        if (!sender || !recipient || !from || !to || !Number.isFinite(shippingCharges) ||
          !Number.isFinite(additionalCharges) || !Number.isFinite(discount) ||
          !Number.isFinite(taxRate) || !Number.isFinite(quantity) || !Number.isFinite(weightKg) ||
          shippingCharges < 0 || additionalCharges < 0 || discount < 0 || subtotal < 0 ||
          taxRate < 0 || taxRate > 100 || quantity < 1 || weightKg < 0) {
          skipped += 1;
          continue;
        }

        let id = `NNC-${year}-${String(sequence).padStart(5, "0")}`;
        while (shipments.some((shipment) => shipment.id === id) || imported.some((shipment) => shipment.id === id)) {
          sequence += 1;
          id = `NNC-${year}-${String(sequence).padStart(5, "0")}`;
        }
        sequence += 1;
        const originStation = getCell(row, "originstation", from);
        const destinationStation = getCell(row, "destinationstation", to);
        const tax = Number((subtotal * taxRate / 100).toFixed(2));
        const total = Number((subtotal + tax).toFixed(2));
        const service = getCell(row, "service", "Standard");
        const shipment: Shipment = {
          id,
          sender,
          recipient,
          from,
          to,
          service,
          status: "Booked",
          date: "Just now",
          amount: total,
          station: destinationStation,
          originStation,
          destinationStation,
          senderPhone: getCell(row, "senderphone"),
          recipientPhone: getCell(row, "recipientphone"),
          description: getCell(row, "description"),
          quantity,
          weightKg,
          shippingCharges,
          additionalCharges,
          discount,
          tax,
          paymentStatus: "Awaiting payment",
          internalNotes: `Imported from ${file.name}.`,
          events: [{
            status: "Booked",
            detail: "Shipment imported from CSV; waybill assigned. Financial entries are local demo records.",
            location: originStation,
            time: "Just now",
            actor: activeRole,
          }],
        };
        imported.push(shipment);
        invoices.push({
          id: `invoice-${id}`,
          moduleKey: slugForModule("Invoices"),
          name: `Shipment invoice · ${id}`,
          reference: id,
          status: "Awaiting payment",
          owner: sender,
          location: destinationStation,
          amount: total,
          notes: "Generated with shipment CSV import in the local browser demo. No payment processor is connected.",
          updatedAt: formatKenyanDateTime(),
          fields: {
            customer: sender,
            waybill: id,
            service,
            subtotal: String(subtotal),
            tax: String(tax),
            total: String(total),
            paymentStatus: "Awaiting payment",
          },
        });
      }

      if (!imported.length) {
        setToast(`No shipments imported; ${skipped} row(s) need correction.`);
        return;
      }
      setShipments((current) => [...imported, ...current]);
      setModuleRecords((current) => [...invoices, ...current]);
      setActivePage("Shipments & Consignments");
      navigate("Shipments & Consignments");
      setSearch("");
      setStatusFilter("All status");
      setShipmentPage(1);
      setToast(`${imported.length} shipment(s) imported with linked invoices${skipped ? `; ${skipped} invalid row(s) skipped` : ""}.`);
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Unable to read the selected CSV file.");
    }
  }

  function addStation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("stationName")).trim();
    const code = String(form.get("stationCode")).trim().toUpperCase();
    if (stations.some((station) => station.name.toLowerCase() === name.toLowerCase() || station.code?.toLowerCase() === code.toLowerCase())) {
      setToast("A station with that name or station code already exists.");
      return;
    }
    const station: Station = {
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
      parcels: 0,
      status: "Open",
    };
    setStations((current) => [...current, station]);
    setModal(null);
    setToast(`${name} added to your pickup network`);
  }

  function addCashflowEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const amount = Number(form.get("amount"));
    const category = String(form.get("category")).trim();
    const date = String(form.get("date")).trim();
    const description = String(form.get("description")).trim();
    const station = String(form.get("station")).trim();
    const reference = String(form.get("reference")).trim();
    const allowedCategories: readonly string[] = cashflowType === "Income" ? incomeCategories : expenseCategories;
    if (!Number.isFinite(amount) || amount <= 0 || !allowedCategories.includes(category) || !date || !description || !station) {
      setToast("Enter a valid amount, category, date, station and description.");
      return;
    }
    const entry: CashflowEntry = {
      id: `cashflow-${Date.now()}`,
      type: cashflowType,
      category,
      amount,
      date,
      station,
      reference: reference || `LOCAL-${Date.now()}`,
      description,
    };
    setCashflowEntries((current) => [entry, ...current]);
    setModal(null);
    setToast(`${cashflowType} entry recorded in this browser.`);
  }

  function markAllRead() {
    setNotices((current) => current.map((notice) => ({ ...notice, unread: false })));
    setToast("All notifications marked as read");
  }

  function exportShipments() {
    downloadJson("neno-shipments.json", shipments);
    setToast("Shipment export downloaded");
  }

  function exportAnalytics() {
    downloadJson("neno-analytics.json", {
      generatedAt: new Date().toISOString(),
      source: "Current browser workspace records",
      shipmentCount: shipments.length,
      deliveryCount: shipments.filter((shipment) => shipment.status === "Delivered").length,
      delayedCount: shipments.filter((shipment) => shipment.status === "Delayed").length,
      totalShipmentValue: shipments.reduce((sum, shipment) => sum + shipment.amount, 0),
      currency: currencyCode,
      incomeTotal: cashflowEntries.filter((entry) => entry.type === "Income").reduce((sum, entry) => sum + entry.amount, 0),
      expenseTotal: cashflowEntries.filter((entry) => entry.type === "Expense").reduce((sum, entry) => sum + entry.amount, 0),
      cashflowEntries,
      shipments,
    });
    setToast("Analytics report downloaded");
  }

  function renderShipmentTable(rows: Shipment[], startIndex = 0, sortable = false) {
    function sortHeading(label: string, key: typeof shipmentSortKey) {
      if (!sortable) return label;
      return <button className="sort-heading" onClick={() => {
        if (shipmentSortKey === key) setShipmentSortDirection((value) => value === "asc" ? "desc" : "asc");
        else {
          setShipmentSortKey(key);
          setShipmentSortDirection("asc");
        }
        setShipmentPage(1);
      }}>{label}<ArrowUpDown size={12} /></button>;
    }

    return (
      <div className="table-scroll">
        <table className="shipment-table">
          <thead><tr><th>#</th><th>{sortHeading("Waybill", "id")}</th><th>{sortHeading("Recipient", "recipient")}</th><th>{sortHeading("Route", "route")}</th><th>{sortHeading("Service", "service")}</th><th>{sortHeading("Status", "status")}</th><th>{sortHeading("Created", "date")}</th><th>{sortHeading("Amount", "amount")}</th><th /></tr></thead>
          <tbody>
            {rows.map((shipment, index) => (
              <tr key={shipment.id}>
                <td>{startIndex + index + 1}</td>
                <td><button className="waybill-link" onClick={() => setSelectedShipment(shipment)}>{shipment.id}</button><span className="cell-caption">From {shipment.sender}</span></td>
                <td className="strong-cell">{shipment.recipient}</td>
                <td><span className="route-text">{shipment.from} <ArrowRight size={13} /> {shipment.to}</span></td>
                <td><span className="service-cell">{shipment.service}</span></td>
                <td><StatusBadge status={shipment.status} /></td>
                <td className="muted-cell">{shipment.date}</td>
                <td className="strong-cell">{formatCurrency(shipment.amount)}</td>
                <td><button className="icon-button table-more" aria-label={`View ${shipment.id}`} onClick={() => setSelectedShipment(shipment)}><MoreHorizontal size={18} /></button></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td className="empty-row" colSpan={9}>No shipments match your search.</td></tr>}
          </tbody>
        </table>
      </div>
    );
  }

  function renderOverview() {
    const statusDistribution = [
      { label: "Delivered", count: shipmentMetrics.delivered, color: "var(--brand-green)" },
      { label: "In transit", count: shipmentMetrics.inTransit, color: "#efa85f" },
      { label: "Awaiting collection", count: shipmentMetrics.awaitingCollection, color: "#9b8bd3" },
      { label: "Other statuses", count: shipmentMetrics.other, color: "#d9deea" },
    ];
    let statusOffset = 0;
    const donutGradient = shipmentMetrics.total > 0
      ? `conic-gradient(${statusDistribution.map((status) => {
        const start = statusOffset;
        statusOffset += status.count / shipmentMetrics.total * 100;
        return `${status.color} ${start}% ${statusOffset}%`;
      }).join(", ")})`
      : "conic-gradient(#e9edf3 0% 100%)";
    const maxRouteCount = Math.max(1, ...shipmentMetrics.routeCounts.map(([, count]) => count));
    return (
      <>
        <div className="welcome-row">
          <div><p className="eyebrow">{formatKenyanDate()}</p><h1>Operations overview</h1><p className="page-intro">A live summary of the shipment records saved in this browser.</p></div>
          <div className="welcome-actions"><button className="button button-outline" onClick={exportAnalytics}><Download size={16} /> Export report</button>{canWriteOperations && <button className="button button-primary" onClick={() => setModal("shipment")}><Plus size={17} /> New shipment</button>}</div>
        </div>
        <section className="metrics-grid">
          <StatCard icon={Package} tag="Current records" label="Total shipments" value={shipmentMetrics.total} unit="in workspace" caption="Saved shipment records" href="#recent-shipments" />
          <StatCard icon={Truck} tone="orange" tag="Current status" label="In transit" value={shipmentMetrics.inTransit} unit="shipments" caption="Marked in transit" href="#recent-shipments" />
          <StatCard icon={Check} tone="green" tag="Current status" label="Delivered" value={shipmentMetrics.delivered} unit="shipments" caption="Marked delivered" href="#recent-shipments" />
          <StatCard icon={Warehouse} tone="purple" tag="Current status" label="Awaiting collection" value={shipmentMetrics.awaitingCollection} unit="shipments" caption="At pickup stations" href="#station-summary" />
        </section>

        <section className="dashboard-grid">
          <article className="panel volume-panel">
            <div className="panel-heading"><div><h2>Shipments by route</h2><p>Route counts from the current shipment records</p></div><span className="analytics-period">Top {shipmentMetrics.routeCounts.length} routes</span></div>
            <div className="route-bars">{shipmentMetrics.routeCounts.map(([route, count], index) => <div className="route-bar-row" key={route}><div className="route-bar-label"><span>{route}</span><strong>{count}</strong></div><div className="load-track"><i className={index === 0 ? "route-bar-primary" : ""} style={{ width: `${count / maxRouteCount * 100}%` }} /></div></div>)}{shipmentMetrics.routeCounts.length === 0 && <p className="empty-chart">Create a shipment to see route activity here.</p>}</div>
          </article>
          <article className="panel status-panel">
            <div className="panel-heading"><div><h2>Shipment status</h2><p>Distribution of current workspace records</p></div></div>
            <div className="donut-wrap"><div className="donut-chart" style={{ background: donutGradient }}><div className="donut-center"><strong>{shipmentMetrics.total}</strong><span>Total</span></div></div><div className="donut-side">{statusDistribution.map((status, index) => <div key={status.label}><i className={`dot ${["dot-blue", "dot-orange", "dot-purple", "dot-gray"][index]}`} /><span>{status.label}</span><b>{status.count}</b></div>)}</div></div>
            <div className="status-foot"><span><span className="small-green-dot" /> Counts update with shipment records</span><button className="text-button" onClick={() => navigate("Shipments")}>View all <ArrowRight size={13} /></button></div>
          </article>
        </section>
        <section className="panel recent-panel" id="recent-shipments">
          <div className="panel-heading"><div><h2>Recent shipments</h2><p>A quick look at the latest activity across your network</p></div><button className="button button-outline button-small" onClick={() => navigate("Shipments")}>View all shipments <ArrowRight size={14} /></button></div>
          {renderShipmentTable(shipments.slice(0, 5))}
        </section>
        <section className="bottom-grid">
          <article className="panel station-summary" id="station-summary">
            <div className="panel-heading"><div><h2>Pickup stations</h2><p>Linked shipment load against configured capacity</p></div><button className="text-button" onClick={() => navigate("Pickup stations")}>All stations <ArrowRight size={13} /></button></div>
            <div className="station-list">{stationMetrics.slice(0, 3).map(({ station, activeParcels, occupancy }) => <div className="station-row" key={station.name}><span className="station-pin"><MapPin size={16} /></span><div className="station-name"><strong>{station.name}</strong><span>{station.location}</span></div><div className="station-load"><div><span>{activeParcels} active parcels</span><span>{occupancy}%</span></div><div className="load-track"><i style={{ width: `${occupancy}%` }} /></div></div></div>)}</div>
          </article>
          <article className="panel activity-panel">
            <div className="panel-heading"><div><h2>Latest shipment updates</h2><p>Most recent event saved on each listed shipment</p></div></div>
            <div className="activity-feed">{shipmentMetrics.recentUpdates.map(({ shipment, event }) => <div className="activity-item" key={shipment.id}><span className={`activity-icon ${shipment.status === "Delivered" ? "green" : shipment.status === "Delayed" ? "orange" : "blue"}`}>{shipment.status === "Delivered" ? <Check size={14} /> : shipment.status === "In transit" ? <Truck size={14} /> : <Package size={14} />}</span><div><p><strong>{event.status}</strong> · <button className="inline-link" onClick={() => setSelectedShipment(shipment)}>{shipment.id}</button></p><span>{event.location} · {event.time}</span></div></div>)}{shipmentMetrics.recentUpdates.length === 0 && <p className="empty-chart">Shipment events will appear here.</p>}</div>
          </article>
        </section>
      </>
    );
  }

  function renderShipments() {
    const inTransitCount = shipments.filter((item) => item.status === "In transit").length;
    const exceptionCount = shipments.filter((item) => item.status === "Delayed").length;
    return (
      <>
        <div className="welcome-row page-title-row"><div><p className="eyebrow">Operations / Shipments</p><h1>Shipments</h1><p className="page-intro">Create, track and manage every parcel in your network.</p></div>{canWriteOperations && <button className="button button-primary" onClick={() => setModal("shipment")}><Plus size={17} /> New shipment</button>}</div>
        <section className="metrics-grid">
          <StatCard icon={Package} tag="All routes" label="All shipments" value={shipments.length} caption="Across all routes" href="#shipment-records" />
          <StatCard icon={Truck} tone="orange" tag="Current status" label="In transit" value={inTransitCount} unit={inTransitCount === 1 ? "shipment" : "shipments"} caption="Currently moving" href="#shipment-records" />
          <StatCard icon={Warehouse} tone="purple" tag="Current status" label="At pickup" value={pickupCount} unit={pickupCount === 1 ? "shipment" : "shipments"} caption="Awaiting collection" href="#shipment-records" />
          <StatCard icon={Clock3} tone="red" tag="Follow-up" label="Exceptions" value={exceptionCount} caption="Need attention" href="#shipment-records" valueClassName="orange-number" />
        </section>
        <section className="panel full-table-panel" id="shipment-records">
          <div className="table-toolbar"><div className="search-field"><Search size={16} /><input placeholder="Search waybill, sender or recipient..." value={search} onChange={(event) => { setSearch(event.target.value); setShipmentPage(1); }} /><kbd>⌘ K</kbd></div><div className="toolbar-actions"><label className="select-button filter-select"><Filter size={15} /><select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setShipmentPage(1); }}><option>All status</option>{statusOptions.map((status) => <option key={status}>{status}</option>)}</select><ChevronDown size={14} /></label>{canWriteOperations && <label className="button button-outline button-small csv-import-button"><FileText size={15} /> Import CSV<input className="csv-import-input" type="file" accept=".csv,text/csv" aria-label="Import shipments from CSV" onChange={importShipmentCsv} /></label>}<button className="button button-outline button-small" onClick={exportShipments}><Download size={15} /> Export</button></div></div>
          <div className="table-note">{filteredShipments.length} shipments <span>·</span> Updated just now</div>
          {renderShipmentTable(shipmentPageRows, (visibleShipmentPage - 1) * shipmentPageSize, true)}
          <div className="table-pagination"><span>Showing <strong>{sortedShipments.length ? (visibleShipmentPage - 1) * shipmentPageSize + 1 : 0}–{Math.min(visibleShipmentPage * shipmentPageSize, sortedShipments.length)}</strong> of <strong>{sortedShipments.length}</strong> results</span><div><label className="select-button page-size-select"><span>Rows</span><select aria-label="Rows per page" value={shipmentPageSize} onChange={(event) => { setShipmentPageSize(Number(event.target.value)); setShipmentPage(1); }}><option value={10}>10</option><option value={25}>25</option><option value={50}>50</option></select></label><button className="pagination-button" disabled={visibleShipmentPage === 1} onClick={() => setShipmentPage(visibleShipmentPage - 1)}><ChevronLeft size={15} /> Previous</button><span className="page-count">{visibleShipmentPage} / {shipmentPageCount}</span><button className="pagination-button" disabled={visibleShipmentPage === shipmentPageCount} onClick={() => setShipmentPage(visibleShipmentPage + 1)}>Next <ChevronRight size={15} /></button></div></div>
        </section>
      </>
    );
  }

  function renderStations() {
    const activeStationCount = stations.filter((station) => station.status !== "Closed").length;
    function arrivalSortHeading(label: string, key: typeof arrivalSortKey) {
      return <button className="sort-heading" onClick={() => {
        if (arrivalSortKey === key) setArrivalSortDirection((value) => value === "asc" ? "desc" : "asc");
        else {
          setArrivalSortKey(key);
          setArrivalSortDirection("asc");
        }
        setArrivalPage(1);
      }}>{label}<ArrowUpDown size={12} /></button>;
    }

    return (
      <>
        <div className="welcome-row page-title-row"><div><p className="eyebrow">Operations / Network</p><h1>Pickup stations</h1><p className="page-intro">Manage parcel arrivals and collections across your network.</p></div>{canWriteStations && <button className="button button-primary" onClick={() => setModal("station")}><Plus size={17} /> Add station</button>}</div>
        <section className="metrics-grid">
          <StatCard icon={Warehouse} tag="Network" label="Active stations" value={activeStationCount} caption="Not marked closed" href="#station-list" />
          <StatCard icon={Package} tone="purple" tag="Current status" label="Awaiting collection" value={shipmentMetrics.awaitingCollection} unit={shipmentMetrics.awaitingCollection === 1 ? "shipment" : "shipments"} caption="Linked shipment records" href="#station-arrivals" />
          <StatCard icon={Check} tone="green" tag="Today" label="Collected today" value={shipmentMetrics.collectedToday} unit={shipmentMetrics.collectedToday === 1 ? "shipment" : "shipments"} caption="Marked delivered today" href="#station-arrivals" />
          <StatCard icon={Activity} tone="orange" tag="Network capacity" label="Station occupancy" value={`${networkOccupancy}%`} caption="Based on linked active parcels" href="#station-list" />
        </section>
        <section className="station-cards" id="station-list">{stationMetrics.map(({ station, activeParcels, occupancy, awaitingCollection, collectedToday }) => {
          return <article className="panel station-card" key={station.name}><div className="station-card-top"><span className="large-station-icon"><Warehouse size={20} /></span><button className="icon-button" aria-label={`More options for ${station.name}`} onClick={() => setToast(`${station.name} · ${station.manager}`)}><MoreHorizontal size={19} /></button></div><div className="station-card-title"><div><h2>{station.name}</h2><p><MapPin size={13} />{station.location}</p></div><select disabled={!canWriteStations} className={`station-status-select ${station.status.toLowerCase()}`} aria-label={`Set ${station.name} status`} value={station.status} onChange={(event) => setStations((current) => current.map((item) => item.name === station.name ? { ...item, status: event.target.value as Station["status"] } : item))}><option>Open</option><option>Busy</option><option>Closed</option></select></div><div className="station-manager"><span className="avatar avatar-small">{initialFor(station.manager)}</span><span>Managed by <strong>{station.manager}</strong></span></div><div className="station-capacity"><div><span>Active linked parcels</span><strong>{activeParcels} <small>/ {station.capacity}</small></strong></div><div className="load-track"><i style={{ width: `${occupancy}%` }} /></div></div><div className="station-card-stats"><div><span>Awaiting pickup</span><strong>{awaitingCollection}</strong></div><div><span>Collected today</span><strong>{collectedToday}</strong></div></div><div className="station-card-footer"><span className="station-open"><i />           {station.status === "Closed" ? "Currently closed" : station.operatingHours || "Hours not configured"}</span><button className="text-button" onClick={() => { setSearch(station.name); setStatusFilter("At pickup station"); setShipmentPage(1); navigate("Shipments"); }}>View parcels <ArrowRight size={13} /></button></div>{(station.code || station.county || station.phone || station.email || station.mpesaTill) && <div className="station-extra-details">{station.code && <span>Code <strong>{station.code}</strong></span>}{station.county && <span>County <strong>{station.county}</strong></span>}{station.phone && <span>Phone <strong>{station.phone}</strong></span>}{station.email && <span>Email <strong>{station.email}</strong></span>}{station.mpesaTill && <span>M-Pesa Till <strong>{station.mpesaTill}</strong></span>}</div>}</article>;
        })}</section>
        <section className="panel recent-panel station-arrivals" id="station-arrivals">
          <div className="panel-heading"><div><h2>Ready for collection</h2><p>Update a parcel when the recipient picks it up.</p></div><button className="button button-outline button-small" onClick={() => { setStatusFilter("At pickup station"); setShipmentPage(1); navigate("Shipments"); }}>View all parcels <ArrowRight size={14} /></button></div>
          <div className="table-toolbar">
            <label className="search-field module-search"><Search size={15} /><input aria-label="Search ready-for-collection parcels" placeholder="Search waybill, recipient or station..." value={arrivalSearch} onChange={(event) => { setArrivalSearch(event.target.value); setArrivalPage(1); }} /></label>
            <div className="toolbar-actions">
              <label className="select-button filter-select"><Filter size={14} /><select aria-label="Filter arrivals by station" value={arrivalStation} onChange={(event) => { setArrivalStation(event.target.value); setArrivalPage(1); }}><option>All stations</option>{stations.map((station) => <option key={station.name}>{station.name}</option>)}</select></label>
              <label className="select-button page-size-select"><span>Rows</span><select aria-label="Arrival rows per page" value={arrivalPageSize} onChange={(event) => { setArrivalPageSize(Number(event.target.value)); setArrivalPage(1); }}><option value={10}>10</option><option value={25}>25</option><option value={50}>50</option></select></label>
            </div>
          </div>
          <div className="table-note">{filteredArrivals.length} parcel(s) ready for collection</div>
          <div className="table-scroll">
            <table className="shipment-table">
              <thead><tr><th>#</th><th>{arrivalSortHeading("Waybill", "id")}</th><th>{arrivalSortHeading("Recipient", "recipient")}</th><th>{arrivalSortHeading("Pickup station", "station")}</th><th>{arrivalSortHeading("Arrived", "date")}</th><th>Status</th><th>Action</th></tr></thead>
              <tbody>
                {arrivalPageRows.map((shipment, index) => <tr key={shipment.id}><td>{(visibleArrivalPage - 1) * arrivalPageSize + index + 1}</td><td><button className="waybill-link" onClick={() => setSelectedShipment(shipment)}>{shipment.id}</button></td><td className="strong-cell">{shipment.recipient}</td><td>{shipment.station}</td><td className="muted-cell">{shipment.date}</td><td><StatusBadge status={shipment.status} /></td><td><button disabled={!canWriteStations} className="button button-outline button-small collect-button" onClick={() => updateShipmentStatus(shipment.id, "Delivered")}><Check size={14} /> Mark collected</button></td></tr>)}
                {!arrivalPageRows.length && <tr><td className="empty-row" colSpan={7}>No parcels match these filters.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="table-pagination"><span>Showing <strong>{filteredArrivals.length ? (visibleArrivalPage - 1) * arrivalPageSize + 1 : 0}–{Math.min(visibleArrivalPage * arrivalPageSize, filteredArrivals.length)}</strong> of <strong>{filteredArrivals.length}</strong> parcels</span><div><button className="pagination-button" disabled={visibleArrivalPage === 1} onClick={() => setArrivalPage(visibleArrivalPage - 1)}><ChevronLeft size={14} /> Previous</button><span className="page-count">{visibleArrivalPage} / {arrivalPageCount}</span><button className="pagination-button" disabled={visibleArrivalPage === arrivalPageCount} onClick={() => setArrivalPage(visibleArrivalPage + 1)}>Next <ChevronRight size={14} /></button></div></div>
        </section>
      </>
    );
  }

  function renderTracking() {
    return (
      <>
        <div className="tracking-hero"><span className="tracking-orb orb-one" /><span className="tracking-orb orb-two" /><div className="tracking-hero-content"><span className="tracking-kicker"><Activity size={14} /> REAL-TIME TRACKING</span><h1>Your delivery,<br />every step of the way.</h1><p>Enter your waybill number to see the latest updates on your shipment.</p><form className="tracking-search" onSubmit={(event) => { event.preventDefault(); showTracking(); }}><Package size={18} /><input aria-label="Waybill number" placeholder="Enter your waybill number" value={trackingNumber} onChange={(event) => { setTrackingNumber(event.target.value); setTrackingError(""); }} /><button className="button button-primary">Track parcel <ArrowRight size={16} /></button></form><span className="tracking-hint"><ShieldCheck size={14} /> Your shipment information is safe and secure</span></div><div className="tracking-illustration"><div className="route-dash" /><span className="map-pin pin-a"><MapPin size={21} /></span><span className="map-pin pin-b"><MapPin size={21} /></span><div className="parcel-illustration"><Box size={46} strokeWidth={1.4} /></div><span className="floating-label label-left">On the move <i /></span><span className="floating-label label-right"><Check size={13} /> Secure delivery</span></div></div>
        <section className={`tracking-result-wrap ${trackingResult || trackingError ? "has-result" : ""}`}>
          {trackingError && <div className="tracking-error"><CircleHelp size={18} /><div><strong>Shipment not found</strong><span>{trackingError}</span></div><button className="icon-button" onClick={() => setTrackingError("")}><X size={17} /></button></div>}
          {trackingResult && <article className="panel tracking-result"><div className="tracking-result-head"><div><span className="eyebrow">SHIPMENT DETAILS</span><h2>{trackingResult.id}</h2><p>{trackingResult.from} <ArrowRight size={13} /> {trackingResult.to} <span>·</span> {trackingResult.service}</p></div><StatusBadge status={trackingResult.status} /></div><div className="tracking-progress"><div className="progress-stages"><span className="completed"><i><Check size={12} /></i>Booked</span><span className={trackingResult.status !== "Processing" ? "completed" : ""}><i>{trackingResult.status === "Processing" ? "2" : <Check size={12} />}</i>In transit</span><span className={["At pickup station", "Delivered"].includes(trackingResult.status) ? "completed" : ""}><i>{["At pickup station", "Delivered"].includes(trackingResult.status) ? <Check size={12} /> : "3"}</i>At station</span><span className={trackingResult.status === "Delivered" ? "completed" : ""}><i>{trackingResult.status === "Delivered" ? <Check size={12} /> : "4"}</i>Delivered</span></div><div className="progress-line"><i style={{ width: trackingResult.status === "Delivered" ? "100%" : trackingResult.status === "At pickup station" ? "68%" : trackingResult.status === "In transit" ? "36%" : "8%" }} /></div></div><div className="tracking-columns"><div><h3>Tracking history</h3><div className="timeline">{trackingResult.events.map((event, index) => <div className={`timeline-event ${index === 0 ? "latest" : ""}`} key={`${event.status}-${event.time}`}><span className="timeline-dot">{index === 0 && <i />}</span><div><div className="timeline-event-heading"><strong>{event.status}</strong><span>{event.time}</span></div><p>{event.detail}</p><span className="timeline-location"><MapPin size={12} />{event.location}</span></div></div>)}</div></div><aside className="delivery-card"><span className="delivery-card-icon"><Package size={18} /></span><h3>Delivery information</h3><div><span>Recipient</span><strong>{trackingResult.recipient}</strong></div><div><span>Pickup location</span><strong>{trackingResult.station}</strong></div><div><span>Sender</span><strong>{trackingResult.sender}</strong></div></aside></div></article>}
          {!trackingResult && !trackingError && <div className="tracking-help"><span><Zap size={17} /></span><div><strong>Need a hand?</strong><p>Your waybill number can be found on your receipt or in your shipment confirmation.</p></div><button className="text-button" onClick={() => setToast("Support is available at support@nenocourier.com")}>Contact support <ArrowRight size={13} /></button></div>}
        </section>
        <div className="tracking-feature-row"><div><IconBadge><Activity size={17} /></IconBadge><span><strong>Live updates</strong><small>Know the moment anything changes</small></span></div><div><IconBadge tone="green"><ShieldCheck size={17} /></IconBadge><span><strong>Secure & reliable</strong><small>Your parcel is in safe hands</small></span></div><div><IconBadge tone="orange"><MapPin size={17} /></IconBadge><span><strong>Across Kenya</strong><small>Pickup and delivery through local stations</small></span></div></div>
      </>
    );
  }

  function renderAnalytics() {
    function cashflowSortHeading(label: string, key: typeof cashflowSortKey) {
      return <button className="sort-heading" onClick={() => {
        if (cashflowSortKey === key) setCashflowSortDirection((value) => value === "asc" ? "desc" : "asc");
        else {
          setCashflowSortKey(key);
          setCashflowSortDirection("asc");
        }
        setCashflowPage(1);
      }}>{label}<ArrowUpDown size={12} /></button>;
    }

    const exceptionCount = shipments.filter((shipment) => ["Delayed", "Delivery attempted", "On hold", "Lost", "Damaged"].includes(shipment.status)).length;
    const maxRouteCount = Math.max(1, ...shipmentMetrics.routeCounts.map(([, count]) => count));
    const incomeEntries = cashflowEntries.filter((entry) => entry.type === "Income");
    const expenseEntries = cashflowEntries.filter((entry) => entry.type === "Expense");
    const totalIncome = incomeEntries.reduce((sum, entry) => sum + entry.amount, 0);
    const totalExpenses = expenseEntries.reduce((sum, entry) => sum + entry.amount, 0);
    const netOperatingResult = totalIncome - totalExpenses;
    const incomeByCategory = incomeCategories.map((category) => ({
      category,
      total: incomeEntries.filter((entry) => entry.category === category).reduce((sum, entry) => sum + entry.amount, 0),
    }));
    const expensesByCategory = expenseCategories.map((category) => ({
      category,
      total: expenseEntries.filter((entry) => entry.category === category).reduce((sum, entry) => sum + entry.amount, 0),
    }));
    const maxIncome = Math.max(1, ...incomeByCategory.map((entry) => entry.total));
    const maxExpense = Math.max(1, ...expensesByCategory.map((entry) => entry.total));
    const canRecordFinancials = (roleWritePermissions[activeRole] ?? []).includes("finance-accounting");
    return (
      <>
        <div className="welcome-row page-title-row">
          <div><p className="eyebrow">Insights / Reports · Kenya · KES</p><h1>Analytics & reports</h1><p className="page-intro">Review Kenyan network activity, recorded income and operating expenses.</p></div>
          <button className="button button-primary" onClick={exportAnalytics}><Download size={16} /> Export report</button>
        </div>
        <section className="metrics-grid"><StatCard icon={Package} tag="Current records" label="Shipments processed" value={shipmentMetrics.total} unit="in workspace" caption="All saved shipment records" href="#analytics-summary" /><StatCard icon={Check} tone="green" tag="Current status" label="Delivered" value={shipmentMetrics.delivered} unit="shipments" caption="Marked delivered" href="#analytics-summary" /><StatCard icon={Truck} tone="orange" tag="Current status" label="In transit" value={shipmentMetrics.inTransit} unit="shipments" caption="Marked in transit" href="#analytics-summary" /><StatCard icon={Activity} tone="purple" tag="Current status" label="Exceptions" value={exceptionCount} unit="shipments" caption="Need operations follow-up" href="#analytics-summary" /></section>
        <section className="dashboard-grid analytics-grid"><article className="panel route-panel analytics-routes"><div className="panel-heading"><div><h2>Route distribution</h2><p>Shipment volume grouped by origin and destination</p></div></div>{shipmentMetrics.routeCounts.map(([route, count], index) => <div className="route-performance" key={route}><div className="route-rank">{String(index + 1).padStart(2, "0")}</div><div className="route-detail"><div><strong>{route}</strong><span>{count} {count === 1 ? "shipment" : "shipments"}</span></div><div className="load-track"><i style={{ width: `${count / maxRouteCount * 100}%` }} /></div></div><strong className="route-percent">{shipmentMetrics.total ? `${Math.round(count / shipmentMetrics.total * 100)}%` : "0%"}</strong></div>)}{shipmentMetrics.routeCounts.length === 0 && <p className="empty-chart">Route analysis will appear after shipments are added.</p>}</article><article className="panel analytics-status"><div className="panel-heading"><div><h2>Operational status</h2><p>Shipment counts for statuses in use</p></div></div>{shipmentStatuses.filter((status) => shipments.some((shipment) => shipment.status === status)).map((status) => { const count = shipments.filter((shipment) => shipment.status === status).length; return <div className="analytics-status-row" key={status}><span><StatusBadge status={status} /></span><strong>{count}</strong><div className="load-track"><i style={{ width: `${count / shipmentMetrics.total * 100}%` }} /></div></div>; })}{shipmentMetrics.total === 0 && <p className="empty-chart">Status insights will appear after shipments are added.</p>}</article></section>
        <section className="panel recent-panel" id="analytics-summary"><div className="panel-heading"><div><h2>Shipment summary</h2><p>Current local records; listed shipment charges are not the same as confirmed income.</p></div><span className="analytics-period">Current records</span></div><div className="report-summary-grid"><div><span>Total shipments</span><strong>{shipmentMetrics.total}</strong><small>Saved in this browser</small></div><div><span>Delivered shipments</span><strong>{shipmentMetrics.delivered}</strong><small>Current status count</small></div><div><span>Listed shipment value</span><strong>{formatCurrency(shipments.reduce((sum, item) => sum + item.amount, 0))}</strong><small>Sum of shipment amounts</small></div><div><span>Exceptions</span><strong className="orange-number">{exceptionCount}</strong><small>Need operations follow-up</small></div></div></section>
        <section className="panel recent-panel cashflow-panel">
          <div className="panel-heading">
            <div><h2>Income & operating expenses</h2><p>Record and review income and standard operating costs in Kenyan shillings.</p></div>
            {canRecordFinancials && <div className="cashflow-actions"><button className="button button-outline button-small" onClick={() => { setCashflowType("Income"); setModal("cashflow"); }}><Plus size={14} /> Add income</button><button className="button button-primary button-small" onClick={() => { setCashflowType("Expense"); setModal("cashflow"); }}><Plus size={14} /> Record expense</button></div>}
          </div>
          <div className="report-summary-grid cashflow-summary-grid">
            <div><span>Recorded income</span><strong>{formatCurrency(totalIncome)}</strong><small>{incomeEntries.length} income entries</small></div>
            <div><span>Operating expenses</span><strong>{formatCurrency(totalExpenses)}</strong><small>{expenseEntries.length} expense entries</small></div>
            <div><span>Net operating result</span><strong className={netOperatingResult < 0 ? "orange-number" : ""}>{formatCurrency(netOperatingResult)}</strong><small>Income less recorded expenses</small></div>
            <div><span>Currency</span><strong>KES</strong><small>Kenyan shilling</small></div>
          </div>
          <div className="cashflow-breakdown-grid">
            <article>
              <h3>Income by source</h3>
              {incomeByCategory.map(({ category, total }) => <div className="cashflow-category-row" key={category}><div><span>{category}</span><strong>{formatCurrency(total)}</strong></div><i><b style={{ width: `${total / maxIncome * 100}%` }} /></i></div>)}
            </article>
            <article>
              <h3>Standard expense categories</h3>
              {expensesByCategory.map(({ category, total }) => <div className="cashflow-category-row" key={category}><div><span>{category}</span><strong>{formatCurrency(total)}</strong></div><i><b style={{ width: `${total / maxExpense * 100}%` }} /></i></div>)}
            </article>
          </div>
          <div className="table-note">{filteredCashflowEntries.length} matching income and expense entries <span>·</span> illustrative values are clearly marked</div>
          <div className="table-toolbar">
            <label className="search-field module-search"><Search size={15} /><input aria-label="Search income and expense records" placeholder="Search category, station or reference..." value={cashflowSearch} onChange={(event) => { setCashflowSearch(event.target.value); setCashflowPage(1); }} /></label>
            <div className="toolbar-actions">
              <label className="select-button filter-select"><Filter size={14} /><select aria-label="Filter cashflow by type" value={cashflowTypeFilter} onChange={(event) => { setCashflowTypeFilter(event.target.value as typeof cashflowTypeFilter); setCashflowPage(1); }}><option>All types</option><option>Income</option><option>Expense</option></select></label>
              <label className="select-button page-size-select"><span>Rows</span><select aria-label="Cashflow rows per page" value={cashflowPageSize} onChange={(event) => { setCashflowPageSize(Number(event.target.value)); setCashflowPage(1); }}><option value={10}>10</option><option value={25}>25</option><option value={50}>50</option></select></label>
            </div>
          </div>
          <div className="table-scroll">
            <table className="shipment-table cashflow-table">
              <thead><tr><th>#</th><th>{cashflowSortHeading("Date", "date")}</th><th>Type</th><th>{cashflowSortHeading("Category", "category")}</th><th>{cashflowSortHeading("Station", "station")}</th><th>Reference</th><th>Description</th><th>{cashflowSortHeading("Amount", "amount")}</th></tr></thead>
              <tbody>
                {cashflowPageRows.map((entry, index) => <tr key={entry.id}><td>{(visibleCashflowPage - 1) * cashflowPageSize + index + 1}</td><td>{entry.date}</td><td><span className={`cashflow-type ${entry.type.toLowerCase()}`}>{entry.type}</span></td><td>{entry.category}</td><td>{entry.station}</td><td>{entry.reference}</td><td>{entry.description}</td><td className="strong-cell">{formatCurrency(entry.amount)}</td></tr>)}
                {!cashflowPageRows.length && <tr><td className="empty-row" colSpan={8}>No income or expense entries match these filters.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="table-pagination"><span>Showing <strong>{filteredCashflowEntries.length ? (visibleCashflowPage - 1) * cashflowPageSize + 1 : 0}–{Math.min(visibleCashflowPage * cashflowPageSize, filteredCashflowEntries.length)}</strong> of <strong>{filteredCashflowEntries.length}</strong> entries</span><div><button className="pagination-button" disabled={visibleCashflowPage === 1} onClick={() => setCashflowPage(visibleCashflowPage - 1)}><ChevronLeft size={14} /> Previous</button><span className="page-count">{visibleCashflowPage} / {cashflowPageCount}</span><button className="pagination-button" disabled={visibleCashflowPage === cashflowPageCount} onClick={() => setCashflowPage(visibleCashflowPage + 1)}>Next <ChevronRight size={14} /></button></div></div>
          <p className="cashflow-disclaimer">Illustrative demo figures are not company accounts. Entries created here are saved only in this browser; manually recorded shipment payments are unverified.</p>
        </section>
      </>
    );
  }

  function renderNotifications() {
    return (
      <>
        <div className="welcome-row page-title-row"><div><p className="eyebrow">Workspace / Updates</p><h1>Notifications</h1><p className="page-intro">Stay on top of shipment activity and things that need your attention.</p></div><button className="button button-outline" onClick={markAllRead}><CheckCheck size={16} /> Mark all as read</button></div>
        <section className="panel notifications-panel"><div className="notifications-head"><span>Today <i>{notices.length}</i></span><button className="text-button" onClick={markAllRead}>Clear unread <ArrowRight size={13} /></button></div>{notices.map((notice) => <article className={`notification-row ${notice.unread ? "unread" : ""}`} key={notice.id}><IconBadge tone={notice.kind === "arrival" ? "blue" : notice.kind === "delay" ? "orange" : "green"}>{notice.kind === "arrival" ? <Package size={17} /> : notice.kind === "delay" ? <Clock3 size={17} /> : <Check size={17} />}</IconBadge><div className="notification-content"><strong>{notice.title}</strong><p>{notice.detail}</p><span>{notice.time}</span></div>{notice.unread && <i className="unread-dot" />}</article>)}{notices.length === 0 && <div className="empty-notices"><Bell size={24} /><strong>You&apos;re all caught up</strong><span>New updates will appear here.</span></div>}</section>
      </>
    );
  }

  function renderRolesPermissions() {
    const permittedGroups = rolePermissions[activeRole] ?? [];
    const writableGroups = roleWritePermissions[activeRole] ?? [];
    return (
      <>
        <div className="welcome-row page-title-row">
          <div><p className="eyebrow">Administration / Access control</p><h1>Roles & permissions</h1><p className="page-intro">Configure which workspaces a role can see. This is a local preview, not production authentication.</p></div>
          <label className="select-button role-selector"><Users size={15} /><select aria-label="Preview role" value={activeRole} onChange={(event) => setActiveRole(event.target.value)}>{availableRoles.map((role) => <option key={role}>{role}</option>)}</select><ChevronDown size={14} /></label>
        </div>
        <div className="permission-warning"><ShieldCheck size={17} /><div><strong>Access-control preview only</strong><span>Changes persist in this browser. Enforce roles and permissions on a trusted server before production use.</span></div></div>
        <section className="panel permission-panel">
          <div className="panel-heading"><div><h2>{activeRole} · workspace access</h2><p>Configure read and write access independently for each module area.</p></div><StatusBadge status="Configurable demo policy" /></div>
          <div className="permission-table">
            {moduleGroups.map((group) => (
              <div className="permission-row" key={group.key}>
                <span><strong>{group.title}</strong><small>{group.items.length} pages · write access also requires read access</small></span>
                <label className="permission-toggle">Read<input type="checkbox" checked={permittedGroups.includes(group.key)} disabled={activeRole === "Super Administrator"} onChange={() => {
                  const removing = permittedGroups.includes(group.key);
                  setRolePermissions((current) => ({ ...current, [activeRole]: removing ? permittedGroups.filter((key) => key !== group.key) : [...permittedGroups, group.key] }));
                  if (removing) setRoleWritePermissions((current) => ({ ...current, [activeRole]: writableGroups.filter((key) => key !== group.key) }));
                }} /></label>
                <label className="permission-toggle">Write<input type="checkbox" checked={writableGroups.includes(group.key)} disabled={activeRole === "Super Administrator" || !permittedGroups.includes(group.key)} onChange={() => {
                  const granting = !writableGroups.includes(group.key);
                  setRoleWritePermissions((current) => ({ ...current, [activeRole]: granting ? [...writableGroups, group.key] : writableGroups.filter((key) => key !== group.key) }));
                  if (granting) setRolePermissions((current) => ({ ...current, [activeRole]: permittedGroups.includes(group.key) ? permittedGroups : [...permittedGroups, group.key] }));
                }} /></label>
              </div>
            ))}
          </div>
          {activeRole === "Super Administrator" && <div className="modal-info"><ShieldCheck size={15} /><span>Super Administrator always retains full workspace access in this preview.</span></div>}
        </section>
      </>
    );
  }

  function renderSettings() {
    const settingsSections = [
      { title: "General" as const, icon: Settings, description: "Workspace profile and preferences" },
      { title: "Team & access" as const, icon: Users, description: "People and permissions" },
      { title: "Notifications" as const, icon: Bell, description: "In-app and delivery channels" },
      { title: "Security" as const, icon: ShieldCheck, description: "Access and account security" },
    ];
    return (
      <>
        <div className="welcome-row page-title-row"><div><p className="eyebrow">Workspace / Preferences</p><h1>Settings</h1><p className="page-intro">Manage workspace preferences, access and notifications.</p></div></div>
        <div className="settings-layout settings-shell">
          <aside className="panel settings-menu" aria-label="Settings sections">
            <span className="settings-menu-label">PREFERENCES</span>
            {settingsSections.map(({ title, icon: SectionIcon, description }) => (
              <button key={title} className={`settings-link ${settingsSection === title ? "selected" : ""}`} aria-current={settingsSection === title ? "page" : undefined} onClick={() => setSettingsSection(title)} title={description}>
                <SectionIcon size={18} /><span><strong>{title}</strong><small>{description}</small></span><ChevronRight size={15} />
              </button>
            ))}
            <div className="settings-menu-note"><ShieldCheck size={16} /><span>Demo workspace<br />Settings are saved locally.</span></div>
          </aside>
          <section className="panel settings-content">
            {settingsSection === "General" && <>
              <div className="settings-section-head"><span className="eyebrow">GENERAL</span><h2>Workspace profile</h2><p>Company details and regional display preferences.</p></div>
              <div className="company-profile"><div className="company-mark">N</div><div><strong>Neno Courier</strong><span>Business workspace · Local demo configuration</span></div><span className="settings-status">Active</span></div>
              <div className="settings-section-head settings-subhead"><h2>Regional preferences</h2><p>Defaults used to format dates and shipment values in this browser.</p></div>
              <div className="settings-two-fields"><div className="settings-field"><label htmlFor="settings-region">Default region</label><select id="settings-region" value={defaultRegion} disabled><option>Kenya</option></select></div><div className="settings-field"><label htmlFor="settings-currency">Currency display</label><select id="settings-currency" value={displayCurrency} disabled><option>KES · Kenyan Shilling</option></select></div></div>
              <div className="settings-info-card"><span className="settings-info-icon"><Building2 size={18} /></span><div><strong>Workspace data is stored locally</strong><p>Company profile editing needs a connected workspace service. Regional preferences and panel layout are saved in this browser.</p></div></div>
            </>}
            {settingsSection === "Team & access" && <>
              <div className="settings-section-head"><span className="eyebrow">TEAM & ACCESS</span><h2>Workspace members</h2><p>Example team identities for this local preview. User accounts are not connected to sign-in.</p></div>
              <div className="settings-team-list">{[["James Mwangi", "james@nenocourier.com", activeRole], ["Mary Wanjiru", "mary@nenocourier.com", "Station Manager"], ["Samuel Kamau", "samuel@nenocourier.com", "Rider"]].map((person) => <div className="team-row" key={person[1]}><span className="avatar">{initialFor(person[0])}</span><div><strong>{person[0]}</strong><span>{person[1]}</span></div><span className="role-pill">{person[2]}</span></div>)}</div>
              <div className="settings-action-card"><div><strong>Role-based access</strong><p>Review which workspaces each preview role can read or update.</p></div><button className="button button-primary" onClick={() => navigate("Roles & Permissions")}>Manage permissions <ArrowRight size={15} /></button></div>
            </>}
            {settingsSection === "Notifications" && <>
              <div className="settings-section-head"><span className="eyebrow">NOTIFICATIONS</span><h2>Notification channels</h2><p>See what this demo workspace can currently deliver.</p></div>
              <div className="settings-channel-list"><article><span className="settings-channel-icon"><Bell size={18} /></span><div><strong>In-app notifications</strong><p>Shipment arrivals, delays and delivery updates appear in the workspace.</p></div><span className="settings-status">Available</span></article><article><span className="settings-channel-icon muted"><Zap size={18} /></span><div><strong>Email, SMS and push</strong><p>External delivery providers are not connected in this demo.</p></div><span className="settings-status unavailable">Not connected</span></article></div>
              <button className="button button-outline settings-notice-action" onClick={markAllRead}><CheckCheck size={16} /> Mark all notifications as read</button>
            </>}
            {settingsSection === "Security" && <>
              <div className="settings-section-head"><span className="eyebrow">SECURITY</span><h2>Access and account security</h2><p>Review the security boundaries for this workspace preview.</p></div>
              <div className="settings-security-card"><span className="settings-security-icon"><ShieldCheck size={20} /></span><div><strong>Authentication is not configured</strong><p>Role selection and permissions are local previews. They do not authenticate users or enforce access on a server.</p></div></div>
              <div className="settings-action-card"><div><strong>Permission controls</strong><p>Configure read and write access for the available preview roles.</p></div><button className="button button-primary" onClick={() => navigate("Roles & Permissions")}>Review permissions <ArrowRight size={15} /></button></div>
            </>}
          </section>
        </div>
      </>
    );
  }

  function renderPage() {
    if (selectedShipment) {
      const shipment = shipments.find((item) => item.id === selectedShipment.id) ?? selectedShipment;
      return <section className="panel detail-panel"><button className="back-link" onClick={() => setSelectedShipment(null)}><ChevronLeft size={16} /> Back to {activePage === "Overview" ? "overview" : "shipments"}</button><div className="detail-heading"><div><span className="eyebrow">SHIPMENT DETAILS</span><h1>{shipment.id}</h1><p>Created {shipment.date}</p></div><StatusBadge status={shipment.status} /></div><div className="detail-route"><div><span>FROM</span><strong>{shipment.from}</strong><small>{shipment.sender}</small></div><div className="route-line"><i /><ArrowRight size={16} /><i /></div><div><span>TO</span><strong>{shipment.to}</strong><small>{shipment.recipient}</small></div></div><div className="detail-summary"><div><span>Service</span><strong>{shipment.service}</strong></div><div><span>Amount</span><strong>{formatCurrency(shipment.amount)}</strong></div><div><span>Pickup station</span><strong>{shipment.station}</strong></div><div><span>Waybill</span><strong>{shipment.id}</strong></div></div>      <div className="detail-actions"><button className="button button-outline" onClick={() => showTracking(shipment.id)}><Eye size={16} /> Public tracking view</button><label className={`select-button ${canWriteOperations ? "" : "disabled"}`}><Activity size={15} /><select disabled={!canWriteOperations} aria-label="Update shipment status" value={shipment.status} onChange={(event) => updateShipmentStatus(shipment.id, event.target.value as ShipmentStatus)}>{statusOptions.map((status) => <option key={status}>{status}</option>)}</select><ChevronDown size={14} /></label></div><div className="detail-history"><h2>Shipment history</h2><div className="timeline">{shipment.events.map((event, index) => <div className={`timeline-event ${index === 0 ? "latest" : ""}`} key={`${event.status}-${event.time}`}><span className="timeline-dot">{index === 0 && <i />}</span><div><div className="timeline-event-heading"><strong>{event.status}</strong><span>{event.time}</span></div><p>{event.detail}</p><span className="timeline-location"><MapPin size={12} />{event.location}{event.actor ? ` · ${event.actor}` : ""}</span></div></div>)}</div></div></section>;
    }
    if (activePage === "Overview" || activePage === "Command Centre") return renderOverview();
    if (activePage === "Shipments" || activePage === "Shipments & Consignments") return renderShipments();
    if (["Pickup stations", "All Stations", "Station Overview"].includes(activePage)) return renderStations();
    if (activePage === "Track shipment" || activePage === "Public Shipment Tracking") return renderTracking();
    if (activePage === "Analytics" || activePage === "Business Intelligence") return renderAnalytics();
    if (activePage === "Notifications") return renderNotifications();
    if (activePage === "Settings") return renderSettings();
    if (activePage === "Roles & Permissions") return renderRolesPermissions();

    const entry = activeModuleKey ? moduleByKey.get(activeModuleKey) : moduleByTitle.get(activePage);
    if (!entry) return renderOverview();
    const permittedGroups = rolePermissions[activeRole] ?? [];
    if (!permittedGroups.includes(entry.groupKey)) {
      return <section className="panel permission-denied"><ShieldCheck size={24} /><h1>Access not granted</h1><p>The {activeRole} role does not currently have access to {entry.groupTitle}.</p><button className="button button-outline" onClick={() => navigate("Roles & Permissions")}>Review role permissions</button></section>;
    }

    const shipmentSummary = shipments.map((shipment) => ({
      id: shipment.id,
      sender: shipment.sender,
      recipient: shipment.recipient,
      from: shipment.from,
      to: shipment.to,
      status: shipment.status,
      date: shipment.date,
      amount: shipment.amount,
      station: shipment.station,
    }));
    if ([
      "Parcel Processing",
      "Dispatch & Manifests",
      "Inter-Station Transfers",
      "Deliveries",
      "Pickup & Collection",
      "Exceptions & Claims",
      "Returns Management",
      "Incoming Shipments",
      "Outgoing Shipments",
      "Station Collections",
      "Station Reconciliation",
    ].includes(entry.title)) {
      return (
        <OperationalWorkspace
          key={entry.key}
          module={entry}
          shipments={shipments}
          stations={stations}
          manifests={manifests}
          deliveries={deliveries}
          canWrite={(roleWritePermissions[activeRole] ?? []).includes(entry.groupKey)}
          activeRole={activeRole}
          onTransition={updateShipmentStatus}
          onCreateManifest={createManifest}
          onManifestAction={updateManifest}
          onCreateDelivery={createDeliveryAssignment}
          onDeliveryAction={updateDeliveryAssignment}
          onNotify={setToast}
        />
      );
    }

    return (
      <ModuleWorkspace
        key={entry.key}
        module={entry}
        records={moduleRecords}
        canWrite={(roleWritePermissions[activeRole] ?? []).includes(entry.groupKey)}
        shipments={shipmentSummary}
        onCreate={(record) => setModuleRecords((current) => [record, ...current])}
        onUpdate={(record) => setModuleRecords((current) => current.map((item) => item.id === record.id ? record : item))}
        onDelete={(recordId) => setModuleRecords((current) => current.filter((item) => item.id !== recordId))}
        onNotify={setToast}
        onOpenBooking={() => setModal("shipment")}
        onTrack={showTracking}
        onShipmentStatus={(waybill, status) => updateShipmentStatus(waybill, status)}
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
  const visibleNavGroups = moduleGroups.filter((group) => !group.standalone && (rolePermissions[activeRole] ?? []).includes(group.key));
  const workspaceCrumb = { label: "Home", onClick: () => navigate("Command Centre", "workspace") };
  const currentPageCrumb = {
    label: navigationItemLabels[activePage] ?? activePage,
    onClick: selectedShipment ? () => navigate(activePage, currentModule?.groupKey) : undefined,
  };
  const breadcrumbItems: { label: string; onClick?: () => void }[] = selectedShipment
    ? [
        workspaceCrumb,
        { label: currentModule ? navigationGroupLabels[currentModule.groupKey] ?? currentModule.groupTitle : "Courier Ops" },
        currentPageCrumb,
        { label: "Shipment details" },
      ]
    : currentModule
      ? [
          workspaceCrumb,
          ...(currentModule.groupKey === "workspace"
            ? []
            : [{ label: navigationGroupLabels[currentModule.groupKey] ?? currentModule.groupTitle }]),
          { label: navigationItemLabels[currentModule.title] ?? currentModule.title },
        ]
      : [workspaceCrumb, { label: activePage }];
  const shellStyle = { "--sidebar-width": `${sidebarCollapsed ? 76 : sidebarWidth}px` } as CSSProperties;

  if (moduleByKey.get(initialModuleKey ?? "")?.standalone) {
    return (
      <div className="standalone-portal-page">
        {renderPage()}
        {modal === "shipment" && <ShipmentCreateModal stations={stations} onClose={() => setModal(null)} onSubmit={addShipment} />}
        {toast && <div className="toast-message" role="status"><span><Check size={15} /></span>{toast}<button aria-label="Dismiss message" onClick={() => setToast("")}><X size={15} /></button></div>}
      </div>
    );
  }

  return (
    <div className={`app-shell ${mobileNavOpen ? "nav-open" : ""} ${sidebarCollapsed ? "sidebar-collapsed" : ""} ${sidebarResizing ? "sidebar-resizing" : ""}`} style={shellStyle}>
      {mobileNavOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
      <aside className="sidebar">
        <div className="brand-lockup"><div className="brand-symbol"><span /><span /><span /><span /></div><div><strong>neno<span>.</span></strong><small>COURIER & LOGISTICS</small></div><button className="sidebar-collapse" aria-label={sidebarCollapsed ? "Expand navigation" : "Collapse navigation"} title={sidebarCollapsed ? "Expand navigation" : "Collapse navigation"} onClick={() => setSidebarCollapsed((current) => !current)}>{sidebarCollapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}</button></div>
        <nav className="primary-nav">
          {visibleNavGroups.map((group) => {
            const GroupIcon = navIcons[group.key] ?? Activity;
            const isExpanded = expandedGroup === group.key;
            return (
              <div className="nav-group" key={group.key} onMouseLeave={() => { if (sidebarCollapsed) setExpandedGroup((current) => current === group.key ? "" : current); }}>
                <button className={`nav-group-toggle ${isExpanded ? "expanded" : ""}`} aria-expanded={isExpanded} title={group.title} onClick={() => toggleGroup(group.key)}>
                  <GroupIcon size={16} /><span>{navigationGroupLabels[group.key] ?? group.title}</span><ChevronDown size={14} />
                </button>
                {isExpanded && <div className="nav-group-items">{group.items.map((item) => {
                  const navModule = modules.find((module) => module.title === item && module.groupKey === group.key);
                  const selected = (navModule ? activeModuleKey === navModule.key : activePage === item) && !selectedShipment;
                  return <button key={`${group.key}-${item}`} title={item} className={`nav-item ${selected ? "active" : ""}`} onClick={() => navigate(item, group.key)}><span>{navigationItemLabels[item] ?? item}</span>{item === "Shipments & Consignments" && <i className="nav-count">{shipments.length}</i>}</button>;
                })}</div>}
              </div>
            );
          })}
          <div className="nav-group utility-nav">
            <span className="nav-label">WORKSPACE TOOLS</span>
            <button className={`nav-item ${activePage === "Notifications" ? "active" : ""}`} onClick={() => navigate("Notifications")}><Bell size={16} /><span>Notifications</span>{unreadCount > 0 && <i className="nav-count notification-count">{unreadCount}</i>}</button>
            <button className={`nav-item ${activePage === "Settings" ? "active" : ""}`} onClick={() => navigate("Settings")}><Settings size={16} /><span>Settings</span></button>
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
          aria-valuetext={sidebarCollapsed ? "Collapsed" : `${sidebarWidth} pixels`}
          tabIndex={0}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            setSidebarResizing(true);
          }}
          onPointerUp={() => setSidebarResizing(false)}
          onPointerCancel={() => setSidebarResizing(false)}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft" && !sidebarCollapsed) {
              if (sidebarWidth <= sidebarCollapseThreshold + 12) setSidebarCollapsed(true);
              else setSidebarWidth((current) => Math.max(sidebarCollapseThreshold, current - 12));
            }
            if (event.key === "ArrowRight") {
              if (sidebarCollapsed) setSidebarCollapsed(false);
              setSidebarWidth((current) => Math.min(380, Math.max(sidebarCollapseThreshold, current + (sidebarCollapsed ? 0 : 12))));
            }
          }}
        />
      </aside>
      <main className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu icon-button" aria-label="Open navigation" onClick={() => setMobileNavOpen(true)}><Menu size={20} /></button>
            <div className="workspace-menu-wrap" ref={workspaceMenuRef}>
              <button className="header-workspace-switch" aria-haspopup="menu" aria-expanded={workspaceMenuOpen} onClick={() => setWorkspaceMenuOpen((current) => !current)}>
                <span className="workspace-icon">N</span><span><strong>Neno Courier</strong><small>Business workspace</small></span><ChevronDown size={15} />
              </button>
              {workspaceMenuOpen && <div className="header-dropdown workspace-dropdown" role="menu" aria-label="Select workspace">
                <span className="dropdown-kicker">YOUR WORKSPACE</span>
                <button className="workspace-option selected" role="menuitem" onClick={() => setWorkspaceMenuOpen(false)}><span className="workspace-icon">N</span><span><strong>Neno Courier</strong><small>Current workspace</small></span><Check size={16} /></button>
                <div className="dropdown-divider" />
                <button className="dropdown-action" role="menuitem" onClick={() => { setWorkspaceMenuOpen(false); navigate("Settings"); }}><Building2 size={16} /> Workspace settings <ArrowRight size={14} /></button>
                <p className="dropdown-footnote">Only one workspace is configured in this local demo.</p>
              </div>}
            </div>
            <nav className="breadcrumbs" aria-label="Breadcrumb">
              {breadcrumbItems.map((item, index) => (
                <span className="breadcrumb-segment" key={`${item.label}-${index}`}>
                  {index > 0 && <ChevronRight size={14} aria-hidden="true" />}
                  {item.onClick
                    ? <button className="breadcrumb-link" onClick={item.onClick}>{item.label}</button>
                    : <span className="breadcrumb-current" aria-current={index === breadcrumbItems.length - 1 ? "page" : undefined}>{item.label}</span>}
                </span>
              ))}
            </nav>
          </div>
          <div className="topbar-actions">
            <div className="global-search-wrap" ref={globalSearchRef}>
              <div className={`global-search ${globalSearchOpen ? "is-open" : ""}`}>
                <Search size={16} />
                <input
                  ref={globalSearchInputRef}
                  aria-label="Search shipments"
                  aria-autocomplete="list"
                  aria-controls="global-search-results"
                  aria-expanded={globalSearchOpen}
                  role="combobox"
                  placeholder="Search shipments..."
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
                {globalSearchQuery
                  ? <button className="global-search-clear" aria-label="Clear search" onClick={() => { setGlobalSearchQuery(""); setGlobalSearchOpen(true); globalSearchInputRef.current?.focus(); }}><X size={14} /></button>
                  : <kbd>⌘ K</kbd>}
              </div>
              {globalSearchOpen && <div className="global-search-dropdown" id="global-search-results" role="listbox" aria-label="Shipment search results">
                <div className="global-search-heading"><span>{globalSearchQuery.trim() ? "SHIPMENT MATCHES" : "RECENT SHIPMENTS"}</span><kbd>Esc</kbd></div>
                {globalSearchResults.map((shipment) => (
                  <button
                    className="global-search-result"
                    key={shipment.id}
                    role="option"
                    aria-selected="false"
                    onClick={() => openGlobalSearchResult(shipment)}
                  >
                    <span className="global-search-result-icon"><Package size={16} /></span>
                    <span className="global-search-result-copy"><strong>{shipment.id}</strong><small>{shipment.from} <ArrowRight size={11} /> {shipment.to} · {shipment.recipient}</small></span>
                    <StatusBadge status={shipment.status} />
                  </button>
                ))}
                {globalSearchResults.length === 0 && <div className="global-search-empty"><Search size={17} /><span><strong>No matching shipments</strong><small>Try a waybill, sender, recipient, route or station.</small></span></div>}
                <div className="global-search-footer">
                  <span>Search waybill, sender, recipient, route or station</span>
                  {globalSearchQuery.trim() && globalSearchResults.length > 0 && <button onClick={viewGlobalSearchResults}>View all results <ArrowRight size={13} /></button>}
                </div>
              </div>}
            </div>
            <span className="topbar-divider" />
            <button className="icon-button topbar-help" aria-label="Help" onClick={() => setToast("Support is not connected in this demo workspace.")}><CircleHelp size={18} /></button>
            <div className="notice-wrapper" ref={noticeMenuRef}><button className="icon-button notification-button" aria-label="Notifications" aria-expanded={noticeOpen} onClick={() => setNoticeOpen((open) => !open)}><Bell size={18} />{unreadCount > 0 && <i />}</button>{noticeOpen && <div className="notice-popover"><div className="notice-popover-head"><strong>Notifications</strong><button onClick={markAllRead}>Mark all read</button></div>{notices.slice(0, 3).map((notice) => <button className="notice-popover-row" key={notice.id} onClick={() => { navigate("Notifications"); setNoticeOpen(false); }}><span className={`notice-mini-icon ${notice.kind}`}><Bell size={14} /></span><span><strong>{notice.title}</strong><small>{notice.time}</small></span>{notice.unread && <i />}</button>)}<button className="notice-view-all" onClick={() => { navigate("Notifications"); setNoticeOpen(false); }}>View all notifications <ArrowRight size={13} /></button></div>}</div>
            <span className="topbar-divider" />
            <div className="account-menu-wrap" ref={accountMenuRef}>
              <button className="topbar-user" aria-label="Open account menu" aria-haspopup="menu" aria-expanded={accountMenuOpen} onClick={() => setAccountMenuOpen((current) => !current)}><span className="avatar topbar-avatar">JM</span><ChevronDown size={14} /></button>
              {accountMenuOpen && <div className="header-dropdown account-dropdown" role="menu" aria-label="Account menu">
                <div className="account-summary"><span className="avatar user-avatar">JM</span><span><strong>James Mwangi</strong><small>james@nenocourier.com</small></span></div>
                <label className="account-role-control"><span>Preview role</span><select aria-label="Preview account role" value={activeRole} onChange={(event) => setActiveRole(event.target.value)}>{availableRoles.map((role) => <option key={role}>{role}</option>)}</select></label>
                {activeRole === "Rider" && <button className="dropdown-action" role="menuitem" onClick={() => { setAccountMenuOpen(false); router.push("/rider-mobile-portal"); }}><Truck size={16} /> Open rider workspace <ArrowRight size={14} /></button>}
                {["Corporate Customer", "Individual Customer"].includes(activeRole) && <button className="dropdown-action" role="menuitem" onClick={() => { setAccountMenuOpen(false); router.push("/customer-portal"); }}><Package size={16} /> Open customer portal <ArrowRight size={14} /></button>}
                <div className="dropdown-divider" />
                <button className="dropdown-action" role="menuitem" onClick={() => { setAccountMenuOpen(false); navigate("Roles & Permissions"); }}><ShieldCheck size={16} /> Access & permissions <ArrowRight size={14} /></button>
                <button className="dropdown-action" role="menuitem" onClick={() => { setAccountMenuOpen(false); navigate("Settings"); }}><Settings size={16} /> Workspace settings <ArrowRight size={14} /></button>
                <p className="dropdown-footnote">Sign-in and account management are not connected in this demo.</p>
              </div>}
            </div>
          </div>
        </header>
        <div className={`page-content ${activePage === "Track shipment" || activePage === "Public Shipment Tracking" ? "tracking-page-content" : ""}`}>
          {!moduleByTitle.has(activePage) && activePage !== "Roles & Permissions" && <DemoBanner>Sample workspace · all operational records are illustrative and stored in this browser</DemoBanner>}
          {renderPage()}
          <footer className="app-footer"><span>© {new Date().getFullYear()} Neno Courier</span><span><i /> Demo mode · local browser data</span><button onClick={() => navigate("System Monitoring")}>Demo build</button></footer>
        </div>
      </main>
      {modal === "shipment" && <ShipmentCreateModal stations={stations} onClose={() => setModal(null)} onSubmit={addShipment} />}
      {modal === "cashflow" && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="cashflow-entry-title"><div className="modal-heading"><div><span className="eyebrow">FINANCE · KES</span><h2 id="cashflow-entry-title">Record {cashflowType.toLowerCase()}</h2><p>Save a local demo entry for income and expense reporting.</p></div><button className="icon-button" aria-label="Close form" onClick={() => setModal(null)}><X size={19} /></button></div><form onSubmit={addCashflowEntry}><div className="form-grid"><label>Category<select name="category" required defaultValue={(cashflowType === "Income" ? incomeCategories : expenseCategories)[0]}>{(cashflowType === "Income" ? incomeCategories : expenseCategories).map((category) => <option key={category}>{category}</option>)}</select></label><label>Amount (KES)<input name="amount" type="number" min="0.01" step="0.01" required placeholder="e.g. 1,250" /></label><label>Date<input name="date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required /></label><label>Station<select name="station" defaultValue="Network-wide" required><option>Network-wide</option>{stations.map((station) => <option key={station.name}>{station.name}</option>)}</select></label><label>Reference<input name="reference" placeholder="Optional receipt or source reference" /></label><label className="full-field">Description<input name="description" required placeholder="Short explanation for this entry" /></label></div><div className="modal-info"><CircleDollarSign size={16} /><span>Local browser record only. This does not connect to a bank, M-Pesa, payroll or accounting ledger.</span></div><div className="modal-actions"><button type="button" className="button button-outline" onClick={() => setModal(null)}>Cancel</button><button type="submit" className="button button-primary"><Plus size={16} /> Save {cashflowType.toLowerCase()}</button></div></form></section></div>}
      {modal === "station" && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><section className="modal-card shipment-modal" role="dialog" aria-modal="true" aria-labelledby="create-station-title"><div className="modal-heading"><div><span className="eyebrow">NETWORK MANAGEMENT</span><h2 id="create-station-title">Add pickup station</h2><p>Set up station identity, contacts, operating hours and till reference.</p></div><button className="icon-button" aria-label="Close" onClick={() => setModal(null)}><X size={19} /></button></div><form onSubmit={addStation}><div className="form-grid"><label>Station code<input name="stationCode" required placeholder="e.g. NBO-01" /></label><label>Station name<input name="stationName" required placeholder="e.g. Nairobi" /></label><label>Physical address<input name="stationLocation" required placeholder="Town, neighbourhood, Kenya" /></label><label>County<input name="stationCounty" required placeholder="e.g. Nairobi County" /></label><label>Station manager<input name="stationManager" required placeholder="Full name" /></label><label>Parcel capacity<input name="stationCapacity" type="number" min="1" required placeholder="e.g. 60" /></label><label>Contact phone<input name="stationPhone" type="tel" required placeholder="+254 ..." /></label><label>Contact email<input name="stationEmail" type="email" placeholder="station@nenocourier.com" /></label><label>Operating hours<input name="operatingHours" required placeholder="e.g. Mon–Sat 8:00–20:00" /></label><label>M-Pesa Till reference<input name="mpesaTill" placeholder="Till identifier; not a credential" /></label></div><div className="modal-info"><Warehouse size={16} /><span>Bank credentials and payment secrets must only be configured in a secured backend.</span></div><div className="modal-actions"><button type="button" className="button button-outline" onClick={() => setModal(null)}>Cancel</button><button type="submit" className="button button-primary"><Plus size={16} /> Add station</button></div></form></section></div>}
      {toast && <div className="toast-message"><span><Check size={15} /></span>{toast}<button aria-label="Dismiss message" onClick={() => setToast("")}><X size={15} /></button></div>}
    </div>
  );
}
