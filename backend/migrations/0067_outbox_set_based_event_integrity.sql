SET LOCAL lock_timeout = '5s';

-- Bulk outbox publication is validated once per statement against the events
-- written in the same transaction. The original row FK performed one lookup
-- per event, which dominated the cold first official monthly close.
CREATE OR REPLACE FUNCTION validate_outbox_event_batch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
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

-- Retain the old ON DELETE CASCADE behavior even for privileged direct event
-- deletion; runtime has no DELETE grant on events.
CREATE OR REPLACE FUNCTION delete_outbox_for_deleted_events() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  DELETE FROM event_outbox o USING deleted_events e
    WHERE o.account_id=e.account_id AND o.save_id=e.save_id AND o.event_id=e.event_id;
  RETURN NULL;
END;
$$;

ALTER TABLE event_outbox DROP CONSTRAINT event_outbox_account_id_save_id_event_id_fkey;
ALTER TABLE event_outbox ADD CONSTRAINT event_outbox_save_fkey
  FOREIGN KEY (account_id,save_id) REFERENCES saves(account_id,id) ON DELETE CASCADE;
CREATE INDEX event_outbox_save_idx ON event_outbox(account_id,save_id,event_id);

CREATE TRIGGER event_outbox_event_batch_validate
  AFTER INSERT ON event_outbox REFERENCING NEW TABLE AS new_outbox
  FOR EACH STATEMENT EXECUTE FUNCTION validate_outbox_event_batch();
CREATE TRIGGER events_outbox_delete_cascade
  AFTER DELETE ON events REFERENCING OLD TABLE AS deleted_events
  FOR EACH STATEMENT EXECUTE FUNCTION delete_outbox_for_deleted_events();

REVOKE ALL ON FUNCTION validate_outbox_event_batch(),
  delete_outbox_for_deleted_events() FROM PUBLIC,futebas_app;
