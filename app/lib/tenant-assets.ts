import type { PoolClient } from "pg";
import { moduleByTitle } from "../data/module-catalog";
import { requiredText, TenantApiError } from "./tenant-api";

type AssetRecord = {
  id: string;
  status: string;
};

function assetModuleKey() {
  const key = moduleByTitle.get("Asset Register")?.key;
  if (!key) throw new Error("Missing Asset Register module configuration.");
  return key;
}

async function loadAsset(
  client: PoolClient,
  assetId: string,
  lock = true,
) {
  const lockClause = lock ? "FOR UPDATE" : "FOR KEY SHARE";
  const result = await client.query<AssetRecord>(
    `SELECT id, status
     FROM module_records
     WHERE id = $1 AND module_key = $2
     ${lockClause}`,
    [assetId, assetModuleKey()],
  );
  if (!result.rows[0]) {
    throw new TenantApiError("Select a valid registered asset.");
  }
  return result.rows[0];
}

async function updateAssetStatus(
  client: PoolClient,
  assetId: string,
  status: string,
) {
  await client.query(
    `UPDATE module_records
     SET status = $3,
         fields = jsonb_set(COALESCE(fields, '{}'::JSONB), '{status}', to_jsonb($3::TEXT), true),
         updated_at = NOW()
     WHERE id = $1 AND module_key = $2`,
    [assetId, assetModuleKey(), status],
  );
}

export async function synchronizeAssetDisposal(
  client: PoolClient,
  input: {
    status: string;
    fields: Record<string, string>;
    previousStatus?: string;
    previousFields?: Record<string, string>;
  },
) {
  const validStatuses = ["Pending approval", "Approved", "Completed", "Rejected"];
  if (!validStatuses.includes(input.status)) {
    throw new TenantApiError("Choose a valid asset disposal status.");
  }

  const fields: Record<string, string> = { ...input.fields, status: input.status };
  const assetId = requiredText(fields.assetId, "Asset", 100);
  const previousAssetId = input.previousFields?.assetId;
  const wasCompleted = input.previousStatus === "Completed";
  const isCompleted = input.status === "Completed";
  const assetChanged = Boolean(previousAssetId && previousAssetId !== assetId);

  if (wasCompleted && (!isCompleted || assetChanged)) {
    if (!previousAssetId) {
      throw new TenantApiError("The completed disposal has no linked asset to restore.", 409);
    }

    const previousAsset = await loadAsset(client, previousAssetId);
    const previousAssetStatus = input.previousFields?.previousAssetStatus;
    if (previousAsset.status === "Disposed") {
      if (!previousAssetStatus) {
        throw new TenantApiError(
          "The asset's status before disposal is unavailable; resolve it before reversing this disposal.",
          409,
        );
      }
      await updateAssetStatus(client, previousAssetId, previousAssetStatus);
    } else if (previousAssetStatus) {
      throw new TenantApiError(
        "The asset status changed after disposal; resolve it before reversing this disposal.",
        409,
      );
    }
    delete fields.previousAssetStatus;
  }

  if (isCompleted && (!wasCompleted || assetChanged)) {
    const asset = await loadAsset(client, assetId);
    if (asset.status === "Disposed") {
      throw new TenantApiError("This asset has already been disposed.", 409);
    }
    fields.previousAssetStatus = asset.status;
    await updateAssetStatus(client, assetId, "Disposed");
  } else if (isCompleted) {
    const asset = await loadAsset(client, assetId);
    const previousAssetStatus = input.previousFields?.previousAssetStatus;
    if (previousAssetStatus) {
      fields.previousAssetStatus = previousAssetStatus;
      if (asset.status !== "Disposed") {
        await updateAssetStatus(client, assetId, "Disposed");
      }
    } else if (asset.status !== "Disposed") {
      fields.previousAssetStatus = asset.status;
      await updateAssetStatus(client, assetId, "Disposed");
    }
  } else {
    await loadAsset(client, assetId, false);
  }

  return fields;
}
