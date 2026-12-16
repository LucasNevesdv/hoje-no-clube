import type pg from 'pg';
import { assignChosenClubContracts, drawOtherClubContractYears } from '../../src/modules/world-initialization/domain/initial-contracts.js';
import { catalogMoneyCents } from '../../src/modules/finance/domain/recurring-contracts.js';

/** Faithful snapshot initial stored shape; only call for a newly created disposable QA save. */
export async function makeSnapshot(db: pg.Pool, context: { accountId:string;saveId:string }, source:string):Promise<void> {
 const {accountId,saveId}=context;
 const s=(await db.query("SELECT world_base_version,club_id,encode(random_seed,'hex') AS seed FROM saves WHERE account_id=$1 AND id=$2",[accountId,saveId])).rows[0];
 await db.query(`INSERT INTO save_world_clubs(account_id,save_id,club_id,source_sha256,balance_cents)
  SELECT $1,$2,club_id,source_sha256,balance_cents FROM catalog_world_club_base WHERE source_sha256=$3 AND projection_version=$4`,[accountId,saveId,source,s.world_base_version]);
 await db.query(`INSERT INTO save_world_players(account_id,save_id,occurrence_id,source_sha256,person_id,club_id,age_years,age_basis,base_state,evolution_state)
  SELECT $1,$2,p.id,p.source_sha256,i.person_id,p.club_id,NULL,'unknown',jsonb_build_object(
   'birthDate',p.birth_date,'baseAge2026',p.base_age_2026,'overall',p.overall,'primaryPosition',p.primary_position,'secondaryPositions',p.secondary_positions,
   'attributes',p.attributes,'summaryAttributes',p.summary_attributes,'overallByPosition',p.overall_by_position,'potential',p.potential,'profile',p.profile,
   'initialState',p.initial_state,'financialData',p.financial_data,'contractData',p.contract_data),'{}'
   FROM catalog_players p JOIN identity_occurrence_assignments i ON i.source_sha256=p.source_sha256 AND i.occurrence_id=p.id WHERE p.source_sha256=$3`,[accountId,saveId,source]);
 const roster=(await db.query(`SELECT id,club_id,financial_data->>'salario_mensal' AS salary FROM catalog_players
  WHERE source_sha256=$1 AND club_id IS NOT NULL AND NOT is_free ORDER BY id`,[source])).rows;
 const chosen=new Map(assignChosenClubContracts(s.seed,s.club_id,roster.filter(row=>row.club_id===s.club_id).map(row=>row.id as string)).map(a=>[a.occurrenceId,a]));
 for(const player of roster){
  const assignment=chosen.get(player.id);
  await db.query(`INSERT INTO save_world_player_contracts(account_id,save_id,occurrence_id,club_id,years_remaining,monthly_salary_cents,assignment_kind)
   VALUES($1,$2,$3,$4,$5,$6,$7)`,[accountId,saveId,player.id,player.club_id,
   assignment?.yearsRemaining??drawOtherClubContractYears(s.seed,player.club_id,player.id),catalogMoneyCents(player.salary),assignment?.assignmentKind??'other-club-draw']);
 }
 await db.query('UPDATE saves SET world_model=1 WHERE account_id=$1 AND id=$2',[accountId,saveId]);
 await db.query("UPDATE save_worlds SET storage_model='snapshot_v1',world_base_version=NULL WHERE account_id=$1 AND save_id=$2",[accountId,saveId]);
}
