-- Simula cada tipo de usuario con las mismas reglas que la app (rol authenticated + correo en el token).
-- Al final deja todo como estaba (devuelve el dueño provisional del tío y borra el usuario de prueba).
begin;
create temp table r (quien text, clientes int, pagos int, ajustes int, ve_otros int) on commit drop;
grant all on r to authenticated, anon;

set local role authenticated;
set local request.jwt.claims = '{"email":"tio@pendiente.local"}';
insert into r select 'tio (aun no autorizado)', (select count(*) from clients), (select count(*) from payments), (select count(*) from settings), 0;

set local request.jwt.claims = '{"email":"intruso@gmail.com"}';
insert into r select 'intruso con sesion', (select count(*) from clients), (select count(*) from payments), (select count(*) from settings), 0;

reset role;
insert into allowed_users values ('tio-prueba@gmail.com', false);
update clients set owner = 'tio-prueba@gmail.com' where owner = 'tio@pendiente.local';
update payments set owner = 'tio-prueba@gmail.com' where owner = 'tio@pendiente.local';
update settings set owner = 'tio-prueba@gmail.com' where owner = 'tio@pendiente.local';

set local role authenticated;
set local request.jwt.claims = '{"email":"tio-prueba@gmail.com"}';
insert into r select 'tio autorizado', (select count(*) from clients), (select count(*) from payments), (select count(*) from settings),
  (select count(*) from clients where owner <> 'tio-prueba@gmail.com');

do $$ begin
  insert into clients (owner, name, capital, pay_day) values ('tu-correo@gmail.com', 'intento', 1, 1);
  insert into r values ('tio escribe en cuenta del admin: PERMITIDO (mal)', 1, 0, 0, 0);
exception when others then
  insert into r values ('tio escribe en cuenta del admin: bloqueado', 0, 0, 0, 0);
end $$;

set local request.jwt.claims = '{"email":"tu-correo@gmail.com"}';
insert into r select 'daniel (admin)', (select count(*) from clients), (select count(*) from payments), (select count(*) from settings),
  (select count(*) from clients where owner <> 'tu-correo@gmail.com');

reset role;
update clients set owner = 'tio@pendiente.local' where owner = 'tio-prueba@gmail.com';
update payments set owner = 'tio@pendiente.local' where owner = 'tio-prueba@gmail.com';
update settings set owner = 'tio@pendiente.local' where owner = 'tio-prueba@gmail.com';
delete from allowed_users where email = 'tio-prueba@gmail.com';
select string_agg(quien || ': clientes=' || clientes || ' pagos=' || pagos || ' ajustes=' || ajustes || ' de_otros=' || ve_otros, ' || ') as resultado from r;
commit;
