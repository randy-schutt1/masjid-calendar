-- Admins may remove other organizers (never themselves, so there is always one left).
create policy organizers_admin_delete on public.organizers for delete to authenticated
  using (
    user_id <> auth.uid()
    and exists (select 1 from public.organizers o where o.user_id = auth.uid() and o.role = 'admin')
  );
grant delete on public.organizers to authenticated;
