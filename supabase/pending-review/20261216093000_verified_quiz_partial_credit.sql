-- Pending review only. Compare the installed table and wallet helper first.
-- In staging phase 3 a question stores the spendable amount after debt repayment.
-- The original two-value check rolls back any split between credit and debt.
-- This change leaves the five-coin gross cap, grant rules and ledger unchanged.
begin;
do $review$
declare
  prior text;
begin
  select pg_get_constraintdef(oid) into strict prior
    from pg_constraint
   where conrelid='public.nova_verified_quiz_questions'::regclass
     and conname='nova_verified_quiz_questions_coins_awarded_check'
     and contype='c';
  if prior <> 'CHECK ((coins_awarded = ANY (ARRAY[0, 5])))' then
    raise exception 'Unexpected quiz award constraint. Review the installed version first.';
  end if;
  alter table public.nova_verified_quiz_questions
    drop constraint nova_verified_quiz_questions_coins_awarded_check,
    add constraint nova_verified_quiz_questions_coins_awarded_check
      check (coins_awarded between 0 and 5);
end;
$review$;
commit;
