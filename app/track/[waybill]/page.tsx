import { redirect } from "next/navigation";

export default async function TrackWaybillPage({
  params,
}: {
  params: Promise<{ waybill: string }>;
}) {
  const { waybill } = await params;
  redirect(`/neno-courier/track/${encodeURIComponent(waybill)}`);
}
