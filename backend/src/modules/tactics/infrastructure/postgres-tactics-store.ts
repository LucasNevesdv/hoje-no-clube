import type {PostgresQueryExecutor} from "../../save-context/infrastructure/postgres/postgres-transaction.js";
import type {SaveContext} from "../../save-context/domain/model.js";
import type {TacticsStore,ConfirmedLineup} from "../application/ports.js";
import {TacticsError} from "../domain/lineup.js";
import type {MatchContext} from "../domain/player-assessment.js";

export class PostgresTacticsStore implements TacticsStore {
  constructor(private readonly db:PostgresQueryExecutor) {}
  async read(c:SaveContext,clubId:string):Promise<ConfirmedLineup|null> {
    const r=await this.db.query<{confirmed:ConfirmedLineup}>("SELECT confirmed FROM save_tactics WHERE account_id=$1 AND save_id=$2 AND club_id=$3",[c.accountId,c.saveId,clubId]);
    return r.rows[0]?.confirmed??null;
  }
  async write(c:SaveContext,clubId:string,value:ConfirmedLineup) {
    await this.db.query(`INSERT INTO save_tactics(account_id,save_id,club_id,confirmed) VALUES($1,$2,$3,$4)
      ON CONFLICT(account_id,save_id,club_id) DO UPDATE SET confirmed=EXCLUDED.confirmed`,[c.accountId,c.saveId,clubId,JSON.stringify(value)]);
  }
  async match(c:SaveContext,clubId:string,worldDate:string,id?:string|null):Promise<MatchContext|null> {
    if(id===null)return null;
    const r=await this.db.query<{match_id:string;edition_id:string;competition_id:string;match_date:string;opponent:string}>(
      `SELECT m.match_id,m.edition_id,e.definition->'edition'->>'competitionId' AS competition_id,m.match_date::text,
       CASE WHEN m.home_club_id=$3 THEN m.away_club_id ELSE m.home_club_id END AS opponent
       FROM save_world_matches m JOIN save_world_editions e USING(account_id,save_id,edition_id)
       WHERE m.account_id=$1 AND m.save_id=$2 AND (m.home_club_id=$3 OR m.away_club_id=$3)
       AND m.state='scheduled' AND m.match_date >= $4::date AND ($5::text IS NULL OR m.match_id=$5)
       ORDER BY m.match_date,m.match_id LIMIT 1`,[c.accountId,c.saveId,clubId,worldDate,id??null]);
    const row=r.rows[0];
    if(!row){if(id!==undefined)throw new TacticsError("match_unavailable","O confronto não está agendado para este clube nesta carreira.");return null;}
    if(!row.competition_id)throw new TacticsError("competition_unavailable","A competição do confronto não está identificada.");
    return {matchId:row.match_id,competitionId:row.competition_id,editionId:row.edition_id,date:row.match_date,opponentClubId:row.opponent};
  }
  async originDate(c:SaveContext,fallback:string):Promise<string> {
    const r=await this.db.query<{origin:string|null}>(`SELECT COALESCE(payload->>'worldDate',effective_game_date::text) AS origin FROM events
      WHERE account_id=$1 AND save_id=$2 AND event_type IN ('save.initialization-requested','save.initialization-completed')
      AND COALESCE(payload->>'worldDate',effective_game_date::text) ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      ORDER BY aggregate_revision,event_index LIMIT 1`,[c.accountId,c.saveId]);
    return r.rows[0]?.origin??fallback;
  }
}
