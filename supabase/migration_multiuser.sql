-- Cada cuenta (correo) ve y edita solo sus propios datos. Ejecutar una vez, después de schema.sql.

create or replace function my_email() returns text language sql stable as $$
  select lower(auth.jwt() ->> 'email')
$$;
grant execute on function my_email() to authenticated;

-- Dueño de cada fila; lo existente es de Daniel.
alter table clients add column owner text;
alter table payments add column owner text;
alter table liquidaciones add column owner text;
update clients set owner = 'tu-correo@gmail.com';
update payments set owner = 'tu-correo@gmail.com';
update liquidaciones set owner = 'tu-correo@gmail.com';
alter table clients alter column owner set not null, alter column owner set default my_email();
alter table payments alter column owner set not null, alter column owner set default my_email();
alter table liquidaciones alter column owner set not null, alter column owner set default my_email();
alter table liquidaciones drop constraint liquidaciones_pkey, add primary key (owner, period);

-- Ajustes por cuenta: día de liquidación, inicio, % de mi parte y si se divide con el tío.
drop table settings;
create table settings (
  owner text primary key default my_email(),
  socio_day int not null default 4 check (socio_day between 1 and 31),
  start_period text not null default to_char(now(), 'YYYY-MM'),
  mi_parte numeric not null default 0.3 check (mi_parte >= 0 and mi_parte <= 1),
  split_tio boolean not null default false
);
grant select, insert, update on settings to authenticated;
alter table settings enable row level security;
insert into settings (owner, socio_day, start_period, mi_parte, split_tio) values ('tu-correo@gmail.com', 4, '2026-12', 0.3, true);

-- Políticas: solo correos autorizados, y cada uno solo lo suyo.
drop policy "allowed all" on clients;
drop policy "allowed all" on payments;
drop policy "allowed all" on liquidaciones;
create policy "own rows" on clients for all using (is_allowed() and owner = my_email()) with check (is_allowed() and owner = my_email());
create policy "own rows" on payments for all using (is_allowed() and owner = my_email())
  with check (is_allowed() and owner = my_email() and exists (select 1 from clients c where c.id = client_id and c.owner = my_email()));
create policy "own rows" on liquidaciones for all using (is_allowed() and owner = my_email()) with check (is_allowed() and owner = my_email());
create policy "own rows" on settings for all using (is_allowed() and owner = my_email()) with check (is_allowed() and owner = my_email());
drop policy "allowed read self" on allowed_users;
create policy "read self" on allowed_users for select using (email = my_email());

create index on clients (owner);
create index on payments (owner);
