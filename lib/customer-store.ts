import 'server-only';
import {get,put,BlobPreconditionFailedError} from '@vercel/blob';
import type {Profile} from '@/lib/customer';

export type Account = Profile & {
  salt:string; digest:string;
  sessions:{digest:string; until:number}[];
  challenge?:{purpose:'reset'|'verify'|'reset-authorized'; digest:string; expires:number; tries:number};
  lastSend?:number; lastFailure?:number; failures?:number;
};
export type Versioned<T>={data:T; etag:string};
const prefix=process.env.VERCEL_ENV==='production'?'guo/v1/':'guo/test/v1/';
export class Conflict extends Error {}
export async function load<T>(key:string):Promise<Versioned<T>|null>{
  const hit=await get(prefix+key+'.json',{access:'private',useCache:false});
  if(!hit)return null;
  if(hit.statusCode!==200||!hit.blob.etag)throw new Error('Storage unavailable');
  return {data:await new Response(hit.stream).json(),etag:hit.blob.etag};
}
export async function save<T>(key:string,value:T,etag?:string,temporary=false){
  try{
    await put(prefix+key+'.json',JSON.stringify(value),{
      access:'private',contentType:'application/json',addRandomSuffix:false,
      ...(etag?{ifMatch:etag,allowOverwrite:true}:{allowOverwrite:false}),
      ...(temporary?{ttlDays:1}:{})
    });
  }catch(e){
    if(e instanceof BlobPreconditionFailedError || (e instanceof Error&&/already exists/i.test(e.message)))throw new Conflict();
    throw e;
  }
}
