import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
const nativeRequire=createRequire(import.meta.url),module={exports:{}};
const code=ts.transpileModule(readFileSync(new URL('../app/page.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
new Function('require','module','exports',code)(name=>name==='./auction-app-client'?{default:'AuctionApp'}:name==='./landing-page'?{LandingPage:'LandingPage'}:nativeRequire(name),module,module.exports);
test('organizer entry honors known menu destinations and keeps normal auction and marketing defaults',async()=>{
 const page=values=>module.exports.default({searchParams:Promise.resolve(values)});
 for(const view of ['Manage items','Settings','Nonprofit page','Overview']){
  const result=await page({auction:'selected-event',view});
  assert.equal(result.props.initialView,view);
  assert.equal(result.props.auctionId,'selected-event');
 }
 assert.equal((await page({auction:'selected-event',view:'unknown'})).props.initialView,'Explore auction');
 assert.equal((await page({auction:'selected-event'})).props.initialView,'Explore auction');
 assert.equal((await page({view:'Settings'})).type,'LandingPage');
});
