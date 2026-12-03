-- Corrección aplicada a cargar_demo (ratio_costo como numeric) ya incluida en 002.
alter function public.tocar_actualizado() set search_path = public;
alter function public.validar_estado_vehiculo() set search_path = public;
revoke execute on function public.crear_perfil(), public.proteger_perfil(), public.liberar_vehiculo(),
  public.registrar_auditoria(), public.validar_venta(), public.tocar_actualizado(), public.validar_estado_vehiculo()
  from public, anon, authenticated;
revoke execute on function public.mi_rol(), public.puede_leer(), public.puede_editar(), public.es_admin() from public, anon;
grant execute on function public.mi_rol(), public.puede_leer(), public.puede_editar(), public.es_admin() to authenticated;
revoke execute on function public.datos_dashboard(), public.importar_ventas(jsonb, smallint, integer, integer), public.cargar_demo(jsonb) from anon;
revoke execute on function public.cargar_demo(jsonb) from authenticated;

-- Carga demo (una vez, como dueño de la base):
-- create extension if not exists http with schema extensions;
-- select public.cargar_demo((select content::jsonb from extensions.http_get(
--   'https://raw.githubusercontent.com/stareducationalcorporation-rgb/autos-vision-dashboard/main/seed/demo.json')));
