# Autos Vision · Dashboard comercial con Supabase

Dashboard de ventas de autos usados con login por roles y gestión completa de datos.

- **Frontend:** sitio estático (HTML + JS módulos), desplegado en Render.
- **Base de datos:** Supabase (PostgreSQL) con RLS por rol e historial de cambios.

## Roles
| Rol | Puede |
|---|---|
| pendiente | nada (recién registrado, espera aprobación) |
| lector | ver dashboard y listados |
| editor | además agregar, modificar e importar |
| admin | además eliminar, gestionar usuarios y ver el historial |

El correo `stareducationalcorporation@gmail.com` queda como admin al registrarse.

## Esquema
`marcas → modelos (segmento) → vehiculos → ventas ← clientes, vendedores (sede), sedes`, más `combustibles`, `transmisiones`, `perfiles` y `auditoria`.
Migraciones en `supabase/migrations/`. Datos demo en `seed/demo.json` (10,781 ventas; fechas, clientes, vendedores, sedes y costos ficticios marcados `es_demo`).

## Configuración
`js/config.js` contiene la URL y la llave pública (publishable) de Supabase.
