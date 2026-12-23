SET LOCAL lock_timeout = '5s';

-- The chosen club in save_worlds is the immutable origin of a career. The
-- current manager club is separate from saves.club_id and save_worlds.selected_club_id.
ALTER TABLE saves ADD COLUMN current_club_id text;
ALTER TABLE saves ADD COLUMN control_epoch bigint NOT NULL DEFAULT 0 CHECK (control_epoch >= 0);
UPDATE saves SET current_club_id=club_id WHERE club_id IS NOT NULL;
UPDATE saves s SET current_club_id=w.selected_club_id FROM save_worlds w
  WHERE w.account_id=s.account_id AND w.save_id=s.id AND s.current_club_id IS NULL;
ALTER TABLE saves ADD CONSTRAINT saves_current_club_catalog_fkey
  FOREIGN KEY (catalog_version_sha256,current_club_id)
  REFERENCES catalog_clubs (source_sha256,id) ON DELETE RESTRICT;

CREATE FUNCTION initialize_current_club() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF TG_OP='UPDATE' AND OLD.club_id IS NOT NULL AND NEW.club_id IS DISTINCT FROM OLD.club_id THEN
    RAISE EXCEPTION 'Initial club identity is immutable' USING ERRCODE='55000';
  END IF;
  IF NEW.club_id IS NOT NULL AND NEW.current_club_id IS NULL THEN
    NEW.current_club_id := NEW.club_id;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER current_club_initial BEFORE INSERT OR UPDATE OF club_id ON saves
  FOR EACH ROW EXECUTE FUNCTION initialize_current_club();

CREATE TABLE save_controlled_club_history (
  account_id uuid NOT NULL,
  save_id uuid NOT NULL,
  epoch bigint NOT NULL CHECK (epoch >= 0),
  club_id text NOT NULL,
  command_id uuid,
  effective_game_date date NOT NULL,
  PRIMARY KEY (account_id, save_id, epoch),
  FOREIGN KEY (account_id, save_id) REFERENCES saves (account_id, id) ON DELETE CASCADE,
  FOREIGN KEY (account_id, save_id, command_id) REFERENCES command_receipts (account_id, save_id, command_id)
    DEFERRABLE INITIALLY DEFERRED,
  CHECK ((epoch = 0) = (command_id IS NULL))
);

INSERT INTO save_controlled_club_history (account_id, save_id, epoch, club_id, effective_game_date)
SELECT w.account_id, w.save_id, 0, w.selected_club_id, w.world_date
  FROM save_worlds w JOIN saves s ON s.account_id=w.account_id AND s.id=w.save_id;

CREATE FUNCTION initialize_controlled_club_history() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  INSERT INTO save_controlled_club_history (account_id,save_id,epoch,club_id,effective_game_date)
  VALUES (NEW.account_id,NEW.save_id,0,NEW.selected_club_id,NEW.world_date);
  RETURN NEW;
END;
$$;
CREATE TRIGGER controlled_club_origin AFTER INSERT ON save_worlds
  FOR EACH ROW EXECUTE FUNCTION initialize_controlled_club_history();

CREATE FUNCTION protect_controlled_club_history() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF TG_OP='UPDATE' OR EXISTS (SELECT 1 FROM saves WHERE account_id=OLD.account_id AND id=OLD.save_id) THEN
    RAISE EXCEPTION 'Controlled club history is immutable' USING ERRCODE='55000';
  END IF;
  RETURN OLD;
END;
$$;
CREATE TRIGGER controlled_club_history_immutable BEFORE UPDATE OR DELETE ON save_controlled_club_history
  FOR EACH ROW EXECUTE FUNCTION protect_controlled_club_history();

CREATE FUNCTION validate_current_club_history() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM saves s JOIN save_worlds w ON w.account_id=s.account_id AND w.save_id=s.id
      WHERE s.account_id=NEW.account_id AND s.id=NEW.id AND w.status='ready'
        AND NOT EXISTS (SELECT 1 FROM save_controlled_club_history h
          WHERE h.account_id=s.account_id AND h.save_id=s.id AND h.epoch=s.control_epoch
            AND h.club_id=s.current_club_id)) THEN
    RAISE EXCEPTION 'Current club does not match control history' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER saves_current_club_history_valid
  AFTER INSERT OR UPDATE OF current_club_id,control_epoch ON saves
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION validate_current_club_history();

-- Epoch zero certifies groups created before this migration; every later
-- group is stamped by the row-locked current save state in the same transaction.
ALTER TABLE save_finance_ai_payroll_groups ADD COLUMN control_epoch bigint NOT NULL DEFAULT 0;
ALTER TABLE save_finance_ai_revenue_groups ADD COLUMN control_epoch bigint NOT NULL DEFAULT 0;
ALTER TABLE save_finance_ai_payroll_groups ADD CONSTRAINT ai_payroll_group_control_epoch_fkey
  FOREIGN KEY (account_id,save_id,control_epoch)
  REFERENCES save_controlled_club_history (account_id,save_id,epoch) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE save_finance_ai_revenue_groups ADD CONSTRAINT ai_revenue_group_control_epoch_fkey
  FOREIGN KEY (account_id,save_id,control_epoch)
  REFERENCES save_controlled_club_history (account_id,save_id,epoch) DEFERRABLE INITIALLY DEFERRED;

CREATE OR REPLACE FUNCTION stamp_ai_payroll_group() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE controlled_club text; DECLARE epoch_value bigint;
BEGIN
  SELECT s.current_club_id,s.control_epoch INTO controlled_club,epoch_value FROM saves s
   WHERE s.account_id=NEW.account_id AND s.id=NEW.save_id FOR UPDATE;
  IF controlled_club IS NULL OR controlled_club=NEW.club_id THEN
    RAISE EXCEPTION 'AI payroll group must belong to a non-controlled club' USING ERRCODE='23514';
  END IF;
  NEW.control_epoch := epoch_value;
  NEW.created_xid := pg_current_xact_id();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION stamp_ai_revenue_group() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE controlled_club text; DECLARE epoch_value bigint;
BEGIN
  SELECT s.current_club_id,s.control_epoch INTO controlled_club,epoch_value FROM saves s
   WHERE s.account_id=NEW.account_id AND s.id=NEW.save_id FOR UPDATE;
  IF controlled_club IS NULL OR controlled_club=NEW.club_id THEN
    RAISE EXCEPTION 'AI revenue group must belong to a non-controlled club' USING ERRCODE='23514';
  END IF;
  NEW.control_epoch := epoch_value;
  NEW.created_xid := pg_current_xact_id();
  RETURN NEW;
END;
$$;

GRANT SELECT,INSERT ON save_controlled_club_history TO futebas_app;
REVOKE ALL ON FUNCTION initialize_current_club(),initialize_controlled_club_history(),protect_controlled_club_history(),
  validate_current_club_history() FROM PUBLIC,futebas_app;

CREATE OR REPLACE FUNCTION validate_ai_group_batch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp
SET plan_cache_mode=force_custom_plan AS $$
DECLARE bad_kind text;
DECLARE bad_key uuid;
BEGIN
  WITH queued AS MATERIALIZED (
    SELECT kind,account_id,save_id,group_obligation_id
      FROM ai_group_validation_queue WHERE xid=NEW.xid
  ), payroll_details AS MATERIALIZED (
    SELECT d.account_id,d.save_id,d.group_obligation_id,count(*)::int actual_count,
      sum(d.amount_cents)::numeric actual_amount
      FROM save_finance_ai_payroll_details d JOIN queued q
        ON q.kind='payroll_group' AND q.account_id=d.account_id AND q.save_id=d.save_id
        AND q.group_obligation_id=d.group_obligation_id
     GROUP BY d.account_id,d.save_id,d.group_obligation_id
  ), revenue_details AS MATERIALIZED (
    SELECT d.account_id,d.save_id,d.group_obligation_id,count(*)::int actual_count,
      sum(d.amount_cents)::numeric actual_amount
      FROM save_finance_ai_revenue_details d JOIN queued q
        ON q.kind='revenue_group' AND q.account_id=d.account_id AND q.save_id=d.save_id
        AND q.group_obligation_id=d.group_obligation_id
     GROUP BY d.account_id,d.save_id,d.group_obligation_id
  ), payroll AS (
    SELECT q.kind,q.group_obligation_id,g.club_id,g.category,g.due_date,g.source_sha256,
      g.expected_amount_cents,g.expected_count,g.details_mode,o.obligation_id,o.source_type,o.direction,o.counterparty_type,
      h.club_id AS controlled_club_id_at_creation,
      o.club_id obligation_club,o.category obligation_category,o.due_date obligation_due_date,
      o.source_sha256 obligation_sha,o.amount_cents obligation_amount,
      coalesce(d.actual_count,0) actual_count,coalesce(d.actual_amount,0) actual_amount
      FROM queued q LEFT JOIN save_finance_ai_payroll_groups g
        ON g.account_id=q.account_id AND g.save_id=q.save_id AND g.group_obligation_id=q.group_obligation_id
      LEFT JOIN save_finance_obligations o ON o.account_id=q.account_id AND o.save_id=q.save_id
        AND o.obligation_id=q.group_obligation_id
      LEFT JOIN save_controlled_club_history h ON h.account_id=q.account_id AND h.save_id=q.save_id AND h.epoch=g.control_epoch
      LEFT JOIN payroll_details d ON d.account_id=q.account_id AND d.save_id=q.save_id
        AND d.group_obligation_id=q.group_obligation_id
     WHERE q.kind='payroll_group'
  ), payroll_errors AS (
    SELECT 'payroll'::text kind,group_obligation_id key FROM payroll
     WHERE source_type IS DISTINCT FROM 'salary.ai-payroll-group' OR
       obligation_id IS NULL OR direction IS DISTINCT FROM 'payable'
       OR counterparty_type IS DISTINCT FROM 'organization' OR obligation_club IS DISTINCT FROM club_id
       OR obligation_category IS DISTINCT FROM category OR obligation_due_date IS DISTINCT FROM due_date
       OR obligation_sha IS DISTINCT FROM source_sha256 OR obligation_amount IS DISTINCT FROM expected_amount_cents
       OR club_id IS NOT DISTINCT FROM controlled_club_id_at_creation
       OR (details_mode='individual' AND (actual_count IS DISTINCT FROM expected_count OR actual_amount IS DISTINCT FROM expected_amount_cents::numeric))
       OR (details_mode='aggregate' AND actual_count<>0)
  ), revenue AS (
    SELECT q.kind,q.group_obligation_id,g.club_id,g.due_date,g.source_sha256,
      g.expected_amount_cents,g.expected_count,h.club_id AS controlled_club_id_at_creation,o.obligation_id,o.source_type,o.direction,o.counterparty_type,
      o.club_id obligation_club,o.category obligation_category,o.due_date obligation_due_date,
      o.source_sha256 obligation_sha,o.amount_cents obligation_amount,
      coalesce(d.actual_count,0) actual_count,coalesce(d.actual_amount,0) actual_amount
      FROM queued q LEFT JOIN save_finance_ai_revenue_groups g
        ON g.account_id=q.account_id AND g.save_id=q.save_id AND g.group_obligation_id=q.group_obligation_id
      LEFT JOIN save_finance_obligations o ON o.account_id=q.account_id AND o.save_id=q.save_id
        AND o.obligation_id=q.group_obligation_id
      LEFT JOIN save_controlled_club_history h ON h.account_id=q.account_id AND h.save_id=q.save_id AND h.epoch=g.control_epoch
      LEFT JOIN revenue_details d ON d.account_id=q.account_id AND d.save_id=q.save_id
        AND d.group_obligation_id=q.group_obligation_id
     WHERE q.kind='revenue_group'
  ), revenue_errors AS (
    SELECT 'revenue'::text kind,group_obligation_id key FROM revenue
     WHERE source_type IS DISTINCT FROM 'revenue.ai-catalog-group' OR
       obligation_id IS NULL OR direction IS DISTINCT FROM 'receivable'
       OR counterparty_type IS DISTINCT FROM 'organization' OR obligation_club IS DISTINCT FROM club_id
       OR obligation_category IS DISTINCT FROM 'receitas_ia' OR obligation_due_date IS DISTINCT FROM due_date
       OR obligation_sha IS DISTINCT FROM source_sha256 OR obligation_amount IS DISTINCT FROM expected_amount_cents
       OR club_id IS NOT DISTINCT FROM controlled_club_id_at_creation
       OR actual_count IS DISTINCT FROM expected_count OR actual_amount IS DISTINCT FROM expected_amount_cents::numeric
  ), missing_group_errors AS (
    SELECT 'obligation'::text kind,q.group_obligation_id key
      FROM queued q JOIN save_finance_obligations o ON o.account_id=q.account_id AND o.save_id=q.save_id
        AND o.obligation_id=q.group_obligation_id
      LEFT JOIN save_finance_ai_payroll_groups p ON p.account_id=q.account_id AND p.save_id=q.save_id
        AND p.group_obligation_id=q.group_obligation_id
      LEFT JOIN save_finance_ai_revenue_groups r ON r.account_id=q.account_id AND r.save_id=q.save_id
        AND r.group_obligation_id=q.group_obligation_id
     WHERE q.kind='group_obligation' AND (
       (o.source_type='salary.ai-payroll-group' AND p.group_obligation_id IS NULL)
       OR (o.source_type='revenue.ai-catalog-group' AND r.group_obligation_id IS NULL)
     )
  ), errors AS (
    SELECT * FROM payroll_errors UNION ALL SELECT * FROM revenue_errors
    UNION ALL SELECT * FROM missing_group_errors
  ) SELECT kind,key INTO bad_kind,bad_key FROM errors LIMIT 1;

  IF bad_kind IS NOT NULL THEN
    RAISE EXCEPTION 'AI % group, obligation or detail rows do not reconcile',bad_kind
      USING ERRCODE='23514',DETAIL='group_obligation_id=' || bad_key::text;
  END IF;
  DELETE FROM ai_group_validation_queue WHERE xid=NEW.xid;
  DELETE FROM ai_group_validation_arm WHERE xid=NEW.xid;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION validate_ai_group_batch() FROM PUBLIC,futebas_app;
