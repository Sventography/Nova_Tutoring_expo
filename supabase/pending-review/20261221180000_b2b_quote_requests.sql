-- Pending review only. Do not apply this file from the app or a deploy.
-- Creates the Night Studio institutional quote-request table used by
-- POST /api/b2b/quote-request. Flask inserts with the service role.
-- Anon and authenticated clients have no read or write access.
-- Apply only with Eric's approval. This file is not a live migration.

begin;

create table if not exists public.b2b_quote_requests (
  id uuid primary key default gen_random_uuid(),
  request_id text not null unique,
  status text not null default 'received',
  organization_name text not null,
  organization_type text not null,
  contact_name text not null,
  contact_email text not null,
  contact_phone text,
  contact_role text,
  billing_method text not null,
  po_number text,
  notes text,
  request_type text not null default 'quote',
  src text,
  student_seats integer not null,
  teacher_admin_seats integer not null default 0,
  print_softcover integer not null default 0,
  print_hardcover integer not null default 0,
  print_kits integer not null default 0,
  shipping_address jsonb,
  quote jsonb not null,
  estimated_total_cents integer not null,
  created_at timestamptz not null default now(),
  constraint b2b_quote_requests_request_id_check check (request_id ~ '^b2b_[0-9a-f]{24}$'),
  constraint b2b_quote_requests_status_check check (status in ('received', 'reviewing', 'quoted', 'closed')),
  constraint b2b_quote_requests_org_name_check check (char_length(organization_name) between 2 and 200),
  constraint b2b_quote_requests_org_type_check check (
    organization_type in (
      'school', 'district', 'university', 'tutoring_center',
      'music_studio', 'art_studio', 'business', 'other'
    )
  ),
  constraint b2b_quote_requests_contact_name_check check (char_length(contact_name) between 2 and 120),
  constraint b2b_quote_requests_contact_email_check check (
    char_length(contact_email) between 3 and 254
    and contact_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  constraint b2b_quote_requests_phone_check check (contact_phone is null or char_length(contact_phone) <= 32),
  constraint b2b_quote_requests_role_check check (contact_role is null or char_length(contact_role) <= 80),
  constraint b2b_quote_requests_billing_check check (billing_method in ('invoice', 'ach', 'po')),
  constraint b2b_quote_requests_po_check check (
    (billing_method <> 'po' and (po_number is null or char_length(po_number) <= 64))
    or (billing_method = 'po' and po_number is not null and char_length(po_number) between 1 and 64)
  ),
  constraint b2b_quote_requests_notes_check check (notes is null or char_length(notes) <= 2000),
  constraint b2b_quote_requests_request_type_check check (request_type in ('quote', 'purchase')),
  constraint b2b_quote_requests_src_check check (src is null or char_length(src) <= 80),
  constraint b2b_quote_requests_seats_check check (student_seats between 10 and 100000),
  constraint b2b_quote_requests_staff_seats_check check (teacher_admin_seats between 0 and 100000),
  constraint b2b_quote_requests_print_check check (
    print_softcover between 0 and 100000
    and print_hardcover between 0 and 100000
    and print_kits between 0 and 100000
  ),
  constraint b2b_quote_requests_total_check check (estimated_total_cents >= 0)
);

create index if not exists b2b_quote_requests_created_idx
  on public.b2b_quote_requests (created_at desc);

create index if not exists b2b_quote_requests_email_created_idx
  on public.b2b_quote_requests (contact_email, created_at desc);

alter table public.b2b_quote_requests enable row level security;
alter table public.b2b_quote_requests force row level security;

revoke all on table public.b2b_quote_requests from public, anon, authenticated;
grant select, insert on table public.b2b_quote_requests to service_role;

comment on table public.b2b_quote_requests is
  'Night Studio institutional quote requests. Server inserts only; no anon or authenticated access.';

commit;
