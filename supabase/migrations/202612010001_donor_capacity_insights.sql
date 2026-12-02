-- Donor Capacity Insights. Capacity signals remain explainable, source-linked,
-- organization-scoped, and separate from authoritative giving records.

create table public.capacity_insight_settings (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  free_enrichment_enabled boolean not null default true,
  paid_enrichment_enabled boolean not null default false,
  monthly_budget_cents integer not null default 0 check (monthly_budget_cents >= 0),
  max_paid_profiles_per_job integer not null default 0 check (max_paid_profiles_per_job >= 0),
  refresh_after_days integer not null default 365 check (refresh_after_days between 30 and 730),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.capacity_profiles (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  supporter_id uuid not null references public.supporters(id) on delete cascade,
  affinity_tier text not null default 'unknown' check (affinity_tier in ('unknown','emerging','engaged','strong')),
  capacity_tier text not null default 'limited_data' check (capacity_tier in ('limited_data','emerging','established','major_gift_prospect')),
  recommended_segment text not null default 'build_relationship' check (recommended_segment in ('build_relationship','cultivate','steward','leadership_outreach')),
  confidence text not null default 'low' check (confidence in ('low','medium','high')),
  affinity_score integer not null default 0 check (affinity_score between 0 and 100),
  capacity_score integer not null default 0 check (capacity_score between 0 and 100),
  summary text not null default '',
  last_free_refresh_at timestamptz,
  last_paid_refresh_at timestamptz,
  next_refresh_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id,supporter_id)
);

create table public.capacity_facts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  supporter_id uuid not null references public.supporters(id) on delete cascade,
  fact_type text not null check (fact_type in ('giving_history','engagement','zip_income_percentile','nonprofit_leadership','homeownership','property_value_band','professional_role','company_size')),
  value jsonb not null default '{}'::jsonb,
  display_label text not null,
  source_type text not null check (source_type in ('gather','irs_soi','irs_990','provider','organizer')),
  source_name text not null,
  source_version text,
  source_url text,
  confidence text not null check (confidence in ('low','medium','high')),
  observed_at timestamptz not null default now(),
  expires_at timestamptz,
  review_status text not null default 'verified' check (review_status in ('candidate','verified','rejected')),
  created_at timestamptz not null default now()
);

create table public.capacity_identity_matches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  supporter_id uuid not null references public.supporters(id) on delete cascade,
  source_type text not null check (source_type in ('irs_990','provider')),
  source_record_id text not null,
  candidate_summary jsonb not null default '{}'::jsonb,
  confidence_score numeric(5,4) not null check (confidence_score between 0 and 1),
  match_reasons text[] not null default '{}',
  review_status text not null default 'candidate' check (review_status in ('candidate','verified','rejected')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (organization_id,supporter_id,source_type,source_record_id)
);

create table public.capacity_enrichment_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  requested_by uuid not null references auth.users(id),
  job_type text not null check (job_type in ('free_refresh','paid_preview','paid_refresh','dataset_import')),
  status text not null default 'queued' check (status in ('queued','processing','completed','partially_completed','failed','cancelled')),
  requested_count integer not null default 0 check (requested_count >= 0),
  processed_count integer not null default 0 check (processed_count >= 0),
  matched_count integer not null default 0 check (matched_count >= 0),
  estimated_cost_cents integer not null default 0 check (estimated_cost_cents >= 0),
  actual_cost_cents integer not null default 0 check (actual_cost_cents >= 0),
  error_summary text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.capacity_provider_calls (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  supporter_id uuid references public.supporters(id) on delete set null,
  job_id uuid references public.capacity_enrichment_jobs(id) on delete set null,
  provider text not null,
  operation text not null,
  request_fingerprint text not null,
  status text not null check (status in ('skipped','succeeded','no_match','failed')),
  cost_cents integer not null default 0 check (cost_cents >= 0),
  provider_reference text,
  error_code text,
  called_at timestamptz not null default now()
);

create table public.capacity_suppressions (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  supporter_id uuid not null references public.supporters(id) on delete cascade,
  suppression_type text not null default 'do_not_enrich' check (suppression_type in ('do_not_enrich','deletion_requested','data_corrected')),
  reason text not null default '',
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (organization_id,supporter_id,suppression_type)
);

create table public.capacity_product_packages (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text not null default '',
  price_cents integer not null check (price_cents >= 0),
  minimum_contacts integer not null default 1 check (minimum_contacts >= 1),
  maximum_contacts integer check (maximum_contacts is null or maximum_contacts >= minimum_contacts),
  included_paid_profiles integer not null default 0 check (included_paid_profiles >= 0),
  duration_days integer not null default 120 check (duration_days between 1 and 730),
  stripe_price_id text,
  status text not null default 'draft' check (status in ('draft','active','retired')),
  effective_at timestamptz not null default now(),
  retired_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Global public-data indexes are server-managed reference data. They are not
-- exposed directly to authenticated clients.
create table public.capacity_zip_statistics (
  zip_code text not null,
  tax_year integer not null,
  returns_count integer not null default 0,
  average_agi_dollars integer,
  high_income_return_share numeric(6,5),
  national_income_percentile integer check (national_income_percentile between 0 and 100),
  source_version text not null,
  source_url text not null,
  imported_at timestamptz not null default now(),
  primary key (zip_code,tax_year)
);

create table public.capacity_nonprofit_leaders (
  id uuid primary key default gen_random_uuid(),
  filing_id text not null,
  ein text not null,
  organization_name text not null,
  person_name text not null,
  normalized_person_name text not null,
  title text not null default '',
  city text,
  state text,
  tax_year integer not null,
  source_url text not null,
  imported_at timestamptz not null default now(),
  unique (filing_id,normalized_person_name,title)
);

create index capacity_profiles_org_tiers_idx on public.capacity_profiles(organization_id,capacity_tier,affinity_tier);
create index capacity_facts_supporter_idx on public.capacity_facts(organization_id,supporter_id,observed_at desc);
create index capacity_matches_review_idx on public.capacity_identity_matches(organization_id,review_status,confidence_score desc);
create index capacity_jobs_org_time_idx on public.capacity_enrichment_jobs(organization_id,created_at desc);
create index capacity_provider_calls_org_time_idx on public.capacity_provider_calls(organization_id,called_at desc);
create index capacity_zip_latest_idx on public.capacity_zip_statistics(zip_code,tax_year desc);
create index capacity_leaders_name_state_idx on public.capacity_nonprofit_leaders(normalized_person_name,state,tax_year desc);

create trigger capacity_settings_updated_at before update on public.capacity_insight_settings for each row execute procedure public.set_updated_at();
create trigger capacity_profiles_updated_at before update on public.capacity_profiles for each row execute procedure public.set_updated_at();
create trigger capacity_packages_updated_at before update on public.capacity_product_packages for each row execute procedure public.set_updated_at();

alter table public.capacity_insight_settings enable row level security;
alter table public.capacity_profiles enable row level security;
alter table public.capacity_facts enable row level security;
alter table public.capacity_identity_matches enable row level security;
alter table public.capacity_enrichment_jobs enable row level security;
alter table public.capacity_provider_calls enable row level security;
alter table public.capacity_suppressions enable row level security;
alter table public.capacity_product_packages enable row level security;
alter table public.capacity_zip_statistics enable row level security;
alter table public.capacity_nonprofit_leaders enable row level security;

do $$ declare table_name text;
begin
  foreach table_name in array array['capacity_insight_settings','capacity_profiles','capacity_facts','capacity_identity_matches','capacity_enrichment_jobs','capacity_provider_calls','capacity_suppressions']
  loop
    execute format('create policy "Organization editors read %1$s" on public.%1$I for select to authenticated using (private.is_organization_member(organization_id, array[''owner'',''admin'',''editor'']::public.organization_role[]))', table_name);
    execute format('create policy "Organization editors manage %1$s" on public.%1$I for all to authenticated using (private.is_organization_member(organization_id, array[''owner'',''admin'',''editor'']::public.organization_role[])) with check (private.is_organization_member(organization_id, array[''owner'',''admin'',''editor'']::public.organization_role[]))', table_name);
  end loop;
end $$;

comment on table public.capacity_profiles is 'Explainable donor affinity and capacity summaries. Never an asserted net-worth record.';
comment on table public.capacity_facts is 'Source-linked signals used to explain capacity profiles. Protected and unrelated demographic attributes are prohibited.';
comment on table public.capacity_product_packages is 'Administrator-configurable package hypotheses. Purchases must snapshot terms rather than relying on mutable rows.';
comment on table public.capacity_zip_statistics is 'Aggregate neighborhood context from IRS SOI ZIP data; never individual income.';
comment on table public.capacity_nonprofit_leaders is 'IRS 990/990-PF leadership reference index for conservative identity matching.';
