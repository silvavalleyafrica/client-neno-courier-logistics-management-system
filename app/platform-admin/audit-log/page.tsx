import { PlatformAuditLogView } from "../../components/platform-admin-views";
import { listPlatformAuditEvents } from "../../lib/platform";

export default async function PlatformAuditLogPage() {
  const events = await listPlatformAuditEvents(100);
  return <PlatformAuditLogView events={events} />;
}
