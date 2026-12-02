-- Standalone cab booking (TripJack Cabs). Cab orders use the same orders, payments and
-- refunds as flights and hotels; cab_bookings tracks the book-then-pay-from-wallet steps.
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_product_check;
ALTER TABLE orders ADD CONSTRAINT orders_product_check CHECK(product IN ('FLIGHT','HOTEL','CAB'));
ALTER TABLE pricing_rules DROP CONSTRAINT IF EXISTS pricing_rules_product_check;
ALTER TABLE pricing_rules ADD CONSTRAINT pricing_rules_product_check CHECK(product IN ('FLIGHT','HOTEL','CAB'));

CREATE TABLE IF NOT EXISTS cab_bookings (
 order_id uuid PRIMARY KEY REFERENCES orders(id),
 status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','BOOKING','BOOKED','PAYING','CONFIRMED','FAILED','REVIEW','CANCELLING','CANCELLED')),
 supplier_booking_id text UNIQUE,
 supplier_amount_minor bigint CHECK(supplier_amount_minor IS NULL OR supplier_amount_minor > 0),
 book_attempted boolean NOT NULL DEFAULT false,
 pay_attempted boolean NOT NULL DEFAULT false,
 checks integer NOT NULL DEFAULT 0,
 next_attempt timestamptz NOT NULL DEFAULT now(),
 lease_token uuid,
 lease_until timestamptz,
 details_encrypted text,
 tracking_link text CHECK(tracking_link IS NULL OR length(tracking_link) <= 1000),
 ride_status text CHECK(ride_status IS NULL OR length(ride_status) <= 60),
 refund_due_minor bigint CHECK(refund_due_minor IS NULL OR refund_due_minor >= 0),
 failure_reason text CHECK(failure_reason IS NULL OR length(failure_reason) <= 300),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT cab_bookings_lease_pair CHECK ((lease_token IS NULL) = (lease_until IS NULL))
);
CREATE INDEX IF NOT EXISTS cab_bookings_due ON cab_bookings(next_attempt) WHERE status IN ('PENDING','BOOKED','PAYING');

DO $$ BEGIN
  IF EXISTS(SELECT FROM pg_roles WHERE rolname='maxtravel_app') THEN
    GRANT SELECT,INSERT,UPDATE ON cab_bookings TO maxtravel_app;
  END IF;
END $$;
