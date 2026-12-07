-- Цена урока у каждого преподавателя, стандартные пакеты 4/8/10/12 и свои пакеты преподавателя.
-- Старые таблицы не удаляются и не переписываются.
--
-- ОТКАТ:
-- drop function if exists public.ng_public_price_board();
-- drop function if exists public.ng_quote_package(uuid, uuid, integer, uuid);
-- drop function if exists public.ng_lesson_amount(numeric, integer, numeric);
-- drop trigger if exists ng_teacher_price_history_trg on public.teacher_prices;
-- drop function if exists public.ng_log_teacher_price();
-- drop table if exists public.teacher_packages;
-- drop table if exists public.teacher_price_history;
-- drop table if exists public.teacher_prices;
-- drop table if exists public.ng_package_discounts;
-- drop table if exists public.ng_standard_packages;

create table if not exists public.teacher_prices (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete cascade,
  price_rub numeric(12,2) not null check (price_rub >= 0),
  is_active boolean not null default true,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists teacher_prices_teacher_subject_uidx
  on public.teacher_prices (teacher_id, coalesce(subject_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table if not exists public.teacher_price_history (
  id uuid primary key default gen_random_uuid(),
  teacher_price_id uuid,
  teacher_id uuid not null,
  subject_id uuid,
  old_price_rub numeric(12,2),
  new_price_rub numeric(12,2),
  is_active boolean,
  changed_by uuid,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.ng_standard_packages (
  lessons_count integer primary key check (lessons_count in (4, 8, 10, 12)),
  title text not null,
  is_active boolean not null default true,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

insert into public.ng_standard_packages (lessons_count, title)
values (4, '4 занятия'), (8, '8 занятий'), (10, '10 занятий'), (12, '12 занятий')
on conflict (lessons_count) do nothing;

create table if not exists public.ng_package_discounts (
  lessons_count integer primary key check (lessons_count between 1 and 200),
  discount_percent numeric(5,2) not null default 0 check (discount_percent >= 0 and discount_percent < 100),
  updated_by uuid,
  updated_at timestamptz not null default now()
);

insert into public.ng_package_discounts (lessons_count, discount_percent)
values (4, 0), (8, 0), (10, 0), (12, 0)
on conflict (lessons_count) do nothing;

create table if not exists public.teacher_packages (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  lessons_count integer not null check (lessons_count between 1 and 200),
  title text not null,
  student_id uuid references public.profiles(id) on delete cascade,
  child_id uuid references public.family_children(id) on delete cascade,
  is_active boolean not null default true,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (student_id is null or child_id is null)
);

create index if not exists teacher_packages_teacher_idx
  on public.teacher_packages (teacher_id, is_active);

alter table public.teacher_prices enable row level security;
alter table public.teacher_price_history enable row level security;
alter table public.ng_standard_packages enable row level security;
alter table public.ng_package_discounts enable row level security;
alter table public.teacher_packages enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'teacher_prices' and policyname = 'teacher_prices_select') then
    create policy teacher_prices_select on public.teacher_prices
      for select to authenticated
      using (is_active or coalesce(public.is_admin(), false) or teacher_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'teacher_prices' and policyname = 'teacher_prices_admin_write') then
    create policy teacher_prices_admin_write on public.teacher_prices
      for all to authenticated
      using (coalesce(public.is_admin(), false))
      with check (coalesce(public.is_admin(), false));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'teacher_price_history' and policyname = 'teacher_price_history_admin') then
    create policy teacher_price_history_admin on public.teacher_price_history
      for select to authenticated
      using (coalesce(public.is_admin(), false));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ng_standard_packages' and policyname = 'ng_standard_packages_select') then
    create policy ng_standard_packages_select on public.ng_standard_packages
      for select to authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ng_standard_packages' and policyname = 'ng_standard_packages_admin') then
    create policy ng_standard_packages_admin on public.ng_standard_packages
      for all to authenticated
      using (coalesce(public.is_admin(), false))
      with check (coalesce(public.is_admin(), false));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ng_package_discounts' and policyname = 'ng_package_discounts_select') then
    create policy ng_package_discounts_select on public.ng_package_discounts
      for select to authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ng_package_discounts' and policyname = 'ng_package_discounts_admin') then
    create policy ng_package_discounts_admin on public.ng_package_discounts
      for all to authenticated
      using (coalesce(public.is_admin(), false))
      with check (coalesce(public.is_admin(), false));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'teacher_packages' and policyname = 'teacher_packages_select') then
    create policy teacher_packages_select on public.teacher_packages
      for select to authenticated
      using (
        coalesce(public.is_admin(), false)
        or teacher_id = auth.uid()
        or (
          is_active and student_id is null and child_id is null
        )
        or (is_active and student_id = auth.uid())
        or (is_active and student_id is not null and public.is_guardian_of(student_id))
        or (is_active and child_id is not null and public.is_parent_of_child(child_id))
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'teacher_packages' and policyname = 'teacher_packages_insert') then
    create policy teacher_packages_insert on public.teacher_packages
      for insert to authenticated
      with check (
        coalesce(public.is_admin(), false)
        or (teacher_id = auth.uid() and public.current_user_role() = 'teacher')
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'teacher_packages' and policyname = 'teacher_packages_update') then
    create policy teacher_packages_update on public.teacher_packages
      for update to authenticated
      using (
        coalesce(public.is_admin(), false)
        or (teacher_id = auth.uid() and public.current_user_role() = 'teacher')
      )
      with check (
        coalesce(public.is_admin(), false)
        or (teacher_id = auth.uid() and public.current_user_role() = 'teacher')
      );
  end if;
end $$;

create or replace function public.ng_log_teacher_price()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.teacher_price_history (teacher_price_id, teacher_id, subject_id, old_price_rub, new_price_rub, is_active, changed_by, note)
    values (new.id, new.teacher_id, new.subject_id, null, new.price_rub, new.is_active, auth.uid(), 'Создание цены');
    return new;
  end if;
  if new.price_rub is distinct from old.price_rub or new.is_active is distinct from old.is_active then
    insert into public.teacher_price_history (teacher_price_id, teacher_id, subject_id, old_price_rub, new_price_rub, is_active, changed_by, note)
    values (new.id, new.teacher_id, new.subject_id, old.price_rub, new.price_rub, new.is_active, auth.uid(), 'Изменение цены');
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

drop trigger if exists ng_teacher_price_history_trg on public.teacher_prices;
create trigger ng_teacher_price_history_trg
  before insert or update on public.teacher_prices
  for each row execute function public.ng_log_teacher_price();

create or replace function public.ng_lesson_amount(p_unit numeric, p_lessons integer, p_discount numeric)
returns numeric
language sql
immutable
as $$
  select round(p_unit * p_lessons * (1 - (coalesce(p_discount, 0) / 100)), 2);
$$;

create or replace function public.ng_quote_package(
  p_teacher_id uuid,
  p_subject_id uuid,
  p_lessons integer,
  p_package_id uuid
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_lessons integer;
  v_subject uuid;
  v_title text;
  v_unit numeric;
  v_discount numeric := 0;
  v_pkg public.teacher_packages%rowtype;
begin
  if p_teacher_id is null then
    return jsonb_build_object('error', 'Не выбран преподаватель.');
  end if;
  if p_package_id is not null then
    select * into v_pkg from public.teacher_packages where id = p_package_id;
    if not found or not coalesce(v_pkg.is_active, false) then
      return jsonb_build_object('error', 'Пакет недоступен.');
    end if;
    if v_pkg.teacher_id <> p_teacher_id then
      return jsonb_build_object('error', 'Пакет принадлежит другому преподавателю.');
    end if;
    v_lessons := v_pkg.lessons_count;
    v_subject := coalesce(v_pkg.subject_id, p_subject_id);
    v_title := v_pkg.title;
  else
    v_lessons := p_lessons;
    v_subject := p_subject_id;
    if not exists (
      select 1 from public.ng_standard_packages s
      where s.lessons_count = v_lessons and s.is_active
    ) then
      return jsonb_build_object('error', 'Такого стандартного пакета нет. Доступны 4, 8, 10 и 12 занятий или пакет преподавателя.');
    end if;
    select title into v_title from public.ng_standard_packages where lessons_count = v_lessons;
  end if;

  if v_lessons is null or v_lessons < 1 or v_lessons > 200 then
    return jsonb_build_object('error', 'Некорректное число занятий.');
  end if;

  select tp.price_rub into v_unit
  from public.teacher_prices tp
  where tp.teacher_id = p_teacher_id and tp.is_active and tp.subject_id is not distinct from v_subject
  limit 1;

  if v_unit is null then
    select tp.price_rub into v_unit
    from public.teacher_prices tp
    where tp.teacher_id = p_teacher_id and tp.is_active and tp.subject_id is null
    limit 1;
  end if;

  if v_unit is null then
    return jsonb_build_object('error', 'Администратор ещё не указал цену этого преподавателя.');
  end if;

  select d.discount_percent into v_discount
  from public.ng_package_discounts d
  where d.lessons_count = v_lessons;
  v_discount := coalesce(v_discount, 0);
  return jsonb_build_object(
    'teacher_id', p_teacher_id,
    'subject_id', v_subject,
    'package_id', p_package_id,
    'title', coalesce(v_title, v_lessons::text || ' занятий'),
    'unit_price', v_unit,
    'lessons', v_lessons,
    'discount_percent', v_discount,
    'amount', public.ng_lesson_amount(v_unit, v_lessons, v_discount)
  );
end;
$$;

create or replace function public.ng_public_price_board()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'discounts', coalesce((select jsonb_object_agg(lessons_count, discount_percent) from public.ng_package_discounts), '{}'::jsonb),
    'standards', coalesce((
      select jsonb_agg(jsonb_build_object('lessons', lessons_count, 'title', title, 'active', is_active) order by lessons_count)
      from public.ng_standard_packages
    ), '[]'::jsonb),
    'teachers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', p.full_name,
        'rates', coalesce((
          select jsonb_agg(jsonb_build_object(
            'subject_id', tp.subject_id,
            'subject', coalesce(s.name, 'Любой предмет преподавателя'),
            'price', tp.price_rub
          ) order by s.name nulls first)
          from public.teacher_prices tp
          left join public.subjects s on s.id = tp.subject_id
          where tp.teacher_id = p.id and tp.is_active
        ), '[]'::jsonb),
        'offers', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', pkg.id,
            'title', pkg.title,
            'lessons', pkg.lessons_count,
            'subject_id', pkg.subject_id,
            'subject', s.name
          ) order by pkg.lessons_count)
          from public.teacher_packages pkg
          left join public.subjects s on s.id = pkg.subject_id
          where pkg.teacher_id = p.id and pkg.is_active and pkg.student_id is null and pkg.child_id is null
        ), '[]'::jsonb)
      ) order by p.full_name)
      from public.profiles p
      where p.role = 'teacher'
        and exists (select 1 from public.teacher_prices tp where tp.teacher_id = p.id and tp.is_active)
    ), '[]'::jsonb)
  );
$$;

grant execute on function public.ng_lesson_amount(numeric, integer, numeric) to anon, authenticated;
grant execute on function public.ng_quote_package(uuid, uuid, integer, uuid) to anon, authenticated;
grant execute on function public.ng_public_price_board() to anon, authenticated;
