import {
  apiJson,
  handleApiError,
  requireTenantApiContext,
  withTenantTransaction,
} from "@/app/lib/tenant-api";

export async function PATCH(request: Request) {
  const context = await requireTenantApiContext(request, "notifications:write");
  if (context instanceof Response) return context;

  try {
    await withTenantTransaction(context.database, (client) =>
      client.query(
        `UPDATE workspace_notifications
         SET read_at = NOW()
         WHERE read_at IS NULL
           AND (recipient_user_id IS NULL OR recipient_user_id = $1)`,
        [context.user.id],
      ),
    );
    return apiJson({ success: true });
  } catch (error) {
    return handleApiError(error);
  }
}
