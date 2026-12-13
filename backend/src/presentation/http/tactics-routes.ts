import type {FastifyInstance,FastifyReply} from "fastify";
import type {TacticsApplication} from "../../modules/tactics/application/manage-tactics.js";
import {TacticsError,type Lineup} from "../../modules/tactics/domain/lineup.js";
import type {AuthApplication} from "../../modules/auth/application/index.js";
import {WorldQueryError} from "../../modules/world-initialization/application/world-state-reader.js";
import {IdempotencyConflictError,SaveLifecycleConflictError,SaveNotFoundError,SaveRevisionConflictError} from "../../modules/save-context/application/errors.js";
import {requireSaveAccess,requireJsonContentType} from "./auth-routes.js";
import type {ApiConfig} from "./api-config.js";

const params={type:"object",required:["saveId"],properties:{saveId:{type:"string",format:"uuid"}}};
const id={type:"string",minLength:1,maxLength:200};
const lineupSchema={type:"object",additionalProperties:false,required:["formation","starters","reserves","tactic"],properties:{
  formation:{type:"string",minLength:1,maxLength:20},
  starters:{type:"array",maxItems:26,items:{type:"object",additionalProperties:false,required:["occurrenceId","position","x","y"],properties:{occurrenceId:id,position:{type:"string",maxLength:10},x:{type:"number"},y:{type:"number"},roleId:{type:"string",maxLength:100}}}},
  reserves:{type:"array",maxItems:50,items:id},rosterOrder:{type:"array",maxItems:200,items:id},
  tactic:{type:"object",additionalProperties:false,required:["style","posture","tempo"],properties:{style:{type:"string",maxLength:40},posture:{type:"string",maxLength:40},tempo:{type:"string",maxLength:40}}}
}};
function failure(error:unknown,reply:FastifyReply) {
  if(error instanceof TacticsError)return reply.code(422).send({error:error.code,message:error.message,details:error.details});
  if(error instanceof SaveNotFoundError)return reply.code(404).send({error:"save_not_found"});
  if(error instanceof SaveRevisionConflictError)return reply.code(409).send({error:"revision_conflict",actualRevision:error.actualRevision,message:error.message});
  if(error instanceof IdempotencyConflictError)return reply.code(409).send({error:"idempotency_conflict",message:error.message});
  if(error instanceof SaveLifecycleConflictError)return reply.code(409).send({error:"save_state_conflict",message:error.message});
  if(error instanceof WorldQueryError)return reply.code(409).send({error:error.code.toLowerCase()});
  throw error;
}
export function registerTacticsRoutes(server:FastifyInstance,application:TacticsApplication,auth:AuthApplication,config:ApiConfig) {
  server.get<{Params:{saveId:string};Querystring:{matchId?:string;base?:boolean}}>("/saves/:saveId/tactics",{
    preHandler:requireSaveAccess(auth,"read",config),schema:{params,querystring:{type:"object",additionalProperties:false,properties:{matchId:id,base:{type:"boolean"}},not:{required:["matchId","base"]}}}
  },async(request,reply)=>{
    reply.header("cache-control","no-store");
    try{return await application.read(request.authorizedSaveContext!,request.query.base?null:request.query.matchId);}catch(error){return failure(error,reply);}
  });
  server.get<{Params:{saveId:string}}>("/saves/:saveId/tactics/summary",{
    preHandler:requireSaveAccess(auth,"read",config),schema:{params}
  },async(request,reply)=>{
    reply.header("cache-control","no-store");
    try{return await application.summary(request.authorizedSaveContext!);}catch(error){return failure(error,reply);}
  });
  server.put<{Params:{saveId:string};Body:{expectedRevision:string;lineup:Lineup;matchId:string|null}}>("/saves/:saveId/tactics",{
    preHandler:[requireJsonContentType,requireSaveAccess(auth,"mutate",config)],schema:{params,
      headers:{type:"object",required:["idempotency-key"],properties:{"idempotency-key":{type:"string",minLength:1,maxLength:200}}},
      body:{type:"object",additionalProperties:false,required:["expectedRevision","lineup","matchId"],properties:{
        expectedRevision:{type:"string",pattern:"^(0|[1-9][0-9]*)$",maxLength:19},matchId:{anyOf:[id,{type:"null"}]},
        lineup:lineupSchema
      }}
    }
  },async(request,reply)=>{
    reply.header("cache-control","no-store");
    try{
      const result=await application.confirm(request.authorizedSaveContext!,String(request.headers["idempotency-key"]),BigInt(request.body.expectedRevision),request.body.lineup,request.body.matchId);
      reply.header("idempotency-replayed",String(result.replayed));return reply.send(result.result);
    }catch(error){return failure(error,reply);}
  });
  server.put<{Params:{saveId:string;slotNumber:string};Body:{expectedRevision:string;name?:string|null;lineup:Lineup;replaceExisting?:boolean}}>('/saves/:saveId/tactics/choices/:slotNumber',{
    preHandler:[requireJsonContentType,requireSaveAccess(auth,"mutate",config)],schema:{params:{type:"object",required:["saveId","slotNumber"],properties:{saveId:{type:"string",format:"uuid"},slotNumber:{type:"string",pattern:"^[1-3]$"}}},
      headers:{type:"object",required:["idempotency-key"],properties:{"idempotency-key":{type:"string",minLength:1,maxLength:200}}},
      body:{type:"object",additionalProperties:false,required:["expectedRevision","lineup"],properties:{expectedRevision:{type:"string",pattern:"^(0|[1-9][0-9]*)$",maxLength:19},name:{anyOf:[{type:"string",maxLength:80},{type:"null"}]},replaceExisting:{type:"boolean"},lineup:lineupSchema}}}
  },async(request,reply)=>{
    reply.header("cache-control","no-store");
    try{const result=await application.saveChoice(request.authorizedSaveContext!,String(request.headers["idempotency-key"]),BigInt(request.body.expectedRevision),Number(request.params.slotNumber),request.body.name??null,request.body.lineup,request.body.replaceExisting??false);
      reply.header("idempotency-replayed",String(result.replayed));return reply.send(result.result);
    }catch(error){return failure(error,reply);}
  });
  server.delete<{Params:{saveId:string;slotNumber:string};Body:{expectedRevision:string}}>('/saves/:saveId/tactics/choices/:slotNumber',{
    preHandler:[requireJsonContentType,requireSaveAccess(auth,"mutate",config)],schema:{params:{type:"object",required:["saveId","slotNumber"],properties:{saveId:{type:"string",format:"uuid"},slotNumber:{type:"string",pattern:"^[1-3]$"}}},
      headers:{type:"object",required:["idempotency-key"],properties:{"idempotency-key":{type:"string",minLength:1,maxLength:200}}},
      body:{type:"object",additionalProperties:false,required:["expectedRevision"],properties:{expectedRevision:{type:"string",pattern:"^(0|[1-9][0-9]*)$",maxLength:19}}}}
  },async(request,reply)=>{
    reply.header("cache-control","no-store");
    try{const result=await application.deleteChoice(request.authorizedSaveContext!,String(request.headers["idempotency-key"]),BigInt(request.body.expectedRevision),Number(request.params.slotNumber));
      reply.header("idempotency-replayed",String(result.replayed));return reply.send(result.result);
    }catch(error){return failure(error,reply);}
  });
}
