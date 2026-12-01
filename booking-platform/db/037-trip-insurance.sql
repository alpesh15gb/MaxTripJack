-- TripSafe travel insurance bought with a flight. One policy booking per order,
-- created when the flight is ticketed and issued by the booking worker.
CREATE TABLE IF NOT EXISTS insurance_policies (
 order_id uuid PRIMARY KEY REFERENCES orders(id),
 status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','BOOKING','ISSUED','FAILED','REVIEW','CANCELLED')),
 price_minor bigint NOT NULL CHECK(price_minor > 0),
 supplier_minor bigint NOT NULL CHECK(supplier_minor > 0),
 supplier_booking_id text,
 attempted boolean NOT NULL DEFAULT false,
 checks integer NOT NULL DEFAULT 0,
 next_attempt timestamptz NOT NULL DEFAULT now(),
 lease_token uuid,
 lease_until timestamptz,
 details_encrypted text,
 failure_reason text CHECK(failure_reason IS NULL OR length(failure_reason) <= 300),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT insurance_policies_lease_pair CHECK ((lease_token IS NULL) = (lease_until IS NULL))
);
CREATE INDEX IF NOT EXISTS insurance_policies_due ON insurance_policies(next_attempt) WHERE status IN ('PENDING','BOOKING');

DO $$ BEGIN
  IF EXISTS(SELECT FROM pg_roles WHERE rolname='maxtravel_app') THEN
    GRANT SELECT,INSERT,UPDATE ON insurance_policies TO maxtravel_app;
  END IF;
END $$;
