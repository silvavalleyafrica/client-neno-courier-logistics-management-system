import { PlatformOverviewView } from "../components/platform-admin-views";
import { getPlatformOverview } from "../lib/platform";

export default async function PlatformAdminPage() {
  const summary = await getPlatformOverview();
  return <PlatformOverviewView summary={summary} />;
}
