-- Website activity for the Safar CRM: Max AI chats, enquiries, unfinished
-- checkouts and payments, and booking lifecycle updates, per customer.
-- Booking, payment and supplier processing never depend on these tables.

-- Max AI transcripts, saved only after the visitor has been shown the chat
-- notice. Messages are sealed with the traveller encryption key.
CREATE TABLE IF NOT EXISTS max_ai_conversations (
 id uuid PRIMARY KEY,
 user_id text NOT NULL,
 company_id uuid REFERENCES companies(id),
 transcript_encrypted text NOT NULL,
 turn_count integer NOT NULL DEFAULT 0 CHECK(turn_count >= 0),
 last_page text CHECK(last_page IS NULL OR length(last_page) <= 500),
 started_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS max_ai_conversations_owner ON max_ai_conversations(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS max_ai_conversations_retention ON max_ai_conversations(updated_at);

-- One row per activity snapshot sent to Safar. A newer revision of the same
-- subject supersedes an unsent older one, so Safar receives the latest state.
CREATE TABLE IF NOT EXISTS safar_activity (
 id uuid PRIMARY KEY,
 kind text NOT NULL CHECK(kind IN ('chat','enquiry','checkout_abandoned','payment_incomplete','booking')),
 subject_id text NOT NULL CHECK(length(subject_id) BETWEEN 1 AND 200),
 revision integer NOT NULL CHECK(revision > 0),
 source_event_id uuid UNIQUE,
 payload_encrypted text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 send_after timestamptz NOT NULL DEFAULT now(),
 attempts integer NOT NULL DEFAULT 0,
 next_attempt timestamptz NOT NULL DEFAULT now(),
 lease_token uuid,
 lease_until timestamptz,
 delivered_at timestamptz,
 superseded_at timestamptz,
 crm_record_id uuid,
 CONSTRAINT safar_activity_lease_pair CHECK ((lease_token IS NULL) = (lease_until IS NULL)),
 UNIQUE(kind, subject_id, revision)
);
CREATE INDEX IF NOT EXISTS safar_activity_pending ON safar_activity(next_attempt)
 WHERE delivered_at IS NULL AND superseded_at IS NULL;
CREATE INDEX IF NOT EXISTS safar_activity_subject ON safar_activity(kind, subject_id, revision DESC);

DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='maxtravel_app') THEN
  GRANT SELECT,INSERT,UPDATE,DELETE ON max_ai_conversations TO maxtravel_app;
  GRANT SELECT,INSERT,UPDATE ON safar_activity TO maxtravel_app;
 END IF;
END $$;
