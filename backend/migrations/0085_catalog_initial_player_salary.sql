SET LOCAL lock_timeout = '5s';

-- Backfill and transition-table triggers share one snapshot of the source.
LOCK TABLE catalog_players IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE catalog_initial_player_salary (
  source_sha256 text NOT NULL,
  occurrence_id text NOT NULL,
  monthly_cents bigint CHECK (monthly_cents >= 0),
  PRIMARY KEY (source_sha256, occurrence_id),
  FOREIGN KEY (source_sha256, occurrence_id) REFERENCES catalog_players(source_sha256, id)
    ON UPDATE CASCADE ON DELETE CASCADE
);

-- A null projection leaves the original contract and its checks to the general reader.
CREATE FUNCTION project_initial_catalog_salary(p_id text, p_name text, p_contract jsonb, p_salary text)
RETURNS bigint LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN p_contract->>'startsOn' IS NULL AND p_contract->>'endsOn' IS NULL
      AND p_id <> '' AND octet_length(p_id) <= 200 AND p_name <> '' AND octet_length(p_name) <= 200
      AND p_id = btrim(p_id, whitespace) AND p_name = btrim(p_name, whitespace)
      AND length(p_salary) <= 24 AND p_salary COLLATE "C" ~ '^[0-9]+([.][0-9]{1,2})?$' THEN
    CASE WHEN p_salary::numeric <= 92233720368547758.07::numeric THEN (p_salary::numeric * 100)::bigint END
  END
  FROM (VALUES (U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')) trimming(whitespace)
$$;

CREATE FUNCTION refresh_initial_catalog_salary() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  INSERT INTO catalog_initial_player_salary AS existing (source_sha256, occurrence_id, monthly_cents)
  SELECT p.source_sha256,p.id,project_initial_catalog_salary(p.id,p.name,p.contract_data,p.financial_data->>'salario_mensal')
  FROM changed_players p
  ON CONFLICT (source_sha256, occurrence_id) DO UPDATE SET monthly_cents=EXCLUDED.monthly_cents
    WHERE existing.monthly_cents IS DISTINCT FROM EXCLUDED.monthly_cents;
  RETURN NULL;
END;
$$;

CREATE TRIGGER refresh_initial_catalog_salary_on_insert AFTER INSERT ON catalog_players
  REFERENCING NEW TABLE AS changed_players FOR EACH STATEMENT EXECUTE FUNCTION refresh_initial_catalog_salary();
CREATE TRIGGER refresh_initial_catalog_salary_on_update AFTER UPDATE ON catalog_players
  REFERENCING NEW TABLE AS changed_players FOR EACH STATEMENT EXECUTE FUNCTION refresh_initial_catalog_salary();

INSERT INTO catalog_initial_player_salary (source_sha256, occurrence_id, monthly_cents)
SELECT p.source_sha256,p.id,project_initial_catalog_salary(p.id,p.name,p.contract_data,p.financial_data->>'salario_mensal')
FROM catalog_players p;

REVOKE ALL ON FUNCTION project_initial_catalog_salary(text,text,jsonb,text),refresh_initial_catalog_salary() FROM PUBLIC;
REVOKE ALL ON catalog_initial_player_salary FROM PUBLIC,futebas_app;
GRANT SELECT ON catalog_initial_player_salary TO futebas_app;
