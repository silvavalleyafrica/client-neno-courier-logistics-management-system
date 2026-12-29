import { requireMobileTenantContext } from "@/app/lib/mobile-api";
import { apiJson, hasTenantPermission } from "@/app/lib/tenant-api";
import { resolveMobileSessionId } from "@/app/lib/auth";
import { mobileBearerToken } from "@/app/lib/mobile-api";

export async function GET(request: Request) {
  const context = await requireMobileTenantContext(request, "workspace:read");
  if (context instanceof Response) return context;

  const sessionId = await resolveMobileSessionId({
    accessToken: mobileBearerToken(request) ?? undefined,
  });
  const canWriteShipments = hasTenantPermission(context.user, "shipments:write");
  const canWriteManifests = hasTenantPermission(context.user, "manifests:write");
  const canWriteDeliveries = hasTenantPermission(context.user, "deliveries:write");
  return apiJson({
    user: {
      id: context.user.id,
      fullName: context.user.fullName,
      email: context.user.email,
      role: context.user.tenantRole,
      systemRole: context.user.systemRole,
      tenant: {
        id: context.user.tenantPublicId,
        name: context.user.tenantName,
        slug: context.user.tenantSlug,
      },
      station: context.stationAssignment,
      stationScope: context.user.stationScope,
    },
    capabilities: {
      canReadWorkspace: true,
      canManageShipments: canWriteShipments,
      canDispatchManifests: canWriteManifests,
      canReceiveAtStation: Boolean(context.stationAssignment) && canWriteShipments,
      canManageDeliveries: canWriteDeliveries,
    },
    sessionId,
  });
}
