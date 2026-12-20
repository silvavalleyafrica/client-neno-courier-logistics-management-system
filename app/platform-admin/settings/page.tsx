import { PlatformSettingsView } from "../../components/platform-admin-views";
import { listPlatformSettings } from "../../lib/platform";

export default async function PlatformSettingsPage() {
  const settings = await listPlatformSettings();
  return <PlatformSettingsView settings={settings} />;
}
