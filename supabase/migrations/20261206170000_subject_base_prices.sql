-- Цена предмета, если у преподавателя нет своей.
-- Математика 2000, русский язык 2500, английский 2000.
-- Старые цены преподавателей не затираются.
-- Этот файл новый. Предыдущие миграции не переписывает.
-- На боевую базу отсюда не запускался.
--
-- ОТКАТ:
-- drop function if exists public.ng_quote_package(uuid, uuid, integer, uuid);
-- -- затем верните прежнюю функцию из 20261206151000, если она ещё нужна
-- drop table if exists public.ng_subject_prices;

create table if not exists public.ng_subject_prices (
  subject_id uuid primary key references public.subjects(id) on delete cascade,
  price_rub numeric(12,2) not null check (price_rub >= 0),
  updated_at timestamptz not null default now()
);

alter table public.ng_subject_prices enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'ng_subject_prices' and policyname = 'ng_subject_prices_select'
  ) then
    create policy ng_subject_prices_select on public.ng_subject_prices
      for select to authenticated using (true);
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'ng_subject_prices' and policyname = 'ng_subject_prices_admin'
  ) then
    create policy ng_subject_prices_admin on public.ng_subject_prices
      for all to authenticated
      using (coalesce(public.is_admin(), false))
      with check (coalesce(public.is_admin(), false));
  end if;
end $$;

insert into public.ng_subject_prices (subject_id, price_rub)
select s.id,
  case
    when s.name ilike '%математ%' then 2000
    when s.name ilike '%русск%' then 2500
    when s.name ilike '%англ%' then 2000
  end
from public.subjects s
where s.name ilike '%математ%' or s.name ilike '%русск%' or s.name ilike '%англ%'
on conflict (subject_id) do update
  set price_rub = excluded.price_rub, updated_at = now();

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
  v_name text;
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

  if v_unit is null and v_subject is not null then
    select price_rub into v_unit from public.ng_subject_prices where subject_id = v_subject;
  end if;

  if v_unit is null and v_subject is not null then
    select name into v_name from public.subjects where id = v_subject;
    v_unit := case
      when v_name ilike '%математ%' then 2000
      when v_name ilike '%русск%' then 2500
      when v_name ilike '%англ%' then 2000
      else null
    end;
  end if;

  if v_unit is null then
    return jsonb_build_object('error', 'Для этого предмета цена не задана.');
  end if;

  select d.discount_percent into v_discount
  from public.ng_package_discounts d
  where d.lessons_count = v_lessons and d.discount_percent > 0;
  v_discount := coalesce(v_discount, 0);

  return jsonb_build_object(
    'teacher_id', p_teacher_id,
    'subject_id', v_subject,
    'package_id', p_package_id,
    'title', coalesce(v_title, v_lessons::text || ' занятий'),
    'unit_price', v_unit,
    'lessons', v_lessons,
    'discount_percent', v_discount,
    'amount', public.ng_lesson_amount(v_unit, v_lessons, v_discount),
    'price_source', case when exists (
      select 1 from public.teacher_prices tp
      where tp.teacher_id = p_teacher_id and tp.is_active
        and (tp.subject_id is not distinct from v_subject or tp.subject_id is null)
    ) then 'teacher' else 'subject' end
  );
end;
$$;

grant execute on function public.ng_quote_package(uuid, uuid, integer, uuid) to anon, authenticated;
