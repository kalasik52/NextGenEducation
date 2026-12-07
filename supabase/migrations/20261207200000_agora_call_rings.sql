-- Кто кого позвал в пробный звонок Agora.
-- Второй человек видит только звонки, адресованные ему.
-- Сертификат Agora сюда не пишется.
--
-- ОТКАТ:
-- drop table if exists public.ng_call_rings;

create table if not exists public.ng_call_rings (
  caller_id uuid not null references public.profiles(id) on delete cascade,
  peer_id uuid not null references public.profiles(id) on delete cascade,
  caller_name text not null default '',
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (caller_id, peer_id)
);

alter table public.ng_call_rings enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ng_call_rings' and policyname = 'ng_call_rings_select') then
    create policy ng_call_rings_select on public.ng_call_rings
      for select to authenticated
      using (caller_id = auth.uid() or peer_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ng_call_rings' and policyname = 'ng_call_rings_insert') then
    create policy ng_call_rings_insert on public.ng_call_rings
      for insert to authenticated
      with check (caller_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ng_call_rings' and policyname = 'ng_call_rings_update') then
    create policy ng_call_rings_update on public.ng_call_rings
      for update to authenticated
      using (caller_id = auth.uid())
      with check (caller_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ng_call_rings' and policyname = 'ng_call_rings_delete') then
    create policy ng_call_rings_delete on public.ng_call_rings
      for delete to authenticated
      using (caller_id = auth.uid());
  end if;
end $$;

grant select, insert, update, delete on public.ng_call_rings to authenticated;
