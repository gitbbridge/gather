/** Full-document navigation keeps existing form and authorization behavior. */
export function workspaceDestination(href:string,origin:string):string|null {
  const url=new URL(href,origin);
  if(url.origin!==origin)return null;
  if(url.pathname==="/"&&url.searchParams.has("auction")&&["Overview","Manage items","Nonprofit page","Settings"].includes(url.searchParams.get("view")||""))return url.pathname+url.search;
  if(["/homepage","/marketplace","/messages","/closeout","/give-holidays"].includes(url.pathname))return url.pathname+url.search;
  if(url.pathname==="/admin"||url.pathname.startsWith("/admin/"))return url.pathname+url.search;
  return null;
}

export function workspacePageName(href:string,origin:string):string {
  const url=new URL(href,origin);
  if(url.pathname==="/")return ({"Manage items":"Items","Settings":"Event details","Nonprofit page":"Settings"} as Record<string,string>)[url.searchParams.get("view")||""]||"Overview";
  const pages:Record<string,string>={"/admin":"Overview","/admin/event-day":"Event day","/admin/check-in":"Guest check-in","/admin/fulfillment":"Winner fulfillment","/admin/event-features":"Explore event features","/admin/auctions":"Past auctions","/admin/settings":"Settings","/admin/settings/email-receipts":"Email & receipts","/admin/settlement":"Payments","/admin/financial-report":"Financial reports","/admin/live":"Gather Live","/admin/tickets":"Tickets","/admin/sponsors":"Sponsors","/admin/direct-offers":"Direct offers","/admin/security":"Security","/admin/crm":"Donor CRM","/admin/supporters":"Donor CRM","/admin/email-marketing":"Email Marketing","/admin/experiences":"Give Holidays Experiences","/give-holidays":"Give Holidays collection","/homepage":"Auction page","/marketplace":"Marketplace","/messages":"Messages","/closeout":"Close out event"};
  return pages[url.pathname]||"workspace";
}

export function workspaceLoadingLabel(page:string):string {
  if(page==="Close out event")return "Building your closeout report…";
  if(page==="Items")return "Loading auction items…";
  if(page==="Overview")return "Loading your event overview…";
  if(page==="Auction page")return "Loading your auction page editor…";
  return `Loading ${page==="workspace"?"your workspace":page.toLowerCase()}…`;
}
