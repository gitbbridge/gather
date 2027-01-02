import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createElement} from 'react';
import ts from 'typescript';
const require=createRequire(import.meta.url),module={exports:{}};
let context={auctionId:'resolved-event',auctionName:'Selected event',organizationId:'resolved-org',organizationName:'Our nonprofit'};
const code=ts.transpileModule(readFileSync(new URL('../components/organizer-page-frame.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
new Function('require','module','exports',code)(name=>name==='@/lib/organizer-context'?{organizerContext:async()=>context}:name==='@/components/organizer-shell'?{OrganizerShell:'OrganizerShell'}:require(name),module,module.exports);
test('server frame gives the client the same resolved event and nonprofit as its header',async()=>{
 const result=await module.exports.OrganizerPageFrame({params:{},activeItem:'Overview',children:createElement(()=>null,{initialScope:'organization'})});
 assert.equal(result.props.auctionId,'resolved-event');
 assert.equal(result.props.children.props.auctionId,'resolved-event');
 assert.equal(result.props.children.props.initialAuctionId,'resolved-event');
 assert.equal(result.props.children.props.organizationId,'resolved-org');
 assert.equal(result.props.children.props.initialScope,'organization');
});
test('an inaccessible context never gains another events identity from the frame',async()=>{
 context=null;
 const result=await module.exports.OrganizerPageFrame({params:{auction:'denied-event',organization:'denied-org'},activeItem:'Overview',children:createElement(()=>null)});
 assert.equal(result.props.auctionId,'');
 assert.equal(result.props.organizationId,'');
 assert.equal(result.props.children.props.auctionId,'denied-event');
});
