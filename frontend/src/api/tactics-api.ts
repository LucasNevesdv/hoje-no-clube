import {request} from "./saves-api.js";
export interface TacticsSummary {saveId:string;clubId:string;worldDate:string;revision:string;total:number;formation:string|null;confirmation:"confirmed"|"not_confirmed"}
export const getTacticsSummary=(saveId:string,signal:AbortSignal)=>request<TacticsSummary>(`/saves/${encodeURIComponent(saveId)}/tactics/summary`,{signal});
