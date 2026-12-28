-- FUTEBAS TASK-024: DDL publicado, PostgreSQL 18.7, cluster original 5432.
-- Gerado por leitura do gestor_futebol_dev em 21/12/2026; 30 migrations; 0 contas/saves.
-- Contém apenas esquema/índices/constraints/triggers e funções de trigger; nenhum dado ou segredo.
-- É um extrato de diagnóstico: outras tabelas referenciadas por FK não estão incluídas.
-- As migrations 0031/0032 locais em teste NÃO fazem parte deste DDL publicado.
--
-- PostgreSQL database dump
--

\restrict vUki4X3EuL2TdlnAM4SzRYH8doU39MIwGMqlEvsvzGLKe53BSWZQhIR8gTreDcH

-- Dumped from database version 18.7
-- Dumped by pg_dump version 18.7

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: command_receipts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.command_receipts (
    command_id uuid NOT NULL,
    account_id uuid NOT NULL,
    save_id uuid NOT NULL,
    idempotency_key text NOT NULL,
    command_type text NOT NULL,
    schema_version smallint NOT NULL,
    expected_revision bigint NOT NULL,
    payload_hash text NOT NULL,
    result jsonb DEFAULT 'null'::jsonb NOT NULL,
    recorded_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT command_receipts_command_type_check CHECK (((length(command_type) >= 1) AND (length(command_type) <= 200))),
    CONSTRAINT command_receipts_expected_revision_check CHECK ((expected_revision >= 0)),
    CONSTRAINT command_receipts_idempotency_key_check CHECK (((length(idempotency_key) >= 1) AND (length(idempotency_key) <= 200))),
    CONSTRAINT command_receipts_payload_hash_check CHECK ((payload_hash ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT command_receipts_schema_version_check CHECK ((schema_version > 0))
);


--
-- Name: event_outbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.event_outbox (
    event_id uuid NOT NULL,
    account_id uuid NOT NULL,
    save_id uuid NOT NULL,
    queued_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    dispatched_at timestamp with time zone,
    attempts integer DEFAULT 0 NOT NULL,
    CONSTRAINT event_outbox_attempts_check CHECK ((attempts >= 0))
);


--
-- Name: events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.events (
    event_id uuid NOT NULL,
    account_id uuid NOT NULL,
    save_id uuid NOT NULL,
    command_id uuid NOT NULL,
    correlation_id uuid NOT NULL,
    aggregate_revision bigint NOT NULL,
    event_index integer NOT NULL,
    event_type text NOT NULL,
    schema_version smallint NOT NULL,
    effective_game_date date,
    payload jsonb NOT NULL,
    recorded_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT events_aggregate_revision_check CHECK ((aggregate_revision > 0)),
    CONSTRAINT events_event_index_check CHECK ((event_index >= 0)),
    CONSTRAINT events_event_type_check CHECK (((length(event_type) >= 1) AND (length(event_type) <= 200))),
    CONSTRAINT events_schema_version_check CHECK ((schema_version > 0))
);


--
-- Name: save_finance_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.save_finance_entries (
    account_id uuid NOT NULL,
    save_id uuid NOT NULL,
    transaction_id uuid NOT NULL,
    source_sha256 text NOT NULL,
    entry_number smallint NOT NULL,
    club_id text NOT NULL,
    account_code text NOT NULL,
    amount_cents bigint NOT NULL,
    counterparty_club_id text,
    recorded_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT save_finance_entries_account_code_check CHECK ((account_code = ANY (ARRAY['cash'::text, 'infrastructure_debt'::text, 'operational_revenue'::text, 'operational_expense'::text]))),
    CONSTRAINT save_finance_entries_amount_cents_check CHECK ((amount_cents <> 0)),
    CONSTRAINT save_finance_entries_entry_number_check CHECK (((entry_number >= 1) AND (entry_number <= 20)))
);


--
-- Name: save_finance_obligation_alerts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.save_finance_obligation_alerts (
    account_id uuid NOT NULL,
    save_id uuid NOT NULL,
    club_id text NOT NULL,
    game_date date NOT NULL,
    due_cents bigint NOT NULL,
    cash_cents bigint NOT NULL,
    shortfall_cents bigint NOT NULL,
    state text NOT NULL,
    event_id uuid NOT NULL,
    updated_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT save_finance_obligation_alerts_cash_cents_check CHECK ((cash_cents >= 0)),
    CONSTRAINT save_finance_obligation_alerts_check CHECK ((((state = 'open'::text) AND (due_cents > 0)) OR ((state = 'cleared'::text) AND (due_cents = 0) AND (shortfall_cents = 0)))),
    CONSTRAINT save_finance_obligation_alerts_due_cents_check CHECK ((due_cents >= 0)),
    CONSTRAINT save_finance_obligation_alerts_shortfall_cents_check CHECK ((shortfall_cents >= 0)),
    CONSTRAINT save_finance_obligation_alerts_state_check CHECK ((state = ANY (ARRAY['open'::text, 'cleared'::text])))
);


--
-- Name: save_finance_obligations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.save_finance_obligations (
    obligation_id uuid NOT NULL,
    account_id uuid NOT NULL,
    save_id uuid NOT NULL,
    source_sha256 text NOT NULL,
    club_id text NOT NULL,
    direction text NOT NULL,
    counterparty_type text NOT NULL,
    counterparty_id text,
    counterparty_name text NOT NULL,
    beneficiary_id text NOT NULL,
    beneficiary_name text NOT NULL,
    beneficiary_sort_key text NOT NULL,
    category text NOT NULL,
    source_type text NOT NULL,
    source_id text NOT NULL,
    installment_number smallint NOT NULL,
    amount_cents bigint NOT NULL,
    currency text DEFAULT 'BRL'::text NOT NULL,
    due_date date NOT NULL,
    origin_fingerprint text NOT NULL,
    state text DEFAULT 'scheduled'::text NOT NULL,
    created_game_date date NOT NULL,
    created_by_type text NOT NULL,
    created_by_id text NOT NULL,
    created_event_id uuid NOT NULL,
    settled_game_date date,
    settled_by_type text,
    settled_by_id text,
    settlement_transaction_id uuid,
    settlement_event_id uuid,
    recorded_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    settled_at timestamp with time zone,
    CONSTRAINT save_finance_obligations_amount_cents_check CHECK ((amount_cents > 0)),
    CONSTRAINT save_finance_obligations_beneficiary_id_check CHECK (((length(btrim(beneficiary_id)) >= 1) AND (length(btrim(beneficiary_id)) <= 200))),
    CONSTRAINT save_finance_obligations_beneficiary_name_check CHECK (((length(btrim(beneficiary_name)) >= 1) AND (length(btrim(beneficiary_name)) <= 200))),
    CONSTRAINT save_finance_obligations_category_check CHECK (((length(btrim(category)) >= 1) AND (length(btrim(category)) <= 100))),
    CONSTRAINT save_finance_obligations_check CHECK (((counterparty_type = 'club'::text) = (counterparty_id IS NOT NULL))),
    CONSTRAINT save_finance_obligations_check1 CHECK ((((state = 'settled'::text) AND (settled_game_date IS NOT NULL) AND (settled_by_type IS NOT NULL) AND (settled_by_id IS NOT NULL) AND (settlement_transaction_id IS NOT NULL) AND (settlement_event_id IS NOT NULL) AND (settled_at IS NOT NULL)) OR ((state <> 'settled'::text) AND (settled_game_date IS NULL) AND (settled_by_type IS NULL) AND (settled_by_id IS NULL) AND (settlement_transaction_id IS NULL) AND (settlement_event_id IS NULL) AND (settled_at IS NULL)))),
    CONSTRAINT save_finance_obligations_counterparty_name_check CHECK (((length(btrim(counterparty_name)) >= 1) AND (length(btrim(counterparty_name)) <= 200))),
    CONSTRAINT save_finance_obligations_counterparty_type_check CHECK ((counterparty_type = ANY (ARRAY['club'::text, 'person'::text, 'organization'::text]))),
    CONSTRAINT save_finance_obligations_created_by_id_check CHECK (((length(btrim(created_by_id)) >= 1) AND (length(btrim(created_by_id)) <= 200))),
    CONSTRAINT save_finance_obligations_created_by_type_check CHECK ((created_by_type = ANY (ARRAY['account'::text, 'system'::text]))),
    CONSTRAINT save_finance_obligations_currency_check CHECK ((currency = 'BRL'::text)),
    CONSTRAINT save_finance_obligations_direction_check CHECK ((direction = ANY (ARRAY['payable'::text, 'receivable'::text]))),
    CONSTRAINT save_finance_obligations_installment_number_check CHECK (((installment_number >= 1) AND (installment_number <= 32767))),
    CONSTRAINT save_finance_obligations_origin_fingerprint_check CHECK ((origin_fingerprint ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT save_finance_obligations_settled_by_type_check CHECK ((settled_by_type = ANY (ARRAY['account'::text, 'system'::text]))),
    CONSTRAINT save_finance_obligations_source_id_check CHECK (((length(btrim(source_id)) >= 1) AND (length(btrim(source_id)) <= 200))),
    CONSTRAINT save_finance_obligations_source_type_check CHECK (((length(btrim(source_type)) >= 1) AND (length(btrim(source_type)) <= 100))),
    CONSTRAINT save_finance_obligations_state_check CHECK ((state = ANY (ARRAY['scheduled'::text, 'overdue'::text, 'settled'::text])))
);


--
-- Name: save_finance_openings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.save_finance_openings (
    account_id uuid NOT NULL,
    save_id uuid NOT NULL,
    source_sha256 text NOT NULL,
    club_id text NOT NULL,
    opening_balance_cents bigint NOT NULL,
    opening_source text NOT NULL,
    source_reference jsonb NOT NULL,
    recorded_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT save_finance_openings_opening_source_check CHECK ((opening_source = ANY (ARRAY['snapshot_v1'::text, 'legacy_snapshot_transition'::text, 'catalog_base_v2'::text, 'legacy_catalog_override_transition'::text, 'legacy_catalog_override'::text]))),
    CONSTRAINT save_finance_openings_source_reference_check CHECK ((jsonb_typeof(source_reference) = 'object'::text))
);


--
-- Name: save_finance_transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.save_finance_transactions (
    transaction_id uuid NOT NULL,
    account_id uuid NOT NULL,
    save_id uuid NOT NULL,
    source_sha256 text NOT NULL,
    transaction_type text NOT NULL,
    game_date date NOT NULL,
    amount_cents bigint NOT NULL,
    currency text DEFAULT 'BRL'::text NOT NULL,
    source_type text NOT NULL,
    source_id text NOT NULL,
    source_fingerprint text NOT NULL,
    original_transaction_id uuid,
    command_id uuid NOT NULL,
    event_id uuid NOT NULL,
    recorded_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT save_finance_transactions_amount_cents_check CHECK ((amount_cents > 0)),
    CONSTRAINT save_finance_transactions_check CHECK (((transaction_type = 'movement_reversal'::text) = (original_transaction_id IS NOT NULL))),
    CONSTRAINT save_finance_transactions_currency_check CHECK ((currency = 'BRL'::text)),
    CONSTRAINT save_finance_transactions_source_fingerprint_check CHECK ((source_fingerprint ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT save_finance_transactions_source_id_check CHECK (((length(btrim(source_id)) >= 1) AND (length(btrim(source_id)) <= 200))),
    CONSTRAINT save_finance_transactions_source_type_check CHECK (((length(btrim(source_type)) >= 1) AND (length(btrim(source_type)) <= 100))),
    CONSTRAINT save_finance_transactions_transaction_type_check CHECK ((transaction_type = ANY (ARRAY['club_transfer'::text, 'movement_reversal'::text, 'infrastructure_financing'::text, 'obligation_payment'::text, 'obligation_receipt'::text])))
);


--
-- Name: save_worlds; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.save_worlds (
    account_id uuid NOT NULL,
    save_id uuid NOT NULL,
    source_sha256 text NOT NULL,
    selected_club_id text NOT NULL,
    world_date date NOT NULL,
    world_date_precision text NOT NULL,
    random_seed bytea NOT NULL,
    status text NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    initialized_at timestamp with time zone,
    storage_model text DEFAULT 'snapshot_v1'::text NOT NULL,
    world_base_version smallint,
    rules_version smallint DEFAULT 1 NOT NULL,
    CONSTRAINT save_worlds_check CHECK (((status = 'ready'::text) = (initialized_at IS NOT NULL))),
    CONSTRAINT save_worlds_random_seed_check CHECK ((octet_length(random_seed) = 32)),
    CONSTRAINT save_worlds_rules_version_check CHECK ((rules_version > 0)),
    CONSTRAINT save_worlds_status_check CHECK ((status = ANY (ARRAY['building'::text, 'ready'::text]))),
    CONSTRAINT save_worlds_storage_model_check CHECK ((storage_model = ANY (ARRAY['snapshot_v1'::text, 'catalog_base_v2'::text]))),
    CONSTRAINT save_worlds_world_base_version_check CHECK (((world_base_version IS NULL) OR (world_base_version > 0))),
    CONSTRAINT save_worlds_world_date_precision_check CHECK ((world_date_precision = ANY (ARRAY['month_anchor'::text, 'exact'::text])))
);


--
-- Name: saves; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.saves (
    id uuid NOT NULL,
    account_id uuid NOT NULL,
    revision bigint DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    updated_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    name text,
    catalog_version_sha256 text,
    club_id text,
    lifecycle_state text,
    world_date date,
    initialization_completed_at timestamp with time zone,
    last_persisted_at timestamp with time zone,
    failure_code text,
    deleted_at timestamp with time zone,
    save_schema_version integer DEFAULT 2 NOT NULL,
    save_format_origin text DEFAULT 'native'::text NOT NULL,
    manager_name text,
    world_base_version smallint DEFAULT 0 NOT NULL,
    rules_version smallint DEFAULT 1 NOT NULL,
    random_seed bytea,
    world_model smallint DEFAULT 1 NOT NULL,
    CONSTRAINT saves_lifecycle_metadata_check CHECK (((lifecycle_state IS NULL) OR ((name IS NOT NULL) AND ((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 80)) AND (catalog_version_sha256 IS NOT NULL) AND (club_id IS NOT NULL) AND (last_persisted_at IS NOT NULL) AND ((random_seed IS NULL) OR (octet_length(random_seed) = 32)) AND
CASE lifecycle_state
    WHEN 'initializing'::text THEN ((initialization_completed_at IS NULL) AND (failure_code IS NULL) AND (deleted_at IS NULL))
    WHEN 'ready'::text THEN ((world_date IS NOT NULL) AND (initialization_completed_at IS NOT NULL) AND (failure_code IS NULL) AND (deleted_at IS NULL))
    WHEN 'failed'::text THEN ((initialization_completed_at IS NULL) AND (failure_code IS NOT NULL) AND (deleted_at IS NULL))
    WHEN 'deleted'::text THEN (deleted_at IS NOT NULL)
    ELSE false
END))),
    CONSTRAINT saves_lifecycle_state_check CHECK (((lifecycle_state IS NULL) OR (lifecycle_state = ANY (ARRAY['initializing'::text, 'ready'::text, 'failed'::text, 'deleted'::text])))),
    CONSTRAINT saves_manager_name_check CHECK (((lifecycle_state IS NULL) OR ((manager_name IS NOT NULL) AND ((length(btrim(manager_name)) >= 1) AND (length(btrim(manager_name)) <= 80))))),
    CONSTRAINT saves_random_seed_check CHECK (((random_seed IS NULL) OR (octet_length(random_seed) = 32))),
    CONSTRAINT saves_revision_check CHECK ((revision >= 0)),
    CONSTRAINT saves_rules_version_check CHECK ((rules_version > 0)),
    CONSTRAINT saves_save_schema_version_check CHECK ((save_schema_version > 0)),
    CONSTRAINT saves_world_base_version_check CHECK ((world_base_version >= 0)),
    CONSTRAINT saves_world_model_check CHECK ((world_model = ANY (ARRAY[1, 2])))
);


--
-- Name: command_receipts command_receipts_account_id_save_id_command_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.command_receipts
    ADD CONSTRAINT command_receipts_account_id_save_id_command_id_key UNIQUE (account_id, save_id, command_id);


--
-- Name: command_receipts command_receipts_account_id_save_id_idempotency_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.command_receipts
    ADD CONSTRAINT command_receipts_account_id_save_id_idempotency_key_key UNIQUE (account_id, save_id, idempotency_key);


--
-- Name: command_receipts command_receipts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.command_receipts
    ADD CONSTRAINT command_receipts_pkey PRIMARY KEY (command_id);


--
-- Name: event_outbox event_outbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_outbox
    ADD CONSTRAINT event_outbox_pkey PRIMARY KEY (event_id);


--
-- Name: events events_account_id_save_id_aggregate_revision_event_index_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_account_id_save_id_aggregate_revision_event_index_key UNIQUE (account_id, save_id, aggregate_revision, event_index);


--
-- Name: events events_account_id_save_id_event_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_account_id_save_id_event_id_key UNIQUE (account_id, save_id, event_id);


--
-- Name: events events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_pkey PRIMARY KEY (event_id);


--
-- Name: save_finance_entries save_finance_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_entries
    ADD CONSTRAINT save_finance_entries_pkey PRIMARY KEY (account_id, save_id, transaction_id, entry_number);


--
-- Name: save_finance_obligation_alerts save_finance_obligation_alerts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_obligation_alerts
    ADD CONSTRAINT save_finance_obligation_alerts_pkey PRIMARY KEY (account_id, save_id, club_id, game_date);


--
-- Name: save_finance_obligations save_finance_obligations_account_id_save_id_obligation_id_s_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_obligations
    ADD CONSTRAINT save_finance_obligations_account_id_save_id_obligation_id_s_key UNIQUE (account_id, save_id, obligation_id, source_sha256);


--
-- Name: save_finance_obligations save_finance_obligations_account_id_save_id_settlement_even_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_obligations
    ADD CONSTRAINT save_finance_obligations_account_id_save_id_settlement_even_key UNIQUE (account_id, save_id, settlement_event_id);


--
-- Name: save_finance_obligations save_finance_obligations_account_id_save_id_settlement_tran_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_obligations
    ADD CONSTRAINT save_finance_obligations_account_id_save_id_settlement_tran_key UNIQUE (account_id, save_id, settlement_transaction_id);


--
-- Name: save_finance_obligations save_finance_obligations_account_id_save_id_source_type_sou_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_obligations
    ADD CONSTRAINT save_finance_obligations_account_id_save_id_source_type_sou_key UNIQUE (account_id, save_id, source_type, source_id, installment_number);


--
-- Name: save_finance_obligations save_finance_obligations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_obligations
    ADD CONSTRAINT save_finance_obligations_pkey PRIMARY KEY (obligation_id);


--
-- Name: save_finance_openings save_finance_openings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_openings
    ADD CONSTRAINT save_finance_openings_pkey PRIMARY KEY (account_id, save_id, club_id);


--
-- Name: save_finance_transactions save_finance_transactions_account_id_save_id_event_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_transactions
    ADD CONSTRAINT save_finance_transactions_account_id_save_id_event_id_key UNIQUE (account_id, save_id, event_id);


--
-- Name: save_finance_transactions save_finance_transactions_account_id_save_id_source_type_so_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_transactions
    ADD CONSTRAINT save_finance_transactions_account_id_save_id_source_type_so_key UNIQUE (account_id, save_id, source_type, source_id);


--
-- Name: save_finance_transactions save_finance_transactions_account_id_save_id_transaction_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_transactions
    ADD CONSTRAINT save_finance_transactions_account_id_save_id_transaction_id_key UNIQUE (account_id, save_id, transaction_id, source_sha256);


--
-- Name: save_finance_transactions save_finance_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_transactions
    ADD CONSTRAINT save_finance_transactions_pkey PRIMARY KEY (transaction_id);


--
-- Name: save_worlds save_worlds_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_worlds
    ADD CONSTRAINT save_worlds_pkey PRIMARY KEY (account_id, save_id);


--
-- Name: saves saves_account_id_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.saves
    ADD CONSTRAINT saves_account_id_id_key UNIQUE (account_id, id);


--
-- Name: saves saves_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.saves
    ADD CONSTRAINT saves_pkey PRIMARY KEY (id);


--
-- Name: event_outbox_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX event_outbox_pending_idx ON public.event_outbox USING btree (queued_at, event_id) WHERE (dispatched_at IS NULL);


--
-- Name: events_command_fk_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX events_command_fk_idx ON public.events USING btree (account_id, save_id, command_id);


--
-- Name: events_initialization_lookup_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX events_initialization_lookup_idx ON public.events USING btree (account_id, save_id, aggregate_revision, event_index) INCLUDE (event_id, event_type) WHERE (event_type = ANY (ARRAY['save.initialization-requested'::text, 'save.initialization-retried'::text, 'save.initialization-completed'::text]));


--
-- Name: events_save_sequence_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX events_save_sequence_idx ON public.events USING btree (account_id, save_id, aggregate_revision, event_index);


--
-- Name: save_finance_entries_club_account_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX save_finance_entries_club_account_idx ON public.save_finance_entries USING btree (account_id, save_id, club_id, account_code, transaction_id);


--
-- Name: save_finance_obligations_agenda_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX save_finance_obligations_agenda_idx ON public.save_finance_obligations USING btree (account_id, save_id, club_id, due_date, state, category);


--
-- Name: save_finance_obligations_counterparty_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX save_finance_obligations_counterparty_idx ON public.save_finance_obligations USING btree (account_id, save_id, counterparty_id, due_date, state) WHERE (counterparty_type = 'club'::text);


--
-- Name: save_finance_obligations_created_event_fk_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX save_finance_obligations_created_event_fk_idx ON public.save_finance_obligations USING btree (account_id, save_id, created_event_id);


--
-- Name: save_finance_obligations_due_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX save_finance_obligations_due_idx ON public.save_finance_obligations USING btree (account_id, save_id, due_date, obligation_id) WHERE (state = 'scheduled'::text);


--
-- Name: save_finance_single_full_reversal_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX save_finance_single_full_reversal_idx ON public.save_finance_transactions USING btree (account_id, save_id, original_transaction_id) WHERE (original_transaction_id IS NOT NULL);


--
-- Name: save_finance_transactions_command_fk_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX save_finance_transactions_command_fk_idx ON public.save_finance_transactions USING btree (account_id, save_id, command_id);


--
-- Name: saves_account_lifecycle_updated_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX saves_account_lifecycle_updated_idx ON public.saves USING btree (account_id, lifecycle_state, updated_at DESC) WHERE (lifecycle_state IS NOT NULL);


--
-- Name: save_finance_entries save_finance_entries_balanced; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER save_finance_entries_balanced AFTER INSERT ON public.save_finance_entries DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.validate_save_finance_transaction();


--
-- Name: save_finance_obligation_alerts save_finance_obligation_alert_consistent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER save_finance_obligation_alert_consistent AFTER INSERT OR UPDATE ON public.save_finance_obligation_alerts DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.validate_finance_obligation_alert();


--
-- Name: save_finance_obligations save_finance_obligation_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER save_finance_obligation_immutable BEFORE DELETE OR UPDATE ON public.save_finance_obligations FOR EACH ROW EXECUTE FUNCTION public.protect_save_finance_obligation();


--
-- Name: save_finance_transactions save_finance_obligation_reversal_guard; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER save_finance_obligation_reversal_guard BEFORE INSERT ON public.save_finance_transactions FOR EACH ROW EXECUTE FUNCTION public.protect_settled_obligation_reversal();


--
-- Name: save_finance_obligations save_finance_obligation_settlement_consistent; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER save_finance_obligation_settlement_consistent AFTER INSERT OR UPDATE ON public.save_finance_obligations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.validate_settled_finance_obligation();


--
-- Name: save_finance_transactions save_finance_transaction_header_balanced; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER save_finance_transaction_header_balanced AFTER INSERT ON public.save_finance_transactions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.validate_save_finance_transaction();


--
-- Name: command_receipts command_receipts_account_id_save_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.command_receipts
    ADD CONSTRAINT command_receipts_account_id_save_id_fkey FOREIGN KEY (account_id, save_id) REFERENCES public.saves(account_id, id) ON DELETE CASCADE;


--
-- Name: event_outbox event_outbox_account_id_save_id_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.event_outbox
    ADD CONSTRAINT event_outbox_account_id_save_id_event_id_fkey FOREIGN KEY (account_id, save_id, event_id) REFERENCES public.events(account_id, save_id, event_id) ON DELETE CASCADE;


--
-- Name: events events_account_id_save_id_command_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_account_id_save_id_command_id_fkey FOREIGN KEY (account_id, save_id, command_id) REFERENCES public.command_receipts(account_id, save_id, command_id) ON DELETE CASCADE;


--
-- Name: events events_account_id_save_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.events
    ADD CONSTRAINT events_account_id_save_id_fkey FOREIGN KEY (account_id, save_id) REFERENCES public.saves(account_id, id) ON DELETE CASCADE;


--
-- Name: save_finance_entries save_finance_entries_account_id_save_id_club_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_entries
    ADD CONSTRAINT save_finance_entries_account_id_save_id_club_id_fkey FOREIGN KEY (account_id, save_id, club_id) REFERENCES public.save_finance_openings(account_id, save_id, club_id) ON DELETE CASCADE;


--
-- Name: save_finance_entries save_finance_entries_account_id_save_id_transaction_id_sou_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_entries
    ADD CONSTRAINT save_finance_entries_account_id_save_id_transaction_id_sou_fkey FOREIGN KEY (account_id, save_id, transaction_id, source_sha256) REFERENCES public.save_finance_transactions(account_id, save_id, transaction_id, source_sha256) ON DELETE CASCADE;


--
-- Name: save_finance_entries save_finance_entries_source_sha256_club_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_entries
    ADD CONSTRAINT save_finance_entries_source_sha256_club_id_fkey FOREIGN KEY (source_sha256, club_id) REFERENCES public.catalog_clubs(source_sha256, id) ON DELETE RESTRICT;


--
-- Name: save_finance_entries save_finance_entries_source_sha256_counterparty_club_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_entries
    ADD CONSTRAINT save_finance_entries_source_sha256_counterparty_club_id_fkey FOREIGN KEY (source_sha256, counterparty_club_id) REFERENCES public.catalog_clubs(source_sha256, id) ON DELETE RESTRICT;


--
-- Name: save_finance_obligation_alerts save_finance_obligation_alerts_account_id_save_id_club_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_obligation_alerts
    ADD CONSTRAINT save_finance_obligation_alerts_account_id_save_id_club_id_fkey FOREIGN KEY (account_id, save_id, club_id) REFERENCES public.save_finance_openings(account_id, save_id, club_id) ON DELETE CASCADE;


--
-- Name: save_finance_obligation_alerts save_finance_obligation_alerts_account_id_save_id_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_obligation_alerts
    ADD CONSTRAINT save_finance_obligation_alerts_account_id_save_id_event_id_fkey FOREIGN KEY (account_id, save_id, event_id) REFERENCES public.events(account_id, save_id, event_id) ON DELETE RESTRICT;


--
-- Name: save_finance_obligation_alerts save_finance_obligation_alerts_account_id_save_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_obligation_alerts
    ADD CONSTRAINT save_finance_obligation_alerts_account_id_save_id_fkey FOREIGN KEY (account_id, save_id) REFERENCES public.saves(account_id, id) ON DELETE CASCADE;


--
-- Name: save_finance_obligations save_finance_obligations_account_id_save_id_club_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_obligations
    ADD CONSTRAINT save_finance_obligations_account_id_save_id_club_id_fkey FOREIGN KEY (account_id, save_id, club_id) REFERENCES public.save_finance_openings(account_id, save_id, club_id) ON DELETE CASCADE;


--
-- Name: save_finance_obligations save_finance_obligations_account_id_save_id_counterparty_i_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_obligations
    ADD CONSTRAINT save_finance_obligations_account_id_save_id_counterparty_i_fkey FOREIGN KEY (account_id, save_id, counterparty_id) REFERENCES public.save_finance_openings(account_id, save_id, club_id) ON DELETE RESTRICT;


--
-- Name: save_finance_obligations save_finance_obligations_account_id_save_id_created_event__fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_obligations
    ADD CONSTRAINT save_finance_obligations_account_id_save_id_created_event__fkey FOREIGN KEY (account_id, save_id, created_event_id) REFERENCES public.events(account_id, save_id, event_id) ON DELETE CASCADE;


--
-- Name: save_finance_obligations save_finance_obligations_account_id_save_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_obligations
    ADD CONSTRAINT save_finance_obligations_account_id_save_id_fkey FOREIGN KEY (account_id, save_id) REFERENCES public.saves(account_id, id) ON DELETE CASCADE;


--
-- Name: save_finance_obligations save_finance_obligations_account_id_save_id_settlement_eve_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_obligations
    ADD CONSTRAINT save_finance_obligations_account_id_save_id_settlement_eve_fkey FOREIGN KEY (account_id, save_id, settlement_event_id) REFERENCES public.events(account_id, save_id, event_id) ON DELETE RESTRICT;


--
-- Name: save_finance_obligations save_finance_obligations_account_id_save_id_settlement_tra_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_obligations
    ADD CONSTRAINT save_finance_obligations_account_id_save_id_settlement_tra_fkey FOREIGN KEY (account_id, save_id, settlement_transaction_id, source_sha256) REFERENCES public.save_finance_transactions(account_id, save_id, transaction_id, source_sha256) ON DELETE RESTRICT;


--
-- Name: save_finance_obligations save_finance_obligations_source_sha256_club_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_obligations
    ADD CONSTRAINT save_finance_obligations_source_sha256_club_id_fkey FOREIGN KEY (source_sha256, club_id) REFERENCES public.catalog_clubs(source_sha256, id) ON DELETE RESTRICT;


--
-- Name: save_finance_obligations save_finance_obligations_source_sha256_counterparty_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_obligations
    ADD CONSTRAINT save_finance_obligations_source_sha256_counterparty_id_fkey FOREIGN KEY (source_sha256, counterparty_id) REFERENCES public.catalog_clubs(source_sha256, id) ON DELETE RESTRICT;


--
-- Name: save_finance_obligations save_finance_obligations_source_sha256_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_obligations
    ADD CONSTRAINT save_finance_obligations_source_sha256_fkey FOREIGN KEY (source_sha256) REFERENCES public.catalog_import_versions(source_sha256) ON DELETE RESTRICT;


--
-- Name: save_finance_openings save_finance_openings_account_id_save_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_openings
    ADD CONSTRAINT save_finance_openings_account_id_save_id_fkey FOREIGN KEY (account_id, save_id) REFERENCES public.saves(account_id, id) ON DELETE CASCADE;


--
-- Name: save_finance_openings save_finance_openings_source_sha256_club_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_openings
    ADD CONSTRAINT save_finance_openings_source_sha256_club_id_fkey FOREIGN KEY (source_sha256, club_id) REFERENCES public.catalog_clubs(source_sha256, id) ON DELETE RESTRICT;


--
-- Name: save_finance_transactions save_finance_transactions_account_id_save_id_command_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_transactions
    ADD CONSTRAINT save_finance_transactions_account_id_save_id_command_id_fkey FOREIGN KEY (account_id, save_id, command_id) REFERENCES public.command_receipts(account_id, save_id, command_id) ON DELETE CASCADE;


--
-- Name: save_finance_transactions save_finance_transactions_account_id_save_id_event_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_transactions
    ADD CONSTRAINT save_finance_transactions_account_id_save_id_event_id_fkey FOREIGN KEY (account_id, save_id, event_id) REFERENCES public.events(account_id, save_id, event_id) ON DELETE CASCADE;


--
-- Name: save_finance_transactions save_finance_transactions_account_id_save_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_transactions
    ADD CONSTRAINT save_finance_transactions_account_id_save_id_fkey FOREIGN KEY (account_id, save_id) REFERENCES public.saves(account_id, id) ON DELETE CASCADE;


--
-- Name: save_finance_transactions save_finance_transactions_account_id_save_id_original_tran_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_transactions
    ADD CONSTRAINT save_finance_transactions_account_id_save_id_original_tran_fkey FOREIGN KEY (account_id, save_id, original_transaction_id, source_sha256) REFERENCES public.save_finance_transactions(account_id, save_id, transaction_id, source_sha256) ON DELETE CASCADE;


--
-- Name: save_finance_transactions save_finance_transactions_source_sha256_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_finance_transactions
    ADD CONSTRAINT save_finance_transactions_source_sha256_fkey FOREIGN KEY (source_sha256) REFERENCES public.catalog_import_versions(source_sha256) ON DELETE RESTRICT;


--
-- Name: save_worlds save_worlds_account_id_save_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_worlds
    ADD CONSTRAINT save_worlds_account_id_save_id_fkey FOREIGN KEY (account_id, save_id) REFERENCES public.saves(account_id, id) ON DELETE CASCADE;


--
-- Name: save_worlds save_worlds_base_version_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_worlds
    ADD CONSTRAINT save_worlds_base_version_fk FOREIGN KEY (source_sha256, world_base_version) REFERENCES public.catalog_world_base_versions(source_sha256, projection_version) DEFERRABLE INITIALLY DEFERRED;


--
-- Name: save_worlds save_worlds_source_sha256_selected_club_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.save_worlds
    ADD CONSTRAINT save_worlds_source_sha256_selected_club_id_fkey FOREIGN KEY (source_sha256, selected_club_id) REFERENCES public.catalog_clubs(source_sha256, id) ON DELETE RESTRICT;


--
-- Name: saves saves_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.saves
    ADD CONSTRAINT saves_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE CASCADE;


--
-- Name: saves saves_catalog_club_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.saves
    ADD CONSTRAINT saves_catalog_club_fk FOREIGN KEY (catalog_version_sha256, club_id) REFERENCES public.catalog_clubs(source_sha256, id) ON DELETE RESTRICT;


--
-- PostgreSQL database dump complete
--

\unrestrict vUki4X3EuL2TdlnAM4SzRYH8doU39MIwGMqlEvsvzGLKe53BSWZQhIR8gTreDcH


-- DEFINIÇÕES DAS FUNÇÕES DE TRIGGER
-- Trigger function protect_save_finance_obligation
CREATE OR REPLACE FUNCTION public.protect_save_finance_obligation()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF NOT EXISTS (SELECT 1 FROM saves WHERE account_id=OLD.account_id AND id=OLD.save_id) THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'finance obligations are retained for audit' USING ERRCODE = '55000';
  END IF;
  IF ROW(NEW.obligation_id, NEW.account_id, NEW.save_id, NEW.source_sha256, NEW.club_id,
         NEW.direction, NEW.counterparty_type, NEW.counterparty_id, NEW.counterparty_name,
         NEW.beneficiary_id, NEW.beneficiary_name, NEW.beneficiary_sort_key, NEW.category,
         NEW.source_type, NEW.source_id, NEW.installment_number, NEW.amount_cents, NEW.currency,
         NEW.due_date, NEW.origin_fingerprint, NEW.created_game_date, NEW.created_by_type,
         NEW.created_by_id, NEW.created_event_id, NEW.recorded_at)
     IS DISTINCT FROM
     ROW(OLD.obligation_id, OLD.account_id, OLD.save_id, OLD.source_sha256, OLD.club_id,
         OLD.direction, OLD.counterparty_type, OLD.counterparty_id, OLD.counterparty_name,
         OLD.beneficiary_id, OLD.beneficiary_name, OLD.beneficiary_sort_key, OLD.category,
         OLD.source_type, OLD.source_id, OLD.installment_number, OLD.amount_cents, OLD.currency,
         OLD.due_date, OLD.origin_fingerprint, OLD.created_game_date, OLD.created_by_type,
         OLD.created_by_id, OLD.created_event_id, OLD.recorded_at) THEN
    RAISE EXCEPTION 'finance obligation terms and origin are immutable' USING ERRCODE = '55000';
  END IF;
  IF OLD.state = 'settled' OR (OLD.state = 'overdue' AND NEW.state <> 'settled')
     OR (OLD.state = 'scheduled' AND NEW.state NOT IN ('overdue','settled')) THEN
    RAISE EXCEPTION 'finance obligation state transition is invalid' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$function$


-- Trigger function protect_settled_obligation_reversal
CREATE OR REPLACE FUNCTION public.protect_settled_obligation_reversal()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.transaction_type='movement_reversal' AND EXISTS (
    SELECT 1 FROM save_finance_obligations
     WHERE account_id=NEW.account_id AND save_id=NEW.save_id
       AND settlement_transaction_id=NEW.original_transaction_id
  ) THEN
    RAISE EXCEPTION 'settled obligation transactions cannot be reversed without reversing the obligation' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$function$


-- Trigger function validate_finance_obligation_alert
CREATE OR REPLACE FUNCTION public.validate_finance_obligation_alert()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  alert_event_type text;
  alert_payload jsonb;
BEGIN
  SELECT e.event_type, e.payload INTO alert_event_type, alert_payload FROM events e
   WHERE e.account_id=NEW.account_id AND e.save_id=NEW.save_id AND e.event_id=NEW.event_id;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM event_outbox o WHERE o.account_id=NEW.account_id
                                AND o.save_id=NEW.save_id AND o.event_id=NEW.event_id) THEN
    RAISE EXCEPTION 'finance obligation alert event is missing or not queued' USING ERRCODE = '23514';
  END IF;
  IF NEW.state='open' THEN
    IF alert_event_type NOT IN ('finance.obligation-insufficient-funds','finance.obligation-shortfall-updated')
       OR alert_payload->>'clubId' <> NEW.club_id
       OR alert_payload->>'gameDate' <> NEW.game_date::text
       OR alert_payload->>'dueCents' <> NEW.due_cents::text
       OR alert_payload->>'cashCents' <> NEW.cash_cents::text
       OR alert_payload->>'shortfallCents' <> NEW.shortfall_cents::text THEN
      RAISE EXCEPTION 'open finance obligation alert does not match its event' USING ERRCODE = '23514';
    END IF;
  ELSIF alert_event_type <> 'finance.obligation-alert-cleared'
     OR alert_payload->>'clubId' <> NEW.club_id THEN
    RAISE EXCEPTION 'cleared finance obligation alert does not match its event' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$function$


-- Trigger function validate_save_finance_transaction
CREATE OR REPLACE FUNCTION public.validate_save_finance_transaction()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  tx save_finance_transactions%ROWTYPE;
  entry_count integer;
  total_cents numeric;
  cash_count integer;
  positive_cash_count integer;
  negative_cash_count integer;
  expense_count integer;
  revenue_count integer;
  counterpart_count integer;
  mismatch_count integer;
BEGIN
  SELECT * INTO tx FROM save_finance_transactions
   WHERE account_id = NEW.account_id AND save_id = NEW.save_id
     AND transaction_id = NEW.transaction_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'finance transaction header is missing' USING ERRCODE = '23514';
  END IF;

  SELECT count(*), COALESCE(sum(amount_cents), 0)
    INTO entry_count, total_cents
    FROM save_finance_entries
   WHERE account_id = tx.account_id AND save_id = tx.save_id
     AND transaction_id = tx.transaction_id;
  IF entry_count < 2 OR total_cents <> 0 THEN
    RAISE EXCEPTION 'finance transaction postings must balance to zero' USING ERRCODE = '23514';
  END IF;

  IF tx.transaction_type = 'club_transfer' THEN
    SELECT count(*) FILTER (WHERE account_code = 'cash'),
           count(*) FILTER (WHERE account_code = 'cash' AND amount_cents = tx.amount_cents),
           count(*) FILTER (WHERE account_code = 'cash' AND amount_cents = -tx.amount_cents),
           count(*) FILTER (WHERE account_code = 'cash' AND counterparty_club_id IS NOT NULL)
      INTO cash_count, positive_cash_count, negative_cash_count, counterpart_count
      FROM save_finance_entries
     WHERE account_id = tx.account_id AND save_id = tx.save_id
       AND transaction_id = tx.transaction_id;
    IF entry_count <> 2 OR cash_count <> 2 OR positive_cash_count <> 1 OR negative_cash_count <> 1
       OR counterpart_count <> 2
       OR (SELECT count(DISTINCT club_id) FROM save_finance_entries
            WHERE account_id = tx.account_id AND save_id = tx.save_id
              AND transaction_id = tx.transaction_id) <> 2
       OR EXISTS (
         SELECT 1 FROM save_finance_entries debit
          WHERE debit.account_id = tx.account_id AND debit.save_id = tx.save_id
            AND debit.transaction_id = tx.transaction_id
            AND NOT EXISTS (
              SELECT 1 FROM save_finance_entries credit
               WHERE credit.account_id = debit.account_id AND credit.save_id = debit.save_id
                 AND credit.transaction_id = debit.transaction_id
                 AND credit.club_id = debit.counterparty_club_id
                 AND credit.counterparty_club_id = debit.club_id
                 AND credit.amount_cents = -debit.amount_cents
            )
       ) THEN
      RAISE EXCEPTION 'club transfer postings do not match both clubs and the transfer amount' USING ERRCODE = '23514';
    END IF;
  ELSIF tx.transaction_type = 'infrastructure_financing' THEN
    SELECT count(*) FILTER (WHERE account_code = 'cash' AND amount_cents = tx.amount_cents),
           count(*) FILTER (WHERE account_code = 'infrastructure_debt' AND amount_cents = -tx.amount_cents)
      INTO positive_cash_count, negative_cash_count
      FROM save_finance_entries
     WHERE account_id = tx.account_id AND save_id = tx.save_id
       AND transaction_id = tx.transaction_id;
    IF entry_count <> 2 OR positive_cash_count <> 1 OR negative_cash_count <> 1
       OR (SELECT count(DISTINCT club_id) FROM save_finance_entries
            WHERE account_id = tx.account_id AND save_id = tx.save_id
              AND transaction_id = tx.transaction_id) <> 1
       OR EXISTS (SELECT 1 FROM save_finance_entries WHERE account_id = tx.account_id
                   AND save_id = tx.save_id AND transaction_id = tx.transaction_id
                   AND (counterparty_club_id IS NOT NULL OR account_code NOT IN ('cash','infrastructure_debt'))) THEN
      RAISE EXCEPTION 'infrastructure financing must pair cash with debt for one club' USING ERRCODE = '23514';
    END IF;
  ELSIF tx.transaction_type = 'obligation_payment' THEN
    SELECT count(*) FILTER (WHERE account_code = 'cash'),
           count(*) FILTER (WHERE account_code = 'cash' AND amount_cents = -tx.amount_cents),
           count(*) FILTER (WHERE account_code = 'operational_expense' AND amount_cents = tx.amount_cents),
           count(*) FILTER (WHERE counterparty_club_id IS NOT NULL)
      INTO cash_count, negative_cash_count, expense_count, counterpart_count
      FROM save_finance_entries
     WHERE account_id = tx.account_id AND save_id = tx.save_id
       AND transaction_id = tx.transaction_id;
    IF counterpart_count = 2 THEN
      SELECT count(*) INTO mismatch_count
        FROM save_finance_entries debit
       WHERE debit.account_id = tx.account_id AND debit.save_id = tx.save_id
         AND debit.transaction_id = tx.transaction_id
         AND debit.amount_cents < 0
         AND (debit.account_code <> 'cash' OR debit.amount_cents <> -tx.amount_cents
           OR NOT EXISTS (SELECT 1 FROM save_finance_entries credit
                           WHERE credit.account_id = debit.account_id AND credit.save_id = debit.save_id
                             AND credit.transaction_id = debit.transaction_id
                             AND credit.club_id = debit.counterparty_club_id
                             AND credit.counterparty_club_id = debit.club_id
                             AND credit.account_code = 'cash' AND credit.amount_cents = tx.amount_cents));
      IF entry_count <> 2 OR cash_count <> 2 OR negative_cash_count <> 1 OR mismatch_count <> 0
         OR (SELECT count(DISTINCT club_id) FROM save_finance_entries
              WHERE account_id = tx.account_id AND save_id = tx.save_id
                AND transaction_id = tx.transaction_id) <> 2 THEN
        RAISE EXCEPTION 'club obligation payment postings must transfer cash between both clubs' USING ERRCODE = '23514';
      END IF;
    ELSIF entry_count <> 2 OR cash_count <> 1 OR negative_cash_count <> 1 OR expense_count <> 1
       OR (SELECT count(DISTINCT club_id) FROM save_finance_entries
            WHERE account_id = tx.account_id AND save_id = tx.save_id
              AND transaction_id = tx.transaction_id) <> 1
       OR EXISTS (SELECT 1 FROM save_finance_entries WHERE account_id = tx.account_id
                   AND save_id = tx.save_id AND transaction_id = tx.transaction_id
                   AND counterparty_club_id IS NOT NULL) THEN
      RAISE EXCEPTION 'external obligation payment must pair cash with an operating expense' USING ERRCODE = '23514';
    END IF;
  ELSIF tx.transaction_type = 'obligation_receipt' THEN
    SELECT count(*) FILTER (WHERE account_code = 'cash'),
           count(*) FILTER (WHERE account_code = 'cash' AND amount_cents = tx.amount_cents),
           count(*) FILTER (WHERE account_code = 'operational_revenue' AND amount_cents = -tx.amount_cents),
           count(*) FILTER (WHERE counterparty_club_id IS NOT NULL)
      INTO cash_count, positive_cash_count, revenue_count, counterpart_count
      FROM save_finance_entries
     WHERE account_id = tx.account_id AND save_id = tx.save_id
       AND transaction_id = tx.transaction_id;
    IF counterpart_count = 2 THEN
      SELECT count(*) INTO mismatch_count
        FROM save_finance_entries credit
       WHERE credit.account_id = tx.account_id AND credit.save_id = tx.save_id
         AND credit.transaction_id = tx.transaction_id
         AND credit.amount_cents > 0
         AND (credit.account_code <> 'cash' OR credit.amount_cents <> tx.amount_cents
           OR NOT EXISTS (SELECT 1 FROM save_finance_entries debit
                           WHERE debit.account_id = credit.account_id AND debit.save_id = credit.save_id
                             AND debit.transaction_id = credit.transaction_id
                             AND debit.club_id = credit.counterparty_club_id
                             AND debit.counterparty_club_id = credit.club_id
                             AND debit.account_code = 'cash' AND debit.amount_cents = -tx.amount_cents));
      IF entry_count <> 2 OR cash_count <> 2 OR positive_cash_count <> 1 OR mismatch_count <> 0
         OR (SELECT count(DISTINCT club_id) FROM save_finance_entries
              WHERE account_id = tx.account_id AND save_id = tx.save_id
                AND transaction_id = tx.transaction_id) <> 2 THEN
        RAISE EXCEPTION 'club obligation receipt postings must transfer cash between both clubs' USING ERRCODE = '23514';
      END IF;
    ELSIF entry_count <> 2 OR cash_count <> 1 OR positive_cash_count <> 1 OR revenue_count <> 1
       OR (SELECT count(DISTINCT club_id) FROM save_finance_entries
            WHERE account_id = tx.account_id AND save_id = tx.save_id
              AND transaction_id = tx.transaction_id) <> 1
       OR EXISTS (SELECT 1 FROM save_finance_entries WHERE account_id = tx.account_id
                   AND save_id = tx.save_id AND transaction_id = tx.transaction_id
                   AND counterparty_club_id IS NOT NULL) THEN
      RAISE EXCEPTION 'external obligation receipt must pair cash with earned operating revenue' USING ERRCODE = '23514';
    END IF;
  ELSE
    SELECT count(*) INTO mismatch_count
      FROM (
        (SELECT entry_number, club_id, account_code, -amount_cents AS amount_cents, counterparty_club_id
           FROM save_finance_entries
          WHERE account_id = tx.account_id AND save_id = tx.save_id
            AND transaction_id = tx.original_transaction_id
         EXCEPT
         SELECT entry_number, club_id, account_code, amount_cents, counterparty_club_id
           FROM save_finance_entries
          WHERE account_id = tx.account_id AND save_id = tx.save_id
            AND transaction_id = tx.transaction_id)
        UNION ALL
        (SELECT entry_number, club_id, account_code, amount_cents, counterparty_club_id
           FROM save_finance_entries
          WHERE account_id = tx.account_id AND save_id = tx.save_id
            AND transaction_id = tx.transaction_id
         EXCEPT
         SELECT entry_number, club_id, account_code, -amount_cents AS amount_cents, counterparty_club_id
           FROM save_finance_entries
          WHERE account_id = tx.account_id AND save_id = tx.save_id
            AND transaction_id = tx.original_transaction_id)
      ) AS differences;
    IF tx.original_transaction_id IS NULL OR tx.amount_cents IS DISTINCT FROM
       (SELECT amount_cents FROM save_finance_transactions
         WHERE account_id = tx.account_id AND save_id = tx.save_id
           AND transaction_id = tx.original_transaction_id)
       OR mismatch_count <> 0 THEN
      RAISE EXCEPTION 'reversal postings must exactly negate the original transaction' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NULL;
END;
$function$


-- Trigger function validate_settled_finance_obligation
CREATE OR REPLACE FUNCTION public.validate_settled_finance_obligation()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  obligation save_finance_obligations%ROWTYPE;
  tx save_finance_transactions%ROWTYPE;
  recorded_event_type text;
  event_payload jsonb;
  expected_type text;
  expected_payer text;
  expected_recipient text;
  posting_count integer;
BEGIN
  SELECT * INTO obligation FROM save_finance_obligations
   WHERE obligation_id = NEW.obligation_id;
  IF NOT FOUND OR obligation.account_id IS DISTINCT FROM NEW.account_id
     OR obligation.save_id IS DISTINCT FROM NEW.save_id THEN
    RAISE EXCEPTION 'finance obligation identity mismatch' USING ERRCODE = '23514';
  END IF;
  SELECT e.event_type, e.payload INTO recorded_event_type, event_payload
    FROM events e
   WHERE e.account_id = obligation.account_id AND e.save_id = obligation.save_id
     AND e.event_id = obligation.created_event_id;
  IF NOT FOUND OR recorded_event_type <> 'finance.obligation-recorded'
     OR event_payload->>'obligationId' <> obligation.obligation_id::text
     OR event_payload->>'sourceType' <> obligation.source_type
     OR event_payload->>'sourceId' <> obligation.source_id
     OR event_payload->>'installmentNumber' <> obligation.installment_number::text
     OR event_payload->>'amountCents' <> obligation.amount_cents::text
     OR NOT EXISTS (SELECT 1 FROM event_outbox o WHERE o.account_id=obligation.account_id
                      AND o.save_id=obligation.save_id AND o.event_id=obligation.created_event_id) THEN
    RAISE EXCEPTION 'finance obligation does not match its recorded event and outbox' USING ERRCODE = '23514';
  END IF;
  IF obligation.state <> 'settled' THEN RETURN NULL; END IF;
  SELECT * INTO tx FROM save_finance_transactions
   WHERE account_id = obligation.account_id AND save_id = obligation.save_id
     AND transaction_id = obligation.settlement_transaction_id;
  expected_type := CASE WHEN obligation.direction = 'payable' THEN 'obligation_payment' ELSE 'obligation_receipt' END;
  IF NOT FOUND OR tx.transaction_type <> expected_type OR tx.amount_cents <> obligation.amount_cents
     OR tx.game_date <> obligation.settled_game_date OR tx.source_type <> 'finance.obligation-settlement'
     OR tx.source_id <> obligation.obligation_id::text OR tx.event_id <> obligation.settlement_event_id THEN
    RAISE EXCEPTION 'settled finance obligation does not match its ledger transaction' USING ERRCODE = '23514';
  END IF;
  expected_payer := CASE WHEN obligation.direction='payable' THEN obligation.club_id ELSE obligation.counterparty_id END;
  expected_recipient := CASE WHEN obligation.direction='payable' THEN obligation.counterparty_id ELSE obligation.club_id END;
  IF obligation.counterparty_type='club' THEN
    SELECT count(*) INTO posting_count FROM save_finance_entries e
     WHERE e.account_id=obligation.account_id AND e.save_id=obligation.save_id
       AND e.transaction_id=obligation.settlement_transaction_id AND e.account_code='cash'
       AND ((e.club_id=expected_payer AND e.amount_cents=-obligation.amount_cents
              AND e.counterparty_club_id=expected_recipient)
         OR (e.club_id=expected_recipient AND e.amount_cents=obligation.amount_cents
              AND e.counterparty_club_id=expected_payer));
    IF posting_count <> 2 THEN
      RAISE EXCEPTION 'club obligation settlement does not match its payer and recipient' USING ERRCODE = '23514';
    END IF;
  ELSIF obligation.direction='payable' THEN
    SELECT count(*) INTO posting_count FROM save_finance_entries e
     WHERE e.account_id=obligation.account_id AND e.save_id=obligation.save_id
       AND e.transaction_id=obligation.settlement_transaction_id AND e.club_id=obligation.club_id
       AND e.counterparty_club_id IS NULL
       AND ((e.account_code='cash' AND e.amount_cents=-obligation.amount_cents)
         OR (e.account_code='operational_expense' AND e.amount_cents=obligation.amount_cents));
    IF posting_count <> 2 THEN
      RAISE EXCEPTION 'external obligation payment does not match its cash and expense legs' USING ERRCODE = '23514';
    END IF;
  ELSE
    SELECT count(*) INTO posting_count FROM save_finance_entries e
     WHERE e.account_id=obligation.account_id AND e.save_id=obligation.save_id
       AND e.transaction_id=obligation.settlement_transaction_id AND e.club_id=obligation.club_id
       AND e.counterparty_club_id IS NULL
       AND ((e.account_code='cash' AND e.amount_cents=obligation.amount_cents)
         OR (e.account_code='operational_revenue' AND e.amount_cents=-obligation.amount_cents));
    IF posting_count <> 2 THEN
      RAISE EXCEPTION 'external obligation receipt does not match its cash and revenue legs' USING ERRCODE = '23514';
    END IF;
  END IF;
  SELECT e.event_type, e.payload INTO recorded_event_type, event_payload FROM events e
   WHERE account_id = obligation.account_id AND save_id = obligation.save_id
     AND event_id = obligation.settlement_event_id;
  IF NOT FOUND OR recorded_event_type <> 'finance.obligation-settled'
     OR event_payload->>'obligationId' <> obligation.obligation_id::text
     OR event_payload->>'transactionId' <> obligation.settlement_transaction_id::text
     OR event_payload->>'amountCents' <> obligation.amount_cents::text
     OR event_payload->>'direction' <> obligation.direction
     OR event_payload->>'settledGameDate' <> obligation.settled_game_date::text
     OR event_payload->>'payerClubId' IS DISTINCT FROM expected_payer
     OR event_payload->>'recipientClubId' IS DISTINCT FROM expected_recipient
     OR NOT EXISTS (SELECT 1 FROM event_outbox o WHERE o.account_id=obligation.account_id
                      AND o.save_id=obligation.save_id AND o.event_id=obligation.settlement_event_id) THEN
    RAISE EXCEPTION 'settled finance obligation does not match its event' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$function$
