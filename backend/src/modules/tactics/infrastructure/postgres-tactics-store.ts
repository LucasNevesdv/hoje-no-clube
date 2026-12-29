import type {PostgresQueryExecutor} from "../../save-context/infrastructure/postgres/postgres-transaction.js";
import type {SaveContext} from "../../save-context/domain/model.js";
import type {TacticsStore,ConfirmedLineup,SavedTacticsChoice} from "../application/ports.js";
import {TacticsError} from "../domain/lineup.js";
import type {MatchContext} from "../domain/player-assessment.js";
import {resolveCareerOrigin,type CareerOrigin} from "../domain/contract-dates.js";

export class PostgresTacticsStore implements TacticsStore {
  constructor(private readonly db:PostgresQueryExecutor) {}
  async isWorldAdvanceProcessing(c:SaveContext):Promise<boolean> {
    const result=await this.db.query<{active:boolean}>(`SELECT EXISTS(SELECT 1 FROM save_world_advance_jobs
      WHERE account_id=$1 AND save_id=$2 AND processing_date IS NOT NULL AND status IN ('accepted','running','recoverable','diagnostic')) AS active`,
      [c.accountId,c.saveId]);
    return result.rows[0]?.active??false;
  }
  async read(c:SaveContext,clubId:string):Promise<ConfirmedLineup|null> {
    const r=await this.db.query<{confirmed:ConfirmedLineup}>("SELECT confirmed FROM save_tactics WHERE account_id=$1 AND save_id=$2 AND club_id=$3",[c.accountId,c.saveId,clubId]);
    return r.rows[0]?.confirmed??null;
  }
  async readMany(context: SaveContext, clubIds: readonly string[]): Promise<ReadonlyMap<string, ConfirmedLineup>> {
    const result = await this.db.query<{ club_id: string; confirmed: ConfirmedLineup }>(
      "SELECT club_id,confirmed FROM save_tactics WHERE account_id=$1 AND save_id=$2 AND club_id=ANY($3::text[])",
      [context.accountId, context.saveId, clubIds]
    );
    return new Map(result.rows.filter(row => row.confirmed != null).map(row => [row.club_id, row.confirmed]));
  }
  async write(c:SaveContext,clubId:string,value:ConfirmedLineup) {
    await this.db.query(`INSERT INTO save_tactics(account_id,save_id,club_id,confirmed) VALUES($1,$2,$3,$4)
      ON CONFLICT(account_id,save_id,club_id) DO UPDATE SET confirmed=EXCLUDED.confirmed`,[c.accountId,c.saveId,clubId,JSON.stringify(value)]);
  }
  async readChoices(c:SaveContext,clubId:string):Promise<SavedTacticsChoice[]> {
    const r=await this.db.query<{slot_number:number;choice_name:string;source_sha256:string;club_id:string;revision:string;choice:SavedTacticsChoice}>(
      "SELECT slot_number,choice_name,source_sha256,club_id,revision::text,choice FROM save_tactics_choices WHERE account_id=$1 AND save_id=$2 AND club_id=$3 ORDER BY slot_number",
      [c.accountId,c.saveId,clubId]);
    return r.rows.map(row=>({...row.choice,slotNumber:row.slot_number,name:row.choice_name,sourceSha256:row.source_sha256,clubId:row.club_id,revision:row.revision}));
  }
  async readChoice(c:SaveContext,clubId:string,slotNumber:number):Promise<SavedTacticsChoice|null> {
    const r=await this.db.query<{choice:SavedTacticsChoice;choice_name:string;source_sha256:string;club_id:string;revision:string}>(
      "SELECT choice,choice_name,source_sha256,club_id,revision::text FROM save_tactics_choices WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND slot_number=$4",
      [c.accountId,c.saveId,clubId,slotNumber]);
    const row=r.rows[0];return row?{...row.choice,slotNumber,name:row.choice_name,sourceSha256:row.source_sha256,clubId:row.club_id,revision:row.revision}:null;
  }
  async writeChoice(c:SaveContext,choice:SavedTacticsChoice):Promise<void> {
    await this.db.query(`INSERT INTO save_tactics_choices(account_id,save_id,source_sha256,club_id,slot_number,choice_name,choice,revision)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT(account_id,save_id,club_id,slot_number) DO UPDATE SET source_sha256=EXCLUDED.source_sha256,
        choice_name=EXCLUDED.choice_name,choice=EXCLUDED.choice,revision=EXCLUDED.revision,updated_at=clock_timestamp()`,
      [c.accountId,c.saveId,choice.sourceSha256,choice.clubId,choice.slotNumber,choice.name,
        JSON.stringify({formation:choice.formation,posture:choice.posture,starters:choice.starters}),choice.revision]);
  }
  async deleteChoice(c:SaveContext,clubId:string,slotNumber:number):Promise<void> {
    await this.db.query("DELETE FROM save_tactics_choices WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND slot_number=$4",
      [c.accountId,c.saveId,clubId,slotNumber]);
  }
  async match(c:SaveContext,clubId:string,worldDate:string,id?:string|null):Promise<MatchContext|null> {
    if(id===null)return null;
    const r=await this.db.query<{match_id:string;edition_id:string;competition_id:string;competition_name:string;match_date:string;opponent:string;opponent_name:string|null}>(
      `SELECT m.match_id,m.edition_id,m.competition_id,m.competition_name,m.match_date::text,
       CASE WHEN m.home_club_id=$3 THEN m.away_club_id ELSE m.home_club_id END AS opponent,opponent_club.name AS opponent_name
       FROM save_world_calendar_matches m
       JOIN saves s ON s.account_id=m.account_id AND s.id=m.save_id
       LEFT JOIN catalog_clubs opponent_club ON opponent_club.source_sha256=s.catalog_version_sha256 AND opponent_club.id=CASE WHEN m.home_club_id=$3 THEN m.away_club_id ELSE m.home_club_id END
       WHERE m.account_id=$1 AND m.save_id=$2 AND (m.home_club_id=$3 OR m.away_club_id=$3)
       AND m.state='scheduled' AND m.match_date >= $4::date AND ($5::text IS NULL OR m.match_id=$5)
       ORDER BY m.match_date,m.match_id LIMIT 1`,[c.accountId,c.saveId,clubId,worldDate,id??null]);
    const row=r.rows[0];
    if(!row){if(id!==undefined)throw new TacticsError("match_unavailable","O confronto não está agendado para este clube nesta carreira.");return null;}
    if(!row.competition_id)throw new TacticsError("competition_unavailable","A competição do confronto não está identificada.");
    return {matchId:row.match_id,competitionId:row.competition_id,competitionName:row.competition_name??row.competition_id,editionId:row.edition_id,date:row.match_date,opponentClubId:row.opponent,opponentClubName:row.opponent_name??row.opponent};
  }
  async upcomingMatches(c:SaveContext,clubId:string,worldDate:string):Promise<MatchContext[]> {
    const r=await this.db.query<{match_id:string;edition_id:string;competition_id:string;competition_name:string;match_date:string;opponent:string;opponent_name:string|null}>(
      `SELECT m.match_id,m.edition_id,m.competition_id,m.competition_name,m.match_date::text,
       CASE WHEN m.home_club_id=$3 THEN m.away_club_id ELSE m.home_club_id END AS opponent,opponent_club.name AS opponent_name
       FROM save_world_calendar_matches m
       JOIN saves s ON s.account_id=m.account_id AND s.id=m.save_id
       LEFT JOIN catalog_clubs opponent_club ON opponent_club.source_sha256=s.catalog_version_sha256 AND opponent_club.id=CASE WHEN m.home_club_id=$3 THEN m.away_club_id ELSE m.home_club_id END
       WHERE m.account_id=$1 AND m.save_id=$2 AND (m.home_club_id=$3 OR m.away_club_id=$3)
       AND m.state='scheduled' AND m.match_date >= $4::date ORDER BY m.match_date,m.match_id LIMIT 100`,
      [c.accountId,c.saveId,clubId,worldDate]);
    return r.rows.filter(row=>row.competition_id).map(row=>({matchId:row.match_id,editionId:row.edition_id,competitionId:row.competition_id!,
      competitionName:row.competition_name??row.competition_id!,date:row.match_date,opponentClubId:row.opponent,opponentClubName:row.opponent_name??row.opponent}));
  }
  async originDate(c:SaveContext):Promise<CareerOrigin|null> {
    const events=await this.db.query(`SELECT event_id,event_type,aggregate_revision::text,payload,effective_game_date::text FROM events
      WHERE account_id=$1 AND save_id=$2 AND event_type IN ('save.initialization-requested','save.initialization-completed')`,[c.accountId,c.saveId]);
    const eventOrigin=resolveCareerOrigin(c.saveId,events.rows,[]);
    if(eventOrigin)return eventOrigin;
    const receipts=await this.db.query(`SELECT command_id,command_type,expected_revision::text,result FROM command_receipts
      WHERE account_id=$1 AND save_id=$2 AND command_type IN ('save.create','save.initialization-completed')`,[c.accountId,c.saveId]);
    return resolveCareerOrigin(c.saveId,[],receipts.rows);
  }
}
