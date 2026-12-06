-- Уведомления в кабинете.
-- Безопасно для уже существующих данных: новая таблица, старые строки не меняются.
-- Если файл запустить повторно, объекты создаются только когда их ещё нет.
--
-- ОТКАТ:
-- drop trigger if exists ng_homework_notify_trg on public.homework;
-- drop trigger if exists ng_submission_notify_trg on public.homework_submissions;
-- drop trigger if exists ng_grade_notify_trg on public.grades;
-- drop trigger if exists ng_lesson_notify_trg on public.lessons;
-- drop trigger if exists ng_message_notify_trg on public.messages;
-- drop function if exists public.ng_notify_my_upcoming();
-- drop function if exists public.ng_lesson_changed_notify();
-- drop function if exists public.ng_message_notify();
-- drop function if exists public.ng_grade_notify();
-- drop function if exists public.ng_submission_notify();
-- drop function if exists public.ng_homework_notify();
-- drop function if exists public.ng_notify_learners(uuid, uuid, text, text, text, text, text);
-- drop function if exists public.ng_notify(uuid, text, text, text, text, text);
-- drop table if exists public.ng_notifications;

create table if not exists public.ng_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  href text,
  is_read boolean not null default false,
  dedupe_key text,
  created_at timestamptz not null default now()
);

create unique index if not exists ng_notifications_dedupe_uidx
  on public.ng_notifications (user_id, dedupe_key)
  where dedupe_key is not null;

create index if not exists ng_notifications_user_unread_idx
  on public.ng_notifications (user_id, is_read, created_at desc);

alter table public.ng_notifications enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ng_notifications' and policyname = 'ng_notifications_select') then
    create policy ng_notifications_select on public.ng_notifications
      for select to authenticated
      using (user_id = auth.uid() or coalesce(public.is_admin(), false));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ng_notifications' and policyname = 'ng_notifications_update_own') then
    create policy ng_notifications_update_own on public.ng_notifications
      for update to authenticated
      using (user_id = auth.uid())
      with check (user_id = auth.uid());
  end if;
end $$;

create or replace function public.ng_notify(
  p_user_id uuid,
  p_kind text,
  p_title text,
  p_body text,
  p_href text,
  p_dedupe text
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_user_id is null then
    return;
  end if;
  if p_dedupe is null then
    insert into public.ng_notifications (user_id, kind, title, body, href)
    values (p_user_id, p_kind, p_title, p_body, p_href);
  else
    insert into public.ng_notifications (user_id, kind, title, body, href, dedupe_key)
    values (p_user_id, p_kind, p_title, p_body, p_href, p_dedupe)
    on conflict (user_id, dedupe_key) where dedupe_key is not null do nothing;
  end if;
exception when others then
  raise warning 'ng_notify skipped: %', sqlerrm;
end;
$$;

create or replace function public.ng_notify_learners(
  p_student uuid,
  p_child uuid,
  p_kind text,
  p_title text,
  p_body text,
  p_href text,
  p_dedupe text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_parent uuid;
  v_linked uuid;
  v_guardian uuid;
begin
  if p_student is not null then
    perform public.ng_notify(p_student, p_kind, p_title, p_body, p_href, p_dedupe);
    for v_guardian in select guardian_id from public.student_guardians where student_id = p_student loop
      perform public.ng_notify(v_guardian, p_kind, p_title, p_body, p_href, p_dedupe);
    end loop;
  end if;
  if p_child is not null then
    select parent_id, linked_student_id into v_parent, v_linked
    from public.family_children where id = p_child;
    perform public.ng_notify(v_parent, p_kind, p_title, p_body, p_href, p_dedupe);
    if v_linked is not null and v_linked is distinct from p_student then
      perform public.ng_notify_learners(v_linked, null, p_kind, p_title, p_body, p_href, p_dedupe);
    end if;
  end if;
exception when others then
  raise warning 'ng_notify_learners skipped: %', sqlerrm;
end;
$$;

revoke all on function public.ng_notify(uuid, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.ng_notify_learners(uuid, uuid, text, text, text, text, text) from public, anon, authenticated;

create or replace function public.ng_homework_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.ng_notify_learners(
    new.student_id, new.child_id, 'homework_new', 'Новое домашнее задание',
    coalesce(new.title, 'Появилось задание'), 'homework', 'hw:' || new.id::text
  );
  return new;
end;
$$;

drop trigger if exists ng_homework_notify_trg on public.homework;
create trigger ng_homework_notify_trg
  after insert on public.homework
  for each row execute function public.ng_homework_notify();

create or replace function public.ng_submission_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hw public.homework%rowtype;
begin
  if tg_op = 'UPDATE' and new.grade is not distinct from old.grade and new.teacher_feedback is not distinct from old.teacher_feedback then
    return new;
  end if;
  if new.grade is null and coalesce(new.teacher_feedback, '') = '' then
    return new;
  end if;
  select * into v_hw from public.homework where id = new.homework_id;
  perform public.ng_notify_learners(
    coalesce(new.student_id, v_hw.student_id),
    coalesce(new.child_id, v_hw.child_id),
    'homework_graded',
    'Работа проверена',
    coalesce(v_hw.title, 'Домашнее задание') || case when new.grade is null then '' else ': оценка ' || new.grade::text end,
    'homework',
    'graded:' || new.id::text || ':' || coalesce(new.grade::text, '') || ':' || md5(coalesce(new.teacher_feedback, ''))
  );
  return new;
end;
$$;

drop trigger if exists ng_submission_notify_trg on public.homework_submissions;
create trigger ng_submission_notify_trg
  after insert or update of grade, teacher_feedback on public.homework_submissions
  for each row execute function public.ng_submission_notify();

create or replace function public.ng_grade_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.ng_notify_learners(
    new.student_id, new.child_id, 'grade_new', 'Новая оценка',
    'Оценка ' || new.grade::text, 'grades', 'grade:' || new.id::text
  );
  return new;
end;
$$;

drop trigger if exists ng_grade_notify_trg on public.grades;
create trigger ng_grade_notify_trg
  after insert on public.grades
  for each row execute function public.ng_grade_notify();

create or replace function public.ng_lesson_changed_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text := case when tg_op = 'INSERT' then 'Новое занятие' else 'Изменение в расписании' end;
begin
  if tg_op = 'UPDATE' and new.starts_at is not distinct from old.starts_at and new.status is not distinct from old.status then
    return new;
  end if;
  perform public.ng_notify_learners(
    new.student_id, new.child_id, 'schedule_change', v_title,
    to_char(new.starts_at at time zone 'Europe/Moscow', 'DD.MM.YYYY HH24:MI') || ' · ' || coalesce(new.status, ''),
    'schedule',
    'lesson:' || new.id::text || ':' || new.starts_at::text || ':' || coalesce(new.status, '')
  );
  if new.teacher_id is not null then
    perform public.ng_notify(new.teacher_id, 'schedule_change', v_title, 'Проверьте расписание на сегодня.', 'schedule', 'lesson-teacher:' || new.id::text || ':' || new.starts_at::text);
  end if;
  return new;
end;
$$;

drop trigger if exists ng_lesson_notify_trg on public.lessons;
create trigger ng_lesson_notify_trg
  after insert or update of starts_at, status on public.lessons
  for each row execute function public.ng_lesson_changed_notify();

create or replace function public.ng_message_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member uuid;
begin
  for v_member in
    select user_id from public.conversation_members
    where conversation_id = new.conversation_id and user_id is distinct from new.sender_id
  loop
    perform public.ng_notify(v_member, 'message_new', 'Новое сообщение', left(coalesce(new.content, ''), 160), 'messages', null);
  end loop;
  return new;
end;
$$;

drop trigger if exists ng_message_notify_trg on public.messages;
create trigger ng_message_notify_trg
  after insert on public.messages
  for each row execute function public.ng_message_notify();

create or replace function public.ng_notify_my_upcoming()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_lesson public.lessons%rowtype;
  v_count integer := 0;
begin
  if v_user is null then
    return 0;
  end if;
  for v_lesson in
    select * from public.lessons
    where status = 'scheduled'
      and starts_at > now()
      and starts_at < now() + interval '36 hours'
      and (
        student_id = v_user
        or teacher_id = v_user
        or (student_id is not null and public.is_guardian_of(student_id))
        or (child_id is not null and public.is_parent_of_child(child_id))
      )
  loop
    perform public.ng_notify(
      v_user, 'lesson_upcoming', 'Скоро занятие',
      to_char(v_lesson.starts_at at time zone 'Europe/Moscow', 'DD.MM.YYYY HH24:MI'),
      'schedule',
      'upcoming:' || v_lesson.id::text || ':' || to_char(v_lesson.starts_at, 'YYYYMMDDHH24')
    );
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

grant execute on function public.ng_notify_my_upcoming() to authenticated;
