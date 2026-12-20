import { redirect } from "next/navigation";
import { getCurrentUser, isBootstrapAvailable } from "./lib/auth";

export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await getCurrentUser();
  if (user) redirect("/access");
  redirect((await isBootstrapAvailable()) ? "/setup" : "/login");
}
