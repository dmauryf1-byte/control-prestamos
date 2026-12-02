# Control de Préstamos

App web para administrar préstamos personales con un socio inversionista: registra abonos, calcula intereses mes a mes igual que la hoja de Excel original y arma la liquidación de cada mes (cuánto enviarle al socio y cuánto devuelve).

**Stack:** React 18 + Vite · Supabase (Postgres, Auth con Google y correo, Row Level Security) · Vercel. Todo en plan gratuito.

**Lo destacado**
- Cálculo verificado contra el Excel real con pruebas automáticas (`npm test`).
- Multi-cuenta: cada usuario ve solo sus clientes (RLS por correo) y un rol administrador para supervisar.
- Historial de cambios a prueba de manipulación: triggers en Postgres registran quién creó, cambió o borró cada dato.
- Cabeceras de seguridad (CSP, HSTS, anti-iframe) y diseño pensado primero para el celular.

Las reglas son las de `Control_Prestamos.xlsx`: 10% mensual sobre el saldo, el abono cubre primero el interés (del mes + pendiente), lo que sobra baja capital, el interés no pagado pasa al mes siguiente sin capitalizar. Reparto del interés cobrado: socio 70%, nosotros 30% (15% yo / 15% tío). `npm test` compara contra las 50 filas del Excel.

Periodo = liquidación al socio (día 4 por defecto, editable). Un pago del 5 de nov al 4 de dic entra en la liquidación del 4 de dic.

## 1. Supabase (base de datos + login)
1. Entra a https://supabase.com con tu cuenta de Google → **New project** (región: São Paulo / us-east). Guarda la contraseña de la base.
2. **SQL Editor** → pega `supabase/schema.sql` (cambia el correo por el tuyo) → **Run**. Luego, en orden: `migration_multiuser.sql`, `migration_admin.sql`, `migration_audit.sql`.
3. **Project Settings → API**: copia `Project URL` y la clave `anon public` en el archivo `.env`:
   ```
   VITE_SUPABASE_URL=...
   VITE_SUPABASE_ANON_KEY=...
   ```
4. Solo los correos de la tabla `allowed_users` ven los datos. Para dar acceso a tu tío: SQL Editor → `insert into allowed_users values ('correo@gmail.com');`

## 2. Entrar con Google
1. https://console.cloud.google.com → crea un proyecto → **APIs y servicios → Pantalla de consentimiento OAuth** (Externo, solo nombre y correo).
2. **Credenciales → Crear credenciales → ID de cliente OAuth → Aplicación web**. En *URIs de redireccionamiento autorizados* pega la que te muestra Supabase en **Authentication → Providers → Google** (`https://xxxx.supabase.co/auth/v1/callback`).
3. Copia Client ID y Client Secret en Supabase → Providers → Google → Enable → Save.
4. Supabase → **Authentication → URL Configuration**: *Site URL* = tu URL de Vercel; en *Redirect URLs* agrega también `http://localhost:5173`.

## 3. Correr local
```
npm install
npm run dev     # http://localhost:5173
```

## 4. Publicar en internet (Vercel)
```
npx vercel login
npx vercel --prod
```
En Vercel → proyecto → Settings → Environment Variables agrega `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`, y vuelve a correr `npx vercel --prod`.

## Notas
- Supabase gratis pausa el proyecto tras 7 días sin uso; se reactiva con un clic en el panel.
- No hay backups automáticos en el plan gratis: usa **Liquidación → Exportar a Excel (CSV)** cada mes.

## Varias cuentas (cada quien ve solo lo suyo)
`supabase/migration_multiuser.sql` (ya aplicado) agrega `owner` (correo) a clientes, pagos y liquidaciones; las políticas RLS solo dejan ver/editar filas cuyo `owner` es el correo con el que se entró, y solo si ese correo está en `allowed_users`.
Ajustes por cuenta en `settings`: `socio_day` (31 = liquida a fin de mes, como el Excel), `start_period`, `mi_parte` (0.3) y `split_tio` (dividir mi parte a la mitad).

Clientes de otra cuenta importados de un Excel (script privado en `supabase/privado/`, no se sube a GitHub) están bajo el correo provisional `tio@pendiente.local`. Para activarlos con su correo real:
```sql
begin;
insert into allowed_users values ('CORREO_DEL_TIO');
update settings set owner = 'CORREO_DEL_TIO' where owner = 'tio@pendiente.local';
update clients set owner = 'CORREO_DEL_TIO' where owner = 'tio@pendiente.local';
update payments set owner = 'CORREO_DEL_TIO' where owner = 'tio@pendiente.local';
commit;
```
Si entra con Google, agrégalo también como usuario de prueba en Google Cloud → Google Auth Platform → Público.

## Historial y seguridad
`supabase/migration_audit.sql` (ya aplicado): cada alta, cambio o borrado de clientes, pagos, liquidaciones y ajustes queda en `audit_log` (quién, cuándo, antes y después). Lo escribe la base de datos; nadie puede editarlo ni borrarlo desde la app. Se ve en **Liquidaciones → Historial de cambios**. Si se borra algo por error, el dato completo está en la columna `antes`.
También quita todo acceso sin sesión y el TRUNCATE. `vercel.json` agrega cabeceras de seguridad (CSP, anti-iframe, HSTS).
En Supabase está activo "Confirm email" y apagado el acceso anónimo: no lo cambies, la seguridad por correo depende de eso.
