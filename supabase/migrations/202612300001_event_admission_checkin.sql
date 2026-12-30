-- Sandbox first. Service-only, scoped arrival desk; no payment/inventory changes.
begin;

alter table public.ticket_checkin_events drop constraint if exists ticket_checkin_events_action_check;
alter table public.ticket_checkin_events add constraint ticket_checkin_events_action_check
  check (action in ('checked_in','duplicate_scan','reentry','voided','checkin_undone','admission_denied'));
alter table public.ticket_checkin_events add column if not exists request_key uuid;
create unique index if not exists ticket_checkin_request_key on public.ticket_checkin_events(request_key) where request_key is not null;

create or replace function public.gather_admission_roster(
  p_organization uuid, p_auction uuid, p_search text default '', p_filter text default 'all', p_page integer default 1
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if p_page < 1 or p_page > 100000 or length(p_search)>120 or p_filter not in ('all','ready','checked_in','blocked') then
    raise exception 'Invalid roster query';
  end if;
  with scoped as (
    select t.id,t.ticket_number,t.attendee_name,t.attendee_email,t.status,t.checked_in_at,t.updated_at,
      o.purchaser_name,o.purchaser_email,o.status as order_status,
      case when t.status='active' and t.checked_in_at is null and o.status in ('paid','complimentary','partially_refunded') then 'ready'
        when t.status='checked_in' and t.checked_in_at is not null and o.status in ('paid','complimentary','partially_refunded') then 'checked_in'
        else 'blocked' end as eligibility
    from public.event_tickets t join public.ticket_orders o on o.id=t.order_id
      and o.organization_id=t.organization_id and o.auction_id=t.auction_id
    where t.organization_id=p_organization and t.auction_id=p_auction
  ), matched as (
    select * from scoped where (p_filter='all' or eligibility=p_filter) and
      (p_search='' or strpos(lower(concat_ws(' ',ticket_number,attendee_name,attendee_email,purchaser_name,purchaser_email)),lower(p_search))>0)
  ), paged as (select * from matched order by ticket_number,id limit 50 offset (p_page-1)*50)
  select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(paged) order by ticket_number,id) from paged),'[]'::jsonb),
    'total',(select count(*) from matched),'page',p_page,'pageSize',50,
    'activity',coalesce((select jsonb_agg(to_jsonb(a) order by a.occurred_at desc,a.id) from (
      select e.id,e.action,e.occurred_at,e.performed_by,t.ticket_number,e.metadata->'command'->>'reason' as reason
      from public.ticket_checkin_events e join public.event_tickets t on t.id=e.ticket_id
      where e.auction_id=p_auction and t.auction_id=p_auction and t.organization_id=p_organization
      order by e.occurred_at desc,e.id limit 30
    ) a),'[]'::jsonb),
    'counts',(select jsonb_build_object('total',count(*),'ready',count(*) filter(where eligibility='ready'),
      'checked_in',count(*) filter(where eligibility='checked_in'),'blocked',count(*) filter(where eligibility='blocked')) from scoped)) into result;
  return result;
end $$;

create or replace function public.gather_admission_command(
  p_organization uuid,p_auction uuid,p_ticket uuid,p_actor uuid,p_action text,
  p_expected timestamptz,p_request uuid,p_reason text default ''
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t public.event_tickets%rowtype; o public.ticket_orders%rowtype;
  prior public.ticket_checkin_events%rowtype;
  command jsonb; outcome text; audit_action text; result jsonb;
begin
  if p_action not in ('check_in','undo') or p_request is null or p_expected is null or
    p_actor is null or not exists(select 1 from auth.users where id=p_actor) or
    length(p_reason)>500 or (p_action='undo' and length(btrim(p_reason))<5) then
    raise exception 'Invalid admission command';
  end if;
  command := jsonb_build_object('organization',p_organization,'auction',p_auction,'ticket',p_ticket,
    'actor',p_actor,'action',p_action,'expected',p_expected,'reason',p_reason);
  -- Serialize retries before checking the globally unique request key.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request::text,0));
  select * into prior from public.ticket_checkin_events where request_key=p_request;
  if found then
    if prior.metadata->'command' <> command then return jsonb_build_object('outcome','request_conflict'); end if;
    return prior.metadata->'result';
  end if;
  -- Parent-first lock order matches payment completion. Recheck both scopes after locking.
  select * into t from public.event_tickets where id=p_ticket and organization_id=p_organization and auction_id=p_auction;
  if not found then return jsonb_build_object('outcome','not_found'); end if;
  select * into o from public.ticket_orders where id=t.order_id and organization_id=p_organization and auction_id=p_auction for update;
  if not found then return jsonb_build_object('outcome','not_found'); end if;
  select * into t from public.event_tickets where id=p_ticket and order_id=o.id and organization_id=p_organization and auction_id=p_auction for update;
  if not found then return jsonb_build_object('outcome','not_found'); end if;

  if o.status not in ('paid','complimentary','partially_refunded') or t.status not in ('active','checked_in') or
    (t.status='active' and t.checked_in_at is not null) or (t.status='checked_in' and t.checked_in_at is null) then
    outcome:='blocked'; audit_action:='admission_denied';
  elsif p_action='check_in' and t.status='checked_in' then
    outcome:='already_checked_in'; audit_action:='duplicate_scan';
  elsif t.updated_at<>p_expected then
    return jsonb_build_object('outcome','stale');
  elsif p_action='check_in' then
    update public.event_tickets set status='checked_in',checked_in_at=clock_timestamp(),checked_in_by=p_actor,updated_at=clock_timestamp() where id=t.id returning * into t;
    outcome:='checked_in'; audit_action:='checked_in';
  elsif t.status='checked_in' then
    update public.event_tickets set status='active',checked_in_at=null,checked_in_by=null,updated_at=clock_timestamp() where id=t.id returning * into t;
    outcome:='undone'; audit_action:='checkin_undone';
  else
    return jsonb_build_object('outcome','stale');
  end if;
  result:=jsonb_build_object('outcome',outcome,'ticketNumber',t.ticket_number,'checkedInAt',t.checked_in_at,'updatedAt',t.updated_at);
  insert into public.ticket_checkin_events(ticket_id,auction_id,action,performed_by,request_key,metadata)
    values(t.id,p_auction,audit_action,p_actor,p_request,jsonb_build_object('command',command,'result',result));
  return result;
end $$;

revoke all on function public.gather_admission_roster(uuid,uuid,text,text,integer) from public,anon,authenticated;
revoke all on function public.gather_admission_command(uuid,uuid,uuid,uuid,text,timestamptz,uuid,text) from public,anon,authenticated;
grant execute on function public.gather_admission_roster(uuid,uuid,text,text,integer) to service_role;
grant execute on function public.gather_admission_command(uuid,uuid,uuid,uuid,text,timestamptz,uuid,text) to service_role;
commit;
