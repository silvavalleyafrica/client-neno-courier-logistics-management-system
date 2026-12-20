import { PlatformBillingView } from "../../components/platform-admin-views";
import { getPlatformBillingOverview } from "../../lib/platform";

export default async function PlatformBillingPage() {
  const billing = await getPlatformBillingOverview();
  return <PlatformBillingView {...billing} />;
}
