SET LOCAL lock_timeout = '5s';

-- The set-based insert check from 0067 must hold a key lock until commit.
-- Otherwise another transaction can delete an event after the check but
-- before the outbox insert commits, leaving an orphan that its delete trigger
-- could not see. Migration 0036 already protects outbox identity updates.
CREATE OR REPLACE FUNCTION validate_outbox_event_batch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  PERFORM 1 FROM new_outbox o
    JOIN events e ON e.account_id=o.account_id AND e.save_id=o.save_id AND e.event_id=o.event_id
    FOR KEY SHARE OF e;
  IF EXISTS (
    SELECT 1 FROM new_outbox o LEFT JOIN events e
      ON e.account_id=o.account_id AND e.save_id=o.save_id AND e.event_id=o.event_id
    WHERE e.event_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Outbox event must belong to the same save and account'
      USING ERRCODE='23503';
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION reject_event_link_identity_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF NEW.account_id IS DISTINCT FROM OLD.account_id
     OR NEW.save_id IS DISTINCT FROM OLD.save_id
     OR NEW.event_id IS DISTINCT FROM OLD.event_id THEN
    RAISE EXCEPTION 'Event and outbox identities are immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER events_identity_immutable
  BEFORE UPDATE ON events FOR EACH ROW
  EXECUTE FUNCTION reject_event_link_identity_change();
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM event_outbox o LEFT JOIN events e
      ON e.account_id=o.account_id AND e.save_id=o.save_id AND e.event_id=o.event_id
      WHERE e.event_id IS NULL) THEN
    RAISE EXCEPTION 'An event outbox row already lacks its parent event';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION reject_event_link_identity_change() FROM PUBLIC,futebas_app;
