import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
const nativeRequire=createRequire(import.meta.url),module={exports:{}};
const code=ts.transpileModule(readFileSync(new URL('../app/page.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
let contextCalls=[];
new Function('require','module','exports',code)(name=>name==='./auction-app-client'?{default:'AuctionApp'}:name==='./landing-page'?{LandingPage:'LandingPage'}:name==='@/lib/organizer-context'?{organizerContext:async value=>{contextCalls.push(value);return {auctionId:value.auction};}}:name==='@/components/organizer-route-shell'?{OrganizerRouteShell:'OrganizerRouteShell'}:nativeRequire(name),module,module.exports);
test('organizer entry honors known menu destinations and keeps normal auction and marketing defaults',async()=>{
 const page=values=>module.exports.default({searchParams:Promise.resolve(values)});
 for(const view of ['Manage items','Settings','Nonprofit page','Overview']){
  const result=await page({auction:'selected-event',view});
  assert.equal(result.props.children.props.initialView,view);
  assert.equal(result.props.children.props.auctionId,'selected-event');
  assert.equal(result.props.context.auctionId,'selected-event');
 }
 assert.equal((await page({auction:'selected-event',view:'unknown'})).props.children.props.initialView,'Explore auction');
 assert.equal((await page({auction:'selected-event'})).props.children.props.initialView,'Explore auction');
 assert.equal(contextCalls.length,4);
 assert.equal((await page({view:'Settings'})).type,'LandingPage');
});
