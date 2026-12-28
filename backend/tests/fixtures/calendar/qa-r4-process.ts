import { createBackendComposition } from "../../../src/shared/composition.js";
import type { CalendarPublishCommand, CalendarRescheduleCommand } from "../../../src/modules/competition-catalog/application/competition-calendar.js";
import type { CalendarQuery } from "../../../src/modules/competition-catalog/domain/calendar/views.js";
import type { SaveContext } from "../../../src/modules/save-context/domain/model.js";

export type CalendarProcessCommand =
  | { operation: "snapshot"; scope: SaveContext }
  | { operation: "query"; scope: SaveContext; query?: CalendarQuery }
  | { operation: "next"; scope: SaveContext; clubId: string; onOrAfter?: string }
  | { operation: "publish"; scope: SaveContext; command: CalendarPublishCommand }
  | { operation: "reschedule"; scope: SaveContext; command: CalendarRescheduleCommand; loseResponse?: boolean }
  | { operation: "stop" };

if (!process.send) throw new Error("QA do calendário exige canal IPC.");
const composition = createBackendComposition("test");
await composition.verifyRuntimeDatabase();
const agenda = composition.competitionCalendarScheduler;

async function act(request: Exclude<CalendarProcessCommand, { operation: "stop" }>): Promise<unknown> {
  switch (request.operation) {
    case "publish": return agenda.publish(request.scope, request.command);
    case "reschedule": return agenda.reschedule(request.scope, request.command);
    case "query": return agenda.query(request.scope, request.query);
    case "snapshot": return agenda.snapshot(request.scope);
    case "next": return agenda.next(request.scope, request.clubId, request.onOrAfter);
  }
}

process.on("message", async (request: CalendarProcessCommand) => {
  try {
    if (request.operation === "stop") {
      await composition.close();
      process.disconnect?.();
      return;
    }
    const value = await act(request);
    if (request.operation === "reschedule" && request.loseResponse) {
      await composition.close();
      process.disconnect?.();
      return;
    }
    process.send?.({ ok: true, value });
  } catch (error) {
    process.send?.({ ok: false, error: error instanceof Error ? error.message : "CALENDAR_QA_UNEXPECTED_ERROR" });
  }
});
process.send({ pid: process.pid });
