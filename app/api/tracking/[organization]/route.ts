import { getPublicShipmentTracking } from "@/app/lib/public-tracking";

export async function GET(
  _request: Request,
  context: { params: Promise<{ organization: string }> },
) {
  const { organization } = await context.params;
  return getPublicShipmentTracking("neno-courier", organization);
}
