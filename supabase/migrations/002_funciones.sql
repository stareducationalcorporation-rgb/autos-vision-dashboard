-- =====================================================================
-- Autos Vision · Funciones: datos del dashboard, importación masiva y carga demo
-- =====================================================================

-- Datos compactos para el dashboard (respeta RLS: security invoker)
create or replace function public.datos_dashboard() returns json
language sql stable security invoker set search_path = public as $$
  select coalesce(json_agg(json_build_array(
           modelo, anio_modelo, precio_venta, transmision, kilometraje, combustible,
           motor_litros, segmento, fecha_venta, sede, vendedor, costo_compra, dias_inventario, marca)), '[]'::json)
  from public.v_ventas
$$;
revoke execute on function public.datos_dashboard() from anon, public;
grant execute on function public.datos_dashboard() to authenticated;

-- Importación masiva (todo o nada). Cada fila crea un vehículo vendido y su venta.
-- filas: [{marca, modelo, segmento, anio, precio, km, combustible, transmision, motor, fecha_venta}]
create or replace function public.importar_ventas(filas jsonb, p_sede_id smallint, p_vendedor_id integer, p_cliente_id integer)
returns integer
language plpgsql security definer set search_path = public as $$
declare f jsonb; v_marca smallint; v_seg smallint; v_mod integer; v_veh bigint; n integer := 0;
        v_fecha date; v_comb smallint; v_trans smallint;
begin
  if not public.puede_editar() then
    raise exception 'No tienes permiso para importar' using errcode = '42501';
  end if;
  if jsonb_typeof(filas) <> 'array' or jsonb_array_length(filas) = 0 then
    raise exception 'No hay filas para importar' using errcode = 'P0001';
  end if;
  if jsonb_array_length(filas) > 5000 then
    raise exception 'Máximo 5,000 filas por lote' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.sedes where id = p_sede_id) then raise exception 'Sede no válida' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.vendedores where id = p_vendedor_id and activo) then raise exception 'Vendedor no válido o inactivo' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.clientes where id = p_cliente_id) then raise exception 'Cliente no válido' using errcode = 'P0001'; end if;

  for f in select * from jsonb_array_elements(filas) loop
    n := n + 1;
    begin
      insert into public.marcas(nombre) values (coalesce(nullif(trim(f->>'marca'),''),'BMW')) on conflict (nombre) do nothing;
      select id into v_marca from public.marcas where nombre = coalesce(nullif(trim(f->>'marca'),''),'BMW');
      select id into v_seg from public.segmentos where nombre = coalesce(nullif(f->>'segmento',''),'Otro');
      if v_seg is null then select id into v_seg from public.segmentos where nombre = 'Otro'; end if;
      insert into public.modelos(marca_id, segmento_id, nombre) values (v_marca, v_seg, trim(f->>'modelo')) on conflict (marca_id, nombre) do nothing;
      select id into v_mod from public.modelos where marca_id = v_marca and nombre = trim(f->>'modelo');
      select id into v_comb from public.combustibles where codigo = coalesce(nullif(f->>'combustible',''),'Other');
      select id into v_trans from public.transmisiones where codigo = coalesce(nullif(f->>'transmision',''),'Automatic');
      v_fecha := coalesce(nullif(f->>'fecha_venta','')::date, current_date);
      insert into public.vehiculos(modelo_id, anio_modelo, kilometraje, combustible_id, transmision_id, motor_litros, sede_id, fecha_ingreso, estado)
        values (v_mod, (f->>'anio')::smallint, coalesce((f->>'km')::numeric,0)::integer, v_comb, v_trans, nullif(f->>'motor','')::numeric, p_sede_id, v_fecha, 'disponible')
        returning id into v_veh;
      insert into public.ventas(vehiculo_id, cliente_id, vendedor_id, sede_id, fecha_venta, precio_venta, notas)
        values (v_veh, p_cliente_id, p_vendedor_id, p_sede_id, v_fecha, (f->>'precio')::numeric, 'Importado');
    exception when others then
      raise exception 'Fila %: %', n, sqlerrm using errcode = 'P0001';
    end;
  end loop;
  return n;
end $$;
revoke execute on function public.importar_ventas(jsonb, smallint, integer, integer) from anon, public;
grant execute on function public.importar_ventas(jsonb, smallint, integer, integer) to authenticated;

-- Carga demo (solo la ejecuta el dueño de la base, no los usuarios de la app)
create or replace function public.cargar_demo(datos jsonb) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare v_marca smallint; sedes_ids smallint[]; vend_ids integer[]; cli_ids integer[];
        base_veh bigint; base_ven bigint; nfilas integer;
        nombres text[] := array['José','Luis','Carlos','Jorge','Miguel','Juan','Ricardo','Fernando','Diego','Andrés','Daniel','Alejandro','Renzo','Gonzalo','Martín','Óscar','Raúl','Víctor','María','Rosa','Carmen','Ana','Lucía','Patricia','Gabriela','Claudia','Sofía','Valeria','Andrea','Milagros','Fiorella','Karina','Paola','Daniela','Lorena','Silvia'];
        apellidos text[] := array['Quispe','Flores','Sánchez','Rodríguez','García','Rojas','Díaz','Torres','Ramírez','Mendoza','Chávez','Castillo','Vásquez','Gonzales','Huamán','Salazar','Romero','Espinoza','Vargas','Cruz','Ríos','Paredes','Medina','Herrera','Gutiérrez','Aguilar','Cáceres','Zapata','Palacios','Benavides','Montoya','Navarro','Valdivia','Ugarte','Arias','Del Solar'];
        distritos text[] := array['Miraflores','San Isidro','Surco','La Molina','San Borja','Barranco','Jesús María','Magdalena','San Miguel','Lince','Pueblo Libre','Chorrillos','Los Olivos','San Juan de Lurigancho','Ate','Surquillo'];
begin
  if exists (select 1 from public.ventas where es_demo) then
    return 'Los datos demo ya estaban cargados';
  end if;
  perform set_config('app.sin_auditoria','on',true);
  perform setseed(0.2026);

  insert into public.marcas(nombre, pais_origen) values ('BMW','Alemania') on conflict (nombre) do nothing;
  select id into v_marca from public.marcas where nombre = 'BMW';
  insert into public.modelos(marca_id, segmento_id, nombre)
    select v_marca, s.id, m.value
    from jsonb_array_elements_text(datos->'models') m
    join public.segmentos s on s.nombre = datos->'segs'->>m.value
  on conflict (marca_id, nombre) do nothing;

  insert into public.sedes(nombre, direccion, distrito, telefono, es_demo) values
    ('Sede Surquillo (demo)','Av. República de Panamá 4500','Surquillo','014445566',true),
    ('Sede La Molina (demo)','Av. Javier Prado Este 5200','La Molina','013487722',true),
    ('Sede San Miguel (demo)','Av. La Marina 2350','San Miguel','015631190',true);
  sedes_ids := array(select id from public.sedes where es_demo order by id);

  insert into public.vendedores(nombres, apellidos, dni, email, telefono, sede_id, fecha_ingreso, es_demo)
  select x.nom, x.ape, x.dni, x.mail, '9' || lpad((10000000 + i * 4111111 % 89999999)::text, 8, '0'), sedes_ids[((i - 1) / 3) + 1], date '2022-03-01' + i * 37, true
  from (values (1,'Renzo','Paredes Ugarte','70110001','renzo.paredes@demo.pe'),(2,'Lucía','Benavides Rojas','70110002','lucia.benavides@demo.pe'),(3,'Martín','Salazar Cruz','70110003','martin.salazar@demo.pe'),
               (4,'Gabriela','Montoya Ríos','70110004','gabriela.montoya@demo.pe'),(5,'Diego','Castillo Herrera','70110005','diego.castillo@demo.pe'),(6,'Fiorella','Navarro Díaz','70110006','fiorella.navarro@demo.pe'),
               (7,'Andrés','Valdivia Torres','70110007','andres.valdivia@demo.pe'),(8,'Claudia','Medina Arias','70110008','claudia.medina@demo.pe'),(9,'Óscar','Huamán Zapata','70110009','oscar.huaman@demo.pe')
       ) as x(i, nom, ape, dni, mail);
  vend_ids := array(select id from public.vendedores where es_demo order by sede_id, id);

  insert into public.clientes(tipo_documento, numero_documento, nombres, apellidos, email, telefono, distrito, es_demo)
  select 'DNI', (40000000 + g * 1373)::text,
         nombres[1 + floor(random() * array_length(nombres,1))::int],
         apellidos[1 + floor(random() * array_length(apellidos,1))::int] || ' ' || apellidos[1 + floor(random() * array_length(apellidos,1))::int],
         null, '9' || lpad(floor(random() * 99999999)::text, 8, '0'),
         distritos[1 + floor(random() * array_length(distritos,1))::int], true
  from generate_series(1, 7500) g;
  cli_ids := array(select id from public.clientes where es_demo order by id);

  create temp table _r on commit drop as
  select ord::int as n,
         datos->'models'->>((r->>0)::int)       as modelo,
         (r->>1)::int + 1990                     as anio,
         (r->>2)::numeric                        as precio,
         datos->'trans'->>((r->>3)::int)        as trans,
         (r->>4)::int                            as km,
         datos->'fuels'->>((r->>5)::int)        as fuel,
         round((r->>6)::numeric / 10, 1)         as motor,
         date '2025-01-01' + floor(random() * 365)::int as fecha,
         (8 + floor(power(random(), 1.6) * 160))::int as dias,
         0.80 + random() * 0.10                  as ratio_costo,
         1 + floor(random() * 3)::int            as k_sede,
         floor(random() * 3)::int                as k_vend,
         1 + floor(random() * array_length(cli_ids, 1))::int as k_cli,
         random()                                as r_pago
  from jsonb_array_elements(datos->'rows') with ordinality t(r, ord);
  get diagnostics nfilas = row_count;

  select coalesce(max(id), 0) into base_veh from public.vehiculos;
  select coalesce(max(id), 0) into base_ven from public.ventas;

  insert into public.vehiculos(id, modelo_id, anio_modelo, kilometraje, combustible_id, transmision_id, motor_litros,
                               sede_id, costo_compra, precio_lista, fecha_ingreso, estado, es_demo)
  overriding system value
  select base_veh + r.n, mo.id, r.anio, r.km, co.id, tr.id, nullif(r.motor, 0),
         sedes_ids[r.k_sede], round(r.precio * r.ratio_costo, -1), round(r.precio * 1.04, -1),
         r.fecha - r.dias, 'vendido', true
  from _r r
  join public.modelos mo on mo.marca_id = v_marca and mo.nombre = r.modelo
  join public.combustibles co on co.codigo = r.fuel
  join public.transmisiones tr on tr.codigo = r.trans;

  insert into public.ventas(id, vehiculo_id, cliente_id, vendedor_id, sede_id, fecha_venta, precio_venta, metodo_pago, es_demo)
  overriding system value
  select base_ven + r.n, base_veh + r.n, cli_ids[r.k_cli], vend_ids[(r.k_sede - 1) * 3 + 1 + r.k_vend], sedes_ids[r.k_sede],
         r.fecha, r.precio,
         case when r.r_pago < .55 then 'Contado' when r.r_pago < .85 then 'Financiado' when r.r_pago < .93 then 'Leasing' else 'Permuta' end,
         true
  from _r r;

  perform setval(pg_get_serial_sequence('public.vehiculos','id'), (select max(id) from public.vehiculos));
  perform setval(pg_get_serial_sequence('public.ventas','id'), (select max(id) from public.ventas));

  return format('Cargadas %s ventas demo', nfilas);
end $$;
revoke execute on function public.cargar_demo(jsonb) from anon, authenticated, public;
