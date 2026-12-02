-- Pegar completo en Supabase > SQL Editor > Run (una sola vez).

create table allowed_users (email text primary key);

create table settings (
  id int primary key default 1 check (id = 1),
  socio_day int not null default 4 check (socio_day between 1 and 31),
  start_period text not null default '2026-12'   -- primera liquidación al socio (YYYY-MM)
);

create table clients (
  id bigint generated always as identity primary key,
  name text not null,
  capital numeric not null check (capital >= 0),       -- saldo de capital al empezar
  rate numeric not null default 0.10 check (rate >= 0 and rate < 1),
  pay_day int not null check (pay_day between 1 and 31),
  active_from text,                                     -- YYYY-MM, vacío = desde el inicio
  cedula text, phone text, address text, notes text,
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

create table payments (
  id bigint generated always as identity primary key,
  client_id bigint not null references clients(id) on delete cascade,
  amount numeric not null check (amount >= 0),
  paid_on date not null,
  period text not null,                                 -- YYYY-MM de la liquidación a la que pertenece
  note text,
  created_at timestamptz not null default now()
);

create table liquidaciones (
  period text primary key,
  sent_on date,        -- día que se le envió el recaudo al socio
  returned_on date     -- día que el socio devolvió nuestra parte (30%)
);

-- Solo los correos de allowed_users pueden leer/escribir (cualquiera puede crear cuenta, pero no ve nada).
create function is_allowed() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from allowed_users where email = lower(auth.jwt() ->> 'email'))
$$;

-- Data API: solo usuarios con sesión (el RLS de abajo filtra por correo)
grant usage on schema public to authenticated;
grant select on allowed_users to authenticated;
grant select, insert, update, delete on settings, clients, payments, liquidaciones to authenticated;
grant execute on function is_allowed() to authenticated;

alter table allowed_users enable row level security;
alter table settings enable row level security;
alter table clients enable row level security;
alter table payments enable row level security;
alter table liquidaciones enable row level security;

create policy "allowed read self" on allowed_users for select using (is_allowed());
create policy "allowed all" on settings for all using (is_allowed()) with check (is_allowed());
create policy "allowed all" on clients for all using (is_allowed()) with check (is_allowed());
create policy "allowed all" on payments for all using (is_allowed()) with check (is_allowed());
create policy "allowed all" on liquidaciones for all using (is_allowed()) with check (is_allowed());

-- Datos iniciales (ejemplo; cambia el correo por el tuyo)
insert into allowed_users (email) values ('tu-correo@gmail.com');  -- agrega más: insert into allowed_users values ('otro@gmail.com');
insert into settings default values;

insert into clients (name, capital, pay_day) values
  ('Cliente Ejemplo 1', 3000000, 4),
  ('Cliente Ejemplo 2', 2000000, 30),
  ('Cliente Ejemplo 3', 500000, 25);
