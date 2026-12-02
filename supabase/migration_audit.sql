-- Historial: cada insert/update/delete en clientes, pagos, liquidaciones y ajustes queda anotado
-- (quién, cuándo, antes y después). Solo lo escribe la base de datos; nadie puede editarlo ni borrarlo.
create table if not exists audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor text not null,
  owner text,
  tabla text not null,
  accion text not null,
  antes jsonb,
  despues jsonb
);
create index if not exists audit_log_owner_at on audit_log (owner, at desc);
alter table audit_log enable row level security;
revoke all on audit_log from anon, authenticated;
grant select on audit_log to authenticated;
drop policy if exists "read own or admin" on audit_log;
create policy "read own or admin" on audit_log for select using (is_allowed() and (owner = my_email() or is_admin()));

create or replace function audit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into audit_log (actor, owner, tabla, accion, antes, despues)
  values (coalesce(my_email(), current_user), coalesce(to_jsonb(new) ->> 'owner', to_jsonb(old) ->> 'owner'),
          tg_table_name, tg_op, to_jsonb(old), to_jsonb(new));
  return null;
end $$;
revoke execute on function audit() from public, anon, authenticated;

drop trigger if exists audit on clients;       create trigger audit after insert or update or delete on clients       for each row execute function audit();
drop trigger if exists audit on payments;      create trigger audit after insert or update or delete on payments      for each row execute function audit();
drop trigger if exists audit on liquidaciones; create trigger audit after insert or update or delete on liquidaciones for each row execute function audit();
drop trigger if exists audit on settings;      create trigger audit after insert or update or delete on settings      for each row execute function audit();

-- Endurecer permisos: sin sesión no hay acceso a nada; TRUNCATE no lo cubre RLS, así que se quita.
revoke all on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
revoke insert, update, delete on allowed_users from authenticated;
