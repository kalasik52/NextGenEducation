-- Доступ к файлам домашних заданий в закрытом хранилище ng-education-files.
-- Старые правила не отключаются. Добавляются только новые, если таких имён ещё нет.
--
-- ОТКАТ:
-- drop policy if exists ng_files_homework_insert_own on storage.objects;
-- drop policy if exists ng_files_materials_insert_own on storage.objects;
-- drop policy if exists ng_files_homework_read on storage.objects;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'ng_files_homework_insert_own'
  ) then
    create policy ng_files_homework_insert_own on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'ng-education-files'
        and (storage.foldername(name))[1] = 'homework'
        and (storage.foldername(name))[2] = auth.uid()::text
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'ng_files_materials_insert_own'
  ) then
    create policy ng_files_materials_insert_own on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'ng-education-files'
        and (storage.foldername(name))[1] = 'materials'
        and (storage.foldername(name))[2] = auth.uid()::text
        and (coalesce(public.is_admin(), false) or public.current_user_role() = 'teacher')
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'ng_files_homework_read'
  ) then
    create policy ng_files_homework_read on storage.objects
      for select to authenticated
      using (
        bucket_id = 'ng-education-files'
        and (
          coalesce(public.is_admin(), false)
          or (
            (storage.foldername(name))[1] in ('homework', 'materials', 'avatars')
            and (storage.foldername(name))[2] = auth.uid()::text
          )
          or (
            (storage.foldername(name))[1] in ('homework', 'materials')
            and exists (
              select 1 from public.homework h
              where h.teacher_id = auth.uid()
                and position(h.id::text in name) > 0
            )
          )
          or (
            (storage.foldername(name))[1] = 'homework'
            and exists (
              select 1 from public.homework h
              where position(h.id::text in name) > 0
                and (
                  (h.student_id is not null and public.is_guardian_of(h.student_id))
                  or (h.child_id is not null and public.is_parent_of_child(h.child_id))
                  or h.student_id = auth.uid()
                )
            )
          )
        )
      );
  end if;
end $$;
