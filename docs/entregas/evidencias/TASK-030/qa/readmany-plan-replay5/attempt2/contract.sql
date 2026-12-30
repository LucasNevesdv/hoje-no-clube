
       SELECT base.occurrence_id,base.person_id::text,base.original_club_id,
         CASE WHEN COALESCE(o.club_override_present,false) THEN o.club_id ELSE base.original_club_id END AS club_id,
         p.contract_data,
         p.financial_data->>'salario_mensal' AS initial_monthly_salary,
         CASE WHEN o.state_overrides ? 'contractData' THEN jsonb_build_object('contractData',o.state_overrides->'contractData') ELSE '{}'::jsonb END AS state_overrides,
         co.state AS contract_state,co.club_id AS contract_club_id,co.years_remaining AS contract_years,co.monthly_salary_cents::text AS contract_salary
       FROM catalog_world_player_base base
       
       JOIN catalog_players p ON p.source_sha256=base.source_sha256 AND p.id=base.occurrence_id
       LEFT JOIN save_world_player_overrides o ON o.account_id=$1 AND o.save_id=$2 AND o.occurrence_id=base.occurrence_id
       LEFT JOIN save_world_player_contract_overrides co ON co.account_id=$1 AND co.save_id=$2 AND co.occurrence_id=base.occurrence_id
       WHERE base.source_sha256=$3 AND base.projection_version=$4
         AND CASE WHEN COALESCE(o.club_override_present,false) THEN o.club_id=ANY($5::text[]) ELSE base.original_club_id=ANY($5::text[]) END
         AND base.occurrence_id=ANY($6::text[])
       ORDER BY base.occurrence_id
