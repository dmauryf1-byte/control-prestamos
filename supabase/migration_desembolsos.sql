-- Desembolsos adicionales: un préstamo extra a un cliente se guarda como movimiento en payments con kind = 'desembolso'.
-- Reusa las políticas RLS, el historial (audit) y los permisos de payments. Ejecutar una vez.
alter table payments add column if not exists kind text not null default 'pago' check (kind in ('pago', 'desembolso'));
