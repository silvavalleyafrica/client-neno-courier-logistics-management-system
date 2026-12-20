import { PlatformSupportDesk } from "../../components/platform-support-desk";
import { listSupportAgents } from "../../lib/support-tickets";

export default async function PlatformSupportPage() {
  const agents = await listSupportAgents();
  return <PlatformSupportDesk agents={agents} />;
}
