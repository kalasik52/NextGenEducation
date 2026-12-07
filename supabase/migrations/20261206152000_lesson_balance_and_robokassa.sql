-- Баланс занятий у конкретного преподавателя, история списаний и снимок цены заказа.
-- Занятие списывается только если урок проведён и посещение подтверждено.
-- Старые абонементы и заказы не пересчитываются.
--
-- ОТКАТ:
-- drop trigger if exists ng_attendance_deduct_trg on public.attendance;
-- drop trigger if exists ng_lesson_deduct_trg on public.lessons;
-- drop function if exists public.ng_try_deduct_for_lesson(uuid);
-- drop function if exists public.ng_admin_adjust_lesson_credit(uuid, integer, text);
-- drop function if exists public.ng_admin_grant_lessons(uuid, uuid, uuid, uuid, integer, text);
-- drop function if exists public.ng_finalize_robokassa_payment(bigint, numeric);
-- drop table if exists public.ng_lesson_ledger;
-- alter table public.ng_payment_orders drop column if exists unit_price_rub;
-- alter table public.ng_payment_orders drop column if exists package_discount_percent;
-- alter table public.ng_payment_orders drop column if exists package_id;
-- alter table public.ng_payment_orders drop column if exists price_snapshot;
-- drop index if exists public.ng_lesson_credits_order_id_uidx;

alter table public.ng_payment_orders
  add column if not exists unit_price_rub numeric(12,2),
  add column if not exists package_discount_percent numeric(5,2),
  add column if not exists package_id uuid,
  add column if not exists price_snapshot jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ng_payment_orders_package_fk') then
    alter table public.ng_payment_orders
      add constraint ng_payment_orders_package_fk
      foreign key (package_id) references public.teacher_packages(id) on delete set null;
  end if;
exception when others then
  raise notice 'Связь заказа с пакетом не добавлена: %', sqlerrm;
end $$;

create table if not exists public.ng_lesson_ledger (
  id uuid primary key default gen_random_uuid(),
  credit_id uuid references public.ng_lesson_credits(id) on delete set null,
  order_id uuid,
  lesson_id uuid references public.lessons(id) on delete set null,
  student_id uuid,
  child_id uuid,
  teacher_id uuid,
  subject_id uuid,
  delta integer not null,
  reason text not null,
  actor_id uuid,
  created_at timestamptz not null default now()
);

create unique index if not exists ng_lesson_ledger_one_deduction_uidx
  on public.ng_lesson_ledger (lesson_id)
  where delta < 0 and lesson_id is not null;

create index if not exists ng_lesson_ledger_student_idx
  on public.ng_lesson_ledger (student_id, created_at desc);

alter table public.ng_lesson_ledger enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ng_lesson_ledger' and policyname = 'ng_lesson_ledger_select') then
    create policy ng_lesson_ledger_select on public.ng_lesson_ledger
      for select to authenticated
      using (
        coalesce(public.is_admin(), false)
        or student_id = auth.uid()
        or (student_id is not null and public.is_guardian_of(student_id))
        or (child_id is not null and public.is_parent_of_child(child_id))
        or (teacher_id = auth.uid() and public.current_user_role() = 'teacher')
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ng_lesson_credits' and policyname = 'ng_lesson_credits_teacher_select') then
    create policy ng_lesson_credits_teacher_select on public.ng_lesson_credits
      for select to authenticated
      using (teacher_id = auth.uid() and public.current_user_role() = 'teacher');
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from public.ng_lesson_credits group by order_id having count(*) > 1
  ) and not exists (
    select 1 from pg_indexes where schemaname = 'public' and indexname = 'ng_lesson_credits_order_id_uidx'
  ) then
    create unique index ng_lesson_credits_order_id_uidx on public.ng_lesson_credits (order_id);
  end if;
end $$;

create or replace function public.ng_finalize_robokassa_payment(p_invoice_id bigint, p_amount numeric)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.ng_payment_orders%rowtype;
begin
  select * into v_order from public.ng_payment_orders where invoice_id = p_invoice_id for update;
  if not found then
    return 'missing';
  end if;
  if abs(coalesce(v_order.amount_rub, 0) - coalesce(p_amount, -1)) > 0.01 then
    return 'amount';
  end if;
  if v_order.status = 'paid' or exists (select 1 from public.ng_lesson_credits where order_id = v_order.id) then
    if v_order.status is distinct from 'paid' then
      update public.ng_payment_orders set status = 'paid', paid_at = coalesce(paid_at, now()) where id = v_order.id;
    end if;
    return 'already';
  end if;
  update public.ng_payment_orders
    set status = 'paid', paid_at = now()
    where id = v_order.id;
  insert into public.ng_lesson_credits (
    order_id, student_id, child_id, subject_id, teacher_id, lessons_total, lessons_remaining
  ) values (
    v_order.id, v_order.student_id, v_order.child_id, v_order.subject_id, v_order.teacher_id,
    v_order.lessons_count, v_order.lessons_count
  );
  insert into public.ng_lesson_ledger (
    credit_id, order_id, student_id, child_id, teacher_id, subject_id, delta, reason
  )
  select id, v_order.id, student_id, child_id, teacher_id, subject_id, lessons_total, 'Оплата подтверждена'
  from public.ng_lesson_credits where order_id = v_order.id;
  perform public.ng_notify_learners(
    v_order.student_id, v_order.child_id, 'payment_credited', 'Оплата зачислена',
    v_order.lessons_count::text || ' занятий добавлены на баланс', 'subscriptions',
    'paid:' || v_order.id::text
  );
  return 'credited';
end;
$$;

revoke all on function public.ng_finalize_robokassa_payment(bigint, numeric) from public, anon, authenticated;
do $$
begin
  grant execute on function public.ng_finalize_robokassa_payment(bigint, numeric) to service_role;
exception when undefined_object then
  raise notice 'Роль service_role не найдена. Выдайте ей право на ng_finalize_robokassa_payment вручную.';
end $$;

create or replace function public.ng_admin_grant_lessons(
  p_teacher_id uuid,
  p_subject_id uuid,
  p_student_id uuid,
  p_child_id uuid,
  p_lessons integer,
  p_reason text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order uuid;
  v_credit uuid;
begin
  if coalesce(public.is_admin(), false) is not true then
    raise exception 'Начислять занятия может только администратор.';
  end if;
  if p_teacher_id is null or (p_student_id is null and p_child_id is null) then
    raise exception 'Выберите преподавателя и ученика или ребёнка.';
  end if;
  if p_lessons is null or p_lessons < 1 or p_lessons > 200 or coalesce(length(trim(p_reason)), 0) < 3 then
    raise exception 'Укажите число занятий и причину.';
  end if;
  insert into public.ng_payment_orders (
    product_name, product_type, buyer_id, student_id, child_id, lessons_count, amount_rub,
    payment_method, status, subject_id, teacher_id, admin_comment, paid_at, package_discount_percent
  ) values (
    'Начисление администратора', 'adjustment', auth.uid(), p_student_id, p_child_id, p_lessons, 0,
    'admin_adjustment', 'paid', p_subject_id, p_teacher_id, trim(p_reason), now(), 0
  ) returning id into v_order;
  insert into public.ng_lesson_credits (
    order_id, student_id, child_id, subject_id, teacher_id, lessons_total, lessons_remaining
  ) values (
    v_order, p_student_id, p_child_id, p_subject_id, p_teacher_id, p_lessons, p_lessons
  ) returning id into v_credit;
  insert into public.ng_lesson_ledger (credit_id, order_id, student_id, child_id, teacher_id, subject_id, delta, reason, actor_id)
  values (v_credit, v_order, p_student_id, p_child_id, p_teacher_id, p_subject_id, p_lessons, trim(p_reason), auth.uid());
  perform public.ng_notify_learners(p_student_id, p_child_id, 'balance', 'Занятия начислены', p_lessons::text || ' занятий', 'subscriptions', 'grant:' || v_credit::text);
  return v_credit;
end;
$$;

create or replace function public.ng_admin_adjust_lesson_credit(
  p_credit_id uuid,
  p_delta integer,
  p_reason text
) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_credit public.ng_lesson_credits%rowtype;
  v_next integer;
begin
  if coalesce(public.is_admin(), false) is not true then
    raise exception 'Менять баланс может только администратор.';
  end if;
  if p_delta is null or p_delta = 0 or coalesce(length(trim(p_reason)), 0) < 3 then
    raise exception 'Укажите изменение и причину.';
  end if;
  select * into v_credit from public.ng_lesson_credits where id = p_credit_id for update;
  if not found then
    raise exception 'Баланс не найден.';
  end if;
  v_next := v_credit.lessons_remaining + p_delta;
  if v_next < 0 then
    raise exception 'Нельзя списать больше, чем осталось.';
  end if;
  update public.ng_lesson_credits
    set lessons_remaining = v_next,
        lessons_total = lessons_total + greatest(p_delta, 0)
    where id = p_credit_id;
  insert into public.ng_lesson_ledger (
    credit_id, order_id, student_id, child_id, teacher_id, subject_id, delta, reason, actor_id
  ) values (
    v_credit.id, v_credit.order_id, v_credit.student_id, v_credit.child_id, v_credit.teacher_id,
    v_credit.subject_id, p_delta, trim(p_reason), auth.uid()
  );
  if v_next <= 2 then
    perform public.ng_notify_learners(
      v_credit.student_id, v_credit.child_id, 'balance_low', 'Занятия заканчиваются',
      'Осталось ' || v_next::text, 'subscriptions', 'low:' || v_credit.id::text || ':' || v_next::text
    );
  end if;
  return v_next;
end;
$$;

grant execute on function public.ng_admin_grant_lessons(uuid, uuid, uuid, uuid, integer, text) to authenticated;
grant execute on function public.ng_admin_adjust_lesson_credit(uuid, integer, text) to authenticated;

create or replace function public.ng_try_deduct_for_lesson(p_lesson_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lesson public.lessons%rowtype;
  v_credit public.ng_lesson_credits%rowtype;
begin
  select * into v_lesson from public.lessons where id = p_lesson_id;
  if not found or v_lesson.status is distinct from 'completed' or v_lesson.teacher_id is null then
    return;
  end if;
  if not exists (
    select 1 from public.attendance
    where lesson_id = p_lesson_id and status in ('present', 'late')
  ) then
    return;
  end if;
  if exists (
    select 1 from public.ng_lesson_ledger
    where lesson_id = p_lesson_id and delta < 0
  ) then
    return;
  end if;

  select * into v_credit
  from public.ng_lesson_credits c
  where c.lessons_remaining > 0
    and c.teacher_id = v_lesson.teacher_id
    and (
      (v_lesson.child_id is not null and c.child_id = v_lesson.child_id)
      or (
        v_lesson.student_id is not null
        and c.student_id = v_lesson.student_id
        and (v_lesson.child_id is null or c.child_id is null or c.child_id = v_lesson.child_id)
      )
    )
  order by case when c.subject_id is not distinct from v_lesson.subject_id then 0 else 1 end, c.created_at
  limit 1
  for update;

  if not found then
    perform public.ng_notify_learners(
      v_lesson.student_id, v_lesson.child_id, 'balance_missing',
      'Занятие проведено, урок не списан',
      'Нет оплаченных занятий у этого преподавателя. Администратор может поправить баланс.',
      'subscriptions', 'nodeduct:' || v_lesson.id::text
    );
    return;
  end if;

  update public.ng_lesson_credits
    set lessons_remaining = lessons_remaining - 1
    where id = v_credit.id;
  insert into public.ng_lesson_ledger (
    credit_id, order_id, lesson_id, student_id, child_id, teacher_id, subject_id, delta, reason, actor_id
  ) values (
    v_credit.id, v_credit.order_id, v_lesson.id, v_lesson.student_id, v_lesson.child_id,
    v_lesson.teacher_id, v_lesson.subject_id, -1, 'Занятие проведено и посещение подтверждено', auth.uid()
  );
  if v_credit.lessons_remaining - 1 <= 2 then
    perform public.ng_notify_learners(
      coalesce(v_lesson.student_id, v_credit.student_id),
      coalesce(v_lesson.child_id, v_credit.child_id),
      'balance_low', 'Занятия заканчиваются',
      'Осталось ' || (v_credit.lessons_remaining - 1)::text || ' у этого преподавателя',
      'subscriptions', 'low:' || v_credit.id::text || ':' || (v_credit.lessons_remaining - 1)::text
    );
  end if;
exception when unique_violation then
  return;
end;
$$;

revoke all on function public.ng_try_deduct_for_lesson(uuid) from public, anon, authenticated;

create or replace function public.ng_attendance_deduct()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    perform public.ng_try_deduct_for_lesson(coalesce(new.lesson_id, old.lesson_id));
  exception when others then
    raise warning 'Списание урока пропущено: %', sqlerrm;
  end;
  return new;
end;
$$;

drop trigger if exists ng_attendance_deduct_trg on public.attendance;
create trigger ng_attendance_deduct_trg
  after insert or update of status on public.attendance
  for each row execute function public.ng_attendance_deduct();

create or replace function public.ng_lesson_status_deduct()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is distinct from 'completed' then
    return new;
  end if;
  begin
    perform public.ng_try_deduct_for_lesson(new.id);
  exception when others then
    raise warning 'Списание урока пропущено: %', sqlerrm;
  end;
  return new;
end;
$$;

drop trigger if exists ng_lesson_deduct_trg on public.lessons;
create trigger ng_lesson_deduct_trg
  after update of status on public.lessons
  for each row execute function public.ng_lesson_status_deduct();
