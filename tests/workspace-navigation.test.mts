import assert from 'node:assert/strict';
import test from 'node:test';
import {workspaceDestination,workspacePageName,workspaceLoadingLabel} from '../lib/workspace-navigation.ts';
const origin='https://sandbox.gatherforgood.bid';
test('workspace transitions stay inside organizer pages and preserve event context',()=>{
 const href='/admin/event-day?auction=event&organization=nonprofit';
 assert.equal(workspaceDestination(href,origin),href);
 assert.equal(workspaceDestination('/?view=Manage%20items&auction=event',origin),'/?view=Manage%20items&auction=event');
 for(const href of ['/api/settlement?format=csv','/auth/signout','/onboarding','/n/nonprofit','/?auction=event','https://other.example/admin','mailto:person@example.com'])assert.equal(workspaceDestination(href,origin),null);
});
test('loading messages name the actual page and retain the requested closeout treatment',()=>{
 assert.equal(workspaceLoadingLabel(workspacePageName('/?view=Manage%20items&auction=event',origin)),'Loading auction items…');
 assert.equal(workspaceLoadingLabel(workspacePageName('/closeout?auction=event',origin)),'Building your closeout report…');
 assert.equal(workspaceLoadingLabel(workspacePageName('/admin/settings?organization=n',origin)),'Loading settings…');
 assert.equal(workspacePageName('/admin/event-day?auction=event',origin),'Event day');
 assert.equal(workspacePageName('/admin/financial-report?auction=event',origin),'Financial reports');
 assert.equal(workspacePageName('/homepage?nonprofit=n',origin),'Auction page');
});
