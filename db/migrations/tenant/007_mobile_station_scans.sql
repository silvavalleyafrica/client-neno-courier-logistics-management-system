CREATE TABLE IF NOT EXISTS mobile_station_scan_actions (
  id UUID PRIMARY KEY,
  station_id UUID NOT NULL REFERENCES stations(id),
  actor_user_id UUID NOT NULL,
  client_action_id UUID NOT NULL,
  request_fingerprint CHAR(64) NOT NULL,
  waybill_no TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('receive', 'collect')),
  result JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (station_id, client_action_id)
);

CREATE INDEX IF NOT EXISTS mobile_station_scan_actor_created_idx
  ON mobile_station_scan_actions (actor_user_id, created_at DESC);
