"use client";

import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  Box,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  CircleDollarSign,
  ClipboardList,
  Clock3,
  Contact,
  CreditCard,
  Download,
  Ellipsis,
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
  Scale,
  Truck,
  UserCog,
  Users,
  Warehouse,
  X,
  Zap,
} from "lucide-react";
import Image from "next/image";
import { FormEvent, useEffect, useMemo, useState } from "react";

type Status =
  | "In transit"
  | "At pickup station"
  | "Delivered"
  | "Processing"
  | "Delayed";

type ShipmentEvent = {
  status: string;
  detail: string;
  location: string;
  time: string;
};

type Shipment = {
  id: string;
  sender: string;
  recipient: string;
  from: string;
  to: string;
  service: string;
  status: Status;
  date: string;
  amount: number;
  station: string;
  events: ShipmentEvent[];
};

type Station = {
  name: string;
  location: string;
  parcels: number;
  capacity: number;
  manager: string;
  status: "Open" | "Busy" | "Closed";
};

type Notice = {
  id: number;
  title: string;
  detail: string;
  time: string;
  unread: boolean;
  kind: "arrival" | "delay" | "delivery";
};

type UserRole = "Administrator" | "Station clerk";
type ReportKey = "shipments" | "stations" | "revenue" | "exceptions";

const initialShipments: Shipment[] = [
  {
    id: "MWG-2025-08421",
    sender: "Amina Hassan",
    recipient: "Peter Kamau",
    from: "Nairobi",
    to: "Mombasa",
    service: "Express",
    status: "In transit",
    date: "Today, 10:42 AM",
    amount: 4850000,
    station: "Mombasa Island",
    events: [
      { status: "In transit", detail: "Departed Nairobi hub", location: "Nairobi, Kenya", time: "Today, 10:42 AM" },
      { status: "Processed", detail: "Shipment scanned and sorted", location: "Nairobi, Kenya", time: "Today, 8:16 AM" },
      { status: "Shipment created", detail: "Package accepted at origin", location: "Nairobi, Kenya", time: "Yesterday, 4:32 PM" },
    ],
  },
  {
    id: "MWG-2025-08420",
    sender: "Brian Mwangi",
    recipient: "Wanjiku Njeri",
    from: "Mombasa",
    to: "Nairobi",
    service: "Standard",
    status: "At pickup station",
    date: "Today, 9:18 AM",
    amount: 3200000,
    station: "Nairobi CBD",
    events: [
      { status: "At pickup station", detail: "Ready for collection — recipient notified", location: "Nairobi CBD, Kenya", time: "Today, 9:18 AM" },
      { status: "In transit", detail: "Arrived at Nairobi destination hub", location: "Nairobi, Kenya", time: "Yesterday, 6:20 PM" },
      { status: "Shipment created", detail: "Package accepted at origin", location: "Mombasa, Kenya", time: "Yesterday, 8:10 AM" },
    ],
  },
  {
    id: "MWG-2025-08419",
    sender: "Kevin Otieno",
    recipient: "Faith Chebet",
    from: "Kisumu",
    to: "Nairobi",
    service: "Same day",
    status: "Delivered",
    date: "Today, 8:54 AM",
    amount: 1800000,
    station: "Nairobi CBD",
    events: [
      { status: "Delivered", detail: "Handed to recipient — proof of delivery recorded", location: "Nairobi, Kenya", time: "Today, 8:54 AM" },
      { status: "In transit", detail: "Out for delivery", location: "Nairobi, Kenya", time: "Today, 7:12 AM" },
      { status: "Shipment created", detail: "Package accepted at origin", location: "Kisumu, Kenya", time: "Yesterday, 5:32 PM" },
    ],
  },
  {
    id: "MWG-2025-08418",
    sender: "Mary Wambui",
    recipient: "David Kiptoo",
    from: "Nairobi",
    to: "Eldoret",
    service: "Standard",
    status: "Processing",
    date: "Today, 8:30 AM",
    amount: 3600000,
    station: "Eldoret Town",
    events: [
      { status: "Processing", detail: "Shipment sorted at origin facility", location: "Nairobi, Kenya", time: "Today, 8:30 AM" },
      { status: "Shipment created", detail: "Package accepted at origin", location: "Nairobi, Kenya", time: "Yesterday, 2:14 PM" },
    ],
  },
  {
    id: "MWG-2025-08417",
    sender: "John Mutua",
    recipient: "Anne Wafula",
    from: "Nakuru",
    to: "Nairobi",
    service: "Express",
    status: "Delayed",
    date: "Yesterday, 6:45 PM",
    amount: 5200000,
    station: "Nairobi CBD",
    events: [
      { status: "Delayed", detail: "Weather disruption — new ETA tomorrow by 2 PM", location: "Naivasha, Kenya", time: "Today, 7:05 AM" },
      { status: "In transit", detail: "Departed Nakuru hub", location: "Nakuru, Kenya", time: "Yesterday, 6:45 PM" },
      { status: "Shipment created", detail: "Package accepted at origin", location: "Nakuru, Kenya", time: "Yesterday, 11:20 AM" },
    ],
  },
  {
    id: "MWG-2025-08416",
    sender: "Halima Noor",
    recipient: "James Ochieng",
    from: "Kisumu",
    to: "Nairobi",
    service: "Standard",
    status: "At pickup station",
    date: "Yesterday, 4:12 PM",
    amount: 2200000,
    station: "Nairobi CBD",
    events: [
      { status: "At pickup station", detail: "Ready for collection — recipient notified", location: "Nairobi CBD, Kenya", time: "Yesterday, 4:12 PM" },
      { status: "In transit", detail: "Arrived at Nairobi destination hub", location: "Nairobi, Kenya", time: "Yesterday, 1:15 PM" },
      { status: "Shipment created", detail: "Package accepted at origin", location: "Kisumu, Kenya", time: "Yesterday, 9:02 AM" },
    ],
  },
];

const initialStations: Station[] = [
  { name: "Nairobi CBD", location: "Moi Avenue, Nairobi", parcels: 48, capacity: 80, manager: "Alice Wanjiru", status: "Busy" },
  { name: "Mombasa Island", location: "Nkrumah Road, Mombasa", parcels: 32, capacity: 60, manager: "Hassan Ali", status: "Open" },
  { name: "Kisumu Central", location: "Oginga Odinga Street, Kisumu", parcels: 26, capacity: 50, manager: "Mercy Achieng", status: "Open" },
  { name: "Eldoret Town", location: "Uganda Road, Eldoret", parcels: 17, capacity: 40, manager: "Daniel Kiprotich", status: "Open" },
];

const initialNotices: Notice[] = [
  { id: 1, title: "3 parcels arrived at Nairobi CBD", detail: "Station team has been notified to receive incoming items.", time: "8 min ago", unread: true, kind: "arrival" },
  { id: 2, title: "Delivery exception reported", detail: "MWG-2025-08417 · Weather disruption near Naivasha.", time: "24 min ago", unread: true, kind: "delay" },
  { id: 3, title: "Shipment successfully delivered", detail: "MWG-2025-08419 · Proof of delivery is available.", time: "1 hour ago", unread: false, kind: "delivery" },
];

const statusOptions: Status[] = ["Processing", "In transit", "At pickup station", "Delivered", "Delayed"];
const profileImageUrl = "https://images.unsplash.com/photo-1770283556277-812f8b185a64?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3Nzg4Nzd8MHwxfHNlYXJjaHwxfHxLZW55YW4lMjBtYW4lMjBwcm9mZXNzaW9uYWwlMjBwb3J0cmFpdCUyME5haXJvYml8ZW58MXx8fHwxNzk1MDIyODM5fDA&ixlib=rb-4.1.0&q=80&w=1080";
const defaultStation = "Nairobi CBD";

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES", maximumFractionDigits: 0 }).format(value);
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

type SelectOption = string | { value: string; label: string; disabled?: boolean };

function CustomSelect({
  ariaLabel,
  className = "",
  defaultValue = "",
  name,
  onChange,
  options,
  value,
}: {
  ariaLabel: string;
  className?: string;
  defaultValue?: string;
  name?: string;
  onChange?: (value: string) => void;
  options: SelectOption[];
  value?: string;
}) {
  const [open, setOpen] = useState(false);
  const [internalValue, setInternalValue] = useState(defaultValue);
  const currentValue = value ?? internalValue;
  const normalized = options.map((option) => typeof option === "string" ? { value: option, label: option } : option);
  const selected = normalized.find((option) => option.value === currentValue);

  function choose(nextValue: string) {
    if (value === undefined) setInternalValue(nextValue);
    onChange?.(nextValue);
    setOpen(false);
  }

  return (
    <div className={`custom-select ${className}`}>
      {name && <input type="hidden" name={name} value={currentValue} />}
      <button type="button" className="custom-select-trigger" aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{selected?.label || "Select an option"}</span><ChevronDown size={14} />
      </button>
      {open && <div className="custom-select-menu" role="listbox" aria-label={ariaLabel}>{normalized.map((option) => <button type="button" role="option" aria-selected={option.value === currentValue} disabled={option.disabled} key={option.value} onClick={() => choose(option.value)}><span>{option.label}</span>{option.value === currentValue && <Check size={13} />}</button>)}</div>}
    </div>
  );
}

export default function Home() {
  const [activePage, setActivePage] = useState("Command Centre");
  const [shipments, setShipments] = useState(initialShipments);
  const [stations, setStations] = useState(initialStations);
  const [notices, setNotices] = useState(initialNotices);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All status");
  const [modal, setModal] = useState<"shipment" | "station" | null>(null);
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);
  const [trackingNumber, setTrackingNumber] = useState("");
  const [trackingResult, setTrackingResult] = useState<Shipment | null>(null);
  const [trackingError, setTrackingError] = useState("");
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [period, setPeriod] = useState("Last 7 days");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [toast, setToast] = useState("");
  const [userRole, setUserRole] = useState<UserRole>("Administrator");
  const [selectedReport, setSelectedReport] = useState<ReportKey | null>(null);
  const [selectedStation, setSelectedStation] = useState(defaultStation);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem("brian-mwangi-courier-ke-data-v1");
        if (saved) {
          const data = JSON.parse(saved) as { shipments?: Shipment[]; stations?: Station[]; notices?: Notice[] };
          if (data.shipments) setShipments(data.shipments.map((shipment) => ({
            ...shipment,
            amount: shipment.amount < 100000 ? shipment.amount * 1000 : shipment.amount,
          })));
          if (data.stations) setStations(data.stations);
          if (data.notices) setNotices(data.notices);
        }
      } catch (error) {
        console.error("Could not load saved Brian Mwangi courier data.", error);
      } finally {
        setHydrated(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    window.localStorage.setItem("brian-mwangi-courier-ke-data-v1", JSON.stringify({ shipments, stations, notices }));
  }, [shipments, stations, notices, hydrated]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const activeUser = userRole === "Administrator"
    ? { name: "Brian Mwangi", role: "Administrator", station: "All stations" }
    : { name: "Alice Wanjiru", role: "Station clerk", station: selectedStation };
  const visibleShipments = useMemo(
    () => userRole === "Administrator" ? shipments : shipments.filter((shipment) => shipment.station === selectedStation),
    [shipments, userRole, selectedStation],
  );
  const visibleStations = userRole === "Administrator" ? stations : stations.filter((station) => station.name === selectedStation);
  const unreadCount = notices.filter((notice) => notice.unread).length;
  const filteredShipments = useMemo(() => visibleShipments.filter((shipment) => {
    const matchesSearch = `${shipment.id} ${shipment.sender} ${shipment.recipient} ${shipment.from} ${shipment.to} ${shipment.station}`.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === "All status" || shipment.status === statusFilter;
    return matchesSearch && matchesStatus;
  }), [visibleShipments, search, statusFilter]);
  const pickupCount = visibleShipments.filter((shipment) => shipment.status === "At pickup station").length;
  const visibleRevenue = visibleShipments.reduce((sum, shipment) => sum + shipment.amount, 0);

  function navigate(page: string) {
    setActivePage(page);
    setMobileNavOpen(false);
    setSelectedShipment(null);
    setSelectedReport(null);
  }

  function openReport(report: ReportKey) {
    setSelectedReport(report);
    setActivePage("Reports");
    setSelectedShipment(null);
  }

  function showTracking(number = trackingNumber) {
    const found = shipments.find((shipment) => shipment.id.toLowerCase() === number.trim().toLowerCase());
    setTrackingNumber(number);
    setTrackingResult(found ?? null);
    setTrackingError(found ? "" : "We couldn't find a shipment with that waybill. Check the number and try again.");
    setActivePage("Track shipment");
    setModal(null);
    setSelectedShipment(null);
  }

  function updateShipmentStatus(id: string, nextStatus: Status) {
    const shipment = shipments.find((item) => item.id === id);
    if (!shipment || shipment.status === nextStatus) return;
    if (userRole === "Station clerk" && shipment.station !== selectedStation) {
      setToast(`Station clerks can only update parcels assigned to ${selectedStation}`);
      return;
    }
    const detail = nextStatus === "At pickup station"
      ? "Arrived at destination station — notifications queued for recipient and transporter"
      : nextStatus === "Delivered"
        ? "Handed to recipient — proof of delivery recorded"
        : nextStatus === "Delayed"
          ? "Delivery exception reported — operations team notified"
          : `Shipment status updated to ${nextStatus.toLowerCase()}`;
    const event: ShipmentEvent = {
      status: nextStatus,
      detail,
      location: nextStatus === "At pickup station" || nextStatus === "Delivered" ? shipment.station : shipment.to,
      time: `Today, ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`,
    };
    setShipments((current) => current.map((item) => item.id === id ? { ...item, status: nextStatus, events: [event, ...item.events] } : item));
    if (nextStatus === "At pickup station") {
      setNotices((current) => [{ id: Date.now(), title: "Parcel arrived at destination", detail: `${id} · In-app notifications queued for transporter and recipient.`, time: "Just now", unread: true, kind: "arrival" }, ...current]);
    } else if (nextStatus === "Delayed") {
      setNotices((current) => [{ id: Date.now(), title: "Delivery exception reported", detail: `${id} · Operations team has been notified.`, time: "Just now", unread: true, kind: "delay" }, ...current]);
    } else if (nextStatus === "Delivered") {
      setNotices((current) => [{ id: Date.now(), title: "Shipment successfully delivered", detail: `${id} · Proof of delivery is available.`, time: "Just now", unread: true, kind: "delivery" }, ...current]);
    }
    if (nextStatus === "Delivered" && shipment.status === "At pickup station") {
      setStations((current) => current.map((station) => station.name === shipment.station
        ? { ...station, parcels: Math.max(0, station.parcels - 1) }
        : station));
    }
    setSelectedShipment((current) => current?.id === id ? { ...current, status: nextStatus, events: [event, ...current.events] } : current);
    setToast(nextStatus === "At pickup station" ? "Station arrival saved · in-app notifications queued" : `Shipment marked ${nextStatus.toLowerCase()}`);
  }

  function addShipment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const sender = String(form.get("sender")).trim();
    const recipient = String(form.get("recipient")).trim();
    const from = String(form.get("from")).trim();
    const to = String(form.get("to")).trim();
    const station = String(form.get("station")).trim();
    const year = new Date().getFullYear();
    let sequence = 8422 + Math.max(0, shipments.length - initialShipments.length);
    let id = `MWG-${year}-${String(sequence).padStart(5, "0")}`;
    while (shipments.some((shipment) => shipment.id === id)) {
      sequence += 1;
      id = `MWG-${year}-${String(sequence).padStart(5, "0")}`;
    }
    const shipment: Shipment = {
      id, sender, recipient, from, to, station,
      service: String(form.get("service")),
      status: "Processing",
      date: "Just now",
      amount: Number(form.get("amount")),
      events: [{ status: "Shipment created", detail: "Package accepted at origin", location: `${from}`, time: "Just now" }],
    };
    setShipments((current) => [shipment, ...current]);
    setModal(null);
    setActivePage("Shipments");
    setSearch("");
    setStatusFilter("All status");
    setToast(`Shipment created · Waybill ${id}`);
  }

  function addStation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("stationName")).trim();
    if (stations.some((station) => station.name.toLowerCase() === name.toLowerCase())) {
      setToast("A pickup station with that name already exists");
      return;
    }
    const station: Station = {
      name,
      location: String(form.get("stationLocation")).trim(),
      manager: String(form.get("stationManager")).trim(),
      capacity: Number(form.get("stationCapacity")),
      parcels: 0,
      status: "Open",
    };
    setStations((current) => [...current, station]);
    setModal(null);
    setToast(`${name} added to your pickup network`);
  }

  function markAllRead() {
    setNotices((current) => current.map((notice) => ({ ...notice, unread: false })));
    setToast("All notifications marked as read");
  }

  function exportShipments() {
    downloadJson(userRole === "Administrator" ? "neno-all-shipments.json" : "neno-nairobi-cbd-shipments.json", visibleShipments);
    setToast("Shipment export downloaded");
  }

  function exportAnalytics() {
    downloadJson("mwangi-analytics.json", {
      generatedAt: new Date().toISOString(),
      period,
      scope: activeUser.station,
      shipmentCount: visibleShipments.length,
      deliveryCount: visibleShipments.filter((shipment) => shipment.status === "Delivered").length,
      delayedCount: visibleShipments.filter((shipment) => shipment.status === "Delayed").length,
      totalShipmentValue: visibleRevenue,
      currency: "KES",
      shipments: visibleShipments,
    });
    setToast("Analytics report downloaded");
  }

  function renderShipmentTable(rows: Shipment[]) {
    return (
      <div className="table-scroll">
        <table className="shipment-table">
          <thead><tr><th>Waybill</th><th>Recipient</th><th>Route</th><th>Service</th><th>Status</th><th>Created</th><th>Amount</th><th /></tr></thead>
          <tbody>
            {rows.map((shipment) => (
              <tr key={shipment.id}>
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
            {rows.length === 0 && <tr><td className="empty-row" colSpan={8}>No shipments match your search.</td></tr>}
          </tbody>
        </table>
      </div>
    );
  }

  function renderOverview() {
    return (
      <>
        <div className="welcome-row">
          <div><p className="eyebrow">{new Date().toLocaleDateString("en-KE", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p><h1>Good morning, {activeUser.name.split(" ")[0]} <span>✦</span></h1><p className="page-intro">{userRole === "Administrator" ? "Here’s what’s happening across your logistics network today." : `Here’s what needs your attention at ${selectedStation} today.`}</p></div>
          <div className="welcome-actions"><button className="button button-outline" onClick={exportAnalytics}><Download size={16} /> Export report</button><button className="button button-primary" onClick={() => setModal("shipment")}><Plus size={17} /> New shipment</button></div>
        </div>
        {userRole === "Station clerk" && <div className="workspace-note"><Warehouse size={17} /><span>You are working in <strong>{selectedStation}</strong>. Shipment records, activities and reports are limited to this station.</span></div>}
        <section className="metrics-grid">
          <button className="metric-card metric-button" onClick={() => openReport("shipments")}><div className="metric-top"><IconBadge><Package size={18} /></IconBadge><span className="trend positive"><ArrowUpRight size={14} /> 12.8%</span></div><p className="metric-label">Total shipments</p><div className="metric-value">{userRole === "Administrator" ? (1248 + shipments.length - initialShipments.length).toLocaleString() : visibleShipments.length}<span className="metric-unit">this month</span></div><div className="metric-bottom"><span>Open shipment report</span><ArrowRight size={13} /></div></button>
          <button className="metric-card metric-button" onClick={() => navigate("Operations")}><div className="metric-top"><IconBadge tone="orange"><Truck size={18} /></IconBadge><span className="trend positive"><ArrowUpRight size={14} /> 8.2%</span></div><p className="metric-label">In transit</p><div className="metric-value">{visibleShipments.filter((item) => item.status === "In transit").length}<span className="metric-unit">packages</span></div><div className="metric-bottom"><span>View operations</span><span className="metric-pulse"><i /> Live</span></div></button>
          <button className="metric-card metric-button" onClick={() => openReport("revenue")}><div className="metric-top"><IconBadge tone="green"><CircleDollarSign size={18} /></IconBadge><span className="trend positive"><ArrowUpRight size={14} /> 4.6%</span></div><p className="metric-label">Service revenue</p><div className="metric-value">{formatCurrency(visibleRevenue)}<span className="metric-unit">listed records</span></div><div className="metric-bottom"><span>Open revenue report</span><span className="goal-track"><i /></span></div></button>
          <button className="metric-card metric-button" onClick={() => navigate("Pickup stations")}><div className="metric-top"><IconBadge tone="purple"><Warehouse size={18} /></IconBadge><span className="trend neutral">{userRole === "Administrator" ? "Across network" : selectedStation}</span></div><p className="metric-label">At pickup stations</p><div className="metric-value">{pickupCount}<span className="metric-unit">awaiting collection</span></div><div className="metric-bottom"><span>Average hold: 1.4 days</span><span className="text-button">View station <ArrowRight size={13} /></span></div></button>
        </section>

        <section className="dashboard-grid">
          <article className="panel volume-panel">
            <div className="panel-heading"><div><h2>Shipment volume</h2><p>{userRole === "Administrator" ? "Delivery performance across all stations" : `Delivery performance for ${selectedStation}`}</p></div><button className="select-button" onClick={() => setPeriod(period === "Last 7 days" ? "Last 30 days" : "Last 7 days")}><CalendarDays size={15} />{period}<ChevronDown size={14} /></button></div>
            <div className="chart-summary"><div><span className="summary-label">Total shipments</span><strong>1,248</strong><span className="summary-change"><ArrowUpRight size={14} /> 12.8% <span>vs. previous period</span></span></div><div className="chart-legend"><span><i className="legend-blue" /> This period</span><span><i className="legend-light" /> Previous period</span></div></div>
            <div className="chart-area">
              <div className="chart-y-labels"><span>500</span><span>400</span><span>300</span><span>200</span><span>100</span><span>0</span></div>
              <div className="chart-plot">
                <div className="chart-grid-lines"><i /><i /><i /><i /><i /><i /></div>
                <svg className="line-chart" viewBox="0 0 720 210" preserveAspectRatio="none" role="img" aria-label="Shipment volume increased over the last 7 days">
                  <defs><linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#62b900" stopOpacity=".17" /><stop offset="100%" stopColor="#62b900" stopOpacity="0" /></linearGradient></defs>
                  <path d="M0 158 C40 151 52 120 98 133 S155 172 202 128 S259 117 306 137 S355 84 411 98 S467 143 514 85 S568 108 617 66 S675 85 720 28 L720 210 L0 210 Z" fill="url(#chartFill)" />
                  <path d="M0 158 C40 151 52 120 98 133 S155 172 202 128 S259 117 306 137 S355 84 411 98 S467 143 514 85 S568 108 617 66 S675 85 720 28" fill="none" stroke="#62b900" strokeWidth="3" vectorEffect="non-scaling-stroke" />
                  <path d="M0 175 C45 160 55 170 98 160 S160 151 202 164 S260 140 306 157 S365 126 411 149 S465 155 514 131 S569 143 617 124 S675 136 720 111" fill="none" stroke="#c7d0e4" strokeWidth="2" strokeDasharray="5 6" vectorEffect="non-scaling-stroke" />
                  <circle cx="720" cy="28" r="5" fill="#62b900" stroke="white" strokeWidth="3" vectorEffect="non-scaling-stroke" />
                </svg>
                <div className="chart-x-labels"><span>Feb 12</span><span>Feb 13</span><span>Feb 14</span><span>Feb 15</span><span>Feb 16</span><span>Feb 17</span><span>Feb 18</span></div>
              </div>
            </div>
          </article>
          <article className="panel status-panel">
            <div className="panel-heading"><div><h2>Shipment status</h2><p>Live overview of your parcels</p></div><button className="icon-button" aria-label="More options"><Ellipsis size={20} /></button></div>
            <div className="donut-wrap"><div className="donut-chart"><div className="donut-center"><strong>1,248</strong><span>Total</span></div></div><div className="donut-side"><div><i className="dot dot-blue" /><span>Delivered</span><b>926</b></div><div><i className="dot dot-orange" /><span>In transit</span><b>183</b></div><div><i className="dot dot-purple" /><span>Processing</span><b>96</b></div><div><i className="dot dot-gray" /><span>Other</span><b>43</b></div></div></div>
            <div className="status-foot"><span><span className="small-green-dot" /> 98.4% delivery success rate</span><button className="text-button" onClick={() => navigate("Shipments")}>View all <ArrowRight size={13} /></button></div>
          </article>
        </section>
        <section className="panel recent-panel">
          <div className="panel-heading"><div><h2>Recent shipments</h2><p>A quick look at the latest activity across your network</p></div><button className="button button-outline button-small" onClick={() => navigate("Shipments")}>View all shipments <ArrowRight size={14} /></button></div>
          {renderShipmentTable(visibleShipments.slice(0, 5))}
        </section>
        <section className="bottom-grid">
          <article className="panel station-summary">
            <div className="panel-heading"><div><h2>Pickup stations</h2><p>Parcel activity at your busiest locations</p></div><button className="text-button" onClick={() => navigate("Pickup stations")}>All stations <ArrowRight size={13} /></button></div>
            <div className="station-list">{visibleStations.slice(0, 3).map((station) => <div className="station-row" key={station.name}><span className="station-pin"><MapPin size={16} /></span><div className="station-name"><strong>{station.name}</strong><span>{station.location}</span></div><div className="station-load"><div><span>{station.parcels} parcels</span><span>{Math.round(station.parcels / station.capacity * 100)}%</span></div><div className="load-track"><i style={{ width: `${station.parcels / station.capacity * 100}%` }} /></div></div></div>)}</div>
          </article>
          <article className="panel activity-panel">
            <div className="panel-heading"><div><h2>Recent activity</h2><p>The latest updates from your team</p></div><button className="icon-button" aria-label="More options"><Ellipsis size={20} /></button></div>
            <div className="activity-feed"><div className="activity-item"><span className="activity-icon green"><Check size={14} /></span><div><p><strong>Delivery completed</strong> for <button className="inline-link" onClick={() => setSelectedShipment(shipments[2])}>MWG-2025-08419</button></p><span>Nairobi, Kenya · 8:54 AM</span></div></div><div className="activity-item"><span className="activity-icon blue"><Package size={14} /></span><div><p><strong>3 parcels arrived</strong> at Nairobi CBD station</p><span>Station update · 8:40 AM</span></div></div><div className="activity-item"><span className="activity-icon orange"><Truck size={14} /></span><div><p><strong>Route departed</strong> Mombasa → Nairobi</p><span>Driver: Joseph Otieno · 8:16 AM</span></div></div></div>
          </article>
        </section>
      </>
    );
  }

  function renderShipments() {
    return (
      <>
        <div className="welcome-row page-title-row"><div><p className="eyebrow">Operations / Shipments</p><h1>Shipments</h1><p className="page-intro">Create, track and manage every parcel in your network.</p></div><button className="button button-primary" onClick={() => setModal("shipment")}><Plus size={17} /> New shipment</button></div>
        <div className="metrics-grid compact-metrics"><article className="metric-card compact"><span className="metric-label">All shipments</span><strong>{visibleShipments.length}</strong><span className="compact-caption">{activeUser.station}</span></article><article className="metric-card compact"><span className="metric-label">In transit</span><strong>{visibleShipments.filter((item) => item.status === "In transit").length}</strong><span className="compact-caption">Currently moving</span></article><article className="metric-card compact"><span className="metric-label">At pickup</span><strong>{pickupCount}</strong><span className="compact-caption">Awaiting collection</span></article><article className="metric-card compact"><span className="metric-label">Exceptions</span><strong className="orange-number">{visibleShipments.filter((item) => item.status === "Delayed").length}</strong><span className="compact-caption">Need attention</span></article></div>
        <section className="panel full-table-panel">
          <div className="table-toolbar"><div className="search-field"><Search size={16} /><input placeholder="Search waybill, sender or recipient..." value={search} onChange={(event) => setSearch(event.target.value)} /><kbd>⌘ K</kbd></div><div className="toolbar-actions"><div className="filter-control"><Filter size={15} /><CustomSelect ariaLabel="Filter shipment status" className="filter-select" value={statusFilter} onChange={setStatusFilter} options={["All status", ...statusOptions]} /></div><button className="button button-outline button-small" onClick={exportShipments}><Download size={15} /> Export</button></div></div>
          <div className="table-note">{filteredShipments.length} shipments <span>·</span> Updated just now</div>
          {renderShipmentTable(filteredShipments)}
          <div className="table-pagination"><span>Showing <strong>{filteredShipments.length ? 1 : 0}–{filteredShipments.length}</strong> of <strong>{filteredShipments.length}</strong> results</span><div><button className="pagination-button" disabled><ChevronLeft size={15} /> Previous</button><button className="pagination-button" disabled>Next <ChevronRight size={15} /></button></div></div>
        </section>
      </>
    );
  }

  function renderStations() {
    return (
      <>
        <div className="welcome-row page-title-row"><div><p className="eyebrow">Operations / Network</p><h1>{userRole === "Administrator" ? "Pickup stations" : `${selectedStation} station desk`}</h1><p className="page-intro">{userRole === "Administrator" ? "Manage parcel arrivals and collections across your Kenyan network." : "Receive parcels, record collections and monitor your station workload."}</p></div>{userRole === "Administrator" && <button className="button button-primary" onClick={() => setModal("station")}><Plus size={17} /> Add station</button>}</div>
        <section className="metrics-grid compact-metrics"><article className="metric-card compact"><span className="metric-label">Active stations</span><strong>{visibleStations.length}</strong><span className="compact-caption">Across Kenya</span></article><article className="metric-card compact"><span className="metric-label">Awaiting collection</span><strong>{pickupCount}</strong><span className="compact-caption">{activeUser.station}</span></article><article className="metric-card compact"><span className="metric-label">Collected today</span><strong>{userRole === "Administrator" ? 64 : 24}</strong><span className="compact-caption">↑ 12% vs yesterday</span></article><article className="metric-card compact"><span className="metric-label">Capacity used</span><strong>{Math.round(visibleStations.reduce((sum, station) => sum + station.parcels, 0) / Math.max(1, visibleStations.reduce((sum, station) => sum + station.capacity, 0)) * 100)}%</strong><span className="compact-caption">Healthy utilization</span></article></section>
        <section className="station-cards">{visibleStations.map((station, index) => {
          const stationShipments = shipments.filter((shipment) => shipment.station === station.name);
          const arrivals = stationShipments.filter((shipment) => shipment.status === "At pickup station");
          return <article className="panel station-card" key={station.name}><div className="station-card-top"><span className="large-station-icon"><Warehouse size={20} /></span><button className="icon-button" aria-label={`Open report for ${station.name}`} onClick={() => openReport("stations")}><BarChart3 size={18} /></button></div><div className="station-card-title"><div><h2>{station.name}</h2><p><MapPin size={13} />{station.location}</p></div><CustomSelect className={`station-status-select ${station.status.toLowerCase()}`} ariaLabel={`Set ${station.name} status`} value={station.status} options={["Open", "Busy", "Closed"]} onChange={(nextStatus) => setStations((current) => current.map((item) => item.name === station.name ? { ...item, status: nextStatus as Station["status"] } : item))} /></div><div className="station-manager"><span className="avatar avatar-small">{initialFor(station.manager)}</span><span>Managed by <strong>{station.manager}</strong></span></div><div className="station-capacity"><div><span>Station capacity</span><strong>{station.parcels} <small>/ {station.capacity}</small></strong></div><div className="load-track"><i style={{ width: `${station.parcels / station.capacity * 100}%` }} /></div></div><div className="station-card-stats"><div><span>Awaiting pickup</span><strong>{arrivals.length}</strong></div><div><span>Collected today</span><strong>{[24, 18, 14, 8][index % 4]}</strong></div></div><div className="station-card-footer"><span className="station-open"><i /> {station.status === "Closed" ? "Currently closed" : "Open until 8:00 PM"}</span><button className="text-button" onClick={() => { setSearch(station.name); setStatusFilter("At pickup station"); setActivePage("Shipments"); }}>View parcels <ArrowRight size={13} /></button></div></article>;
        })}</section>
        <section className="panel recent-panel station-arrivals"><div className="panel-heading"><div><h2>Ready for collection</h2><p>Update a parcel when the recipient picks it up.</p></div><button className="button button-outline button-small" onClick={() => { setStatusFilter("At pickup station"); navigate("Shipments"); }}>View all parcels <ArrowRight size={14} /></button></div><div className="table-scroll"><table className="shipment-table"><thead><tr><th>Waybill</th><th>Recipient</th><th>Pickup station</th><th>Arrived</th><th>Status</th><th>Action</th></tr></thead><tbody>{visibleShipments.filter((shipment) => shipment.status === "At pickup station").map((shipment) => <tr key={shipment.id}><td><button className="waybill-link" onClick={() => setSelectedShipment(shipment)}>{shipment.id}</button></td><td className="strong-cell">{shipment.recipient}</td><td>{shipment.station}</td><td className="muted-cell">{shipment.date}</td><td><StatusBadge status={shipment.status} /></td><td><button className="button button-outline button-small collect-button" onClick={() => updateShipmentStatus(shipment.id, "Delivered")}><Check size={14} /> Mark collected</button></td></tr>)}{pickupCount === 0 && <tr><td className="empty-row" colSpan={6}>No parcels awaiting collection right now.</td></tr>}</tbody></table></div></section>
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
          {!trackingResult && !trackingError && <div className="tracking-help"><span><Zap size={17} /></span><div><strong>Need a hand?</strong><p>Your waybill number can be found on your receipt or in your shipment confirmation.</p></div><button className="text-button" onClick={() => setToast("Support is available at support@neno.co.ke")}>Contact support <ArrowRight size={13} /></button></div>}
        </section>
        <div className="tracking-feature-row"><div><IconBadge><Activity size={17} /></IconBadge><span><strong>Live updates</strong><small>Know the moment anything changes</small></span></div><div><IconBadge tone="green"><ShieldCheck size={17} /></IconBadge><span><strong>Secure & reliable</strong><small>Your parcel is in safe hands</small></span></div><div><IconBadge tone="orange"><MapPin size={17} /></IconBadge><span><strong>Door to door</strong><small>Across 40+ towns in Kenya</small></span></div></div>
      </>
    );
  }

  function renderAnalytics() {
    const total = visibleShipments.length;
    const delivered = visibleShipments.filter((shipment) => shipment.status === "Delivered").length;
    const delayed = visibleShipments.filter((shipment) => shipment.status === "Delayed").length;
    return (
      <>
        <div className="welcome-row page-title-row">
          <div><p className="eyebrow">Insights / Reports</p><h1>Analytics & reports</h1><p className="page-intro">Make smarter decisions with a clear view of your operations.</p></div>
          <div className="welcome-actions">
            <button className="select-button" onClick={() => setPeriod(period === "Last 7 days" ? "Last 30 days" : "Last 7 days")}><CalendarDays size={15} />{period}<ChevronDown size={14} /></button>
            <button className="button button-primary" onClick={exportAnalytics}><Download size={16} /> Export report</button>
          </div>
        </div>
        <section className="metrics-grid"><article className="metric-card"><div className="metric-top"><IconBadge><Package size={18} /></IconBadge><span className="trend positive"><ArrowUpRight size={14} /> 12.8%</span></div><p className="metric-label">Shipments processed</p><div className="metric-value">1,248<span className="metric-unit">this month</span></div><div className="metric-bottom"><span>vs. last month</span></div></article><article className="metric-card"><div className="metric-top"><IconBadge tone="green"><Check size={18} /></IconBadge><span className="trend positive"><ArrowUpRight size={14} /> 4.6%</span></div><p className="metric-label">On-time delivery</p><div className="metric-value">98.4<span className="metric-unit">%</span></div><div className="metric-bottom"><span>Target: 96%</span><span className="goal-track"><i /></span></div></article><article className="metric-card"><div className="metric-top"><IconBadge tone="orange"><Clock3 size={18} /></IconBadge><span className="trend positive"><ArrowDown size={14} /> 8.2%</span></div><p className="metric-label">Avg. delivery time</p><div className="metric-value">1.8<span className="metric-unit">days</span></div><div className="metric-bottom"><span>0.2 days faster</span></div></article><article className="metric-card"><div className="metric-top"><IconBadge tone="purple"><Activity size={18} /></IconBadge><span className="trend neutral">This month</span></div><p className="metric-label">Shipment exceptions</p><div className="metric-value">{delayed + 16}<span className="metric-unit">shipments</span></div><div className="metric-bottom"><span>{delayed} require attention</span></div></article></section>
        <section className="dashboard-grid analytics-grid"><article className="panel volume-panel"><div className="panel-heading"><div><h2>Delivery performance</h2><p>Shipment volume and on-time delivery</p></div><button className="select-button" onClick={() => setPeriod(period === "Last 7 days" ? "Last 30 days" : "Last 7 days")}><CalendarDays size={15} />{period}<ChevronDown size={14} /></button></div><div className="chart-summary"><div><span className="summary-label">Successful deliveries</span><strong>98.4%</strong><span className="summary-change"><ArrowUpRight size={14} /> 4.6% <span>vs. previous period</span></span></div></div><div className="chart-area analytics-chart"><div className="chart-y-labels"><span>100%</span><span>80%</span><span>60%</span><span>40%</span><span>20%</span><span>0%</span></div><div className="chart-plot"><div className="chart-grid-lines"><i /><i /><i /><i /><i /><i /></div><svg className="line-chart" viewBox="0 0 720 210" preserveAspectRatio="none"><path d="M0 102 C42 96 53 73 102 81 S160 92 206 70 S263 79 310 67 S362 94 412 60 S466 72 516 48 S570 73 620 41 S676 48 720 23" fill="none" stroke="#62b900" strokeWidth="3" vectorEffect="non-scaling-stroke" /><path d="M0 134 C42 129 54 122 102 126 S160 138 206 115 S264 124 310 102 S364 116 412 91 S468 112 516 83 S571 99 620 75 S676 83 720 60" fill="none" stroke="#0a3154" strokeWidth="2" strokeDasharray="5 6" vectorEffect="non-scaling-stroke" /></svg><div className="chart-x-labels"><span>Feb 12</span><span>Feb 13</span><span>Feb 14</span><span>Feb 15</span><span>Feb 16</span><span>Feb 17</span><span>Feb 18</span></div></div></div><div className="analytics-legend"><span><i className="legend-blue" /> Shipments</span><span><i className="legend-green" /> On-time delivery</span></div></article><article className="panel route-panel"><div className="panel-heading"><div><h2>Top routes</h2><p>Highest volume corridors</p></div><button className="icon-button" aria-label="More options"><Ellipsis size={20} /></button></div>{[["Nairobi", "Mombasa", "384", "92%"], ["Nairobi", "Kisumu", "246", "88%"], ["Nairobi", "Eldoret", "192", "76%"], ["Nakuru", "Nairobi", "148", "64%"]].map((route, index) => <div className="route-performance" key={route[0] + route[1]}><div className="route-rank">0{index + 1}</div><div className="route-detail"><div><strong>{route[0]} <ArrowRight size={12} /> {route[1]}</strong><span>{route[2]} shipments</span></div><div className="load-track"><i style={{ width: route[3] }} /></div></div><strong className="route-percent">{route[3]}</strong></div>)}</article></section>
        <section className="panel recent-panel"><div className="panel-heading"><div><h2>Shipment summary</h2><p>Based on your current operational data</p></div><span className="analytics-period">{period}</span></div><div className="report-summary-grid"><button onClick={() => openReport("shipments")}><span>Total active records</span><strong>{total}</strong><small>Open shipment report</small></button><button onClick={() => openReport("shipments")}><span>Delivered shipments</span><strong>{delivered}</strong><small>Open performance report</small></button><button onClick={() => openReport("revenue")}><span>Service revenue</span><strong>{formatCurrency(visibleRevenue)}</strong><small>Open revenue report</small></button><button onClick={() => openReport("exceptions")}><span>Exceptions</span><strong className="orange-number">{delayed}</strong><small>Open exceptions report</small></button></div></section>
      </>
    );
  }

  function renderReports() {
    const reports: { key: ReportKey; title: string; description: string; icon: typeof Package; tone: "blue" | "green" | "orange" | "purple" }[] = [
      { key: "shipments", title: "Shipment performance", description: "Volume, delivery status and service-level performance.", icon: Package, tone: "blue" },
      { key: "stations", title: "Station performance", description: "Capacity, collections and parcel activity by pickup station.", icon: Warehouse, tone: "purple" },
      { key: "revenue", title: "Revenue report", description: "Service revenue and shipment value reported in Kenyan shillings.", icon: CircleDollarSign, tone: "green" },
      { key: "exceptions", title: "Exceptions report", description: "Delayed parcels and operational issues requiring follow-up.", icon: Clock3, tone: "orange" },
    ];
    if (!selectedReport) {
      return (
        <>
          <div className="welcome-row page-title-row"><div><p className="eyebrow">Insights / Reports</p><h1>Operational reports</h1><p className="page-intro">{userRole === "Administrator" ? "Open detailed reports for every station in the network." : `Reports are scoped to ${selectedStation}.`}</p></div><button className="button button-outline" onClick={exportAnalytics}><Download size={16} /> Export data</button></div>
          <section className="report-card-grid">
            {reports.map((report) => {
              const Icon = report.icon;
              return <button className="report-card" key={report.key} onClick={() => setSelectedReport(report.key)}><IconBadge tone={report.tone}><Icon size={18} /></IconBadge><strong>{report.title}</strong><p>{report.description}</p><span className="report-arrow"><ArrowRight size={14} /></span></button>;
            })}
          </section>
          <section className="panel recent-panel"><div className="panel-heading"><div><h2>Report snapshot</h2><p>{activeUser.station} · {period}</p></div><button className="select-button" onClick={() => setPeriod(period === "Last 7 days" ? "Last 30 days" : "Last 7 days")}><CalendarDays size={15} />{period}<ChevronDown size={14} /></button></div><div className="report-summary-grid"><button onClick={() => setSelectedReport("shipments")}><span>Shipment records</span><strong>{visibleShipments.length}</strong><small>Open detailed report</small></button><button onClick={() => setSelectedReport("stations")}><span>Stations in scope</span><strong>{visibleStations.length}</strong><small>Open station report</small></button><button onClick={() => setSelectedReport("revenue")}><span>Service revenue</span><strong>{formatCurrency(visibleRevenue)}</strong><small>Open revenue report</small></button><button onClick={() => setSelectedReport("exceptions")}><span>Exceptions</span><strong className="orange-number">{visibleShipments.filter((item) => item.status === "Delayed").length}</strong><small>Open exceptions report</small></button></div></section>
        </>
      );
    }

    const report = reports.find((item) => item.key === selectedReport) ?? reports[0];
    const delivered = visibleShipments.filter((item) => item.status === "Delivered");
    const exceptions = visibleShipments.filter((item) => item.status === "Delayed");
    const detailRows = selectedReport === "exceptions" ? exceptions : visibleShipments;
    return (
      <>
        <button className="back-link" onClick={() => setSelectedReport(null)}><ChevronLeft size={16} /> Back to reports</button>
        <section className="panel report-detail-panel">
          <div className="report-detail-head"><div><span className="mini-label">DETAILED REPORT</span><h1>{report.title}</h1><p>{report.description}</p></div><div className="report-meta"><span><CalendarDays size={14} />{period}</span><span><MapPin size={14} /><strong>{activeUser.station}</strong></span><button className="button button-outline button-small" onClick={exportAnalytics}><Download size={14} /> Export</button></div></div>
          <div className="station-report-grid">
            <div className="station-report-item"><span>Shipments</span><strong>{visibleShipments.length}</strong><small>Records in current scope</small></div>
            <div className="station-report-item"><span>Delivered</span><strong>{delivered.length}</strong><small>{visibleShipments.length ? Math.round(delivered.length / visibleShipments.length * 100) : 0}% completion rate</small></div>
            <div className="station-report-item"><span>Revenue</span><strong>{formatCurrency(visibleRevenue)}</strong><small>All values in KES</small></div>
            <div className="station-report-item"><span>Exceptions</span><strong className="orange-number">{exceptions.length}</strong><small>Requires follow-up</small></div>
          </div>
          {selectedReport === "stations" ? <div className="table-scroll"><table className="shipment-table"><thead><tr><th>Station</th><th>Manager</th><th>Parcels</th><th>Capacity used</th><th>Status</th><th>Revenue</th></tr></thead><tbody>{visibleStations.map((station) => { const stationRows = visibleShipments.filter((shipment) => shipment.station === station.name); return <tr key={station.name}><td className="strong-cell">{station.name}<span className="cell-caption">{station.location}</span></td><td>{station.manager}</td><td>{station.parcels}</td><td>{Math.round(station.parcels / station.capacity * 100)}%</td><td><StatusBadge status={station.status} /></td><td className="strong-cell">{formatCurrency(stationRows.reduce((sum, item) => sum + item.amount, 0))}</td></tr>; })}</tbody></table></div> : renderShipmentTable(detailRows)}
        </section>
      </>
    );
  }

  function renderDispatchBoard() {
    const activeDispatches = visibleShipments.filter((shipment) => shipment.status !== "Delivered");
    return (
      <>
        <div className="welcome-row page-title-row"><div><p className="eyebrow">Operations / Live network</p><h1>Operations</h1><p className="page-intro">Monitor active movements, arrivals and delivery exceptions.</p></div><button className="button button-primary" onClick={() => setModal("shipment")}><Plus size={16} /> New shipment</button></div>
        <div className="metrics-grid compact-metrics"><article className="metric-card compact"><span className="metric-label">Active dispatches</span><strong>{activeDispatches.length}</strong><span className="compact-caption">{activeUser.station}</span></article><article className="metric-card compact"><span className="metric-label">In transit</span><strong>{visibleShipments.filter((item) => item.status === "In transit").length}</strong><span className="compact-caption">On Kenyan routes</span></article><article className="metric-card compact"><span className="metric-label">At station</span><strong>{pickupCount}</strong><span className="compact-caption">Ready for collection</span></article><article className="metric-card compact"><span className="metric-label">Delayed</span><strong className="orange-number">{visibleShipments.filter((item) => item.status === "Delayed").length}</strong><span className="compact-caption">Escalate today</span></article></div>
        <section className="panel full-table-panel"><div className="panel-heading"><div><h2>Live movement queue</h2><p>Update a shipment by opening its waybill.</p></div><button className="text-button" onClick={() => openReport("exceptions")}>View exception report <ArrowRight size={13} /></button></div>{renderShipmentTable(activeDispatches)}</section>
      </>
    );
  }

  function renderCustomers() {
    const customers = Array.from(new Map(visibleShipments.map((shipment) => [shipment.recipient, shipment])).values());
    return (
      <>
        <div className="welcome-row page-title-row"><div><p className="eyebrow">Directory / Customers</p><h1>Customers</h1><p className="page-intro">Kenyan recipients and shipment activity in your current scope.</p></div><button className="button button-outline" onClick={exportShipments}><Download size={16} /> Export directory</button></div>
        <section className="customer-grid">{customers.map((shipment) => <article className="customer-card" key={shipment.recipient}><div className="station-manager"><span className="avatar">{initialFor(shipment.recipient)}</span><div><h2>{shipment.recipient}</h2><p>{shipment.to}, Kenya</p></div></div><div><span className="mini-label">LATEST SHIPMENT</span><button className="waybill-link" onClick={() => setSelectedShipment(shipment)}>{shipment.id}</button></div><p>Sent by {shipment.sender} · {shipment.service} service</p><div className="station-card-footer"><StatusBadge status={shipment.status} /><strong>{formatCurrency(shipment.amount)}</strong></div></article>)}</section>
      </>
    );
  }

  function renderFinance() {
    const financeTitle = activePage === "Finance & Accounting" ? "Accounting & Finance Management" : activePage;
    const financeIntro = activePage === "Invoices"
      ? "Create, issue and monitor customer invoices."
      : activePage === "Payouts"
        ? "Review courier earnings and payout status."
        : activePage === "Reconciliation"
          ? "Match collections, invoices and courier payments."
          : "Revenue, billing, payouts and financial performance.";
    const invoices = visibleShipments.slice(0, 5);
    const courierPayouts = [
      ["James Mwangi", "48", "105,600", "Paid"],
      ["Stella Wambui", "42", "92,400", "Paid"],
      ["Peter Mutiso", "39", "85,800", "Processing"],
      ["Grace Njeri", "37", "81,400", "Paid"],
    ];

    return (
      <>
        <div className="welcome-row page-title-row"><div><p className="eyebrow">Finance & Accounting / {activePage}</p><h1>{financeTitle}</h1><p className="page-intro">{financeIntro}</p></div><button className="button button-primary" onClick={() => activePage === "Invoices" ? setToast("New invoice workflow opened") : openReport("revenue")}>{activePage === "Invoices" ? <Plus size={16} /> : <BarChart3 size={16} />}{activePage === "Invoices" ? "Create invoice" : "Financial report"}</button></div>
        <nav className="finance-tabs" aria-label="Finance pages">
          {["Finance & Accounting", "Invoices", "Payouts", "Reconciliation"].map((page) => <button key={page} className={activePage === page ? "active" : ""} onClick={() => navigate(page)}>{page === "Finance & Accounting" ? "Overview" : page}</button>)}
        </nav>
        <section className="station-report-grid finance-kpis">
          <div className="station-report-item"><span>Total revenue (MTD)</span><strong>{formatCurrency(visibleRevenue)}</strong><small>↑ 12.8% vs last month</small></div>
          <div className="station-report-item"><span>Invoices issued</span><strong>{visibleShipments.length}</strong><small>↑ 9.4%</small></div>
          <div className="station-report-item"><span>Customer payments</span><strong>{formatCurrency(visibleRevenue * .95)}</strong><small>95% collection rate</small></div>
          <div className="station-report-item"><span>Courier payouts</span><strong>{formatCurrency(visibleRevenue * .26)}</strong><small>↑ 6.7%</small></div>
          <div className="station-report-item"><span>Reconciliation</span><strong>98.6%</strong><small>Matched</small></div>
        </section>
        {activePage === "Payouts" ? (
          <section className="panel full-table-panel"><div className="panel-heading finance-panel-heading"><div><h2>Courier payout tracking</h2><p>Trips, earnings and current payout status.</p></div><div className="panel-actions"><button className="button button-outline" onClick={() => setToast("Payout schedule exported")}><Download size={15} /> Export</button><button className="button button-primary" onClick={() => setToast("KES 5,421,200 payout batch submitted")}><CreditCard size={15} /> Process payouts</button></div></div><div className="table-scroll"><table className="shipment-table"><thead><tr><th>Courier</th><th>Trips</th><th>Earnings (KES)</th><th>Bank account</th><th>Payout status</th><th>Action</th></tr></thead><tbody>{courierPayouts.map((row, index) => <tr key={row[0]}><td className="strong-cell">{row[0]}</td><td>{row[1]}</td><td className="strong-cell">{(Number(row[2].replace(",", "")) * 10).toLocaleString()}</td><td>•••• {["4821", "7014", "2940", "6385"][index]}</td><td><StatusBadge status={row[3]} /></td><td><button className="table-action" onClick={() => setToast(`${row[0]} payout details opened`)}>Review</button></td></tr>)}</tbody></table></div></section>
        ) : activePage === "Reconciliation" ? (
          <><section className="reconciliation-grid"><article className="panel reconciliation-score"><Scale size={28} /><div><span className="mini-label">RECONCILIATION STATUS</span><strong>98.6% Matched</strong><p>12,846 matched transactions · KES 24,310,000</p></div></article><article className="panel reconciliation-list"><div><span>Pending review</span><strong>182</strong></div><div><span>Discrepancies</span><strong>16</strong></div><div><span>Last reconciled</span><strong>Today, 10:42 AM</strong></div><button className="button button-primary" onClick={() => setToast("Reconciliation run completed successfully")}><CheckCheck size={16} /> Reconcile payments</button></article></section><section className="panel full-table-panel reconciliation-table"><div className="panel-heading finance-panel-heading"><div><h2>Items requiring review</h2><p>Unmatched collections and settlement differences.</p></div><button className="button button-outline" onClick={() => setToast("Reconciliation exceptions exported")}><Download size={15} /> Export exceptions</button></div><div className="table-scroll"><table className="shipment-table"><thead><tr><th>Reference</th><th>Source</th><th>Expected</th><th>Received</th><th>Difference</th><th>Action</th></tr></thead><tbody>{[["MPS-248210", "M-Pesa settlement", "2,840,000", "2,815,000", "25,000"], ["BNK-719032", "Bank transfer", "1,260,000", "1,250,000", "10,000"], ["INV-10454", "Customer invoice", "485,000", "480,000", "5,000"]].map((row) => <tr key={row[0]}><td className="waybill-link">{row[0]}</td><td>{row[1]}</td><td>{row[2]}</td><td>{row[3]}</td><td className="orange-number">{row[4]}</td><td><button className="table-action" onClick={() => setToast(`${row[0]} opened for review`)}>Resolve</button></td></tr>)}</tbody></table></div></section></>
        ) : activePage === "Invoices" ? (
          <section className="panel full-table-panel"><div className="table-toolbar"><div className="search-field"><Search size={16} /><input placeholder="Search invoice or customer..." value={search} onChange={(event) => setSearch(event.target.value)} /></div><div className="panel-actions"><button className="button button-outline" onClick={() => setToast("Invoice register exported")}><Download size={15} /> Export</button><button className="button button-primary" onClick={() => setToast("New invoice form opened")}><Plus size={15} /> New invoice</button></div></div><div className="table-scroll"><table className="shipment-table"><thead><tr><th>Invoice no.</th><th>Customer</th><th>Service</th><th>Amount (KES)</th><th>Due date</th><th>Status</th><th>Action</th></tr></thead><tbody>{invoices.filter((shipment) => `${shipment.sender} ${shipment.id}`.toLowerCase().includes(search.toLowerCase())).map((shipment, index) => <tr key={shipment.id}><td className="waybill-link">INV-{10456 - index}</td><td className="strong-cell">{shipment.sender}</td><td>{shipment.service}</td><td className="strong-cell">{shipment.amount.toLocaleString()}</td><td>Nov {27 + index}, 2026</td><td><StatusBadge status={index === 2 ? "Processing" : shipment.status === "Delayed" ? "Delayed" : "Delivered"} /></td><td><button className="table-action" onClick={() => setToast(`INV-${10456 - index} opened`)}>View</button></td></tr>)}</tbody></table></div></section>
        ) : (
          <section className="panel full-table-panel"><div className="panel-heading finance-panel-heading"><div><h2>Recent financial transactions</h2><p>Shipment service charges recorded in KES.</p></div></div>{renderShipmentTable(visibleShipments)}</section>
        )}
      </>
    );
  }

  function renderTeam() {
    const team = [
      ["Brian Mwangi", "Network administrator", "Nairobi"],
      ["Alice Wanjiru", "Station clerk", "Nairobi CBD"],
      ["Hassan Ali", "Station clerk", "Mombasa Island"],
      ["Mercy Achieng", "Station clerk", "Kisumu Central"],
      ["Daniel Kiprotich", "Station clerk", "Eldoret Town"],
      ["Joseph Otieno", "Transport coordinator", "Nairobi"],
    ];
    return (
      <>
        <div className="welcome-row page-title-row"><div><p className="eyebrow">People / Access</p><h1>Team & roles</h1><p className="page-intro">Manage Kenyan operations staff and station assignments.</p></div><button className="button button-primary" onClick={() => setToast("Team invitation workflow opened")}><Plus size={16} /> Invite team member</button></div>
        <section className="customer-grid">{team.map((person) => <article className="customer-card" key={person[0]}><div className="station-manager"><span className="avatar">{initialFor(person[0])}</span><div><h2>{person[0]}</h2><p>{person[1]}</p></div></div><div><span className="mini-label">ASSIGNMENT</span><p>{person[2]}</p></div><div className="station-card-footer"><span className="station-open"><i /> Active</span><button className="text-button" onClick={() => setToast(`${person[0]} · ${person[1]} · ${person[2]}`)}>View access <ArrowRight size={13} /></button></div></article>)}</section>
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

  function renderSettings() {
    return (
      <>
        <div className="welcome-row page-title-row"><div><p className="eyebrow">Workspace / Preferences</p><h1>Settings</h1><p className="page-intro">Manage your workspace preferences and team access.</p></div></div>
        <div className="settings-layout"><aside className="panel settings-menu"><button className="settings-link selected"><Settings size={16} /> General</button><button className="settings-link" onClick={() => navigate("Team & roles")}><Users size={16} /> Team & roles</button><button className="settings-link"><Bell size={16} /> Notifications</button><button className="settings-link"><ShieldCheck size={16} /> Security</button></aside><section className="panel settings-content"><div className="settings-section-head"><h2>Workspace profile</h2><p>Update your company information and regional preferences.</p></div><div className="company-profile"><div className="company-mark">N</div><div><strong>Neno Courier Operations</strong><span>Kenya network · Created Jan 2023</span></div><button className="button button-outline button-small" onClick={() => setToast("Workspace profile settings saved.")}>Edit profile</button></div><div className="settings-field"><label>Workspace name</label><input value="Neno Courier Operations" readOnly /></div><div className="settings-two-fields"><div className="settings-field"><label>Default region</label><CustomSelect ariaLabel="Default region" defaultValue="Kenya" options={["Kenya"]} /></div><div className="settings-field"><label>Currency</label><CustomSelect ariaLabel="Currency" defaultValue="KES · Kenyan Shilling" options={["KES · Kenyan Shilling"]} /></div></div><div className="settings-divider" /><div className="settings-section-head"><h2>Team members</h2><p>People with access to this operations workspace.</p></div>{[["Brian Mwangi", "brian@neno.co.ke", "Admin"], ["Alice Wanjiru", "alice@neno.co.ke", "Station clerk"], ["Joseph Otieno", "joseph@neno.co.ke", "Transporter"]].map((person) => <div className="team-row" key={person[1]}><span className="avatar">{initialFor(person[0])}</span><div><strong>{person[0]}</strong><span>{person[1]}</span></div><span className="role-pill">{person[2]}</span></div>)}</section></div>
      </>
    );
  }

  function renderPage() {
    if (selectedShipment) {
      const shipment = shipments.find((item) => item.id === selectedShipment.id) ?? selectedShipment;
      return <section className="panel detail-panel"><button className="back-link" onClick={() => setSelectedShipment(null)}><ChevronLeft size={16} /> Back to {activePage === "Command Centre" ? "command centre" : "shipments"}</button><div className="detail-heading"><div><span className="eyebrow">SHIPMENT DETAILS</span><h1>{shipment.id}</h1><p>Created {shipment.date}</p></div><StatusBadge status={shipment.status} /></div><div className="detail-route"><div><span>FROM</span><strong>{shipment.from}</strong><small>{shipment.sender}</small></div><div className="route-line"><i /><ArrowRight size={16} /><i /></div><div><span>TO</span><strong>{shipment.to}</strong><small>{shipment.recipient}</small></div></div><div className="detail-summary"><div><span>Service</span><strong>{shipment.service}</strong></div><div><span>Amount</span><strong>{formatCurrency(shipment.amount)}</strong></div><div><span>Pickup station</span><strong>{shipment.station}</strong></div><div><span>Waybill</span><strong>{shipment.id}</strong></div></div><div className="detail-actions"><button className="button button-outline" onClick={() => showTracking(shipment.id)}><Eye size={16} /> Public tracking view</button><div className="detail-status-control"><Activity size={15} /><CustomSelect ariaLabel="Update shipment status" value={shipment.status} onChange={(nextStatus) => updateShipmentStatus(shipment.id, nextStatus as Status)} options={statusOptions} /></div></div><div className="detail-history"><h2>Shipment history</h2><div className="timeline">{shipment.events.map((event, index) => <div className={`timeline-event ${index === 0 ? "latest" : ""}`} key={`${event.status}-${event.time}`}><span className="timeline-dot">{index === 0 && <i />}</span><div><div className="timeline-event-heading"><strong>{event.status}</strong><span>{event.time}</span></div><p>{event.detail}</p><span className="timeline-location"><MapPin size={12} />{event.location}</span></div></div>)}</div></div></section>;
    }
    switch (activePage) {
      case "Shipments": return renderShipments();
      case "Pickup stations": return renderStations();
      case "Operations": return renderDispatchBoard();
      case "Track shipment": return renderTracking();
      case "Customers": return renderCustomers();
      case "Reports": return renderReports();
      case "Analytics": return renderAnalytics();
      case "Finance & Accounting":
      case "Invoices":
      case "Payouts":
      case "Reconciliation": return renderFinance();
      case "Team & roles": return userRole === "Administrator" ? renderTeam() : renderSettings();
      case "Notifications": return renderNotifications();
      case "Settings": return renderSettings();
      default: return renderOverview();
    }
  }

  const navGroups = userRole === "Administrator" ? [
    { label: "WORKSPACE", items: [{ label: "Command Centre", icon: Activity }, { label: "Operations", icon: ClipboardList }] },
    { label: "OPERATIONS", items: [{ label: "Shipments", icon: Package, count: String(visibleShipments.length) }, { label: "Pickup stations", icon: Warehouse }, { label: "Track shipment", icon: MapPin }, { label: "Customers", icon: Contact }] },
    { label: "FINANCE", items: [{ label: "Finance & Accounting", icon: CircleDollarSign }, { label: "Invoices", icon: FileText }, { label: "Payouts", icon: CreditCard }, { label: "Reconciliation", icon: Scale }] },
    { label: "INSIGHTS", items: [{ label: "Reports", icon: BarChart3 }, { label: "Analytics", icon: FileText }, { label: "Notifications", icon: Bell, count: unreadCount ? String(unreadCount) : undefined }] },
    { label: "ADMIN", items: [{ label: "Team & roles", icon: UserCog }, { label: "Settings", icon: Settings }] },
  ] : [
    { label: selectedStation.toUpperCase(), items: [{ label: "Pickup stations", icon: Warehouse }, { label: "Shipments", icon: Package, count: String(visibleShipments.length) }, { label: "Track shipment", icon: MapPin }, { label: "Customers", icon: Contact }] },
    { label: "STATION DESK", items: [{ label: "Notifications", icon: Bell, count: unreadCount ? String(unreadCount) : undefined }, { label: "Settings", icon: Settings }] },
  ];

  return (
    <div className={`app-shell ${mobileNavOpen ? "nav-open" : ""}`}>
      {mobileNavOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
      <aside className="sidebar">
        <div className="brand-lockup"><div className="brand-symbol"><span /><span /></div><div className="brand-copy"><strong>Neno</strong><strong>Courier</strong></div><button className="sidebar-collapse" aria-label="Collapse navigation"><Menu size={17} /></button></div>
        <div className="workspace-picker"><button className="workspace-switch" aria-expanded={workspaceOpen} onClick={() => setWorkspaceOpen(!workspaceOpen)}><span className="workspace-icon">{userRole === "Administrator" ? "HQ" : initialFor(selectedStation)}</span><span><strong>{userRole === "Administrator" ? "Operations HQ" : selectedStation}</strong><small>{userRole === "Administrator" ? "Kenya courier network" : "Pickup station workspace"}</small></span><ChevronDown size={15} /></button>{workspaceOpen && <div className="workspace-menu"><button className={userRole === "Administrator" ? "selected" : ""} onClick={() => { setUserRole("Administrator"); setActivePage("Command Centre"); setWorkspaceOpen(false); }}><span className="workspace-icon">HQ</span><span><strong>Operations HQ</strong><small>Administrator workspace</small></span>{userRole === "Administrator" && <Check size={14} />}</button>{stations.map((station) => <button key={station.name} className={userRole === "Station clerk" && selectedStation === station.name ? "selected" : ""} onClick={() => { setSelectedStation(station.name); setUserRole("Station clerk"); setActivePage("Pickup stations"); setWorkspaceOpen(false); setSelectedShipment(null); }}><span className="workspace-icon">{initialFor(station.name)}</span><span><strong>{station.name}</strong><small>{station.location}</small></span>{userRole === "Station clerk" && selectedStation === station.name && <Check size={14} />}</button>)}</div>}</div>
        <nav className="primary-nav">{navGroups.map((group) => <div className="nav-group" key={group.label}><span className="nav-label">{group.label}</span>{group.items.map((item) => { const Icon = item.icon; return <button key={item.label} className={`nav-item ${activePage === item.label && !selectedShipment ? "active" : ""}`} onClick={() => navigate(item.label)}><Icon size={17} strokeWidth={1.8} /><span>{item.label}</span>{item.count && <i className={item.label === "Notifications" ? "nav-count notification-count" : "nav-count"}>{item.count}</i>}</button>; })}</div>)}</nav>
        <div className="sidebar-bottom"><div className="sidebar-help"><span className="help-spark"><Zap size={15} fill="currentColor" /></span><strong>Need a hand?</strong><p>Our team is here to help you keep things moving.</p><button onClick={() => setToast("Reach our team at support@neno.co.ke")}>Visit help center <ArrowRight size={13} /></button></div><button className="user-profile" onClick={() => navigate("Settings")}>{userRole === "Administrator" ? <Image className="avatar user-avatar" src={profileImageUrl} width={34} height={34} alt="Brian Mwangi" /> : <span className="avatar user-avatar">{initialFor(activeUser.name)}</span>}<span><strong>{activeUser.name}</strong><small>{activeUser.role}{userRole === "Station clerk" ? ` · ${selectedStation}` : ""}</small></span><MoreHorizontal size={19} /></button></div>
      </aside>
      <main className="main-column">
        <header className="topbar"><div className="topbar-left"><button className="mobile-menu icon-button" aria-label="Open navigation" onClick={() => setMobileNavOpen(true)}><Menu size={20} /></button><div className="breadcrumbs"><span>Workspace</span><ChevronRight size={14} /><strong>{selectedShipment ? "Shipment details" : activePage}</strong></div></div><div className="topbar-actions"><div className="global-search"><Search size={16} /><input placeholder="Search shipments, customers and stations..." value={search} onChange={(event) => { setSearch(event.target.value); if (event.target.value) setActivePage("Shipments"); }} /><kbd>⌘ K</kbd></div>{userRole === "Station clerk" && <span className="station-context"><Warehouse size={15} /><span>{selectedStation}</span></span>}<CustomSelect className="role-select" ariaLabel="Preview workspace role" value={userRole} options={["Administrator", "Station clerk"]} onChange={(nextRole) => { const role = nextRole as UserRole; setUserRole(role); setSearch(""); setStatusFilter("All status"); setActivePage(role === "Administrator" ? "Command Centre" : "Pickup stations"); setSelectedReport(null); setSelectedShipment(null); }} /><span className="topbar-divider" /><button className="icon-button topbar-help" aria-label="Help" onClick={() => setToast("Our support team is ready at support@neno.co.ke")}><CircleHelp size={18} /></button><div className="notice-wrapper"><button className="icon-button notification-button" aria-label="Notifications" onClick={() => setNoticeOpen(!noticeOpen)}><Bell size={18} />{unreadCount > 0 && <i />}</button>{noticeOpen && <div className="notice-popover"><div className="notice-popover-head"><strong>Notifications</strong><button onClick={markAllRead}>Mark all read</button></div>{notices.slice(0, 3).map((notice) => <button className="notice-popover-row" key={notice.id} onClick={() => { navigate("Notifications"); setNoticeOpen(false); }}><span className={`notice-mini-icon ${notice.kind}`}><Bell size={14} /></span><span><strong>{notice.title}</strong><small>{notice.time}</small></span>{notice.unread && <i />}</button>)}<button className="notice-view-all" onClick={() => { navigate("Notifications"); setNoticeOpen(false); }}>View all notifications <ArrowRight size={13} /></button></div>}</div><span className="topbar-divider" /><button className="topbar-user" onClick={() => navigate("Settings")}>{userRole === "Administrator" ? <Image className="avatar topbar-avatar" src={profileImageUrl} width={29} height={29} alt="Brian Mwangi" /> : <span className="avatar topbar-avatar">{initialFor(activeUser.name)}</span>}<span className="topbar-user-copy"><strong>{userRole === "Administrator" ? "Operations HQ" : selectedStation}</strong><small>{activeUser.role}</small></span><ChevronDown size={14} /></button></div></header>
        <div className={`page-content ${activePage === "Track shipment" ? "tracking-page-content" : ""}`}>{renderPage()}<footer className="app-footer"><span>© {new Date().getFullYear()} Neno Courier & Logistics</span><span><i /> All systems operational</span><button onClick={() => setToast("Neno Courier Operations · Version 1.1.0")}>v1.1.0</button></footer></div>
      </main>
      {modal === "shipment" && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="create-shipment-title">
            <div className="modal-heading">
              <div><span className="eyebrow">NEW SHIPMENT</span><h2 id="create-shipment-title">Create a shipment</h2><p>Enter sender and delivery details to generate a waybill.</p></div>
              <button className="icon-button" aria-label="Close" onClick={() => setModal(null)}><X size={19} /></button>
            </div>
            <form onSubmit={addShipment}>
              <div className="form-grid">
                <label>Sender name<input name="sender" required placeholder="e.g. Wanjiku Njeri" /></label>
                <label>Recipient name<input name="recipient" required placeholder="e.g. Peter Kamau" /></label>
                <label>Origin city<input name="from" required placeholder="e.g. Nairobi" /></label>
                <label>Destination city<input name="to" required placeholder="e.g. Mombasa" /></label>
                <label>Pickup station<CustomSelect name="station" ariaLabel="Pickup station" defaultValue={userRole === "Station clerk" ? selectedStation : ""} options={[{ value: "", label: "Select station", disabled: true }, ...visibleStations.map((station) => ({ value: station.name, label: `${station.name}${station.status === "Closed" ? " · Closed" : ""}`, disabled: station.status === "Closed" }))]} /></label>
                <label>Service type<CustomSelect name="service" ariaLabel="Service type" defaultValue="Standard" options={["Standard", "Express", "Same day"]} /></label>
                <label className="full-field">Shipping amount (KES)<input name="amount" type="number" min="100" step="50" required placeholder="e.g. 3,500" /></label>
              </div>
              <div className="modal-info"><ShieldCheck size={16} /><span>A unique waybill number will be generated automatically.</span></div>
              <div className="modal-actions"><button type="button" className="button button-outline" onClick={() => setModal(null)}>Cancel</button><button type="submit" className="button button-primary"><Plus size={16} /> Create shipment</button></div>
            </form>
          </section>
        </div>
      )}
      {modal === "station" && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="create-station-title"><div className="modal-heading"><div><span className="eyebrow">NETWORK MANAGEMENT</span><h2 id="create-station-title">Add pickup station</h2><p>Set up a collection point for your delivery network.</p></div><button className="icon-button" aria-label="Close" onClick={() => setModal(null)}><X size={19} /></button></div><form onSubmit={addStation}><div className="form-grid"><label>Station name<input name="stationName" required placeholder="e.g. Westlands Hub" /></label><label>Location<input name="stationLocation" required placeholder="Town, neighbourhood" /></label><label>Station manager<input name="stationManager" required placeholder="Full name" /></label><label>Parcel capacity<input name="stationCapacity" type="number" min="1" required placeholder="e.g. 60" /></label></div><div className="modal-info"><Warehouse size={16} /><span>The station will be added to your active pickup network.</span></div><div className="modal-actions"><button type="button" className="button button-outline" onClick={() => setModal(null)}>Cancel</button><button type="submit" className="button button-primary"><Plus size={16} /> Add station</button></div></form></section></div>}
      {toast && <div className="toast-message"><span><Check size={15} /></span>{toast}<button aria-label="Dismiss message" onClick={() => setToast("")}><X size={15} /></button></div>}
    </div>
  );
}
