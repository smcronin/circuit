-- Every server instance shares this allowance and lease. Amounts are USD millionths.
CREATE TABLE IF NOT EXISTS circuit_ai_budget (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  reserved_micros bigint NOT NULL DEFAULT 0 CHECK (reserved_micros >= 0),
  day date NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::date,
  daily_requests integer NOT NULL DEFAULT 0,
  active_request uuid,
  lease_until timestamptz,
  last_started_at timestamptz
);
-- next statement
ALTER TABLE circuit_ai_budget ADD COLUMN IF NOT EXISTS month date NOT NULL
  DEFAULT date_trunc('month', now() AT TIME ZONE 'UTC')::date;
-- next statement
INSERT INTO circuit_ai_budget(singleton) VALUES (true) ON CONFLICT DO NOTHING;
-- next statement
CREATE TABLE IF NOT EXISTS circuit_ai_requests (
  id uuid PRIMARY KEY,
  owner_hash text NOT NULL,
  input_hash text NOT NULL,
  operation text NOT NULL,
  reserved_micros integer NOT NULL CHECK (reserved_micros > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','complete','failed')),
  response jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- next statement
CREATE OR REPLACE FUNCTION circuit_reserve_ai(
  request_id uuid, request_owner text, request_hash text, request_operation text, reserve_micros integer
) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  budget circuit_ai_budget%ROWTYPE;
  previous circuit_ai_requests%ROWTYPE;
  today date := (clock_timestamp() AT TIME ZONE 'UTC')::date;
  this_month date := date_trunc('month', today)::date;
BEGIN
  SELECT * INTO STRICT budget FROM circuit_ai_budget WHERE singleton FOR UPDATE;
  SELECT * INTO previous FROM circuit_ai_requests WHERE id = request_id;
  IF FOUND THEN
    IF previous.owner_hash <> request_owner OR previous.input_hash <> request_hash THEN
      RETURN jsonb_build_object('status','conflict');
    END IF;
    RETURN jsonb_build_object('status',previous.status,'response',previous.response);
  END IF;
  IF budget.month < this_month THEN
    budget.reserved_micros := 0;
  END IF;
  IF reserve_micros < 1 OR reserve_micros > 200000 OR
     budget.reserved_micros + reserve_micros > 5000000 THEN
    RETURN jsonb_build_object('status','budget');
  END IF;
  IF (budget.day = today AND budget.daily_requests >= 10) OR
     budget.lease_until > clock_timestamp() OR
     budget.last_started_at > clock_timestamp() - interval '3 seconds' THEN
    RETURN jsonb_build_object('status','limited');
  END IF;
  INSERT INTO circuit_ai_requests(id,owner_hash,input_hash,operation,reserved_micros)
  VALUES (request_id,request_owner,request_hash,request_operation,reserve_micros);
  UPDATE circuit_ai_budget SET
    reserved_micros = budget.reserved_micros + reserve_micros,
    month = this_month,
    daily_requests = CASE WHEN day = today THEN daily_requests + 1 ELSE 1 END,
    day = today, active_request = request_id,
    lease_until = clock_timestamp() + interval '2 minutes', last_started_at = clock_timestamp()
  WHERE singleton;
  RETURN jsonb_build_object('status','reserved');
END;
$$;
