/* Gestión de datos: listados paginados, formularios validados, alta/edición/baja con permisos */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtN = (n, d = 0) => n == null || n === '' ? '—' : Number(n).toLocaleString('es-PE', { minimumFractionDigits: d, maximumFractionDigits: d });
const FMT = {
  money: v => v == null ? '—' : 'S/ ' + fmtN(v),
  int: v => fmtN(v),
  dec: v => fmtN(v, 1),
  date: v => v ? v.slice(8, 10) + '/' + v.slice(5, 7) + '/' + v.slice(0, 4) : '—',
  datetime: v => v ? new Date(v).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' }) : '—',
  bool: v => v ? '<span class="pill ok">Sí</span>' : '<span class="pill off">No</span>',
  estado: v => `<span class="pill st-${esc(v)}">${esc(v)}</span>`,
  rol: v => `<span class="pill rol-${esc(v)}">${esc(v)}</span>`,
  list: v => Array.isArray(v) ? esc(v.join(', ')) : '—',
};
const limpiarBusqueda = s => s.replace(/[,()%*\\:"']/g, ' ').trim();

/* ---------- mensajes de error legibles ---------- */
const RESTRICCIONES = {
  documento_valido: 'El número de documento no tiene el formato correcto (DNI: 8 dígitos; RUC: 11 dígitos que empiezan con 10, 15, 17 o 20).',
  anio_no_futuro: 'El año del modelo no puede ser mayor al año de ingreso + 1.',
  ventas_vehiculo_id_key: 'Ese vehículo ya tiene una venta registrada.',
  clientes_tipo_documento_numero_documento_key: 'Ya existe un cliente con ese documento.',
  vendedores_dni_key: 'Ya existe un vendedor con ese DNI.', vendedores_email_key: 'Ya existe un vendedor con ese correo.',
  vehiculos_placa_key: 'Ya existe un vehículo con esa placa.', vehiculos_vin_key: 'Ya existe un vehículo con ese VIN.',
  modelos_marca_id_nombre_key: 'Esa marca ya tiene un modelo con ese nombre.', marcas_nombre_key: 'Ya existe una marca con ese nombre.',
  sedes_nombre_key: 'Ya existe una sede con ese nombre.',
};
export function msgError(e) {
  if (!e) return '';
  const c = e.code, m = e.message || String(e), all = m + ' ' + (e.details || '');
  for (const [k, v] of Object.entries(RESTRICCIONES)) if (all.includes(k)) return v;
  if (c === '23505') return 'Ya existe un registro con ese valor.';
  if (c === '23503') return /delete|eliminar|still referenced/i.test(all) ? 'No se puede eliminar: tiene registros relacionados (ventas, vehículos o vendedores). Elimina o reasigna esos registros primero.' : 'El registro relacionado ya no existe.';
  if (c === '23514') return 'Algún valor está fuera del rango permitido.';
  if (c === '23502') return 'Falta un campo obligatorio.';
  if (c === '42501' || /row-level security|permission denied/i.test(m)) return 'No tienes permiso para esta acción.';
  if (c === '22P02' || c === '22003' || c === '22007' || c === '22008') return 'Hay un número o fecha con formato inválido.';
  if (c === 'P0001') return m;
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Sin conexión con el servidor. Revisa tu internet.';
  return m;
}

/* ---------- opciones de listas (con caché) ---------- */
let SB = null; const CACHE = new Map();
export function initCrud(sb) { SB = sb; }
export function limpiarCache() { CACHE.clear(); }
export async function opciones(f) {
  const key = f.tabla + '|' + f.select + '|' + (f.filtro ? f.filtro.toString() : '');
  if (CACHE.has(key)) return CACHE.get(key);
  let q = SB.from(f.tabla).select(f.select).limit(2000);
  if (f.filtro) q = f.filtro(q);
  if (f.orden) q = q.order(f.orden);
  const { data, error } = await q;
  if (error) throw error;
  const out = data.map(r => ({ v: r[f.valor || 'id'], l: f.etiqueta(r), r })).sort((a, b) => a.l.localeCompare(b.l, 'es'));
  CACHE.set(key, out); return out;
}

/* ---------- campo de búsqueda con autocompletado (para tablas grandes) ---------- */
export function lookup(el, f, onPick) {
  el.classList.add('lk');
  el.innerHTML = `<input type="search" autocomplete="off" placeholder="Escribe para buscar…" aria-autocomplete="list"><ul role="listbox" hidden></ul>`;
  const inp = el.querySelector('input'), ul = el.querySelector('ul'); let val = '', t = 0, items = [], sel = -1;
  const pick = it => { val = it ? String(it.id) : ''; inp.value = it ? f.etiqueta(it) : ''; ul.hidden = true; el.classList.toggle('has', !!it); onPick && onPick(it); };
  const show = () => { ul.innerHTML = items.length ? items.map((r, i) => `<li role="option" data-i="${i}" class="${i === sel ? 'on' : ''}">${esc(f.etiqueta(r))}</li>`).join('') : '<li class="none">Sin resultados</li>'; ul.hidden = false; };
  inp.addEventListener('input', () => {
    val = ''; el.classList.remove('has'); clearTimeout(t); const s = limpiarBusqueda(inp.value);
    if (s.length < 2) { ul.hidden = true; return; }
    t = setTimeout(async () => {
      let q = SB.from(f.tabla).select(f.select).limit(20);
      const ors = f.buscar.map(c => `${c}.ilike.%${s}%`); if (/^\d+$/.test(s)) ors.push(`id.eq.${s}`);
      q = q.or(ors.join(',')); if (f.filtro) q = f.filtro(q);
      const { data, error } = await q; if (error) { items = []; } else items = data; sel = -1; show();
    }, 250);
  });
  inp.addEventListener('keydown', e => {
    if (ul.hidden) return;
    if (e.key === 'ArrowDown') { sel = Math.min(items.length - 1, sel + 1); show(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); show(); e.preventDefault(); }
    else if (e.key === 'Enter' && sel >= 0) { pick(items[sel]); e.preventDefault(); }
    else if (e.key === 'Escape') { ul.hidden = true; e.stopPropagation(); }
  });
  ul.addEventListener('mousedown', e => { const li = e.target.closest('li[data-i]'); if (li) { e.preventDefault(); pick(items[+li.dataset.i]); } });
  inp.addEventListener('blur', () => setTimeout(() => { ul.hidden = true; if (!val) inp.value = ''; }, 150));
  return {
    value: () => val,
    async set(id) {
      if (id == null || id === '') { pick(null); return; }
      const { data } = await SB.from(f.tabla).select(f.select).eq('id', id).maybeSingle();
      if (data) { val = String(id); inp.value = f.etiqueta(data); el.classList.add('has'); } else pick(null);
    },
    disable(d) { inp.disabled = d; },
  };
}

/* ---------- diálogos ---------- */
const dlg = document.getElementById('formModal'), dlgBox = dlg.querySelector('.pane');
const cdlg = document.getElementById('confirmModal');
let lastFocus = null;
function abrir(html) { lastFocus = document.activeElement; dlgBox.innerHTML = html; dlg.classList.add('on'); setTimeout(() => dlgBox.querySelector('input:not([type=hidden]):not([disabled]),select:not([disabled]),textarea,button')?.focus(), 30); }
function cerrar() { dlg.classList.remove('on'); lastFocus?.focus?.(); }
dlg.addEventListener('mousedown', e => { if (e.target === dlg) cerrar(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && dlg.classList.contains('on') && !cdlg.classList.contains('on')) cerrar(); });
export function confirmar(titulo, texto, boton = 'Eliminar') {
  return new Promise(res => {
    cdlg.querySelector('h2').textContent = titulo; cdlg.querySelector('p').innerHTML = texto;
    const ok = cdlg.querySelector('[data-ok]'), no = cdlg.querySelector('[data-no]'); ok.textContent = boton;
    const fin = v => { cdlg.classList.remove('on'); ok.onclick = no.onclick = null; document.removeEventListener('keydown', k); res(v); };
    const k = e => { if (e.key === 'Escape') fin(false); };
    ok.onclick = () => fin(true); no.onclick = () => fin(false); document.addEventListener('keydown', k);
    cdlg.classList.add('on'); no.focus();
  });
}

/* ---------- módulo CRUD ---------- */
export function crearCrud(cont, cfg, ctx) {
  const st = { page: 0, size: 25, q: '', sort: cfg.orden.col, asc: cfg.orden.asc, f: {} };
  const puedeEditar = () => cfg.nivel === 'admin' ? ctx.perms.admin : ctx.perms.editar;
  const puedeBorrar = () => ctx.perms.admin && !cfg.sinBaja;
  const idV = cfg.idVista || 'id';

  cont.innerHTML = `
  <div class="pane crud">
    <div class="ph"><div><h2>${esc(cfg.titulo)}</h2><p class="sub">${esc(cfg.desc || '')}</p></div>
      ${!cfg.sinAlta ? `<button class="btn" data-new hidden>+ Nuevo</button>` : ''}</div>
    <div class="toolbar"><input type="search" data-q placeholder="Buscar ${esc(cfg.ayudaBuscar || '')}" aria-label="Buscar">
      ${(cfg.filtros || []).map(f => `<select data-f="${f.k}" aria-label="${esc(f.label)}"><option value="">${esc(f.label)}: todos</option>${f.opts.map(o => `<option value="${esc(o[0])}">${esc(o[1])}</option>`).join('')}</select>`).join('')}
      <span class="note" data-count></span></div>
    <div class="tbl-wrap"><table class="tbl"><thead><tr>${cfg.columnas.map(c => `<th data-s="${c.k}" class="${c.num ? 'n' : ''}" tabindex="0" aria-sort="none">${esc(c.label)}</th>`).join('')}<th class="act"><span class="sr">Acciones</span></th></tr></thead><tbody></tbody></table></div>
    <div class="pager"><button class="btn ghost sm" data-prev>‹ Anterior</button><span data-pg class="note"></span><button class="btn ghost sm" data-next>Siguiente ›</button></div>
  </div>`;
  const $q = s => cont.querySelector(s), tbody = $q('tbody');
  let filas = [], t = 0;

  async function cargar() {
    tbody.innerHTML = `<tr><td colspan="${cfg.columnas.length + 1}" class="empty">Cargando…</td></tr>`;
    let q = SB.from(cfg.vista || cfg.tabla).select(cfg.selectVista || '*', { count: 'exact' });
    const s = limpiarBusqueda(st.q);
    if (s) { const ors = cfg.buscar.map(c => `${c}.ilike.%${s}%`); if (/^\d+$/.test(s) && !cfg.sinBuscarId) ors.push(`${idV}.eq.${s}`); q = q.or(ors.join(',')); }
    for (const [k, v] of Object.entries(st.f)) if (v !== '') q = q.eq(k, v === 'true' ? true : v === 'false' ? false : v);
    q = q.order(st.sort, { ascending: st.asc, nullsFirst: false });
    if (st.sort !== idV) q = q.order(idV, { ascending: false });
    q = q.range(st.page * st.size, st.page * st.size + st.size - 1);
    const { data, error, count } = await q;
    if (error) { tbody.innerHTML = `<tr><td colspan="${cfg.columnas.length + 1}" class="empty err-text">${esc(msgError(error))}</td></tr>`; return; }
    filas = data;
    const pages = Math.max(1, Math.ceil((count || 0) / st.size));
    $q('[data-count]').textContent = `${fmtN(count)} registro${count === 1 ? '' : 's'}`;
    $q('[data-pg]').textContent = `Página ${st.page + 1} de ${fmtN(pages)}`;
    $q('[data-prev]').disabled = st.page === 0; $q('[data-next]').disabled = st.page + 1 >= pages;
    cont.querySelectorAll('th[data-s]').forEach(th => th.setAttribute('aria-sort', th.dataset.s === st.sort ? (st.asc ? 'ascending' : 'descending') : 'none'));
    tbody.innerHTML = filas.length ? filas.map((r, i) => `<tr>${cfg.columnas.map(c => `<td class="${c.num ? 'n' : ''}">${c.fmt ? (FMT[c.fmt] || c.fmt)(r[c.k], r) : esc(r[c.k] ?? '—')}</td>`).join('')}
      <td class="act"><button class="btn ghost sm" data-ed="${i}">${puedeEditar() && !cfg.soloVer ? 'Editar' : 'Ver'}</button>${puedeBorrar() ? `<button class="btn danger sm" data-del="${i}" aria-label="Eliminar">Eliminar</button>` : ''}</td></tr>`).join('')
      : `<tr><td colspan="${cfg.columnas.length + 1}" class="empty">Sin resultados</td></tr>`;
  }

  /* ----- formulario ----- */
  async function formulario(filaVista) {
    const esNuevo = !filaVista, editable = puedeEditar() && !cfg.soloVer;
    if (cfg.ver && filaVista) { abrir(cfg.ver(filaVista, { esc, FMT, cerrar })); dlgBox.querySelector('[data-close]')?.addEventListener('click', cerrar); return; }
    let base = {};
    if (!esNuevo) {
      const { data, error } = await SB.from(cfg.tabla).select('*').eq('id', filaVista[idV]).maybeSingle();
      if (error || !data) { ctx.toast(error ? msgError(error) : 'El registro ya no existe.', true); cargar(); return; }
      base = data;
    } else (cfg.campos).forEach(c => { if (c.def !== undefined) base[c.k] = typeof c.def === 'function' ? c.def() : c.def; });

    const campos = cfg.campos.filter(c => !(esNuevo && c.soloEdicion));
    abrir(`<form novalidate>
      <div class="ph"><h2>${esNuevo ? 'Nuevo' : editable ? 'Editar' : 'Ver'} · ${esc(cfg.singular)}</h2><button type="button" class="btn ghost sm" data-x>Cerrar</button></div>
      ${!esNuevo ? `<p class="note">ID ${esc(base.id)}${base.actualizado_en ? ' · última modificación ' + FMT.datetime(base.actualizado_en) : ''}</p>` : ''}
      <div class="form">${campos.map(c => campoHtml(c, editable)).join('')}</div>
      <p class="err-text" data-err role="alert"></p>
      ${editable ? `<div class="ph mt"><span class="note">* obligatorio</span><button class="btn" type="submit">${esNuevo ? 'Guardar' : 'Guardar cambios'}</button></div>` : ''}
    </form>`);
    const form = dlgBox.querySelector('form'); form.querySelector('[data-x]').onclick = cerrar;
    const lk = {};
    for (const c of campos) {
      const w = form.querySelector(`[data-c="${c.k}"]`);
      if (c.tipo === 'select') {
        const sel = w.querySelector('select');
        const ops = c.opts ? c.opts.map(o => ({ v: o[0], l: o[1] })) : await opciones(c.fuente).catch(() => []);
        let ex = ops;
        // un valor actual inactivo debe seguir visible
        if (base[c.k] != null && !ops.some(o => String(o.v) === String(base[c.k])) && c.fuente) {
          const { data } = await SB.from(c.fuente.tabla).select(c.fuente.select).eq(c.fuente.valor || 'id', base[c.k]).maybeSingle();
          if (data) ex = [...ops, { v: base[c.k], l: c.fuente.etiqueta(data) + ' (inactivo)' }];
        }
        sel.innerHTML = `<option value="">Elegir…</option>` + ex.map(o => `<option value="${esc(o.v)}"${c.optDis && c.optDis(o.v, base) ? ' disabled' : ''}>${esc(o.l)}</option>`).join('');
        sel.value = base[c.k] ?? '';
      } else if (c.tipo === 'lookup') {
        lk[c.k] = lookup(w.querySelector('.lkbox'), c.fuente, it => c.alElegir && c.alElegir(it, form, lk));
        await lk[c.k].set(base[c.k]); lk[c.k].disable(!editable || (c.fija && !esNuevo));
      } else if (c.tipo === 'bool') w.querySelector('input').checked = !!base[c.k];
      else { const i = w.querySelector('input,textarea'); i.value = base[c.k] ?? ''; }
      if (c.dis && c.dis(base, esNuevo)) w.querySelectorAll('input,select,textarea').forEach(x => x.disabled = true);
    }
    if (!editable) return;
    form.onsubmit = async e => {
      e.preventDefault();
      const vals = {}, errs = {};
      for (const c of campos) {
        const w = form.querySelector(`[data-c="${c.k}"]`); let v;
        if (c.dis && c.dis(base, esNuevo)) continue;
        if (c.tipo === 'lookup') v = lk[c.k].value(); else if (c.tipo === 'bool') v = w.querySelector('input').checked;
        else v = w.querySelector('input,select,textarea').value.trim();
        if (c.upper && typeof v === 'string') v = v.toUpperCase();
        if (v === '') v = null;
        if (v != null && (c.tipo === 'number' || (c.tipo === 'select' && c.fuente) || c.tipo === 'lookup')) { v = Number(v); if (isNaN(v)) errs[c.k] = 'Debe ser un número'; }
        if (c.req && (v == null)) errs[c.k] = 'Obligatorio';
        else if (v != null && c.tipo === 'number') {
          if (c.min != null && v < c.min) errs[c.k] = `Mínimo ${fmtN(c.min, c.step && c.step < 1 ? 1 : 0)}`;
          if (c.max != null && v > c.max) errs[c.k] = `Máximo ${fmtN(c.max, c.step && c.step < 1 ? 1 : 0)}`;
          if (c.entero && !Number.isInteger(v)) errs[c.k] = 'Debe ser un número entero';
        } else if (v != null && c.pattern && !new RegExp(c.pattern).test(v)) errs[c.k] = c.msg || 'Formato inválido';
        else if (v != null && c.tipo === 'date') {
          if (c.maxHoy && v > new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10)) errs[c.k] = 'No puede ser una fecha futura';
          if (v < '1950-01-01') errs[c.k] = 'Fecha inválida';
        } else if (v != null && c.maxLen && v.length > c.maxLen) errs[c.k] = `Máximo ${c.maxLen} caracteres`;
        vals[c.k] = v;
      }
      if (cfg.validar) Object.assign(errs, cfg.validar(vals, base, esNuevo) || {});
      form.querySelectorAll('.ferr').forEach(x => x.textContent = '');
      form.querySelectorAll('[aria-invalid]').forEach(x => x.removeAttribute('aria-invalid'));
      if (Object.keys(errs).length) {
        for (const [k, m] of Object.entries(errs)) { const w = form.querySelector(`[data-c="${k}"]`); if (w) { w.querySelector('.ferr').textContent = m; w.querySelector('input,select,textarea')?.setAttribute('aria-invalid', 'true'); } }
        form.querySelector('[data-err]').textContent = 'Revisa los campos marcados.';
        form.querySelector('[aria-invalid]')?.focus(); return;
      }
      const btn = form.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'Guardando…';
      let res;
      if (esNuevo) res = await SB.from(cfg.tabla).insert(vals).select('id');
      else {
        // control de concurrencia: si alguien modificó el registro mientras editabas, no se pisa
        const cambios = Object.fromEntries(Object.entries(vals).filter(([k, v]) => String(v ?? '') !== String(base[k] ?? '')));
        if (!Object.keys(cambios).length) { cerrar(); ctx.toast('No hubo cambios.'); return; }
        let q = SB.from(cfg.tabla).update(cambios).eq('id', base.id);
        if (base.actualizado_en) q = q.eq('actualizado_en', base.actualizado_en);
        res = await q.select('id');
        if (!res.error && !res.data.length) res.error = { code: 'P0001', message: 'Otro usuario modificó o eliminó este registro mientras lo editabas. Cierra y vuelve a abrirlo para ver la versión actual.' };
      }
      btn.disabled = false; btn.textContent = esNuevo ? 'Guardar' : 'Guardar cambios';
      if (res.error) { form.querySelector('[data-err]').textContent = msgError(res.error); return; }
      cerrar(); limpiarCache(); ctx.toast(esNuevo ? `${cfg.singular} creado.` : 'Cambios guardados.'); ctx.onChange && ctx.onChange(cfg.tabla); cargar();
    };
  }

  function campoHtml(c, editable) {
    const dis = !editable ? ' disabled' : '', req = c.req ? ' required aria-required="true"' : '', lab = `${esc(c.label)}${c.req ? ' *' : ''}`;
    const full = c.ancho ? ' style="grid-column:1/-1"' : '';
    let inp;
    switch (c.tipo) {
      case 'select': inp = `<select${dis}${req}></select>`; break;
      case 'lookup': inp = `<div class="lkbox"></div>`; break;
      case 'textarea': inp = `<textarea rows="3" maxlength="${c.maxLen || 1000}"${dis}></textarea>`; break;
      case 'bool': return `<label class="chk" data-c="${c.k}"${full}><input type="checkbox"${dis}> ${esc(c.label)}<span class="ferr"></span></label>`;
      case 'number': inp = `<input type="number" inputmode="decimal"${c.min != null ? ` min="${c.min}"` : ''}${c.max != null ? ` max="${c.max}"` : ''} step="${c.step || 'any'}"${dis}${req}>`; break;
      case 'date': inp = `<input type="date"${c.maxHoy ? ` max="${new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10)}"` : ''}${dis}${req}>`; break;
      default: inp = `<input type="${c.tipo === 'email' ? 'email' : 'text'}"${c.maxLen ? ` maxlength="${c.maxLen}"` : ''}${c.upper ? ' style="text-transform:uppercase"' : ''}${dis}${req}>`;
    }
    return `<label data-c="${c.k}"${full}>${lab}${inp}${c.ayuda ? `<small class="note">${esc(c.ayuda)}</small>` : ''}<span class="ferr"></span></label>`;
  }

  async function eliminar(r) {
    const ok = await confirmar(`Eliminar ${cfg.singular.toLowerCase()}`, `Vas a eliminar <b>${esc(cfg.resumen ? cfg.resumen(r) : r[idV])}</b>.<br>Esta acción no se puede deshacer (queda registrada en el historial).`);
    if (!ok) return;
    const { data, error } = await SB.from(cfg.tabla).delete().eq('id', r[idV]).select('id');
    if (error) { ctx.toast(msgError(error), true); return; }
    if (!data.length) { ctx.toast('No se eliminó: el registro ya no existe o no tienes permiso.', true); cargar(); return; }
    limpiarCache(); ctx.toast(`${cfg.singular} eliminado.`); ctx.onChange && ctx.onChange(cfg.tabla); cargar();
  }

  $q('[data-q]').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { st.q = e.target.value; st.page = 0; cargar(); }, 300); });
  cont.querySelectorAll('[data-f]').forEach(s => s.addEventListener('change', () => { st.f[s.dataset.f] = s.value; st.page = 0; cargar(); }));
  cont.querySelectorAll('th[data-s]').forEach(th => { const go = () => { if (st.sort === th.dataset.s) st.asc = !st.asc; else { st.sort = th.dataset.s; st.asc = true; } st.page = 0; cargar(); }; th.onclick = go; th.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }; });
  $q('[data-prev]').onclick = () => { st.page--; cargar(); };
  $q('[data-next]').onclick = () => { st.page++; cargar(); };
  tbody.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.ed != null) formulario(filas[+b.dataset.ed]); if (b.dataset.del != null) eliminar(filas[+b.dataset.del]); });
  const nb = $q('[data-new]'); if (nb) nb.onclick = () => formulario(null);
  return {
    refrescar() { if (nb) nb.hidden = !puedeEditar(); cargar(); },
  };
}
export { FMT, esc };
