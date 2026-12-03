-- =====================================================================
-- Autos Vision · Esquema relacional
-- Catálogos -> modelos -> vehículos -> ventas, con personas, sedes,
-- roles de usuario, RLS e historial de cambios.
-- =====================================================================

create extension if not exists citext with schema extensions;

-- ---------- Roles de la aplicación ----------
create type public.rol_app as enum ('pendiente','lector','editor','admin');

create table public.perfiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  email         text not null unique,
  nombre        text,
  rol           public.rol_app not null default 'pendiente',
  creado_en     timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
comment on table public.perfiles is 'Usuarios de la app y su rol. pendiente = sin acceso hasta que un admin lo apruebe.';

-- Funciones de permiso (security definer para evitar recursión de RLS)
create or replace function public.mi_rol() returns public.rol_app
language sql stable security definer set search_path = public as $$
  select coalesce((select rol from public.perfiles where id = auth.uid()), 'pendiente'::public.rol_app)
$$;
create or replace function public.puede_leer() returns boolean
language sql stable security definer set search_path = public as $$
  select public.mi_rol() in ('lector','editor','admin') $$;
create or replace function public.puede_editar() returns boolean
language sql stable security definer set search_path = public as $$
  select public.mi_rol() in ('editor','admin') $$;
create or replace function public.es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select public.mi_rol() = 'admin' $$;

-- Alta automática del perfil al registrarse
create or replace function public.crear_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfiles(id, email, nombre, rol)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email,'@',1)),
          case when lower(new.email) = 'stareducationalcorporation@gmail.com' then 'admin' else 'pendiente' end::public.rol_app);
  return new;
end $$;
create trigger trg_crear_perfil after insert on auth.users
  for each row execute function public.crear_perfil();

-- Proteger roles: solo admin cambia roles; nunca quedarse sin admin
create or replace function public.proteger_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if new.rol is distinct from old.rol and not public.es_admin() and current_user not in ('postgres','supabase_admin') then
      raise exception 'Solo un administrador puede cambiar roles' using errcode = 'P0001';
    end if;
    if new.id = auth.uid() and new.rol is distinct from old.rol then
      raise exception 'No puedes cambiar tu propio rol' using errcode = 'P0001';
    end if;
    new.email := old.email;  -- el correo se gestiona desde Auth
  end if;
  if (tg_op = 'DELETE' and old.rol = 'admin') or (tg_op = 'UPDATE' and old.rol = 'admin' and new.rol <> 'admin') then
    if (select count(*) from public.perfiles where rol = 'admin' and id <> old.id) = 0 then
      raise exception 'Debe quedar al menos un administrador' using errcode = 'P0001';
    end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger trg_proteger_perfil before update or delete on public.perfiles
  for each row execute function public.proteger_perfil();

-- ---------- Utilidades comunes ----------
create or replace function public.tocar_actualizado() returns trigger
language plpgsql as $$
begin
  new.actualizado_en := now();
  if tg_op = 'INSERT' then new.creado_por := coalesce(new.creado_por, auth.uid()); end if;
  new.actualizado_por := auth.uid();
  return new;
end $$;

-- ---------- Catálogos ----------
create table public.marcas (
  id             smallint generated always as identity primary key,
  nombre         extensions.citext not null unique check (length(trim(nombre)) between 1 and 60),
  pais_origen    text check (pais_origen is null or length(pais_origen) <= 60),
  activo         boolean not null default true,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por     uuid references auth.users(id) on delete set null,
  actualizado_por uuid references auth.users(id) on delete set null
);

create table public.segmentos (
  id             smallint generated always as identity primary key,
  nombre         extensions.citext not null unique check (length(trim(nombre)) between 1 and 40),
  descripcion    text,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por     uuid references auth.users(id) on delete set null,
  actualizado_por uuid references auth.users(id) on delete set null
);

create table public.modelos (
  id             integer generated always as identity primary key,
  marca_id       smallint not null references public.marcas(id) on delete restrict,
  segmento_id    smallint not null references public.segmentos(id) on delete restrict,
  nombre         extensions.citext not null check (length(trim(nombre)) between 1 and 60),
  activo         boolean not null default true,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por     uuid references auth.users(id) on delete set null,
  actualizado_por uuid references auth.users(id) on delete set null,
  unique (marca_id, nombre)
);
create index on public.modelos(segmento_id);

create table public.combustibles (
  id             smallint generated always as identity primary key,
  codigo         text not null unique check (codigo in ('Diesel','Petrol','Hybrid','Electric','Other')),
  nombre         text not null unique,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por     uuid references auth.users(id) on delete set null,
  actualizado_por uuid references auth.users(id) on delete set null
);

create table public.transmisiones (
  id             smallint generated always as identity primary key,
  codigo         text not null unique check (codigo in ('Automatic','Semi-Auto','Manual')),
  nombre         text not null unique,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por     uuid references auth.users(id) on delete set null,
  actualizado_por uuid references auth.users(id) on delete set null
);

-- ---------- Sedes y personas ----------
create table public.sedes (
  id             smallint generated always as identity primary key,
  nombre         extensions.citext not null unique check (length(trim(nombre)) between 2 and 80),
  direccion      text check (direccion is null or length(direccion) <= 200),
  distrito       text check (distrito is null or length(distrito) <= 80),
  telefono       text check (telefono is null or telefono ~ '^[0-9 +()-]{6,20}$'),
  activo         boolean not null default true,
  es_demo        boolean not null default false,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por     uuid references auth.users(id) on delete set null,
  actualizado_por uuid references auth.users(id) on delete set null
);

create table public.vendedores (
  id             integer generated always as identity primary key,
  nombres        text not null check (length(trim(nombres)) between 2 and 80),
  apellidos      text not null check (length(trim(apellidos)) between 2 and 80),
  dni            text unique check (dni is null or dni ~ '^[0-9]{8}$'),
  email          extensions.citext unique check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  telefono       text check (telefono is null or telefono ~ '^[0-9 +()-]{6,20}$'),
  sede_id        smallint not null references public.sedes(id) on delete restrict,
  fecha_ingreso  date,
  activo         boolean not null default true,
  es_demo        boolean not null default false,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  creado_por     uuid references auth.users(id) on delete set null,
  actualizado_por uuid references auth.users(id) on delete set null
);
create index on public.vendedores(sede_id);

create table public.clientes (
  id               integer generated always as identity primary key,
  tipo_documento   text not null default 'DNI' check (tipo_documento in ('DNI','RUC','CE','PASAPORTE')),
  numero_documento text not null,
  nombres          text not null check (length(trim(nombres)) between 2 and 120),
  apellidos        text check (apellidos is null or length(apellidos) <= 120),
  email            extensions.citext check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  telefono         text check (telefono is null or telefono ~ '^[0-9 +()-]{6,20}$'),
  distrito         text check (distrito is null or length(distrito) <= 80),
  es_demo          boolean not null default false,
  creado_en        timestamptz not null default now(),
  actualizado_en   timestamptz not null default now(),
  creado_por       uuid references auth.users(id) on delete set null,
  actualizado_por  uuid references auth.users(id) on delete set null,
  unique (tipo_documento, numero_documento),
  constraint documento_valido check (
    (tipo_documento = 'DNI' and numero_documento ~ '^[0-9]{8}$') or
    (tipo_documento = 'RUC' and numero_documento ~ '^(10|15|17|20)[0-9]{9}$') or
    (tipo_documento in ('CE','PASAPORTE') and numero_documento ~ '^[A-Za-z0-9]{6,12}$'))
);
create index clientes_busqueda on public.clientes using gin (to_tsvector('simple', nombres || ' ' || coalesce(apellidos,'') || ' ' || numero_documento));

-- ---------- Vehículos (inventario) ----------
create table public.vehiculos (
  id              bigint generated always as identity primary key,
  modelo_id       integer not null references public.modelos(id) on delete restrict,
  anio_modelo     smallint not null check (anio_modelo between 1950 and 2100),
  kilometraje     integer not null default 0 check (kilometraje between 0 and 2000000),
  combustible_id  smallint not null references public.combustibles(id) on delete restrict,
  transmision_id  smallint not null references public.transmisiones(id) on delete restrict,
  motor_litros    numeric(3,1) check (motor_litros is null or motor_litros between 0 and 9.9),
  color           text check (color is null or length(color) <= 40),
  vin             text unique check (vin is null or vin ~ '^[A-HJ-NPR-Z0-9]{17}$'),
  placa           text unique check (placa is null or placa ~ '^[A-Z0-9]{3}-?[A-Z0-9]{3}$'),
  sede_id         smallint not null references public.sedes(id) on delete restrict,
  costo_compra    numeric(12,2) check (costo_compra is null or costo_compra >= 0),
  precio_lista    numeric(12,2) check (precio_lista is null or precio_lista > 0),
  fecha_ingreso   date not null default current_date,
  estado          text not null default 'disponible' check (estado in ('disponible','reservado','vendido')),
  notas           text check (notas is null or length(notas) <= 1000),
  es_demo         boolean not null default false,
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  creado_por      uuid references auth.users(id) on delete set null,
  actualizado_por uuid references auth.users(id) on delete set null,
  constraint anio_no_futuro check (anio_modelo <= extract(year from fecha_ingreso)::int + 1)
);
create index on public.vehiculos(modelo_id);
create index on public.vehiculos(sede_id);
create index on public.vehiculos(estado);
create index on public.vehiculos(combustible_id);
create index on public.vehiculos(transmision_id);

-- ---------- Ventas ----------
create table public.ventas (
  id              bigint generated always as identity primary key,
  vehiculo_id     bigint not null unique references public.vehiculos(id) on delete restrict,
  cliente_id      integer not null references public.clientes(id) on delete restrict,
  vendedor_id     integer not null references public.vendedores(id) on delete restrict,
  sede_id         smallint not null references public.sedes(id) on delete restrict,
  fecha_venta     date not null default current_date,
  precio_venta    numeric(12,2) not null check (precio_venta > 0),
  metodo_pago     text not null default 'Contado' check (metodo_pago in ('Contado','Financiado','Leasing','Permuta')),
  notas           text check (notas is null or length(notas) <= 1000),
  es_demo         boolean not null default false,
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  creado_por      uuid references auth.users(id) on delete set null,
  actualizado_por uuid references auth.users(id) on delete set null
);
comment on column public.ventas.vehiculo_id is 'unique: un vehículo solo puede venderse una vez';
create index on public.ventas(cliente_id);
create index on public.ventas(vendedor_id);
create index on public.ventas(sede_id);
create index on public.ventas(fecha_venta);

-- Reglas de negocio de la venta
create or replace function public.validar_venta() returns trigger
language plpgsql security definer set search_path = public as $$
declare v record;
begin
  select * into v from public.vehiculos where id = new.vehiculo_id for update;
  if new.fecha_venta > current_date then
    raise exception 'La fecha de venta no puede ser futura' using errcode = 'P0001';
  end if;
  if new.fecha_venta < v.fecha_ingreso then
    raise exception 'La fecha de venta (%) es anterior al ingreso del vehículo (%)', new.fecha_venta, v.fecha_ingreso using errcode = 'P0001';
  end if;
  if (tg_op = 'INSERT' or new.vendedor_id <> old.vendedor_id) and not exists (select 1 from public.vendedores where id = new.vendedor_id and activo) then
    raise exception 'El vendedor está inactivo' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' and new.vehiculo_id <> old.vehiculo_id then
    update public.vehiculos set estado = 'disponible' where id = old.vehiculo_id;
  end if;
  update public.vehiculos set estado = 'vendido' where id = new.vehiculo_id and estado <> 'vendido';
  return new;
end $$;
create trigger trg_validar_venta before insert or update on public.ventas
  for each row execute function public.validar_venta();

create or replace function public.liberar_vehiculo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.vehiculos set estado = 'disponible' where id = old.vehiculo_id;
  return old;
end $$;
create trigger trg_liberar_vehiculo after delete on public.ventas
  for each row execute function public.liberar_vehiculo();

-- Un vehículo vendido no puede pasar a disponible/reservado mientras tenga venta
create or replace function public.validar_estado_vehiculo() returns trigger
language plpgsql as $$
begin
  if new.estado <> 'vendido' and pg_trigger_depth() = 1 and exists (select 1 from public.ventas where vehiculo_id = new.id) then
    raise exception 'El vehículo tiene una venta registrada; elimina la venta para cambiar su estado' using errcode = 'P0001';
  end if;
  if new.estado = 'vendido' and old.estado <> 'vendido' and pg_trigger_depth() = 1 and not exists (select 1 from public.ventas where vehiculo_id = new.id) then
    raise exception 'Para marcar un vehículo como vendido registra la venta' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger trg_validar_estado_vehiculo before update of estado on public.vehiculos
  for each row execute function public.validar_estado_vehiculo();

-- updated_at / creado_por / actualizado_por
do $$
declare t text;
begin
  foreach t in array array['marcas','segmentos','modelos','combustibles','transmisiones','sedes','vendedores','clientes','vehiculos','ventas'] loop
    execute format('create trigger trg_tocar before insert or update on public.%I for each row execute function public.tocar_actualizado()', t);
  end loop;
end $$;

-- ---------- Historial de cambios ----------
create table public.auditoria (
  id               bigint generated always as identity primary key,
  tabla            text not null,
  registro_id      text not null,
  accion           text not null check (accion in ('INSERT','UPDATE','DELETE')),
  usuario_id       uuid,
  usuario_email    text,
  fecha            timestamptz not null default now(),
  datos_antes      jsonb,
  datos_despues    jsonb,
  campos_cambiados text[]
);
create index on public.auditoria(tabla, registro_id);
create index on public.auditoria(fecha desc);
create index on public.auditoria(usuario_id);

create or replace function public.registrar_auditoria() returns trigger
language plpgsql security definer set search_path = public as $$
declare a jsonb; d jsonb; cambios text[];
begin
  if current_setting('app.sin_auditoria', true) = 'on' then return coalesce(new, old); end if;
  a := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  d := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  if tg_op = 'UPDATE' then
    select array_agg(k) into cambios from jsonb_object_keys(d) k
     where k not in ('actualizado_en','actualizado_por') and d->k is distinct from a->k;
    if cambios is null then return new; end if;
  end if;
  insert into public.auditoria(tabla, registro_id, accion, usuario_id, usuario_email, datos_antes, datos_despues, campos_cambiados)
  values (tg_table_name, coalesce(d->>'id', a->>'id'), tg_op, auth.uid(),
          (select email from public.perfiles where id = auth.uid()), a, d, cambios);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['marcas','segmentos','modelos','combustibles','transmisiones','sedes','vendedores','clientes','vehiculos','ventas','perfiles'] loop
    execute format('create trigger trg_auditoria after insert or update or delete on public.%I for each row execute function public.registrar_auditoria()', t);
  end loop;
end $$;

-- ---------- Seguridad por filas (RLS) ----------
-- Lector: ve todo · Editor: agrega y modifica · Admin: además elimina y gestiona usuarios
do $$
declare t text;
begin
  foreach t in array array['marcas','segmentos','modelos','combustibles','transmisiones','sedes','vendedores','clientes','vehiculos','ventas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy leer on public.%I for select to authenticated using (public.puede_leer())', t);
    execute format('create policy agregar on public.%I for insert to authenticated with check (public.puede_editar())', t);
    execute format('create policy modificar on public.%I for update to authenticated using (public.puede_editar()) with check (public.puede_editar())', t);
    execute format('create policy eliminar on public.%I for delete to authenticated using (public.es_admin())', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

alter table public.perfiles enable row level security;
create policy ver_perfil on public.perfiles for select to authenticated using (id = auth.uid() or public.es_admin());
create policy admin_modifica_perfil on public.perfiles for update to authenticated using (public.es_admin()) with check (public.es_admin());
create policy admin_elimina_perfil on public.perfiles for delete to authenticated using (public.es_admin() and id <> auth.uid());
revoke all on public.perfiles from anon;

alter table public.auditoria enable row level security;
create policy admin_ve_auditoria on public.auditoria for select to authenticated using (public.es_admin());
revoke all on public.auditoria from anon;
revoke insert, update, delete on public.auditoria from authenticated;

-- ---------- Vistas para el dashboard y los listados ----------
create view public.v_ventas with (security_invoker = true) as
select v.id                    as venta_id,
       v.fecha_venta,
       extract(year from v.fecha_venta)::int as anio_venta,
       v.precio_venta,
       v.metodo_pago,
       v.notas,
       v.es_demo,
       ve.id                   as vehiculo_id,
       ve.anio_modelo,
       ve.kilometraje,
       ve.motor_litros,
       ve.costo_compra,
       v.precio_venta - ve.costo_compra as margen,
       (v.fecha_venta - ve.fecha_ingreso) as dias_inventario,
       ma.nombre::text         as marca,
       mo.nombre::text         as modelo,
       sg.nombre::text         as segmento,
       co.codigo               as combustible,
       tr.codigo               as transmision,
       se.id                   as sede_id,
       se.nombre::text         as sede,
       vd.id                   as vendedor_id,
       vd.nombres || ' ' || vd.apellidos as vendedor,
       cl.id                   as cliente_id,
       trim(cl.nombres || ' ' || coalesce(cl.apellidos,'')) as cliente,
       cl.tipo_documento || ' ' || cl.numero_documento as cliente_documento,
       v.actualizado_en
from public.ventas v
join public.vehiculos ve     on ve.id = v.vehiculo_id
join public.modelos mo       on mo.id = ve.modelo_id
join public.marcas ma        on ma.id = mo.marca_id
join public.segmentos sg     on sg.id = mo.segmento_id
join public.combustibles co  on co.id = ve.combustible_id
join public.transmisiones tr on tr.id = ve.transmision_id
join public.sedes se         on se.id = v.sede_id
join public.vendedores vd    on vd.id = v.vendedor_id
join public.clientes cl      on cl.id = v.cliente_id;

create view public.v_vehiculos with (security_invoker = true) as
select ve.*,
       ma.nombre::text || ' ' || mo.nombre::text as vehiculo,
       ma.nombre::text as marca, mo.nombre::text as modelo, sg.nombre::text as segmento,
       co.nombre as combustible, tr.nombre as transmision, se.nombre::text as sede,
       case when ve.estado <> 'vendido' then current_date - ve.fecha_ingreso end as dias_en_stock
from public.vehiculos ve
join public.modelos mo       on mo.id = ve.modelo_id
join public.marcas ma        on ma.id = mo.marca_id
join public.segmentos sg     on sg.id = mo.segmento_id
join public.combustibles co  on co.id = ve.combustible_id
join public.transmisiones tr on tr.id = ve.transmision_id
join public.sedes se         on se.id = ve.sede_id;

create view public.v_modelos with (security_invoker = true) as
select mo.*, ma.nombre::text as marca, sg.nombre::text as segmento,
       (select count(*) from public.vehiculos v where v.modelo_id = mo.id) as vehiculos
from public.modelos mo join public.marcas ma on ma.id = mo.marca_id join public.segmentos sg on sg.id = mo.segmento_id;

create view public.v_vendedores with (security_invoker = true) as
select vd.*, vd.nombres || ' ' || vd.apellidos as nombre_completo, se.nombre::text as sede
from public.vendedores vd join public.sedes se on se.id = vd.sede_id;

create view public.v_clientes with (security_invoker = true) as
select c.*, trim(c.nombres || ' ' || coalesce(c.apellidos,'')) as nombre_completo,
       (select count(*) from public.ventas v where v.cliente_id = c.id) as compras
from public.clientes c;

revoke all on public.v_ventas, public.v_vehiculos, public.v_modelos, public.v_vendedores, public.v_clientes from anon;

-- ---------- Datos base de catálogos ----------
set local app.sin_auditoria = 'on';
insert into public.segmentos(nombre, descripcion) values
 ('Sedán/hatch','Sedanes, hatchbacks y familiares'),('SUV','Todoterrenos y crossovers'),
 ('Lujo/deportivo','Coupés, roadsters, series altas y M'),('Eléctrico','100% eléctricos'),('Otro','Sin clasificar');
insert into public.combustibles(codigo, nombre) values
 ('Diesel','Diésel'),('Petrol','Gasolina'),('Hybrid','Híbrido'),('Electric','Eléctrico'),('Other','Otro (GNV/GLP)');
insert into public.transmisiones(codigo, nombre) values
 ('Automatic','Automática'),('Semi-Auto','Semiautomática'),('Manual','Manual');
