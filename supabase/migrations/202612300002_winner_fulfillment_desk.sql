begin;
alter table public.fulfillments add column if not exists desk_revision integer not null default 1;
create table if not exists public.fulfillment_desk_activity (
 id uuid primary key default gen_random_uuid(), fulfillment_id uuid not null references public.fulfillments(id),
 auction_id uuid not null references public.auctions(id), actor_id uuid not null references auth.users(id),
 request_key uuid not null unique, action text not null, detail jsonb not null, occurred_at timestamptz not null default now()
);
alter table public.fulfillment_desk_activity enable row level security;
revoke all on public.fulfillment_desk_activity from anon,authenticated;

create or replace function public.gather_fulfillment_roster(p_organization uuid,p_auction uuid,p_search text default '',p_page integer default 1)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if p_page<1 or p_page>100000 or length(p_search)>120 then raise exception 'Invalid query'; end if;
 with scoped as (
 select f.id,f.status,f.fulfillment_type,f.desk_revision,f.tracking_reference,f.fulfilled_at,
   i.id as invoice_id,l.id as line_id,i.status as payment_status,i.paid_at,a.title,u.email,
   coalesce(nullif(u.raw_user_meta_data->>'full_name',''),u.email,'Winner') as winner,
   (i.status='paid' and i.paid_at is not null and not exists(select 1 from public.payment_refunds r where r.invoice_id=i.id and r.status in ('pending','succeeded'))) as payment_clear
 from public.winner_invoices i join public.auctions e on e.id=i.auction_id and e.organization_id=p_organization
 join public.winner_invoice_items l on l.invoice_id=i.id
 join public.auction_items a on a.id=l.auction_item_id and a.auction_id=i.auction_id
 left join public.fulfillments f on f.invoice_item_id=l.id
 left join auth.users u on u.id=i.payer_id
 where i.auction_id=p_auction
 ), matched as (select * from scoped where p_search='' or strpos(lower(concat_ws(' ',title,winner,email,invoice_id::text)),lower(p_search))>0),
 paged as (select * from matched order by title,invoice_id,line_id limit 50 offset (p_page-1)*50)
 select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(paged) order by title,invoice_id,line_id) from paged),'[]'::jsonb),
 'total',(select count(*) from matched),'page',p_page,'pageSize',50,
 'counts',(select jsonb_build_object('total',count(*),'completed',count(*) filter(where status='fulfilled'),
 'awaiting',count(*) filter(where status is distinct from 'fulfilled' and status is distinct from 'cancelled'),
 'paymentReview',count(*) filter(where not payment_clear)) from scoped),
 'activity',coalesce((select jsonb_agg(to_jsonb(x) order by occurred_at desc,id) from (
 select d.id,d.action,d.occurred_at,d.actor_id,d.detail->'command'->>'note' as note,a.title
 from public.fulfillment_desk_activity d join public.auctions e on e.id=d.auction_id and e.organization_id=p_organization
 join public.fulfillments f on f.id=d.fulfillment_id join public.winner_invoice_items l on l.id=f.invoice_item_id
 join public.auction_items a on a.id=l.auction_item_id
 where d.auction_id=p_auction order by d.occurred_at desc,d.id limit 30) x),'[]'::jsonb)) into result;
 return result;
end $$;

create or replace function public.gather_fulfillment_command(p_organization uuid,p_auction uuid,p_id uuid,p_actor uuid,p_action text,p_revision integer,p_request uuid,p_note text default '',p_tracking text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare f public.fulfillments%rowtype; i public.winner_invoices%rowtype; prior public.fulfillment_desk_activity%rowtype;
 command jsonb; result jsonb; next_status public.fulfillment_status;
begin
 if p_actor is null or not exists(select 1 from auth.users where id=p_actor) or p_request is null or p_revision<1 or
 p_action not in ('ready','dispatch','complete','correct','note','pickup','delivery') or length(p_note)>1000 or length(p_tracking)>200 or
 (p_action in ('correct','note') and length(btrim(p_note))<5) then raise exception 'Invalid fulfillment command'; end if;
 command:=jsonb_build_object('organization',p_organization,'auction',p_auction,'id',p_id,'actor',p_actor,'action',p_action,'revision',p_revision,'note',p_note,'tracking',p_tracking);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request::text,0));
 select * into prior from public.fulfillment_desk_activity where request_key=p_request;
 if found then
   if prior.detail->'command'<>command then return jsonb_build_object('outcome','request_conflict'); end if;
   return prior.detail->'result';
 end if;
 select wi.* into i from public.winner_invoices wi join public.auctions e on e.id=wi.auction_id and e.organization_id=p_organization
 join public.winner_invoice_items l on l.invoice_id=wi.id join public.auction_items a on a.id=l.auction_item_id and a.auction_id=wi.auction_id
 join public.fulfillments candidate on candidate.invoice_item_id=l.id where candidate.id=p_id and wi.auction_id=p_auction for update of wi;
 if not found then return jsonb_build_object('outcome','not_found'); end if;
 select * into f from public.fulfillments where id=p_id for update;
 -- Serialize changes to existing refund rows; the locked invoice also protects new FK inserts.
 perform 1 from public.payment_refunds where invoice_id=i.id for update;
 if f.fulfillment_type='give_holidays' then return jsonb_build_object('outcome','specialist'); end if;
 if f.desk_revision<>p_revision then return jsonb_build_object('outcome','stale'); end if;
 if p_action<>'note' and (i.status<>'paid' or i.paid_at is null or exists(select 1 from public.payment_refunds where invoice_id=i.id and status in ('pending','succeeded'))) then
 return jsonb_build_object('outcome','payment_blocked'); end if;
 next_status:=f.status;
 if p_action='ready' and f.status='pending' then next_status:='ready';
 elsif p_action in ('pickup','delivery') and f.status in ('pending','ready') then next_status:=f.status;
 elsif p_action='dispatch' and f.status='ready' and f.fulfillment_type='delivery' and length(btrim(p_tracking))>=3 then next_status:='in_progress';
 elsif p_action='complete' and ((f.fulfillment_type='pickup' and f.status='ready') or (f.fulfillment_type='delivery' and f.status='in_progress')) then next_status:='fulfilled';
 elsif p_action='correct' and f.status in ('in_progress','fulfilled') then next_status:='ready';
 elsif p_action<>'note' then return jsonb_build_object('outcome','invalid_transition'); end if;
 update public.fulfillments set status=next_status,desk_revision=desk_revision+1,
   fulfillment_type=case when p_action in ('pickup','delivery') then p_action else fulfillment_type end,
   tracking_reference=case when p_action='dispatch' then btrim(p_tracking) else tracking_reference end,
   fulfilled_at=case when p_action='note' then fulfilled_at when next_status='fulfilled' then clock_timestamp() else null end,
   status_changed_at=case when p_action='note' then status_changed_at else clock_timestamp() end
 where id=f.id returning * into f;
 result:=jsonb_build_object('outcome','saved','status',f.status,'revision',f.desk_revision);
 insert into public.fulfillment_desk_activity(fulfillment_id,auction_id,actor_id,request_key,action,detail)
 values(f.id,p_auction,p_actor,p_request,p_action,jsonb_build_object('command',command,'result',result));
 return result;
end $$;
revoke all on function public.gather_fulfillment_roster(uuid,uuid,text,integer) from public,anon,authenticated;
revoke all on function public.gather_fulfillment_command(uuid,uuid,uuid,uuid,text,integer,uuid,text,text) from public,anon,authenticated;
grant execute on function public.gather_fulfillment_roster(uuid,uuid,text,integer) to service_role;
grant execute on function public.gather_fulfillment_command(uuid,uuid,uuid,uuid,text,integer,uuid,text,text) to service_role;
commit;
