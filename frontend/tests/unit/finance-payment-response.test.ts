import {afterEach,expect,it,vi} from "vitest";
import {payCategory,type PaymentAttempt} from "../../src/features/finance/finance-api.js";
import {SavesApiError} from "../../src/api/saves-api.js";
afterEach(()=>vi.unstubAllGlobals());
const attempt:PaymentAttempt={saveId:"save-A",clubId:"club-A",key:"fixed-retry-key",body:{expectedRevision:"10",category:"salary"}};
const payment={commandId:"command",revision:"11",replayed:true,clubId:"club-A",category:"salary",initialCashCents:"100",finalCashCents:"40",
 paid:[{obligationId:"ana",beneficiaryName:"Ana",amountCents:"60"}],pending:[{obligationId:"bruno",beneficiaryName:"Bruno",amountCents:"50"},{obligationId:"carlos",beneficiaryName:"Carlos",amountCents:"10"}],
 firstUnpaid:{obligationId:"bruno",beneficiaryName:"Bruno",amountCents:"50"},remainingOverdueCents:"60",remainingCategories:["salary"]};
it("rejects a malformed successful response and retries the same immutable command",async()=>{
 const fetchMock=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({}),{status:200})).mockResolvedValueOnce(new Response(JSON.stringify({payment}),{status:200}));vi.stubGlobal("fetch",fetchMock);
 await expect(payCategory(attempt)).rejects.toMatchObject({code:"invalid_response",status:200});
 expect(await payCategory(attempt)).toEqual(payment);
 const first=fetchMock.mock.calls[0]!,second=fetchMock.mock.calls[1]!;
 expect(first[0]).toBe(second[0]);expect(first[1].body).toBe(second[1].body);expect(first[1].headers["idempotency-key"]).toBe("fixed-retry-key");
 expect(second[1].headers["idempotency-key"]).toBe("fixed-retry-key");
});
it.each([{clubId:"foreign"},{category:"foreign"},{finalCashCents:"41"},{paid:null},{firstUnpaid:undefined},{initialCashCents:"1.0"}])("rejects an unconfirmed result %j",async change=>{
 vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(JSON.stringify({payment:{...payment,...change}}),{status:200})));
 await expect(payCategory(attempt)).rejects.toBeInstanceOf(SavesApiError);
});
