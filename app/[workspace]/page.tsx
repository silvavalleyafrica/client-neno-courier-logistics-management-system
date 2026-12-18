import { notFound } from "next/navigation";
import NenoApp from "../components/neno-app";
import { moduleByKey, modules } from "../data/module-catalog";

const workspaceSlugs = new Set([
  ...modules.map((module) => module.key),
  "notifications",
  "settings",
]);

export function generateStaticParams() {
  return Array.from(workspaceSlugs, (workspace) => ({ workspace }));
}

export default async function WorkspacePage({
  params,
}: {
  params: Promise<{ workspace: string }>;
}) {
  const { workspace } = await params;
  if (!workspaceSlugs.has(workspace)) notFound();

  const moduleEntry = moduleByKey.get(workspace);
  const initialPage = moduleEntry?.title
    ?? (workspace === "settings" ? "Settings" : "Notifications");
  return <NenoApp key={workspace} initialPage={initialPage} initialModuleKey={moduleEntry?.key} initialGroupKey={moduleEntry?.groupKey} />;
}
