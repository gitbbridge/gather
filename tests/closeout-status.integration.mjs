import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';
import ts from 'typescript';
const nativeRequire=createRequire(import.meta.url);
function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec(`create table auctions(id text,owner text,state text,nonprofit_id text);insert into auctions values('event','owner','{}',null);
 create table closeout_records(auction_id text,user_id text,pickup_status text,followup_status text,updated_at integer,primary key(auction_id,user_id));
 insert into closeout_records values('event','winner','complete','generated',1);`);
 const database=()=>({prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args),run:async()=>db.prepare(sql).run(...args)};}};}});
 const stubs={ '@/lib/auth':{getAppUser:async()=>({userId:'owner'})},'@/lib/nonprofits':{database},'@/lib/closeout':{},'@/lib/supabase/sync-auction':{},'@/lib/supabase/invoices':{},'@/lib/supabase/admin':{},'@/lib/payments':{} };
 const loaded={exports:{}};const code=ts.transpileModule(readFileSync(resolve(import.meta.dirname,'../app/api/closeout/route.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 new Function('require','module','exports',code)(name=>stubs[name]||nativeRequire(name),loaded,loaded.exports);
 return {db,api:loaded.exports};
}
const post=body=>new Request('https://sandbox.gatherforgood.bid/api/closeout',{method:'POST',headers:{origin:'https://sandbox.gatherforgood.bid','Content-Type':'application/json'},body:JSON.stringify({auctionId:'event',userId:'winner',...body})});
test('follow-up-only closeout updates preserve historical pickup status',async()=>{const {db,api}=fixture();try{assert.equal((await api.POST(post({followupStatus:'complete'}))).status,200);const row=db.prepare('select * from closeout_records').get();assert.equal(row.pickup_status,'complete');assert.equal(row.followup_status,'complete');}finally{db.close();}});
test('legacy pickup changes preserve follow-up and cannot newly mark release complete',async()=>{const {db,api}=fixture();try{assert.equal((await api.POST(post({pickupStatus:'pending'}))).status,200);assert.equal(db.prepare('select followup_status from closeout_records').get().followup_status,'generated');assert.equal((await api.POST(post({pickupStatus:'complete'}))).status,409);assert.equal(db.prepare('select pickup_status from closeout_records').get().pickup_status,'pending');}finally{db.close();}});
