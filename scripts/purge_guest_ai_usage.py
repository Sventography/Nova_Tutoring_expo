"""Inspect or purge ONE bounded batch of settled historical guest AI usage on an approved database."""
import argparse
from datetime import datetime, timezone

import psycopg


# The FK in 20260807203000_guest_ai_quota.sql cascades parent deletion to its
# events. Select at most event_limit events; partially drain an oversized
# eligible account before a later run can remove its parent.
CHECK_CASCADE = """
select count(*) = 1 and bool_and(
  c.convalidated and c.confdeltype = 'c' and
  c.conrelid = 'public.guest_ai_usage_events'::regclass and
  c.confrelid = 'public.guest_ai_usage'::regclass and
  c.conkey = array[(select a.attnum from pg_catalog.pg_attribute a
                    where a.attrelid = c.conrelid and a.attname = 'guest_key_hash')] and
  c.confkey = array[(select a.attnum from pg_catalog.pg_attribute a
                     where a.attrelid = c.confrelid and a.attname = 'guest_key_hash')]
)
from pg_catalog.pg_constraint c where c.contype = 'f' and
  c.confrelid in ('public.guest_ai_usage'::regclass, 'public.guest_ai_usage_events'::regclass)
"""
SELECTION = """
with owners as materialized (
  select u.guest_key_hash
  from public.guest_ai_usage u
  where greatest(u.created_at, u.updated_at, u.last_success_at) < %(cutoff)s
    and u.questions_reserved = 0
    and not exists (
      select from public.guest_ai_usage_events e where e.guest_key_hash = u.guest_key_hash
      and (e.status = 'reserved' or greatest(e.created_at, e.finalized_at) >= %(cutoff)s)
    )
  order by u.updated_at, u.guest_key_hash
  limit %(owner_limit)s
  {locks}
), events as materialized (
  select e.request_id, e.guest_key_hash from public.guest_ai_usage_events e join owners using(guest_key_hash)
  order by e.guest_key_hash, e.created_at, e.request_id limit %(event_limit)s
), complete_owners as materialized (
  select o.guest_key_hash from owners o where not exists (
    select from public.guest_ai_usage_events e where e.guest_key_hash = o.guest_key_hash
      and not exists (select from events batch where batch.request_id = e.request_id)
  )
)
"""
PREVIEW = "select (select count(*) from complete_owners), (select count(*) from events)"
APPLY = """
, partial_deletion as (
  delete from public.guest_ai_usage_events e using events batch
  where e.request_id = batch.request_id
    and not exists (select from complete_owners c where c.guest_key_hash = e.guest_key_hash)
  returning 1
), deleted as (
  delete from public.guest_ai_usage u using complete_owners c
  where c.guest_key_hash = u.guest_key_hash returning 1
)
select (select count(*) from deleted), (select count(*) from events)
"""


def cutoff_date(value):
    try:
        stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as error:
        raise argparse.ArgumentTypeError("Use an ISO date and time with a timezone.") from error
    if stamp.tzinfo is None or stamp >= datetime.now(timezone.utc):
        raise argparse.ArgumentTypeError("The cutoff must specify a timezone and be in the past.")
    return stamp


def run_batch(connection, cutoff, owner_limit=100, event_limit=1000, apply=False):
    if not 1 <= owner_limit <= 500 or not 1 <= event_limit <= 5000:
        raise ValueError("Batch limits must be 1–500 owners and 1–5000 events.")
    if cutoff.tzinfo is None or cutoff >= datetime.now(timezone.utc):
        raise ValueError("Choose an approved past cutoff with a timezone.")
    with connection.transaction():
        mode = "read write" if apply else "read only"
        connection.execute("set transaction isolation level repeatable read, " + mode)
        connection.execute("set local statement_timeout = '30s'")
        connection.execute("set local lock_timeout = '2s'")
        connection.execute("set local row_security = off")  # Reject incomplete visibility.
        if not connection.execute(CHECK_CASCADE).fetchone()[0]:
            raise ValueError("Guest quota relationships have changed. Review retention scope before proceeding.")
        sql = SELECTION.format(locks="for update of u skip locked" if apply else "")
        return connection.execute(sql + (APPLY if apply else PREVIEW), {
            "cutoff": cutoff, "owner_limit": owner_limit, "event_limit": event_limit,
        }).fetchone()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--service", required=True, help="Explicit libpq service name for the approved database")
    parser.add_argument("--cutoff", required=True, type=cutoff_date, help="Owner-approved exclusive activity cutoff")
    parser.add_argument("--owner-limit", type=int, default=100)
    parser.add_argument("--event-limit", type=int, default=1000)
    parser.add_argument("--apply", action="store_true", help="Commit one batch instead of a read-only preview")
    args = parser.parse_args()
    try:
        with psycopg.connect(service=args.service, autocommit=True, connect_timeout=8) as connection:
            owners, events = run_batch(connection, args.cutoff, args.owner_limit, args.event_limit, args.apply)
    except ValueError as error:
        parser.exit(2, str(error) + "\n")
    except psycopg.Error as error:
        parser.exit(1, f"Batch did not complete. Verify the database before retrying (SQLSTATE {error.sqlstate or 'unavailable'}).\n")
    action = "committed" if args.apply else "dry run"
    print(f"{action}: {owners} guest quota records, {events} usage events")


if __name__ == "__main__":
    main()
