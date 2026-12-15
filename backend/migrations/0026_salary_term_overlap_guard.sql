CREATE FUNCTION guard_finance_salary_term_overlap() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- Serialize even when the subject has no prior rows. An index scan alone
  -- cannot prevent concurrent inserts into an empty interval.
  PERFORM pg_advisory_xact_lock(hashtextextended(
    NEW.account_id::text || ':' || NEW.save_id::text || ':' || NEW.kind || ':' || NEW.subject_id, 0));
  IF EXISTS (
    SELECT 1 FROM save_finance_salary_terms existing
     WHERE existing.account_id=NEW.account_id AND existing.save_id=NEW.save_id
       AND existing.kind=NEW.kind AND existing.subject_id=NEW.subject_id
       AND existing.starts_on<NEW.ends_on AND existing.ends_on>NEW.starts_on
  ) THEN
    RAISE EXCEPTION 'overlapping salary responsibility for subject %', NEW.subject_id
      USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER save_finance_salary_terms_no_overlap
  BEFORE INSERT ON save_finance_salary_terms
  FOR EACH ROW EXECUTE FUNCTION guard_finance_salary_term_overlap();
