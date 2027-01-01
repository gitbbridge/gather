"use client";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { eventFeatures, featureHref, type EventFeatureId, type FeatureConfiguration } from "@/lib/event-features";
import { WorkspaceLoading } from "@/components/workspace-loading";

type Workspace = { config:FeatureConfiguration|null; error:string; loading:boolean; saving:boolean; refresh:()=>void; choose:(id:EventFeatureId,enabled:boolean)=>Promise<void> };
const FeatureContext=createContext<Workspace|null>(null);
export function EventFeatureProvider({auctionId,children}:{auctionId:string;children:ReactNode}){
  const [snapshot,setSnapshot]=useState<FeatureConfiguration|null>(null),[failure,setFailure]=useState<{auctionId:string;message:string}|null>(null),[saving,setSaving]=useState(false),[refreshKey,setRefreshKey]=useState(0);
  const config=snapshot?.auctionId===auctionId?snapshot:null;
  const mutationLock=useRef(false);
  const error=failure?.auctionId===auctionId?failure.message:"";
  useEffect(()=>{
    if(!auctionId)return;
    const controller=new AbortController();
    void fetch(`/api/event-features?auction=${encodeURIComponent(auctionId)}`,{cache:"no-store",signal:controller.signal}).then(async response=>{const body=await response.json() as FeatureConfiguration&{error?:string};if(!response.ok)throw Error(body.error||"Unable to load workspace choices.");return body;}).then(body=>{if(!controller.signal.aborted){setSnapshot(body);setFailure(null);}}).catch(e=>{if(!controller.signal.aborted){setSnapshot(null);setFailure({auctionId,message:e instanceof Error?e.message:"Unable to load workspace choices."});}});
    return()=>controller.abort();
  },[auctionId,refreshKey]);
  async function choose(feature:EventFeatureId,enabled:boolean){
    if(!config||mutationLock.current)return;
    mutationLock.current=true;setSaving(true);setFailure(null);
    try{const response=await fetch("/api/event-features",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({auctionId,feature,enabled,revision:config.revision})});const body=await response.json() as FeatureConfiguration&{error?:string};if(!response.ok){if(response.status===409)setRefreshKey(v=>v+1);throw Error(body.error||"Unable to save workspace choices.");}setSnapshot(body);}
    catch(e){setFailure({auctionId,message:e instanceof Error?e.message:"Unable to save workspace choices."});throw e;}
    finally{setSaving(false);mutationLock.current=false;}
  }
  return <FeatureContext.Provider value={{config,error,loading:Boolean(auctionId)&&!config&&!error,saving,choose,refresh:()=>{setRefreshKey(v=>v+1);}}}>{children}</FeatureContext.Provider>;
}
export function useEventFeatures(){const context=useContext(FeatureContext);if(!context)throw Error("Event features require an organizer workspace.");return context;}

export function EventFeatureExplorer({auctionId,organizationId}:{auctionId:string;organizationId:string}){
  const {config,error,loading,saving,choose,refresh}=useEventFeatures();
  const [search,setSearch]=useState(""),[message,setMessage]=useState("");
  const visible=eventFeatures.filter(f=>`${f.label} ${f.nav} ${f.description} ${f.setup} ${f.group}`.toLowerCase().includes(search.toLowerCase()));
  const button="inline-flex min-h-12 items-center justify-center rounded-lg border bg-white px-4 py-2 font-semibold text-[#175b47] disabled:opacity-50";
  async function toggle(id:EventFeatureId,enabled:boolean,label:string){setMessage("");try{await choose(id,enabled);setMessage(enabled?`${label} added to this auction’s workspace.`:`${label} hidden from this auction’s menu. Its data and settings are unchanged.`);}catch{/* The provider displays the saved error. */}}
  if(loading)return <WorkspaceLoading/>;
  return <div className="mx-auto max-w-6xl space-y-6"><header><p className="text-sm font-semibold text-[#175b47]">Build the event you need</p><h1 className="mt-2 text-3xl font-semibold">Explore event features</h1><p className="mt-3 max-w-3xl text-base leading-7 text-muted-foreground">Start with event details, items, your auction page and payments. Add the tools that fit your plans. You can return here whenever those plans change.</p></header>
    <div className="rounded-xl border border-[#cde0d3] bg-[#edf4ef] p-5"><h2 className="font-semibold">Your choices organize the workspace</h2><p className="mt-2 text-base leading-7">Adding a tool puts it in this auction’s menu. It does not publish anything, enable ticket sales, send messages or start live bidding. Hiding a tool only changes the menu; its records and configuration stay in place.</p><p className="mt-2 text-base leading-7">Tools already used by this event stay visible. Optional tools do not add requirements to your launch checklist.</p></div>
    {error&&<div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4"><p>{error}</p><button type="button" className={`${button} mt-3`} onClick={refresh}>Refresh choices</button></div>}
    {config?.usageUnavailable&&<p role="status" className="rounded-lg border bg-amber-50 p-4">Some event setup could not be checked. The menu is showing all tools so nothing you may need disappears.</p>}
    {message&&<p role="status" className="rounded-lg border bg-green-50 p-4">{message}</p>}
    <label className="block font-medium">Find a feature<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Tickets, sponsors, pickup…" className="mt-2 min-h-12 w-full rounded-lg border bg-white px-4 py-2" /></label>
    {[...new Set(eventFeatures.map(f=>f.group))].map(group=>{const features=visible.filter(f=>f.group===group);return features.length?<section key={group}><h2 className="mb-4 text-xl font-semibold">{group}</h2><div className="grid gap-4 md:grid-cols-2">{features.map(f=>{
      const reason=config?.inUse[f.id],selected=!!config?.selected.includes(f.id)||!!reason;
      return <article key={f.id} className="flex flex-col rounded-xl border bg-white p-5"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-lg font-semibold">{f.label}</h3>{reason?<span className="rounded-full bg-[#e1efe6] px-3 py-1 text-sm font-medium">In use</span>:selected?<span className="rounded-full bg-[#e1efe6] px-3 py-1 text-sm font-medium">In your workspace</span>:config?.recommended.includes(f.id)?<span className="rounded-full bg-sky-50 px-3 py-1 text-sm font-medium">Suggested for this event</span>:null}</div><p className="mt-3 text-base leading-7">{f.description}</p><p className="mt-3 text-sm leading-6 text-muted-foreground">{f.setup}</p>{reason&&<p className="mt-3 text-sm font-medium text-[#175b47]">{reason}</p>}<div className="mt-auto flex flex-wrap gap-3 pt-5"><a className={button} href={featureHref(f.id,auctionId,organizationId)}>Open {f.label.toLowerCase()}</a>{!reason&&<button type="button" disabled={!config||saving} className={button} onClick={()=>void toggle(f.id,!selected,f.label)}>{selected?"Hide from workspace":"Add to my auction"}</button>}</div></article>;
    })}</div></section>:null;})}
    {!visible.length&&<p>No features match this search. Clear it to explore all tools.</p>}
  </div>;
}
