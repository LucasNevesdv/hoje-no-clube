import assert from "node:assert/strict";
import type { Pool } from "pg";
import type { PreparedMatchDay } from "../../src/modules/match-simulation/application/match-day-preparation.js";
import { createPostgresMatchDayPreparation } from "../../src/modules/match-simulation/infrastructure/postgres-match-day-preparation.js";
import { readMatchRosterSnapshot } from "../../src/modules/match-simulation/application/load-tactics-match-input.js";
import { PostgresWorldStateReader } from "../../src/modules/world-initialization/infrastructure/postgres/postgres-world-state-reader.js";
import { PostgresTacticsStore } from "../../src/modules/tactics/infrastructure/postgres-tactics-store.js";
import { PostgresUnitOfWork } from "../../src/modules/save-context/infrastructure/postgres/postgres-unit-of-work.js";
import { qaBatchJob } from "../fixtures/match-simulation-qa-batch.js";
import type { C20Case, C20Profile } from "./task030-c20-adapter.js";

/** Readonly source preserves the official day and revision witness. Synthetic fixtures use real IDs before freezing. */
export function c20Source(pool: Pool, profile: C20Profile, item: C20Case, size: number, queryCount: () => number) {
  assert([0,500,1663].includes(size));
  const date = item.targetDate;
  const originDate = new Date(Date.parse(date+"T12:00:00Z")-86400000).toISOString().slice(0,10);
  const guard = createPostgresMatchDayPreparation(pool);
  let original: PreparedMatchDay | undefined;
  return { date, originDate, queryCount,
    async prepare(): Promise<PreparedMatchDay> {
      const state = (await pool.query<{world_date:string; revision:string; calendar_revision:number; catalog:string}>(
        "SELECT s.world_date::text,s.revision::text,COALESCE(p.revision,0) AS calendar_revision,s.catalog_version_sha256 AS catalog FROM saves s LEFT JOIN save_calendar_publications p ON (p.account_id,p.save_id)=(s.account_id,s.id) WHERE (s.account_id,s.id)=($1,$2)",[item.source.accountId,item.source.saveId])).rows[0]!;
      assert.equal(state.world_date,originDate); assert.equal(state.catalog,profile.catalog);
      if(item.preflight){assert.equal(state.revision,item.preflight.sourceRevision);assert.equal(state.calendar_revision,item.preflight.calendarRevision);assert.equal(state.world_date,item.preflight.worldDate);}
      original = await guard.prepare({scope:item.source,date,expectedSaveRevision:BigInt(state.revision),expectedCalendarRevision:state.calendar_revision});
      if(size===0)return original;
      const clubs = (await pool.query<{id:string}>("SELECT id FROM catalog_clubs WHERE source_sha256=$1 ORDER BY id",[profile.catalog])).rows;
      assert.equal(clubs.length,3326);
      const template = qaBatchJob(0).input.fixture;
      const fixtures = Array.from({length:size},(_,index)=>({...template,date,competitionId:"qa-task030-c20",editionId:"qa-task030-c20-2027",
        matchId:`qa-c20-${item.seedSample??item.sample}-${index}`,homeClubId:clubs[index*2]!.id,awayClubId:clubs[index*2+1]!.id}));
      const roster=await new PostgresUnitOfWork(pool).execute(async tx=>{
        const world=new PostgresWorldStateReader(tx),tactics=new PostgresTacticsStore(tx);
        return readMatchRosterSnapshot({getMatchPreparationData:world.getMatchPreparationData.bind(world),readMany:tactics.readMany.bind(tactics)},item.source,fixtures);
      },{readOnly:true,isolationLevel:"REPEATABLE READ"});
      return {...original,fixtures,pending:[],roster};
    },
    async revalidate(day:PreparedMatchDay) {
      assert(original); assert.deepEqual(day.scope,item.source); assert.equal(day.saveRevision,original.saveRevision);
      assert.equal(day.date,original.date); assert.equal(day.calendarRevision,original.calendarRevision);
      await guard.revalidate(original);
    }
  };
}
