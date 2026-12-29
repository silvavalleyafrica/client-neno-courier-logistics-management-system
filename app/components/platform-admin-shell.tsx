"use client";

import Link, { usePathname } from "../lib/navigation";
import {
  Building2,
  ClipboardList,
  CreditCard,
  MonitorSmartphone,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  ScrollText,
  Settings2,
  ShieldCheck,
  Users,
} from "lucide-react";
import { AuthActionForm } from "./auth-forms";

const navigationGroups = [
  {
    label: "PLATFORM",
    items: [
      { href: "/platform-admin", label: "Overview", icon: LayoutDashboard, exact: true },
      { href: "/platform-admin/organizations", label: "Organizations", icon: Building2 },
      { href: "/platform-admin/onboarding", label: "Onboarding", icon: ClipboardList },
    ],
  },
  {
    label: "MANAGEMENT",
    items: [
      { href: "/platform-admin/billing", label: "Plans & subscriptions", icon: CreditCard },
      { href: "/platform-admin/devices", label: "Connected devices", icon: MonitorSmartphone },
      { href: "/platform-admin/users", label: "Platform users", icon: Users },
      { href: "/platform-admin/settings", label: "Platform settings", icon: Settings2 },
    ],
  },
  {
    label: "SECURITY",
    items: [
      { href: "/platform-admin/support", label: "Support tickets", icon: LifeBuoy },
      { href: "/platform-admin/audit-log", label: "Audit log", icon: ScrollText },
    ],
  },
];

export function PlatformAdminShell({
  userName,
  userEmail,
  children,
}: {
  userName: string;
  userEmail: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="platform-admin-page min-h-screen min-w-0">
      <header className="platform-admin-header flex min-w-0 items-center justify-between">
        <Link className="platform-brand" href="/platform-admin">
          <span className="platform-brand-mark"><PlatformMark /></span>
          <span><strong>Cargo360</strong><small>BY SILVA VALLEY TECHNOLOGIES</small></span>
        </Link>
        <div className="platform-admin-header-actions">
          <span className="platform-header-label"><ShieldCheck size={15} /> Platform control center</span>
          <div className="platform-admin-identity">
            <span className="platform-avatar">{userName.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span>
            <span><strong>{userName}</strong><small>{userEmail}</small></span>
          </div>
          <AuthActionForm action="logout"><button className="platform-icon-button" type="submit" aria-label="Sign out"><LogOut size={17} /></button></AuthActionForm>
        </div>
      </header>

      <aside className="platform-sidebar fixed inset-y-0 left-0 z-10 flex flex-col">
        <span className="platform-sidebar-label">PLATFORM WORKSPACE</span>
        <nav className="platform-sidebar-nav" aria-label="Platform administration">
          {navigationGroups.map((group) => (
            <div className="platform-nav-group" key={group.label}>
              <span className="platform-nav-group-label">{group.label}</span>
              {group.items.map(({ href, label, icon: Icon, exact }) => {
                const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <Link className={`platform-nav-link ${active ? "active" : ""}`} href={href} key={href} aria-current={active ? "page" : undefined}>
                    <Icon size={17} />
                    <span>{label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>

      <main className="platform-admin-main min-w-0">
        {children}
        <footer className="platform-footer">
          <span>© {new Date().getFullYear()} Cargo360 · Silva Valley Technologies</span>
          <span><ShieldCheck size={13} /> Platform administration</span>
        </footer>
      </main>
    </div>
  );
}

function PlatformMark() {
  return <img src="/cargo360-icon.svg" alt="" />;
}
