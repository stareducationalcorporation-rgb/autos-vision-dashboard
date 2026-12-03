import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { initCrud, crearCrud, lookup, opciones, msgError, limpiarCache } from './crud.js';
import { cargarDashboard, setupImport, toast, esc } from './dashboard.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
initCrud(sb);
const $ = id => document.getElementById(id);
const ctx = { perms: { leer: false, editar: false, admin: false }, toast, onChange: () => { dashSucio = true; } };
let perfil = null, dashSucio = true, vistaActual = null;
const hoy = () => new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10);
const ROL_TXT = { admin: 'Administrador', editor: 'Editor', lector: 'Lector', pendiente: 'Pendiente' };

/* =================== Configuración de cada tabla =================== */
const F = {
  sedes: { tabla: 'sedes', select: 'id,nombre', etiqueta: r => r.nombre, filtro: q => q.eq('activo', true) },
  marcas: { tabla: 'marcas', select: 'id,nombre', etiqueta: r => r.nombre, filtro: q => q.eq('activo', true) },
  segmentos: { tabla: 'segmentos', select: 'id,nombre', etiqueta: r => r.nombre },
  modelos: { tabla: 'v_modelos', select: 'id,marca,nombre', etiqueta: r => `${r.marca} ${r.nombre}`, filtro: q => q.eq('activo', true) },
  combustibles: { tabla: 'combustibles', select: 'id,nombre', etiqueta: r => r.nombre },
  transmisiones: { tabla: 'transmisiones', select: 'id,nombre', etiqueta: r => r.nombre },
  vendedores: { tabla: 'v_vendedores', select: 'id,nombre_completo,sede', etiqueta: r => `${r.nombre_completo} · ${r.sede}`, filtro: q => q.eq('activo', true) },
  clientes: { tabla: 'v_clientes', select: 'id,nombre_completo,tipo_documento,numero_documento', etiqueta: r => `${r.nombre_completo} · ${r.tipo_documento} ${r.numero_documento}`, buscar: ['nombre_completo', 'numero_documento'] },
  vehiculosLibres: { tabla: 'v_vehiculos', select: 'id,vehiculo,anio_modelo,placa,kilometraje,sede_id,precio_lista,fecha_ingreso,estado', etiqueta: r => `#${r.id} · ${r.vehiculo} ${r.anio_modelo}${r.placa ? ' · ' + r.placa : ''} · ${Number(r.kilometraje).toLocaleString('es-PE')} km`, buscar: ['vehiculo', 'placa', 'vin'], filtro: q => q.neq('estado', 'vendido') },
};
const TEL = { pattern: '^[0-9 +()-]{6,20}$', msg: 'Solo números, espacios, + ( ) -, entre 6 y 20 caracteres' };
const MAIL = { pattern: '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$', msg: 'Correo inválido' };

const CFG = {
  ventas: {
    titulo: 'Ventas', singular: 'Venta', desc: 'Cada venta une un vehículo con su cliente, vendedor y sede. Al registrarla, el vehículo pasa a "vendido".',
    tabla: 'ventas', vista: 'v_ventas', idVista: 'venta_id', buscar: ['cliente', 'modelo', 'vendedor', 'cliente_documento', 'sede'], ayudaBuscar: 'cliente, documento, modelo, vendedor o sede',
    orden: { col: 'fecha_venta', asc: false },
    filtros: [{ k: 'metodo_pago', label: 'Pago', opts: [['Contado', 'Contado'], ['Financiado', 'Financiado'], ['Leasing', 'Leasing'], ['Permuta', 'Permuta']] }, { k: 'es_demo', label: 'Origen', opts: [['true', 'Demo'], ['false', 'Reales']] }],
    columnas: [{ k: 'fecha_venta', label: 'Fecha', fmt: 'date' }, { k: 'venta_id', label: 'N°', num: 1 }, { k: 'modelo', label: 'Vehículo', fmt: (v, r) => `${esc(r.marca)} ${esc(v)} ${r.anio_modelo}` }, { k: 'cliente', label: 'Cliente' }, { k: 'vendedor', label: 'Vendedor' }, { k: 'sede', label: 'Sede' }, { k: 'precio_venta', label: 'Precio', fmt: 'money', num: 1 }, { k: 'margen', label: 'Margen', fmt: 'money', num: 1 }, { k: 'metodo_pago', label: 'Pago' }],
    resumen: r => `venta N° ${r.venta_id} · ${r.marca} ${r.modelo} ${r.anio_modelo} a ${r.cliente}. El vehículo volverá a "disponible"`,
    campos: [
      { k: 'vehiculo_id', label: 'Vehículo (no vendido)', tipo: 'lookup', req: 1, fuente: F.vehiculosLibres, ancho: 1, ayuda: 'Busca por modelo, placa, VIN o N° de vehículo',
        alElegir: (it, form) => { if (!it) return; const s = form.querySelector('[data-c="sede_id"] select'); if (s && !s.value) s.value = it.sede_id; const p = form.querySelector('[data-c="precio_venta"] input'); if (p && !p.value && it.precio_lista) p.value = it.precio_lista; form.dataset.ingreso = it.fecha_ingreso; } },
      { k: 'cliente_id', label: 'Cliente', tipo: 'lookup', req: 1, fuente: F.clientes, ancho: 1, ayuda: 'Busca por nombre o documento. Si es nuevo, regístralo primero en Clientes' },
      { k: 'vendedor_id', label: 'Vendedor', tipo: 'select', req: 1, fuente: F.vendedores },
      { k: 'sede_id', label: 'Sede', tipo: 'select', req: 1, fuente: F.sedes },
      { k: 'fecha_venta', label: 'Fecha de venta', tipo: 'date', req: 1, maxHoy: 1, def: hoy },
      { k: 'precio_venta', label: 'Precio de venta (S/)', tipo: 'number', req: 1, min: 1, max: 99999999, step: 0.01 },
      { k: 'metodo_pago', label: 'Método de pago', tipo: 'select', req: 1, opts: [['Contado', 'Contado'], ['Financiado', 'Financiado'], ['Leasing', 'Leasing'], ['Permuta', 'Permuta']], def: 'Contado' },
      { k: 'notas', label: 'Notas', tipo: 'textarea', maxLen: 1000, ancho: 1 },
    ],
  },
  vehiculos: {
    titulo: 'Vehículos', singular: 'Vehículo', desc: 'Inventario. El estado "vendido" lo pone el sistema al registrar la venta.',
    tabla: 'vehiculos', vista: 'v_vehiculos', buscar: ['vehiculo', 'placa', 'vin', 'sede', 'color'], ayudaBuscar: 'modelo, placa, VIN, sede o N°',
    orden: { col: 'fecha_ingreso', asc: false },
    filtros: [{ k: 'estado', label: 'Estado', opts: [['disponible', 'Disponible'], ['reservado', 'Reservado'], ['vendido', 'Vendido']] }, { k: 'es_demo', label: 'Origen', opts: [['true', 'Demo'], ['false', 'Reales']] }],
    columnas: [{ k: 'id', label: 'N°', num: 1 }, { k: 'vehiculo', label: 'Vehículo' }, { k: 'anio_modelo', label: 'Año', num: 1 }, { k: 'kilometraje', label: 'Km', fmt: 'int', num: 1 }, { k: 'combustible', label: 'Combustible' }, { k: 'transmision', label: 'Caja' }, { k: 'placa', label: 'Placa' }, { k: 'sede', label: 'Sede' }, { k: 'estado', label: 'Estado', fmt: 'estado' }, { k: 'costo_compra', label: 'Costo', fmt: 'money', num: 1 }, { k: 'precio_lista', label: 'Precio lista', fmt: 'money', num: 1 }, { k: 'dias_en_stock', label: 'Días en stock', fmt: 'int', num: 1 }],
    resumen: r => `vehículo N° ${r.id} · ${r.vehiculo} ${r.anio_modelo}`,
    campos: [
      { k: 'modelo_id', label: 'Marca y modelo', tipo: 'select', req: 1, fuente: F.modelos, ayuda: '¿No está? Créalo en Modelos' },
      { k: 'anio_modelo', label: 'Año del modelo', tipo: 'number', req: 1, min: 1950, max: new Date().getFullYear() + 1, step: 1, entero: 1 },
      { k: 'kilometraje', label: 'Kilometraje', tipo: 'number', req: 1, min: 0, max: 2000000, step: 1, entero: 1, def: 0 },
      { k: 'motor_litros', label: 'Motor (litros)', tipo: 'number', min: 0, max: 9.9, step: 0.1 },
      { k: 'combustible_id', label: 'Combustible', tipo: 'select', req: 1, fuente: F.combustibles },
      { k: 'transmision_id', label: 'Caja', tipo: 'select', req: 1, fuente: F.transmisiones },
      { k: 'placa', label: 'Placa', tipo: 'text', upper: 1, pattern: '^[A-Z0-9]{3}-?[A-Z0-9]{3}$', msg: 'Formato ABC-123', maxLen: 7 },
      { k: 'vin', label: 'VIN', tipo: 'text', upper: 1, pattern: '^[A-HJ-NPR-Z0-9]{17}$', msg: '17 caracteres, sin I, O ni Q', maxLen: 17 },
      { k: 'color', label: 'Color', tipo: 'text', maxLen: 40 },
      { k: 'sede_id', label: 'Sede donde está', tipo: 'select', req: 1, fuente: F.sedes },
      { k: 'costo_compra', label: 'Costo de compra (S/)', tipo: 'number', min: 0, max: 99999999, step: 0.01 },
      { k: 'precio_lista', label: 'Precio de lista (S/)', tipo: 'number', min: 1, max: 99999999, step: 0.01 },
      { k: 'fecha_ingreso', label: 'Fecha de ingreso', tipo: 'date', req: 1, maxHoy: 1, def: hoy },
      { k: 'estado', label: 'Estado', tipo: 'select', req: 1, opts: [['disponible', 'Disponible'], ['reservado', 'Reservado'], ['vendido', 'Vendido (se asigna al registrar la venta)']], def: 'disponible', optDis: v => v === 'vendido', dis: b => b.estado === 'vendido' },
      { k: 'notas', label: 'Notas', tipo: 'textarea', maxLen: 1000, ancho: 1 },
    ],
    validar: v => { const e = {}; if (v.anio_modelo && v.fecha_ingreso && v.anio_modelo > +v.fecha_ingreso.slice(0, 4) + 1) e.anio_modelo = 'No puede ser mayor al año de ingreso + 1'; if (v.precio_lista && v.costo_compra && v.precio_lista < v.costo_compra) e.precio_lista = 'Es menor que el costo de compra'; return e; },
  },
  clientes: {
    titulo: 'Clientes', singular: 'Cliente', tabla: 'clientes', vista: 'v_clientes', buscar: ['nombre_completo', 'numero_documento', 'telefono', 'email', 'distrito'], ayudaBuscar: 'nombre, documento, teléfono o correo',
    orden: { col: 'nombre_completo', asc: true }, filtros: [{ k: 'tipo_documento', label: 'Documento', opts: [['DNI', 'DNI'], ['RUC', 'RUC'], ['CE', 'CE'], ['PASAPORTE', 'Pasaporte']] }],
    columnas: [{ k: 'nombre_completo', label: 'Nombre' }, { k: 'tipo_documento', label: 'Doc.' }, { k: 'numero_documento', label: 'Número' }, { k: 'telefono', label: 'Teléfono' }, { k: 'email', label: 'Correo' }, { k: 'distrito', label: 'Distrito' }, { k: 'compras', label: 'Compras', num: 1 }],
    resumen: r => `${r.nombre_completo} (${r.tipo_documento} ${r.numero_documento}). Si tiene compras, no se podrá eliminar`,
    campos: [
      { k: 'tipo_documento', label: 'Tipo de documento', tipo: 'select', req: 1, opts: [['DNI', 'DNI'], ['RUC', 'RUC'], ['CE', 'Carné de extranjería'], ['PASAPORTE', 'Pasaporte']], def: 'DNI' },
      { k: 'numero_documento', label: 'Número de documento', tipo: 'text', req: 1, upper: 1, maxLen: 12 },
      { k: 'nombres', label: 'Nombres o razón social', tipo: 'text', req: 1, maxLen: 120 },
      { k: 'apellidos', label: 'Apellidos', tipo: 'text', maxLen: 120 },
      { k: 'telefono', label: 'Teléfono', tipo: 'text', ...TEL },
      { k: 'email', label: 'Correo', tipo: 'email', ...MAIL },
      { k: 'distrito', label: 'Distrito', tipo: 'text', maxLen: 80 },
    ],
    validar: v => { const e = {}, n = v.numero_documento || '';
      if (v.tipo_documento === 'DNI' && !/^\d{8}$/.test(n)) e.numero_documento = 'El DNI tiene 8 dígitos';
      if (v.tipo_documento === 'RUC' && !/^(10|15|17|20)\d{9}$/.test(n)) e.numero_documento = 'RUC de 11 dígitos que empieza con 10, 15, 17 o 20';
      if (['CE', 'PASAPORTE'].includes(v.tipo_documento) && !/^[A-Z0-9]{6,12}$/.test(n)) e.numero_documento = 'Entre 6 y 12 letras o números';
      if (v.nombres && v.nombres.length < 2) e.nombres = 'Mínimo 2 caracteres'; return e; },
  },
  vendedores: {
    titulo: 'Vendedores', singular: 'Vendedor', desc: 'Un vendedor inactivo no puede registrar ventas nuevas, pero conserva su historial.',
    tabla: 'vendedores', vista: 'v_vendedores', buscar: ['nombre_completo', 'dni', 'email', 'sede'], orden: { col: 'nombre_completo', asc: true },
    filtros: [{ k: 'activo', label: 'Activo', opts: [['true', 'Activos'], ['false', 'Inactivos']] }],
    columnas: [{ k: 'nombre_completo', label: 'Nombre' }, { k: 'dni', label: 'DNI' }, { k: 'sede', label: 'Sede' }, { k: 'telefono', label: 'Teléfono' }, { k: 'email', label: 'Correo' }, { k: 'fecha_ingreso', label: 'Ingreso', fmt: 'date' }, { k: 'activo', label: 'Activo', fmt: 'bool' }],
    resumen: r => `${r.nombre_completo}. Si tiene ventas, no se podrá eliminar: márcalo como inactivo`,
    campos: [
      { k: 'nombres', label: 'Nombres', tipo: 'text', req: 1, maxLen: 80 }, { k: 'apellidos', label: 'Apellidos', tipo: 'text', req: 1, maxLen: 80 },
      { k: 'dni', label: 'DNI', tipo: 'text', pattern: '^\\d{8}$', msg: '8 dígitos', maxLen: 8 }, { k: 'sede_id', label: 'Sede', tipo: 'select', req: 1, fuente: F.sedes },
      { k: 'telefono', label: 'Teléfono', tipo: 'text', ...TEL }, { k: 'email', label: 'Correo', tipo: 'email', ...MAIL },
      { k: 'fecha_ingreso', label: 'Fecha de ingreso', tipo: 'date', maxHoy: 1 }, { k: 'activo', label: 'Activo', tipo: 'bool', def: true },
    ],
  },
  sedes: {
    titulo: 'Sedes', singular: 'Sede', tabla: 'sedes', buscar: ['nombre', 'distrito', 'direccion'], orden: { col: 'nombre', asc: true },
    columnas: [{ k: 'nombre', label: 'Nombre' }, { k: 'distrito', label: 'Distrito' }, { k: 'direccion', label: 'Dirección' }, { k: 'telefono', label: 'Teléfono' }, { k: 'activo', label: 'Activa', fmt: 'bool' }],
    resumen: r => `${r.nombre}. Si tiene vehículos, vendedores o ventas, no se podrá eliminar: márcala como inactiva`,
    campos: [{ k: 'nombre', label: 'Nombre', tipo: 'text', req: 1, maxLen: 80 }, { k: 'distrito', label: 'Distrito', tipo: 'text', maxLen: 80 }, { k: 'direccion', label: 'Dirección', tipo: 'text', maxLen: 200, ancho: 1 }, { k: 'telefono', label: 'Teléfono', tipo: 'text', ...TEL }, { k: 'activo', label: 'Activa', tipo: 'bool', def: true }],
  },
  marcas: {
    titulo: 'Marcas', singular: 'Marca', tabla: 'marcas', buscar: ['nombre', 'pais_origen'], orden: { col: 'nombre', asc: true },
    columnas: [{ k: 'nombre', label: 'Marca' }, { k: 'pais_origen', label: 'País de origen' }, { k: 'activo', label: 'Activa', fmt: 'bool' }],
    resumen: r => `la marca ${r.nombre}. Si tiene modelos, no se podrá eliminar`,
    campos: [{ k: 'nombre', label: 'Nombre', tipo: 'text', req: 1, maxLen: 60 }, { k: 'pais_origen', label: 'País de origen', tipo: 'text', maxLen: 60 }, { k: 'activo', label: 'Activa', tipo: 'bool', def: true }],
  },
  modelos: {
    titulo: 'Modelos', singular: 'Modelo', desc: 'El segmento define cómo se agrupa el modelo en el dashboard.', tabla: 'modelos', vista: 'v_modelos', buscar: ['nombre', 'marca', 'segmento'], orden: { col: 'nombre', asc: true },
    columnas: [{ k: 'marca', label: 'Marca' }, { k: 'nombre', label: 'Modelo' }, { k: 'segmento', label: 'Segmento' }, { k: 'vehiculos', label: 'Vehículos', num: 1, fmt: 'int' }, { k: 'activo', label: 'Activo', fmt: 'bool' }],
    resumen: r => `${r.marca} ${r.nombre}. Si tiene vehículos, no se podrá eliminar`,
    campos: [{ k: 'marca_id', label: 'Marca', tipo: 'select', req: 1, fuente: F.marcas }, { k: 'nombre', label: 'Nombre del modelo', tipo: 'text', req: 1, maxLen: 60 }, { k: 'segmento_id', label: 'Segmento', tipo: 'select', req: 1, fuente: F.segmentos }, { k: 'activo', label: 'Activo', tipo: 'bool', def: true }],
  },
  usuarios: {
    titulo: 'Usuarios', singular: 'Usuario', nivel: 'admin', sinAlta: 1, sinBaja: 1, sinBuscarId: 1,
    desc: 'Quien se registra queda "pendiente" sin acceso. Asígnale Lector (solo ve), Editor (agrega y modifica) o Administrador (además elimina y gestiona usuarios). Para quitar el acceso, vuelve a "pendiente".',
    tabla: 'perfiles', buscar: ['email', 'nombre'], orden: { col: 'creado_en', asc: false },
    filtros: [{ k: 'rol', label: 'Rol', opts: Object.entries(ROL_TXT) }],
    columnas: [{ k: 'email', label: 'Correo' }, { k: 'nombre', label: 'Nombre' }, { k: 'rol', label: 'Rol', fmt: 'rol' }, { k: 'creado_en', label: 'Registrado', fmt: 'datetime' }],
    campos: [{ k: 'email', label: 'Correo', tipo: 'text', dis: () => true }, { k: 'nombre', label: 'Nombre', tipo: 'text', maxLen: 80 }, { k: 'rol', label: 'Rol', tipo: 'select', req: 1, opts: Object.entries(ROL_TXT), dis: b => b.id === perfil?.id, ayuda: 'No puedes cambiar tu propio rol' }],
  },
  historial: {
    titulo: 'Historial de cambios', singular: 'Cambio', nivel: 'admin', sinAlta: 1, sinBaja: 1, soloVer: 1, sinBuscarId: 1,
    desc: 'Quién creó, modificó o eliminó cada registro, cuándo, y qué valores cambiaron.',
    tabla: 'auditoria', buscar: ['usuario_email', 'registro_id', 'tabla'], ayudaBuscar: 'usuario, tabla o N° de registro', orden: { col: 'fecha', asc: false },
    filtros: [{ k: 'tabla', label: 'Tabla', opts: ['ventas', 'vehiculos', 'clientes', 'vendedores', 'sedes', 'marcas', 'modelos', 'perfiles'].map(x => [x, x]) }, { k: 'accion', label: 'Acción', opts: [['INSERT', 'Creación'], ['UPDATE', 'Modificación'], ['DELETE', 'Eliminación']] }],
    columnas: [{ k: 'fecha', label: 'Fecha', fmt: 'datetime' }, { k: 'usuario_email', label: 'Usuario' }, { k: 'tabla', label: 'Tabla' }, { k: 'registro_id', label: 'Registro', num: 1 }, { k: 'accion', label: 'Acción', fmt: v => ({ INSERT: 'Creación', UPDATE: 'Modificación', DELETE: 'Eliminación' })[v] }, { k: 'campos_cambiados', label: 'Campos', fmt: 'list' }],
    ver: (r, { esc, FMT }) => {
      const a = r.datos_antes || {}, d = r.datos_despues || {}, oc = ['creado_en', 'actualizado_en', 'creado_por', 'actualizado_por'];
      const ks = (r.accion === 'UPDATE' ? r.campos_cambiados : Object.keys(r.accion === 'DELETE' ? a : d).filter(k => !oc.includes(k))) || [];
      return `<div class="ph"><h2>${({ INSERT: 'Creación', UPDATE: 'Modificación', DELETE: 'Eliminación' })[r.accion]} en ${esc(r.tabla)} · N° ${esc(r.registro_id)}</h2><button class="btn ghost sm" data-close>Cerrar</button></div>
        <p class="note">${FMT.datetime(r.fecha)} · ${esc(r.usuario_email || 'sistema')}</p>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Campo</th>${r.accion !== 'INSERT' ? '<th>Antes</th>' : ''}${r.accion !== 'DELETE' ? '<th>Después</th>' : ''}</tr></thead><tbody>
        ${ks.map(k => `<tr><td>${esc(k)}</td>${r.accion !== 'INSERT' ? `<td class="old">${esc(JSON.stringify(a[k] ?? null))}</td>` : ''}${r.accion !== 'DELETE' ? `<td class="new">${esc(JSON.stringify(d[k] ?? null))}</td>` : ''}</tr>`).join('')}</tbody></table></div>`;
    },
  },
};
const TABS = [['dashboard', 'Dashboard'], ['ventas', 'Ventas'], ['vehiculos', 'Vehículos'], ['clientes', 'Clientes'], ['vendedores', 'Vendedores'], ['sedes', 'Sedes'], ['marcas', 'Marcas'], ['modelos', 'Modelos'], ['usuarios', 'Usuarios', 1], ['historial', 'Historial', 1]];
const modulos = {};

/* =================== Navegación =================== */
function pintarNav() {
  $('nav').innerHTML = TABS.filter(t => !t[2] || ctx.perms.admin).map(t => `<a href="#${t[0]}" data-v="${t[0]}">${t[1]}</a>`).join('');
}
async function ir() {
  let v = location.hash.slice(1) || 'dashboard';
  const tab = TABS.find(t => t[0] === v); if (!tab || (tab[2] && !ctx.perms.admin)) v = 'dashboard';
  vistaActual = v;
  $('nav').querySelectorAll('a').forEach(a => a.setAttribute('aria-current', a.dataset.v === v ? 'page' : 'false'));
  $('vDash').hidden = v !== 'dashboard'; $('vCrud').hidden = v === 'dashboard';
  if (v === 'dashboard') { if (dashSucio) { dashSucio = false; await cargarDashboard(sb); } return; }
  const cont = $('vCrud');
  [...cont.children].forEach(c => c.hidden = c.dataset.m !== v);
  if (!modulos[v]) { const d = document.createElement('div'); d.dataset.m = v; cont.appendChild(d); modulos[v] = crearCrud(d, CFG[v], ctx); }
  modulos[v].refrescar();
}
addEventListener('hashchange', ir);

/* =================== Autenticación =================== */
function pantalla(id) { ['vLogin', 'vPend', 'vApp', 'vReset'].forEach(x => $(x).hidden = x !== id); }
function modoAuth(m) {
  $('authForm').dataset.m = m;
  $('aNombreL').hidden = m !== 'registro'; $('aPassL').hidden = m === 'olvido';
  $('aTitle').textContent = { login: 'Iniciar sesión', registro: 'Crear cuenta', olvido: 'Recuperar contraseña' }[m];
  $('aGo').textContent = { login: 'Entrar', registro: 'Crear cuenta', olvido: 'Enviar enlace' }[m];
  $('aPass').autocomplete = m === 'registro' ? 'new-password' : 'current-password';
  $('aMsg').textContent = ''; $('aMsg').className = 'note';
  $('aLinks').innerHTML = m === 'login' ? `<a href="#" data-m="registro">Crear cuenta</a> · <a href="#" data-m="olvido">Olvidé mi contraseña</a>` : `<a href="#" data-m="login">Volver a iniciar sesión</a>`;
}
$('aLinks').onclick = e => { const a = e.target.closest('a[data-m]'); if (a) { e.preventDefault(); modoAuth(a.dataset.m); } };
$('authForm').onsubmit = async e => {
  e.preventDefault(); const m = e.target.dataset.m, email = $('aEmail').value.trim(), pass = $('aPass').value, msg = $('aMsg');
  const err = t => { msg.textContent = t; msg.className = 'err-text'; };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return err('Escribe un correo válido.');
  if (m !== 'olvido' && pass.length < (m === 'registro' ? 8 : 1)) return err(m === 'registro' ? 'La contraseña debe tener al menos 8 caracteres.' : 'Escribe tu contraseña.');
  if (m === 'registro' && $('aNombre').value.trim().length < 2) return err('Escribe tu nombre.');
  $('aGo').disabled = true; msg.textContent = 'Un momento…'; msg.className = 'note';
  let r;
  if (m === 'login') r = await sb.auth.signInWithPassword({ email, password: pass });
  else if (m === 'registro') r = await sb.auth.signUp({ email, password: pass, options: { data: { nombre: $('aNombre').value.trim() }, emailRedirectTo: location.origin + location.pathname } });
  else r = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  $('aGo').disabled = false;
  if (r.error) {
    const t = r.error.message || '';
    return err(/Invalid login/i.test(t) ? 'Correo o contraseña incorrectos.' : /not confirmed/i.test(t) ? 'Tu correo aún no está confirmado. Revisa tu bandeja (y spam).' : /already registered/i.test(t) ? 'Ese correo ya tiene una cuenta. Inicia sesión.' : /rate limit|security purposes/i.test(t) ? 'Demasiados intentos. Espera unos minutos.' : /weak|pwned/i.test(t) ? 'Esa contraseña es muy débil o conocida. Usa otra.' : t);
  }
  if (m === 'registro') { msg.textContent = r.data.session ? 'Cuenta creada.' : 'Cuenta creada. Te enviamos un correo para confirmarla; luego inicia sesión.'; msg.className = 'ok-text'; }
  if (m === 'olvido') { msg.textContent = 'Si el correo existe, te llegará un enlace para crear una nueva contraseña.'; msg.className = 'ok-text'; }
};
$('resetForm').onsubmit = async e => {
  e.preventDefault(); const p = $('rPass').value, p2 = $('rPass2').value, msg = $('rMsg');
  if (p.length < 8) { msg.textContent = 'Mínimo 8 caracteres.'; msg.className = 'err-text'; return; }
  if (p !== p2) { msg.textContent = 'Las contraseñas no coinciden.'; msg.className = 'err-text'; return; }
  const { error } = await sb.auth.updateUser({ password: p });
  if (error) { msg.textContent = error.message; msg.className = 'err-text'; return; }
  toast('Contraseña actualizada.'); history.replaceState(null, '', location.pathname); entrar();
};
document.querySelectorAll('[data-salir]').forEach(b => b.onclick = async () => { await sb.auth.signOut(); location.hash = ''; location.reload(); });

async function entrar() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { pantalla('vLogin'); modoAuth('login'); return; }
  const { data, error } = await sb.from('perfiles').select('*').eq('id', session.user.id).maybeSingle();
  if (error || !data) { pantalla('vPend'); $('pendMail').textContent = session.user.email; return; }
  perfil = data;
  if (perfil.rol === 'pendiente') { pantalla('vPend'); $('pendMail').textContent = perfil.email; return; }
  ctx.perms = { leer: true, editar: ['editor', 'admin'].includes(perfil.rol), admin: perfil.rol === 'admin' };
  $('who').innerHTML = `${esc(perfil.nombre || perfil.email)} <span class="pill rol-${perfil.rol}">${ROL_TXT[perfil.rol]}</span>`;
  $('imp').hidden = !ctx.perms.editar;
  pantalla('vApp'); pintarNav(); ir();
}
let arrancado = false;
sb.auth.onAuthStateChange((ev) => {
  if (ev === 'PASSWORD_RECOVERY') { pantalla('vReset'); return; }
  if (ev === 'SIGNED_IN' && !arrancado) { arrancado = true; entrar(); }
  if (ev === 'SIGNED_OUT') { arrancado = false; pantalla('vLogin'); modoAuth('login'); }
});
setupImport(sb, { lookup, opciones, msgError, onDone: () => { dashSucio = true; limpiarCache(); if (vistaActual === 'dashboard') ir(); } });
$('pendRetry').onclick = () => entrar();
entrar().then(() => { arrancado = true; });
