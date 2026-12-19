import { getPublicShipmentTracking } from "@/app/lib/public-tracking";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ organization: string; waybill: string }> },
) {
  const { organization, waybill } = await context.params;
  return getPublicShipmentTracking(organization, waybill);
}
