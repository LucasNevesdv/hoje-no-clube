import assert from "node:assert/strict";
import { createHash } from "node:crypto";

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
}

function hash(value) {
  return createHash("sha256").update(canonical(value)).digest("hex");
}

function receiptInputs(row, events, saveId) {
  const { command_type: type, schema_version: schemaVersion, expected_revision: expectedRevision } = row;
  const envelope = { commandType: type, schemaVersion, expectedRevision };
  if (type === "finance.recurring-batch") {
    const batch = events.find(event => event.type === "finance.recurring-batch-recorded");
    assert(batch, "recibo de recorrência sem evento de lote");
    const { stage, competence, cursor, count } = batch.payload;
    const payload = { stage, competence, cursor, count };
    const key = `finance-recurring:${stage}:${competence}:${hash({ cursor: cursor ?? "end" }).slice(0, 16)}`;
    assert.equal(row.idempotency_key, key, "chave da recorrência não corresponde ao cursor");
    assert.equal(row.payload_hash, hash({ ...envelope, payload }), "hash da recorrência não corresponde aos dados persistidos");
    assert.equal(row.result.count, count);
    return { key, payloadHash: row.payload_hash };
  }
  assert.equal(type, "finance.obligations-process-due-step");
  const date = row.result.gameDate;
  assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
  const namespaced = { revision: expectedRevision, saveId, worldDate: date };
  const expectedKey = `finance-due:${date}:${expectedRevision}:${hash(namespaced)}`;
  assert.equal(row.idempotency_key, expectedKey, "chave da liquidação não corresponde à data/revisão/save");
  const verifiedDates = [date, null].filter(effectiveDate => hash({ ...envelope, payload: { saveId, effectiveDate } }) === row.payload_hash);
  assert.equal(verifiedDates.length, 1, "hash do payload de liquidação não corresponde à entrada");
  return { key: `finance-due:${date}:${expectedRevision}:${hash({ ...namespaced, saveId: "@save" })}`,
    payloadHash: hash({ ...envelope, payload: { saveId: "@save", effectiveDate: verifiedDates[0] } }) };
}

export async function readFinanceReceipts(client, accountId, saveId) {
  const scope = [accountId, saveId];
  const query = async sql => (await client.query(sql, scope)).rows;
  const receipts = await query(`SELECT command_id::text, idempotency_key, command_type, schema_version,
    expected_revision::text, payload_hash, result FROM command_receipts
    WHERE account_id=$1 AND save_id=$2 AND command_type LIKE 'finance.%'
    ORDER BY expected_revision::bigint,idempotency_key COLLATE "C"`);
  const events = await query(`SELECT e.event_id::text,e.command_id::text,e.aggregate_revision::text AS revision,
    e.event_index AS index,e.event_type AS type,e.schema_version AS version,e.effective_game_date::text AS date,
    e.payload,e.correlation_id::text,(o.event_id IS NOT NULL) AS outbox
    FROM events e JOIN command_receipts c USING(account_id,save_id,command_id)
    LEFT JOIN event_outbox o USING(account_id,save_id,event_id)
    WHERE e.account_id=$1 AND e.save_id=$2 AND c.command_type LIKE 'finance.%'
    ORDER BY e.aggregate_revision::bigint,e.event_index`);
  const obligations = await query(`SELECT obligation_id::text,settlement_transaction_id::text,club_id,source_type,source_id,
    installment_number,due_date::text FROM save_finance_obligations WHERE account_id=$1 AND save_id=$2`);
  const identity = new Map([[accountId, "@account"], [saveId, "@save"]]);
  const categories = { businessObligation: 0, businessTransaction: 0, recordedEvent: 0, recordedReceipt: 0, compactOnly: {} };
  function bind(id, canonicalId, category) {
    assert(!identity.has(id), "identidade persistida duplicada no oráculo");
    identity.set(id, canonicalId);
    categories[category]++;
  }
  for (const row of obligations) {
    const origin = canonical([row.club_id, row.source_type, row.source_id, row.installment_number, row.due_date]);
    bind(row.obligation_id, `@obligation:${origin}`, "businessObligation");
    if (row.settlement_transaction_id) bind(row.settlement_transaction_id, `@settlement:${origin}`, "businessTransaction");
  }
  const eventsByReceipt = new Map();
  for (const event of events) {
    assert.equal(event.outbox, true);
    bind(event.event_id, `@event:${event.revision}:${event.index}:${event.type}`, "recordedEvent");
    if (!eventsByReceipt.has(event.command_id)) eventsByReceipt.set(event.command_id, []);
    eventsByReceipt.get(event.command_id).push(event);
  }
  const verified = receipts.map(row => {
    const attached = eventsByReceipt.get(row.command_id) ?? [];
    const verified = receiptInputs(row, attached, saveId);
    bind(row.command_id, `@receipt:${verified.key}`, "recordedReceipt");
    assert.equal(BigInt(row.result.revision), BigInt(row.expected_revision) + 1n);
    return { row, attached, verified };
  });
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  function normalized(value, receiptKey, path = []) {
    if (Array.isArray(value)) return value.map((item, index) => normalized(item, receiptKey, [...path, index]));
    if (value !== null && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map(key =>
      [key, normalized(value[key], receiptKey, [...path, key])]));
    if (typeof value !== "string" || !uuid.test(value)) return value;
    const known = identity.get(value);
    if (known) return known;
    const last = path.at(-1);
    assert((path[0] === "settled" || path[0] === "overdue") && path.length === 3 &&
      (last === "obligationId" || last === "transactionId" || last === "eventId"),
    `UUID financeiro sem mapeamento em ${receiptKey}, ${path.join(".")}`);
    const ref = `@compact:${receiptKey}:${path.join(".")}`;
    categories.compactOnly[last] = (categories.compactOnly[last] ?? 0) + 1;
    identity.set(value, ref);
    return ref;
  }
  const commands = verified.map(({ row, attached, verified }) => ({
    type: row.command_type, schema: row.schema_version, expectedRevision: row.expected_revision,
    key: verified.key, payloadHash: verified.payloadHash,
    result: normalized(row.result, verified.key), events: attached.map(event => ({ type: event.type,
      schema: event.version, revision: event.revision, index: event.index, date: event.date,
      outbox: event.outbox, correlation: identity.get(event.correlation_id), payload: normalized(event.payload, verified.key) }))
  }));
  const byType = {};
  let settledCents = 0n, overdueCents = 0n;
  for (const command of commands) {
    byType[command.type] = (byType[command.type] ?? 0) + 1;
    for (const row of command.result.settled ?? []) settledCents += BigInt(row.amountCents);
    for (const row of command.result.overdue ?? []) overdueCents += BigInt(row.amountCents);
    for (const event of command.events) assert(event.correlation, "evento sem correlação analisada");
  }
  return { byType, categories, events: events.length, settledCents: settledCents.toString(),
    overdueCents: overdueCents.toString(), commands };
}
