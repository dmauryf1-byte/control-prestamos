-- Administrador: puede ver y editar todas las cuentas (supervisión y pruebas). Ejecutar una vez.
alter table allowed_users add column if not exists is_admin boolean not null default false;
update allowed_users set is_admin = true where email = 'tu-correo@gmail.com';

create or replace function is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from allowed_users where email = lower(auth.jwt() ->> 'email') and is_admin)
$$;
grant execute on function is_admin() to authenticated;

drop policy "own rows" on clients;
drop policy "own rows" on payments;
drop policy "own rows" on liquidaciones;
drop policy "own rows" on settings;
drop policy "read self" on allowed_users;
create policy "own rows or admin" on clients for all
  using (is_allowed() and (owner = my_email() or is_admin())) with check (is_allowed() and (owner = my_email() or is_admin()));
create policy "own rows or admin" on payments for all
  using (is_allowed() and (owner = my_email() or is_admin()))
  with check (is_allowed() and (owner = my_email() or is_admin()) and exists (select 1 from clients c where c.id = client_id and c.owner = payments.owner));
create policy "own rows or admin" on liquidaciones for all
  using (is_allowed() and (owner = my_email() or is_admin())) with check (is_allowed() and (owner = my_email() or is_admin()));
create policy "own rows or admin" on settings for all
  using (is_allowed() and (owner = my_email() or is_admin())) with check (is_allowed() and (owner = my_email() or is_admin()));
create policy "read self or admin" on allowed_users for select using (email = my_email() or is_admin());
