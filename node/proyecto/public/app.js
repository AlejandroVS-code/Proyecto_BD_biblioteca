/* ==========================================================================
   app.js — Cliente web del Sistema de Gestión de Biblioteca (Hito 5).

   Lo usan las dos páginas:
     · index.html → pantalla de inicio de sesión   (<body data-pagina="login">)
     · panel.html → panel principal por perfil      (<body data-pagina="panel">)

   Reglas del proyecto que se respetan aquí:
     · La GUI NUNCA habla con la base de datos: todo es HTTP/JSON contra la API.
     · Mismo origen que la API (Express sirve esta carpeta): no hay CORS.
     · La sesión es un token opaco (no es un JWT) que la API devuelve en /login
       junto con el perfil; se manda en cada petición como "Authorization: Bearer".

   Organización del archivo:
     1. Constantes y utilidades (HTML seguro, fechas)
     2. Sesión (localStorage)
     3. Cliente de la API (fetch + manejo de errores)
     4. Componentes de interfaz (avisos, modales, formularios, tablas)
     5. Vistas: catálogo, ejemplares, lectores, préstamos, mis préstamos, cuentas, reportes
     6. Enrutador del panel (según el perfil)
     7. Arranque de index.html y de panel.html
   ========================================================================== */
'use strict';

/* ==========================================================================
   1. CONSTANTES Y UTILIDADES
   ========================================================================== */

const CLAVE_SESION = 'biblioteca.sesion';

// Perfiles que reconoce la API (campo "perfil" de la respuesta de /login)
const PERFILES = {
  lector:        { etiqueta: 'Lector' },
  bibliotecario: { etiqueta: 'Bibliotecario' },
  administrador: { etiqueta: 'Administrador' },
  auditor:       { etiqueta: 'Auditor' },
};

// Condición física de un ejemplar (enum de openapi.js)
const ESTADOS_EJEMPLAR = ['bueno', 'dañado', 'perdido'];

// Estado compartido entre vistas (p. ej. "Ver préstamos" desde Lectores)
const memoria = { documentoPrestamos: '' };

/* ---------- Plantillas HTML con escape automático ----------
   Los datos vienen de la base y pueden contener "<" o comillas: para evitar
   inyección de HTML, toda interpolación en h`...` se escapa, salvo que sea
   el resultado de otro h`...` (o de crudo()). */
class Crudo {
  constructor(texto) { this.texto = texto; }
  toString() { return this.texto; }
}
const crudo = (texto) => new Crudo(texto);

function esc(valor) {
  return String(valor).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function valorHtml(v) {
  if (v instanceof Crudo) return v.texto;
  if (Array.isArray(v)) return v.map(valorHtml).join('');
  if (v === null || v === undefined || v === false) return '';
  return esc(v);
}

// Etiqueta de plantilla: h`<td>${dato}</td>` devuelve un Crudo ya escapado
function h(partes, ...valores) {
  let salida = '';
  partes.forEach((parte, i) => {
    salida += parte;
    if (i < valores.length) salida += valorHtml(valores[i]);
  });
  return new Crudo(salida);
}

// Atributos HTML a partir de un objeto (omite los vacíos / false)
function atributos(obj) {
  return crudo(Object.entries(obj)
    .filter(([, v]) => v !== undefined && v !== null && v !== false)
    .map(([k, v]) => (v === true ? k : `${k}="${esc(v)}"`))
    .join(' '));
}

/* ---------- Fechas ----------
   La API entrega las fechas como texto ('2026-12-01' o '2026-12-01T10:30:00').
   Se formatean cortando el texto, sin pasar por Date, para evitar desfases de zona horaria. */
function fechaCorta(valor) {
  if (!valor) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(valor);
}

const nombreCompleto = (o) => `${o.nombres} ${o.apellidos}`;

/* ==========================================================================
   2. SESIÓN (localStorage)
   ========================================================================== */

const Sesion = {
  // Devuelve { token, perfil, nombres, apellidos, usuario } o null si no hay sesión válida
  leer() {
    try {
      const s = JSON.parse(localStorage.getItem(CLAVE_SESION));
      return s && s.token && PERFILES[s.perfil] ? s : null;
    } catch { return null; }
  },
  guardar(datos) {
    try { localStorage.setItem(CLAVE_SESION, JSON.stringify(datos)); } catch { /* almacenamiento bloqueado */ }
  },
  limpiar() {
    try { localStorage.removeItem(CLAVE_SESION); } catch { /* nada que hacer */ }
  },
};

// Borra la sesión local y vuelve al login (motivo: 'expirada', 'salida', ...)
function cerrarSesionLocal(motivo) {
  Sesion.limpiar();
  location.replace('index.html' + (motivo ? `?motivo=${motivo}` : ''));
}

/* ==========================================================================
   3. CLIENTE DE LA API
   ========================================================================== */

// Error con el estado HTTP y el mensaje que mandó la API ({ error, detalle })
class ErrorApi extends Error {
  constructor(estado, mensaje, detalle) {
    super(mensaje);
    this.estado = estado;
    this.detalle = detalle;
  }
}

/**
 * Llama a la API y devuelve el JSON (o null si la respuesta es 204).
 *  - ruta:  '/libros'
 *  - opciones.query: parámetros de la URL (se omiten los vacíos)
 *  - opciones.cuerpo: objeto que se envía como JSON
 *  - opciones.autenticada: false solo para /login
 * Ante un 401 en una ruta autenticada, cierra la sesión y vuelve al login.
 */
async function api(ruta, { metodo = 'GET', cuerpo, query, autenticada = true } = {}) {
  const url = new URL(ruta, location.origin);
  for (const [clave, valor] of Object.entries(query ?? {})) {
    if (valor !== undefined && valor !== null && valor !== '') url.searchParams.set(clave, String(valor));
  }
  const cabeceras = { Accept: 'application/json' };
  if (cuerpo !== undefined) cabeceras['Content-Type'] = 'application/json';
  const sesion = Sesion.leer();
  if (autenticada && sesion) cabeceras.Authorization = `Bearer ${sesion.token}`;

  let respuesta;
  try {
    respuesta = await fetch(url, {
      method: metodo,
      headers: cabeceras,
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
    });
  } catch {
    throw new ErrorApi(0, 'No se pudo conectar con el servidor. Verifique que la API esté en ejecución.');
  }

  if (respuesta.status === 204) return null;
  let datos = null;
  try { datos = await respuesta.json(); } catch { /* respuesta sin JSON */ }

  if (!respuesta.ok) {
    if (respuesta.status === 401 && autenticada) {
      cerrarSesionLocal('expirada');
      throw new ErrorApi(401, 'Su sesión ha expirado. Inicie sesión de nuevo.');
    }
    throw new ErrorApi(respuesta.status, datos?.error ?? `Error ${respuesta.status} del servidor`, datos?.detalle);
  }
  return datos;
}

/* ==========================================================================
   4. COMPONENTES DE INTERFAZ
   ========================================================================== */

/* ---------- Avisos emergentes (toasts) ---------- */

const TITULOS_ERROR = {
  0: 'Sin conexión', 400: 'Datos no válidos', 403: 'Sin permisos', 404: 'No encontrado',
  409: 'Registro duplicado', 413: 'Petición demasiado grande', 422: 'Operación no permitida',
};

function toast(mensaje, tipo = 'success', { titulo, detalle } = {}) {
  const contenedor = document.getElementById('toasts');
  if (!contenedor) { alert(mensaje); return; }
  const iconos = {
    success: 'bi-check-circle-fill', danger: 'bi-x-octagon-fill',
    warning: 'bi-exclamation-triangle-fill', info: 'bi-info-circle-fill',
  };
  const el = document.createElement('div');
  el.className = `toast toast-bib toast-${tipo}`;
  el.setAttribute('role', tipo === 'danger' || tipo === 'warning' ? 'alert' : 'status');
  el.innerHTML = h`
    <div class="d-flex gap-2 p-3 align-items-start">
      <i class="bi ${iconos[tipo]}"></i>
      <div class="flex-grow-1">
        ${titulo ? h`<div class="fw-semibold">${titulo}</div>` : ''}
        <div>${mensaje}</div>
        ${detalle ? h`<div class="small text-body-secondary mt-1">${detalle}</div>` : ''}
      </div>
      <button type="button" class="btn-close" data-bs-dismiss="toast" aria-label="Cerrar"></button>
    </div>`.toString();
  contenedor.appendChild(el);
  const t = new bootstrap.Toast(el, { delay: tipo === 'success' ? 5000 : 9000 });
  el.addEventListener('hidden.bs.toast', () => el.remove());
  t.show();
}

// Muestra en un toast cualquier error (de la API o inesperado). Nunca queda en silencio.
function mostrarError(err) {
  if (err instanceof ErrorApi) {
    if (err.estado === 401) return;                 // ya se redirige al login
    const tipo = err.estado >= 500 || err.estado === 0 || err.estado === 403 ? 'danger' : 'warning';
    toast(err.message, tipo, { titulo: TITULOS_ERROR[err.estado] ?? 'No se pudo completar', detalle: err.detalle });
  } else {
    console.error(err);
    toast('Ocurrió un error inesperado en la aplicación. Recargue la página e intente de nuevo.', 'danger',
      { titulo: 'Error inesperado' });
  }
}

// HTML del mensaje de error (para alertas dentro de un formulario)
function mensajeErrorHtml(err) {
  if (err instanceof ErrorApi) {
    return h`<strong>${TITULOS_ERROR[err.estado] ?? 'No se pudo completar'}:</strong> ${err.message}${err.detalle ? h`<div class="small mt-1">${err.detalle}</div>` : ''}`;
  }
  console.error(err);
  return h`<strong>Error inesperado.</strong> Intente de nuevo.`;
}

/* ---------- Estados de carga y de error dentro de una vista ---------- */

const cargandoHtml = (texto = 'Cargando…') => h`
  <div class="text-center text-body-secondary py-5">
    <div class="spinner-border" role="status" aria-hidden="true"></div>
    <div class="mt-2">${texto}</div>
  </div>`;

function errorVistaHtml(err) {
  if (!(err instanceof ErrorApi)) console.error(err);
  return h`
    <div class="p-3">
      <div class="alert alert-danger mb-0 d-flex align-items-start gap-3" role="alert">
        <i class="bi bi-exclamation-octagon-fill fs-4"></i>
        <div class="flex-grow-1">
          <strong>${err instanceof ErrorApi ? (TITULOS_ERROR[err.estado] ?? 'No se pudo cargar') : 'Error inesperado'}</strong>
          <div>${err.message ?? 'Intente de nuevo.'}</div>
          ${err.detalle ? h`<div class="small">${err.detalle}</div>` : ''}
          <button class="btn btn-sm btn-outline-danger mt-2" data-accion="reintentar"><i class="bi bi-arrow-clockwise me-1"></i>Reintentar</button>
        </div>
      </div>
    </div>`;
}

// Deshabilita un botón y muestra un spinner mientras dura la operación
async function conCarga(boton, operacion) {
  const original = boton.innerHTML;
  boton.disabled = true;
  boton.innerHTML = `<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>${original}`;
  try {
    return await operacion();
  } finally {
    boton.disabled = false;
    boton.innerHTML = original;
  }
}

/* ---------- Modales ---------- */

// Abre el modal general con el contenido dado (debe traer su propio .modal-content)
function abrirModal(contenido, { tamano = '' } = {}) {
  const el = document.getElementById('modalGeneral');
  const dialogo = el.querySelector('.modal-dialog');
  dialogo.className = `modal-dialog modal-dialog-scrollable ${tamano}`;
  dialogo.innerHTML = contenido.toString();
  const modal = bootstrap.Modal.getOrCreateInstance(el);
  modal.show();
  return { el, dialogo, cerrar: () => modal.hide() };
}

// Confirmación antes de una acción crítica. Devuelve una promesa: true si el usuario acepta.
function confirmar({ titulo = 'Confirmar acción', mensaje, textoBoton = 'Confirmar', peligro = false }) {
  return new Promise((resolver) => {
    const el = document.getElementById('modalConfirmar');
    el.querySelector('.modal-title').textContent = titulo;
    el.querySelector('[data-cuerpo]').innerHTML = valorHtml(mensaje);
    const boton = el.querySelector('[data-ok]');
    boton.textContent = textoBoton;
    boton.className = `btn ${peligro ? 'btn-danger' : 'btn-primary'}`;
    let aceptado = false;
    const modal = bootstrap.Modal.getOrCreateInstance(el);
    const alAceptar = () => { aceptado = true; modal.hide(); };
    const alOcultar = () => {
      boton.removeEventListener('click', alAceptar);
      el.removeEventListener('hidden.bs.modal', alOcultar);
      resolver(aceptado);
    };
    boton.addEventListener('click', alAceptar);
    el.addEventListener('hidden.bs.modal', alOcultar);
    modal.show();
  });
}

/* ---------- Formularios dentro de un modal ----------
   Cada campo: { nombre, etiqueta, tipo, requerido, patron, ayuda, soloLectura, ancho,
                 opciones: [{valor, texto}], sugerencias: [...], min, max, minlength, maxlength, valor }
*/
function campoHtml(c, valores) {
  const id = `f_${c.nombre}`;
  const valor = valores[c.nombre] ?? c.valor ?? '';
  let control;
  if (c.opciones) {
    control = h`<select class="form-select" id="${id}" name="${c.nombre}" ${atributos({ required: c.requerido, disabled: c.soloLectura })}>
      ${c.opciones.map((o) => h`<option value="${o.valor}" ${atributos({ selected: String(o.valor) === String(valor) })}>${o.texto}</option>`)}
    </select>`;
  } else {
    control = h`<input class="form-control" id="${id}" name="${c.nombre}" value="${valor}"
      ${atributos({
        type: c.tipo ?? 'text', required: c.requerido, pattern: c.patron, readonly: c.soloLectura,
        min: c.min, max: c.max, minlength: c.minlength, maxlength: c.maxlength,
        list: c.sugerencias ? `${id}_lista` : undefined, autocomplete: 'off',
      })}>
      ${c.sugerencias ? h`<datalist id="${id}_lista">${c.sugerencias.map((s) => h`<option value="${s}">`)}</datalist>` : ''}`;
  }
  return h`
    <div class="${c.ancho ?? 'col-12'}">
      <label class="form-label" for="${id}">${c.etiqueta}${c.requerido ? '' : h` <span class="text-body-secondary small">(opcional)</span>`}</label>
      ${control}
      ${c.ayuda ? h`<div class="form-text">${c.ayuda}</div>` : ''}
      <div class="invalid-feedback">${c.invalido ?? 'Revise este campo: es obligatorio o no tiene el formato esperado.'}</div>
    </div>`;
}

function leerFormulario(form, campos) {
  const datos = {};
  for (const c of campos) {
    const bruto = form.elements[c.nombre].value;
    if (c.tipo === 'number') datos[c.nombre] = bruto === '' ? null : Number(bruto);
    else datos[c.nombre] = bruto.trim();
  }
  return datos;
}

/**
 * Abre un formulario en un modal. Valida en el navegador y llama a alEnviar(datos, cerrar).
 * Si alEnviar lanza un error, se muestra DENTRO del modal (el formulario sigue abierto).
 */
function abrirFormulario({ titulo, campos, valores = {}, textoEnviar = 'Guardar', nota, tamano = '', alEnviar, alAbrir }) {
  const { el, dialogo, cerrar } = abrirModal(h`
    <form class="modal-content" novalidate>
      <div class="modal-header">
        <h2 class="modal-title fs-5">${titulo}</h2>
        <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button>
      </div>
      <div class="modal-body">
        ${nota ? h`<div class="text-body-secondary small mb-3">${nota}</div>` : ''}
        <div class="alert alert-danger d-none" role="alert" data-error></div>
        <div class="row g-3">${campos.map((c) => campoHtml(c, valores))}</div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancelar</button>
        <button type="submit" class="btn btn-primary">${textoEnviar}</button>
      </div>
    </form>`, { tamano });

  const form = dialogo.querySelector('form');
  const aviso = form.querySelector('[data-error]');

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    aviso.classList.add('d-none');
    if (!form.checkValidity()) {
      form.classList.add('was-validated');
      form.querySelector(':invalid')?.focus();
      return;
    }
    const boton = form.querySelector('[type=submit]');
    await conCarga(boton, async () => {
      try {
        await alEnviar(leerFormulario(form, campos), cerrar);
      } catch (err) {
        if (err.estado === 401) return;
        aviso.innerHTML = mensajeErrorHtml(err).toString();
        aviso.classList.remove('d-none');
        aviso.scrollIntoView({ block: 'nearest' });
      }
    });
  });

  el.addEventListener('shown.bs.modal', () => {
    form.querySelector('input:not([readonly]), select')?.focus();
  }, { once: true });
  alAbrir?.(form);
}

/* ---------- Piezas de tablas y vistas ---------- */

function cabeceraVista(titulo, subtitulo, acciones = '') {
  return h`
    <div class="encabezado-vista">
      <div><h1>${titulo}</h1>${subtitulo ? h`<p>${subtitulo}</p>` : ''}</div>
      <div class="d-flex gap-2 flex-wrap no-imprimir">${acciones}</div>
    </div>`;
}

function tablaHtml(encabezados, filas, vacio = 'No hay registros para mostrar.') {
  if (filas.length === 0) {
    return h`<div class="text-center text-body-secondary py-5"><i class="bi bi-inbox fs-2 d-block mb-2"></i>${vacio}</div>`;
  }
  return h`
    <div class="table-responsive">
      <table class="table table-hover align-middle mb-0 tabla-bib">
        <thead><tr>${encabezados.map((t) => h`<th scope="col">${t}</th>`)}</tr></thead>
        <tbody>${filas}</tbody>
      </table>
    </div>
    <div class="px-3 py-2 border-top small text-body-secondary">${filas.length} ${filas.length === 1 ? 'registro' : 'registros'}</div>`;
}

const barraBusqueda = (placeholder) => h`
  <form class="tarjeta p-3 mb-3 d-flex gap-2" data-buscar role="search">
    <div class="input-group">
      <span class="input-group-text"><i class="bi bi-search"></i></span>
      <input type="search" class="form-control" name="q" placeholder="${placeholder}" autocomplete="off" aria-label="${placeholder}">
    </div>
    <button class="btn btn-outline-primary" type="submit">Buscar</button>
  </form>`;

// Conecta el buscador: busca al enviar y también al dejar de escribir (350 ms). Devuelve el leedor del texto.
function enlazarBusqueda(raiz, alBuscar) {
  const form = raiz.querySelector('[data-buscar]');
  const campo = form.elements.q;
  let temporizador;
  campo.addEventListener('input', () => { clearTimeout(temporizador); temporizador = setTimeout(alBuscar, 350); });
  form.addEventListener('submit', (ev) => { ev.preventDefault(); clearTimeout(temporizador); alBuscar(); });
  return () => campo.value.trim();
}

// Un solo "click" delegado por vista: los botones llevan data-accion="nombre"
function delegar(raiz, manejadores) {
  raiz.addEventListener('click', async (ev) => {
    const boton = ev.target.closest('[data-accion]');
    if (!boton || !raiz.contains(boton)) return;
    const manejador = manejadores[boton.dataset.accion];
    if (!manejador) return;
    ev.preventDefault();
    try { await manejador(boton, ev); } catch (err) { mostrarError(err); }
  });
}

/* ---------- Insignias ---------- */

const insigniaMora = () => h`<span class="badge text-bg-danger"><i class="bi bi-exclamation-triangle-fill me-1"></i>En mora</span>`;

function insigniaPrestamo(p) {
  const estado = p.estado === 'en_uso'
    ? h`<span class="badge text-bg-primary">En uso</span>`
    : h`<span class="badge text-bg-secondary">Devuelto</span>`;
  return h`${estado} ${p.en_mora ? insigniaMora() : ''}`;
}

function insigniaEjemplar(estado) {
  const clase = { bueno: 'text-bg-success', 'dañado': 'text-bg-warning', perdido: 'text-bg-danger' }[estado] ?? 'text-bg-secondary';
  return h`<span class="badge ${clase}">${estado}</span>`;
}

const textoEstadoEjemplar = (e) => ({ bueno: 'Bueno', 'dañado': 'Dañado', perdido: 'Perdido' }[e] ?? e);

/* ==========================================================================
   5. VISTAS
   Cada vista recibe un contenedor nuevo (raiz) y lo llena. Si el usuario
   cambia de sección mientras se carga, el contenedor ya está desconectado
   y la respuesta tardía se escribe en el vacío sin afectar a la vista nueva.
   ========================================================================== */

/* --------------------------------------------------------------------------
   5.1 Catálogo de libros  (lector: solo consulta · bibliotecario: gestión)
   API: GET /libros?q= · POST /libros · PUT /libros/:isbn · DELETE /libros/:isbn
   -------------------------------------------------------------------------- */
async function vistaCatalogo(raiz) {
  const esBiblio = Sesion.leer().perfil === 'bibliotecario';
  let libros = [];
  let peticion = 0;   // descarta respuestas viejas si se escribe rápido

  raiz.innerHTML = h`
    ${cabeceraVista(
      'Catálogo de libros',
      esBiblio ? 'Registre y edite libros, y administre sus ejemplares.' : 'Consulte los libros y cuántos ejemplares hay disponibles hoy.',
      esBiblio ? h`<button class="btn btn-primary" data-accion="nuevo"><i class="bi bi-plus-lg me-1"></i>Nuevo libro</button>` : '')}
    ${barraBusqueda('Buscar por título, autor o categoría')}
    <div class="tarjeta" data-resultado></div>`;
  const zona = raiz.querySelector('[data-resultado]');
  const textoBusqueda = enlazarBusqueda(raiz, cargar);

  async function cargar() {
    const turno = ++peticion;
    zona.innerHTML = cargandoHtml('Consultando el catálogo…');
    try {
      const datos = await api('/libros', { query: { q: textoBusqueda() } });
      if (turno !== peticion) return;
      libros = datos;
      pintar();
    } catch (err) {
      if (turno === peticion) zona.innerHTML = errorVistaHtml(err);
    }
  }

  function pintar() {
    const encabezados = ['ISBN', 'Título', 'Autor', 'Categoría', 'Año', 'Disponibilidad'];
    if (esBiblio) encabezados.push('Acciones');
    const filas = libros.map((l) => h`
      <tr>
        <td class="text-nowrap"><code>${l.isbn}</code></td>
        <td><strong>${l.titulo}</strong>${l.editorial ? h`<span class="celda-secundaria">${l.editorial}</span>` : ''}</td>
        <td>${l.autor}</td>
        <td>${l.categoria}</td>
        <td>${l.anio_publicacion}</td>
        <td class="text-nowrap">
          ${l.disponibles > 0
            ? h`<span class="badge text-bg-success">${l.disponibles} de ${l.ejemplares} disponibles</span>`
            : h`<span class="badge text-bg-danger">${l.ejemplares === 0 ? 'Sin ejemplares' : `Agotado (0 de ${l.ejemplares})`}</span>`}
        </td>
        ${esBiblio ? h`<td class="text-nowrap">
          <a class="btn btn-sm btn-outline-primary" href="#ejemplares/${encodeURIComponent(l.isbn)}" title="Gestionar ejemplares"><i class="bi bi-stack"></i><span class="d-none d-xl-inline ms-1">Ejemplares</span></a>
          <button class="btn btn-sm btn-outline-secondary" data-accion="editar" data-isbn="${l.isbn}" title="Editar"><i class="bi bi-pencil"></i></button>
          <button class="btn btn-sm btn-outline-danger" data-accion="baja" data-isbn="${l.isbn}" title="Dar de baja"><i class="bi bi-trash"></i></button>
        </td>` : ''}
      </tr>`);
    zona.innerHTML = tablaHtml(encabezados, filas, 'No se encontraron libros con ese criterio.').toString();
  }

  // Formulario de alta / edición de un libro
  function formularioLibro(libro) {
    const edicion = Boolean(libro);
    const categorias = [...new Set(libros.map((l) => l.categoria))].sort();
    const campos = [
      { nombre: 'isbn', etiqueta: 'ISBN', requerido: true, patron: '[0-9]{13}', ayuda: '13 dígitos, sin guiones.', soloLectura: edicion, ancho: 'col-md-6', invalido: 'El ISBN debe tener exactamente 13 dígitos.' },
      { nombre: 'anio_publicacion', etiqueta: 'Año de publicación', tipo: 'number', requerido: true, min: 1, ancho: 'col-md-6' },
      { nombre: 'titulo', etiqueta: 'Título', requerido: true },
      { nombre: 'autor', etiqueta: 'Autor', requerido: true, ancho: 'col-md-6' },
      { nombre: 'categoria', etiqueta: 'Categoría', requerido: true, ancho: 'col-md-6', sugerencias: categorias, ayuda: 'Si la categoría no existe, se crea.' },
      { nombre: 'editorial', etiqueta: 'Editorial', ancho: edicion ? 'col-12' : 'col-md-8' },
    ];
    if (!edicion) {
      campos.push({ nombre: 'ejemplares', etiqueta: 'Ejemplares', tipo: 'number', requerido: true, min: 0, max: 100, valor: 1, ancho: 'col-md-4', ayuda: 'Copias que se crean con el libro (0–100).' });
    }
    abrirFormulario({
      titulo: edicion ? 'Editar libro' : 'Nuevo libro',
      textoEnviar: edicion ? 'Guardar cambios' : 'Registrar libro',
      tamano: 'modal-lg', campos, valores: libro ?? {},
      alEnviar: async (d, cerrar) => {
        const editorial = d.editorial === '' ? null : d.editorial;
        if (edicion) {
          await api(`/libros/${encodeURIComponent(libro.isbn)}`, {
            metodo: 'PUT',
            cuerpo: { titulo: d.titulo, autor: d.autor, categoria: d.categoria, anio_publicacion: d.anio_publicacion, editorial },
          });
          toast(`Se actualizó «${d.titulo}».`);
        } else {
          await api('/libros', { metodo: 'POST', cuerpo: { ...d, editorial } });
          toast(`Se registró «${d.titulo}» con ${d.ejemplares} ejemplar(es).`);
        }
        cerrar();
        cargar();
      },
    });
  }

  delegar(raiz, {
    reintentar: cargar,
    nuevo: () => formularioLibro(null),
    editar: (b) => formularioLibro(libros.find((l) => l.isbn === b.dataset.isbn)),
    baja: async (b) => {
      const libro = libros.find((l) => l.isbn === b.dataset.isbn);
      const ok = await confirmar({
        titulo: 'Dar de baja el libro', peligro: true, textoBoton: 'Dar de baja',
        mensaje: h`¿Dar de baja <strong>«${libro.titulo}»</strong>? Dejará de aparecer en el catálogo; el historial de préstamos se conserva.`,
      });
      if (!ok) return;
      await conCarga(b, () => api(`/libros/${encodeURIComponent(libro.isbn)}`, { metodo: 'DELETE' }));
      toast(`«${libro.titulo}» se dio de baja.`);
      cargar();
    },
  });

  cargar();
}

/* --------------------------------------------------------------------------
   5.2 Ejemplares de un libro  (bibliotecario)  ·  ruta: #ejemplares/<isbn>
   API: GET /libros/:isbn · GET/POST /libros/:isbn/ejemplares · PATCH /ejemplares/:id
   -------------------------------------------------------------------------- */
async function vistaEjemplares(raiz, [isbn]) {
  if (!isbn) { location.replace('#catalogo'); return; }
  const ruta = `/libros/${encodeURIComponent(isbn)}`;
  raiz.innerHTML = cargandoHtml('Cargando ejemplares…').toString();

  async function cargar() {
    raiz.innerHTML = cargandoHtml('Cargando ejemplares…').toString();
    let libro; let ejemplares;
    try {
      [libro, ejemplares] = await Promise.all([api(ruta), api(`${ruta}/ejemplares`)]);
    } catch (err) {
      raiz.innerHTML = h`<a href="#catalogo" class="btn btn-link px-0 mb-2"><i class="bi bi-arrow-left"></i> Volver al catálogo</a><div class="tarjeta">${errorVistaHtml(err)}</div>`.toString();
      return;
    }

    const filas = ejemplares.map((e) => h`
      <tr>
        <td>${e.id_ejemplar}</td>
        <td><code>${e.codigo}</code></td>
        <td>${insigniaEjemplar(e.estado)}</td>
        <td>${e.prestado ? h`<span class="badge text-bg-primary">Prestado</span>` : h`<span class="text-body-secondary">No</span>`}</td>
        <td>${e.disponible ? h`<span class="badge text-bg-success">Disponible</span>` : h`<span class="badge text-bg-secondary">No disponible</span>`}</td>
        <td class="text-nowrap">
          ${ESTADOS_EJEMPLAR.filter((s) => s !== e.estado).map((s) => h`
            <button class="btn btn-sm btn-outline-secondary" data-accion="estado" data-id="${e.id_ejemplar}" data-codigo="${e.codigo}" data-estado="${s}">
              Marcar ${s}</button>`)}
        </td>
      </tr>`);

    raiz.innerHTML = h`
      <a href="#catalogo" class="btn btn-link px-0 mb-2"><i class="bi bi-arrow-left"></i> Volver al catálogo</a>
      ${cabeceraVista(libro.titulo, `${libro.autor} · ISBN ${libro.isbn} · ${libro.disponibles} de ${libro.ejemplares} disponibles`)}
      <form class="tarjeta p-3 mb-3 d-flex flex-wrap align-items-end gap-2" data-agregar>
        <div>
          <label class="form-label mb-1" for="cantidad">Agregar copias nuevas</label>
          <input type="number" class="form-control" id="cantidad" name="cantidad" min="1" max="100" value="1" required style="width:8rem">
        </div>
        <button type="submit" class="btn btn-primary"><i class="bi bi-plus-lg me-1"></i>Agregar</button>
        <span class="small text-body-secondary">Las copias nuevas entran en estado «bueno».</span>
      </form>
      <div class="tarjeta">${tablaHtml(['ID', 'Código', 'Condición física', 'Préstamo', 'Disponibilidad', 'Cambiar condición'], filas, 'Este libro todavía no tiene ejemplares.')}</div>`
      .toString();

    raiz.querySelector('[data-agregar]').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const form = ev.currentTarget;
      if (!form.checkValidity()) { form.reportValidity(); return; }
      try {
        const nuevas = await conCarga(form.querySelector('[type=submit]'),
          () => api(`${ruta}/ejemplares`, { metodo: 'POST', cuerpo: { cantidad: Number(form.cantidad.value) } }));
        toast(`Se agregaron ${nuevas.length} copia(s): ${nuevas.map((n) => n.codigo).join(', ')}.`);
        cargar();
      } catch (err) { mostrarError(err); }
    });
  }

  delegar(raiz, {
    reintentar: cargar,
    estado: async (b) => {
      const { id, codigo, estado } = b.dataset;
      if (estado !== 'bueno') {
        const ok = await confirmar({
          titulo: 'Cambiar condición del ejemplar', peligro: true, textoBoton: `Marcar ${estado}`,
          mensaje: h`¿Marcar el ejemplar <strong>${codigo}</strong> como <strong>${estado}</strong>? Dejará de estar disponible para préstamo.`,
        });
        if (!ok) return;
      }
      await conCarga(b, () => api(`/ejemplares/${id}`, { metodo: 'PATCH', cuerpo: { estado } }));
      toast(`El ejemplar ${codigo} quedó como «${estado}».`);
      cargar();
    },
  });

  cargar();
}

/* --------------------------------------------------------------------------
   5.3 Lectores  (bibliotecario)
   API: GET /lectores?q= · POST /lectores · PUT /lectores/:documento · DELETE /lectores/:documento
   -------------------------------------------------------------------------- */
async function vistaLectores(raiz) {
  let lectores = [];
  let peticion = 0;

  raiz.innerHTML = h`
    ${cabeceraVista('Lectores', 'Registre y actualice los datos de los lectores de la biblioteca.',
      h`<button class="btn btn-primary" data-accion="nuevo"><i class="bi bi-person-plus me-1"></i>Registrar lector</button>`)}
    ${barraBusqueda('Buscar por documento, nombre o correo')}
    <div class="tarjeta" data-resultado></div>`;
  const zona = raiz.querySelector('[data-resultado]');
  const textoBusqueda = enlazarBusqueda(raiz, cargar);

  async function cargar() {
    const turno = ++peticion;
    zona.innerHTML = cargandoHtml('Consultando lectores…');
    try {
      const datos = await api('/lectores', { query: { q: textoBusqueda() } });
      if (turno !== peticion) return;
      lectores = datos;
      pintar();
    } catch (err) {
      if (turno === peticion) zona.innerHTML = errorVistaHtml(err);
    }
  }

  function pintar() {
    const filas = lectores.map((l) => h`
      <tr class="${l.en_mora && l.activa ? 'fila-mora' : ''} ${l.activa ? '' : 'fila-inactiva'}">
        <td class="text-nowrap"><code>${l.documento}</code></td>
        <td><strong>${nombreCompleto(l)}</strong></td>
        <td>${l.correo}</td>
        <td>${l.telefono}</td>
        <td class="text-nowrap">${fechaCorta(l.fecha_creacion)}</td>
        <td class="text-nowrap">
          ${l.activa ? h`<span class="badge text-bg-success">Activo</span>` : h`<span class="badge text-bg-secondary">Inactivo</span>`}
          ${l.en_mora ? insigniaMora() : ''}
        </td>
        <td class="text-nowrap">
          <button class="btn btn-sm btn-outline-primary" data-accion="prestamos" data-documento="${l.documento}" title="Ver sus préstamos"><i class="bi bi-arrow-left-right"></i></button>
          <button class="btn btn-sm btn-outline-secondary" data-accion="editar" data-documento="${l.documento}" title="Editar"><i class="bi bi-pencil"></i></button>
          ${l.activa ? h`<button class="btn btn-sm btn-outline-danger" data-accion="baja" data-documento="${l.documento}" title="Dar de baja"><i class="bi bi-person-x"></i></button>` : ''}
        </td>
      </tr>`);
    zona.innerHTML = tablaHtml(['Documento', 'Nombre', 'Correo', 'Teléfono', 'Registro', 'Estado', 'Acciones'], filas,
      'No se encontraron lectores con ese criterio.').toString();
  }

  const camposPersonales = [
    { nombre: 'nombres', etiqueta: 'Nombres', requerido: true, ancho: 'col-md-6' },
    { nombre: 'apellidos', etiqueta: 'Apellidos', requerido: true, ancho: 'col-md-6' },
    { nombre: 'correo', etiqueta: 'Correo electrónico', tipo: 'email', requerido: true, ancho: 'col-md-7' },
    { nombre: 'telefono', etiqueta: 'Teléfono', tipo: 'tel', requerido: true, patron: '[0-9]{7,10}', ancho: 'col-md-5', ayuda: '7 a 10 dígitos.', invalido: 'El teléfono debe tener entre 7 y 10 dígitos.' },
  ];

  function formularioLector(lector) {
    const edicion = Boolean(lector);
    const campos = edicion
      ? [{ nombre: 'documento', etiqueta: 'Documento', soloLectura: true, requerido: true }, ...camposPersonales]
      : [{ nombre: 'documento', etiqueta: 'Documento', requerido: true, patron: '[0-9]{6,15}', ayuda: '6 a 15 dígitos. Será su usuario y su contraseña inicial.', invalido: 'El documento debe tener entre 6 y 15 dígitos.' }, ...camposPersonales];
    abrirFormulario({
      titulo: edicion ? `Editar lector ${lector.documento}` : 'Registrar lector',
      textoEnviar: edicion ? 'Guardar cambios' : 'Registrar lector',
      tamano: 'modal-lg', campos, valores: lector ?? {},
      alEnviar: async (d, cerrar) => {
        if (edicion) {
          await api(`/lectores/${encodeURIComponent(lector.documento)}`, {
            metodo: 'PUT', cuerpo: { nombres: d.nombres, apellidos: d.apellidos, correo: d.correo, telefono: d.telefono },
          });
          toast(`Se actualizaron los datos de ${d.nombres} ${d.apellidos}.`);
        } else {
          await api('/lectores', { metodo: 'POST', cuerpo: d });
          toast(`Lector registrado. Entra con usuario y contraseña «${d.documento}».`);
        }
        cerrar();
        cargar();
      },
    });
  }

  delegar(raiz, {
    reintentar: cargar,
    nuevo: () => formularioLector(null),
    editar: (b) => formularioLector(lectores.find((l) => l.documento === b.dataset.documento)),
    prestamos: (b) => { memoria.documentoPrestamos = b.dataset.documento; location.hash = '#prestamos'; },
    baja: async (b) => {
      const lector = lectores.find((l) => l.documento === b.dataset.documento);
      const ok = await confirmar({
        titulo: 'Dar de baja al lector', peligro: true, textoBoton: 'Dar de baja',
        mensaje: h`¿Dar de baja a <strong>${nombreCompleto(lector)}</strong> (${lector.documento})? No podrá iniciar sesión y se cerrarán sus sesiones abiertas. Su historial se conserva.`,
      });
      if (!ok) return;
      await conCarga(b, () => api(`/lectores/${encodeURIComponent(lector.documento)}`, { metodo: 'DELETE' }));
      toast(`${nombreCompleto(lector)} quedó inactivo.`);
      cargar();
    },
  });

  cargar();
}

/* --------------------------------------------------------------------------
   5.4 Mostrador de préstamos y devoluciones  (bibliotecario)
   API: GET /prestamos?abiertos=&documento= · POST /prestamos
        POST /prestamos/:id/devolucion · GET /libros?q= · GET /libros/:isbn/ejemplares
   -------------------------------------------------------------------------- */
async function vistaPrestamos(raiz) {
  let prestamos = [];
  let peticion = 0;
  const filtro = { abiertos: true, soloMora: false, documento: memoria.documentoPrestamos };
  memoria.documentoPrestamos = '';

  raiz.innerHTML = h`
    ${cabeceraVista('Préstamos y devoluciones', 'Registre un préstamo o la devolución de un ejemplar.')}

    <form class="tarjeta p-3 mb-3" data-prestamo novalidate>
      <h2 class="h6 mb-3"><i class="bi bi-journal-arrow-up me-1"></i>Registrar préstamo</h2>
      <div class="row g-3 align-items-end">
        <div class="col-md-3">
          <label class="form-label" for="p_documento">Documento del lector</label>
          <input class="form-control" id="p_documento" name="documento" required pattern="[0-9]{6,15}" inputmode="numeric" autocomplete="off">
          <div class="invalid-feedback">Escriba el documento del lector (6 a 15 dígitos).</div>
        </div>
        <div class="col-md-4">
          <label class="form-label" for="p_busqueda">Buscar libro</label>
          <div class="input-group">
            <input class="form-control" id="p_busqueda" name="busqueda" placeholder="Título, autor o categoría" autocomplete="off">
            <button class="btn btn-outline-primary" type="button" data-accion="buscar-libro"><i class="bi bi-search"></i></button>
          </div>
        </div>
        <div class="col-md-5">
          <label class="form-label" for="p_libro">Libro</label>
          <select class="form-select" id="p_libro" name="isbn" disabled><option value="">Primero busque un libro…</option></select>
        </div>
        <div class="col-md-4">
          <label class="form-label" for="p_ejemplar">Ejemplar disponible</label>
          <select class="form-select" id="p_ejemplar" name="ejemplar" disabled><option value="">Seleccione un libro…</option></select>
        </div>
        <div class="col-md-3">
          <label class="form-label" for="p_manual">…o ID de ejemplar <span class="text-body-secondary small">(opcional)</span></label>
          <input class="form-control" type="number" min="1" id="p_manual" name="manual" placeholder="p. ej. 5">
        </div>
        <div class="col-md-3">
          <button class="btn btn-primary w-100" type="submit"><i class="bi bi-check2-circle me-1"></i>Registrar préstamo</button>
        </div>
      </div>
    </form>

    <form class="tarjeta p-3 mb-3 d-flex flex-wrap gap-3 align-items-end" data-filtros>
      <div>
        <label class="form-label mb-1" for="f_documento">Filtrar por documento</label>
        <input class="form-control" id="f_documento" name="documento" value="${filtro.documento}" inputmode="numeric" autocomplete="off" style="width:13rem">
      </div>
      <div class="form-check mb-2">
        <input class="form-check-input" type="checkbox" id="f_abiertos" name="abiertos" ${atributos({ checked: filtro.abiertos })}>
        <label class="form-check-label" for="f_abiertos">Solo abiertos</label>
      </div>
      <div class="form-check mb-2">
        <input class="form-check-input" type="checkbox" id="f_mora" name="soloMora">
        <label class="form-check-label" for="f_mora">Solo en mora</label>
      </div>
      <button class="btn btn-outline-primary" type="submit"><i class="bi bi-funnel me-1"></i>Filtrar</button>
      <button class="btn btn-link" type="button" data-accion="limpiar">Limpiar</button>
    </form>

    <div class="tarjeta" data-resultado></div>`;

  const zona = raiz.querySelector('[data-resultado]');
  const formPrestamo = raiz.querySelector('[data-prestamo]');
  const formFiltros = raiz.querySelector('[data-filtros]');
  const selLibro = formPrestamo.elements.isbn;
  const selEjemplar = formPrestamo.elements.ejemplar;

  /* ----- Tabla de préstamos ----- */
  async function cargar() {
    const turno = ++peticion;
    zona.innerHTML = cargandoHtml('Consultando préstamos…');
    try {
      const datos = await api('/prestamos', {
        query: { abiertos: filtro.abiertos ? 'true' : undefined, documento: filtro.documento },
      });
      if (turno !== peticion) return;
      prestamos = datos;
      pintar();
    } catch (err) {
      if (turno === peticion) zona.innerHTML = errorVistaHtml(err);
    }
  }

  function pintar() {
    // Más recientes primero; "solo en mora" se filtra aquí porque la API no lo ofrece
    const lista = prestamos.filter((p) => !filtro.soloMora || p.en_mora).reverse();
    const filas = lista.map((p) => h`
      <tr class="${p.en_mora ? 'fila-mora' : ''}">
        <td>#${p.id_prestamo}</td>
        <td><code>${p.documento_lector}</code><span class="celda-secundaria">${p.lector}</span></td>
        <td><strong>${p.titulo}</strong><span class="celda-secundaria">ISBN ${p.isbn}</span></td>
        <td class="text-nowrap"><code>${p.codigo_ejemplar}</code><span class="celda-secundaria">id ${p.id_ejemplar}</span></td>
        <td class="text-nowrap">${fechaCorta(p.fecha_prestamo)}</td>
        <td class="text-nowrap ${p.en_mora ? 'text-danger fw-semibold' : ''}">${fechaCorta(p.fecha_limite)}</td>
        <td class="text-nowrap">${fechaCorta(p.fecha_devolucion)}</td>
        <td class="text-nowrap">${insigniaPrestamo(p)}</td>
        <td>${p.estado === 'en_uso'
          ? h`<button class="btn btn-sm btn-outline-primary text-nowrap" data-accion="devolver" data-id="${p.id_prestamo}"><i class="bi bi-journal-arrow-down me-1"></i>Devolver</button>`
          : ''}</td>
      </tr>`);
    zona.innerHTML = tablaHtml(
      ['N.º', 'Lector', 'Libro', 'Ejemplar', 'Préstamo', 'Límite', 'Devolución', 'Estado', ''],
      filas, 'No hay préstamos con ese filtro.').toString();
  }

  /* ----- Selección de libro y ejemplar para el formulario ----- */
  async function buscarLibros() {
    const q = formPrestamo.elements.busqueda.value.trim();
    selLibro.disabled = true;
    selLibro.innerHTML = '<option>Buscando…</option>';
    const libros = await api('/libros', { query: { q } });
    if (libros.length === 0) {
      selLibro.innerHTML = '<option value="">Sin resultados</option>';
      reiniciarEjemplares('Seleccione un libro…');
      toast('No se encontraron libros con ese texto.', 'info');
      return;
    }
    selLibro.innerHTML = h`<option value="">Seleccione un libro (${libros.length})…</option>${libros.map((l) =>
      h`<option value="${l.isbn}" ${atributos({ disabled: l.disponibles === 0 })}>${l.titulo} — ${l.autor} (${l.disponibles} disp.)</option>`)}`.toString();
    selLibro.disabled = false;
    reiniciarEjemplares('Seleccione un libro…');
    const conCopias = libros.filter((l) => l.disponibles > 0);
    if (conCopias.length === 1) { selLibro.value = conCopias[0].isbn; await cargarEjemplares(); }
  }

  function reiniciarEjemplares(texto) {
    selEjemplar.disabled = true;
    selEjemplar.innerHTML = h`<option value="">${texto}</option>`.toString();
  }

  async function cargarEjemplares() {
    const isbn = selLibro.value;
    if (!isbn) { reiniciarEjemplares('Seleccione un libro…'); return; }
    reiniciarEjemplares('Cargando…');
    const todos = await api(`/libros/${encodeURIComponent(isbn)}/ejemplares`);
    const libres = todos.filter((e) => e.disponible);
    if (libres.length === 0) { reiniciarEjemplares('Sin ejemplares disponibles'); return; }
    selEjemplar.innerHTML = h`<option value="">Seleccione un ejemplar…</option>${libres.map((e) =>
      h`<option value="${e.id_ejemplar}">#${e.id_ejemplar} · ${e.codigo}</option>`)}`.toString();
    selEjemplar.disabled = false;
    if (libres.length === 1) selEjemplar.value = String(libres[0].id_ejemplar);
  }

  selLibro.addEventListener('change', () => cargarEjemplares().catch(mostrarError));
  formPrestamo.elements.busqueda.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); buscarLibros().catch(mostrarError); }
  });

  /* ----- Registrar préstamo ----- */
  formPrestamo.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const documento = formPrestamo.elements.documento.value.trim();
    const idEjemplar = Number(formPrestamo.elements.manual.value || selEjemplar.value);
    if (!/^[0-9]{6,15}$/.test(documento)) {
      formPrestamo.classList.add('was-validated');
      toast('Escriba el documento del lector (6 a 15 dígitos).', 'warning', { titulo: 'Falta un dato' });
      return;
    }
    if (!Number.isInteger(idEjemplar) || idEjemplar < 1) {
      toast('Seleccione un ejemplar disponible o escriba su ID.', 'warning', { titulo: 'Falta un dato' });
      return;
    }
    try {
      const p = await conCarga(formPrestamo.querySelector('[type=submit]'),
        () => api('/prestamos', { metodo: 'POST', cuerpo: { documento, id_ejemplar: idEjemplar } }));
      toast(`«${p.titulo}» prestado a ${p.lector}. Fecha límite: ${fechaCorta(p.fecha_limite)}.`, 'success',
        { titulo: `Préstamo #${p.id_prestamo} registrado` });
      formPrestamo.elements.manual.value = '';
      formPrestamo.classList.remove('was-validated');
      await Promise.all([cargar(), selLibro.value ? cargarEjemplares() : null]);
    } catch (err) {
      mostrarError(err);   // 404 lector/ejemplar inexistente, 422 lector en mora, ejemplar no disponible...
    }
  });

  /* ----- Filtros ----- */
  formFiltros.addEventListener('submit', (ev) => {
    ev.preventDefault();
    filtro.documento = formFiltros.elements.documento.value.trim();
    filtro.abiertos = formFiltros.elements.abiertos.checked;
    filtro.soloMora = formFiltros.elements.soloMora.checked;
    cargar();
  });
  formFiltros.elements.abiertos.addEventListener('change', () => formFiltros.requestSubmit());
  formFiltros.elements.soloMora.addEventListener('change', () => formFiltros.requestSubmit());

  /* ----- Devolución ----- */
  function formularioDevolucion(p) {
    abrirFormulario({
      titulo: `Registrar devolución del préstamo #${p.id_prestamo}`,
      textoEnviar: 'Registrar devolución',
      nota: h`
        <div><strong>${p.titulo}</strong> · ejemplar <code>${p.codigo_ejemplar}</code></div>
        <div>Lector: ${p.lector} (${p.documento_lector}) · límite ${fechaCorta(p.fecha_limite)}</div>
        ${p.en_mora ? h`<div class="mt-1 text-danger fw-semibold"><i class="bi bi-exclamation-triangle-fill me-1"></i>Este préstamo está en mora.</div>` : ''}`,
      campos: [{
        nombre: 'estado_ejemplar', etiqueta: 'Estado físico en que vuelve el ejemplar', requerido: true, valor: 'bueno',
        opciones: ESTADOS_EJEMPLAR.map((e) => ({ valor: e, texto: textoEstadoEjemplar(e) })),
      }],
      alAbrir: (form) => {
        const aviso = document.createElement('div');
        aviso.className = 'alert alert-warning d-none mt-3 mb-0';
        form.querySelector('.row').after(aviso);
        form.elements.estado_ejemplar.addEventListener('change', (ev) => {
          const v = ev.target.value;
          aviso.classList.toggle('d-none', v === 'bueno');
          aviso.textContent = v === 'perdido'
            ? 'El ejemplar se marcará como perdido y no podrá prestarse.'
            : 'El ejemplar se marcará como dañado y no podrá prestarse hasta que se corrija su estado.';
        });
      },
      alEnviar: async ({ estado_ejemplar }, cerrar) => {
        const r = await api(`/prestamos/${p.id_prestamo}/devolucion`, { metodo: 'POST', cuerpo: { estado_ejemplar } });
        cerrar();
        toast(`«${r.titulo}» devuelto${estado_ejemplar === 'bueno' ? '' : ` (ejemplar ${estado_ejemplar})`}.`, 'success',
          { titulo: `Devolución #${r.id_prestamo} registrada` });
        cargar();
        if (selLibro.value) cargarEjemplares().catch(() => {});
      },
    });
  }

  delegar(raiz, {
    reintentar: cargar,
    'buscar-libro': () => buscarLibros(),
    limpiar: () => {
      formFiltros.reset();
      formFiltros.elements.abiertos.checked = true;
      formFiltros.requestSubmit();
    },
    devolver: (b) => formularioDevolucion(prestamos.find((x) => String(x.id_prestamo) === b.dataset.id)),
  });

  cargar();
}

/* --------------------------------------------------------------------------
   5.5 Mis préstamos  (lector)
   API: GET /mis-prestamos
   -------------------------------------------------------------------------- */
async function vistaMisPrestamos(raiz) {
  raiz.innerHTML = h`${cabeceraVista('Mis préstamos', 'Su historial de préstamos, del más reciente al más antiguo.')}<div data-contenido>${cargandoHtml()}</div>`;
  const zona = raiz.querySelector('[data-contenido]');

  async function cargar() {
    zona.innerHTML = cargandoHtml('Consultando sus préstamos…').toString();
    let datos;
    try { datos = await api('/mis-prestamos'); } catch (err) { zona.innerHTML = h`<div class="tarjeta">${errorVistaHtml(err)}</div>`.toString(); return; }

    const enUso = datos.filter((p) => p.estado === 'en_uso').length;
    const enMora = datos.filter((p) => p.en_mora).length;
    const filas = datos.map((p) => h`
      <tr class="${p.en_mora ? 'fila-mora' : ''}">
        <td><strong>${p.titulo}</strong><span class="celda-secundaria">ISBN ${p.isbn}</span></td>
        <td><code>${p.codigo_ejemplar}</code></td>
        <td class="text-nowrap">${fechaCorta(p.fecha_prestamo)}</td>
        <td class="text-nowrap ${p.en_mora ? 'text-danger fw-bold' : ''}">${fechaCorta(p.fecha_limite)}</td>
        <td class="text-nowrap">${fechaCorta(p.fecha_devolucion)}</td>
        <td class="text-nowrap">${insigniaPrestamo(p)}</td>
      </tr>`);

    zona.innerHTML = h`
      ${enMora > 0 ? h`
        <div class="alert alert-danger d-flex align-items-start gap-3" role="alert">
          <i class="bi bi-exclamation-triangle-fill fs-4"></i>
          <div><strong>Tiene ${enMora} ${enMora === 1 ? 'préstamo en mora' : 'préstamos en mora'}.</strong>
          Devuelva los libros vencidos en el mostrador; mientras tanto no podrá solicitar nuevos préstamos.</div>
        </div>` : ''}
      <div class="row g-3 mb-3">
        <div class="col-4"><div class="tarjeta mosaico"><div class="cifra">${datos.length}</div><div class="rotulo">Total</div></div></div>
        <div class="col-4"><div class="tarjeta mosaico"><div class="cifra">${enUso}</div><div class="rotulo">En uso</div></div></div>
        <div class="col-4"><div class="tarjeta mosaico ${enMora ? 'alerta' : ''}"><div class="cifra">${enMora}</div><div class="rotulo">En mora</div></div></div>
      </div>
      <div class="tarjeta">${tablaHtml(['Libro', 'Ejemplar', 'Préstamo', 'Fecha límite', 'Devolución', 'Estado'], filas, 'Todavía no tiene préstamos.')}</div>`
      .toString();
  }

  delegar(raiz, { reintentar: cargar });
  cargar();
}

/* --------------------------------------------------------------------------
   5.6 Cuentas de bibliotecario  (administrador)
   API: GET /cuentas · POST /cuentas · PUT /cuentas/:id · PATCH /cuentas/:id {activa}
   -------------------------------------------------------------------------- */
async function vistaCuentas(raiz) {
  let cuentas = [];
  raiz.innerHTML = h`
    ${cabeceraVista('Cuentas de bibliotecarios', 'Cree, edite y active o desactive las cuentas del personal de mostrador.',
      h`<button class="btn btn-primary" data-accion="nueva"><i class="bi bi-person-plus me-1"></i>Nueva cuenta</button>`)}
    <div class="tarjeta" data-resultado></div>`;
  const zona = raiz.querySelector('[data-resultado]');

  async function cargar() {
    zona.innerHTML = cargandoHtml('Consultando cuentas…').toString();
    try { cuentas = await api('/cuentas'); pintar(); } catch (err) { zona.innerHTML = errorVistaHtml(err).toString(); }
  }

  function pintar() {
    const filas = cuentas.map((c) => h`
      <tr class="${c.activa ? '' : 'fila-inactiva'}">
        <td>${c.id_usuario}</td>
        <td><strong>${c.usuario}</strong></td>
        <td>${nombreCompleto(c)}<span class="celda-secundaria">Doc. ${c.documento}</span></td>
        <td>${c.correo}<span class="celda-secundaria">${c.telefono}</span></td>
        <td class="text-nowrap">${fechaCorta(c.fecha_creacion)}</td>
        <td>${c.activa ? h`<span class="badge text-bg-success">Activa</span>` : h`<span class="badge text-bg-secondary">Desactivada</span>`}</td>
        <td class="text-nowrap">
          <button class="btn btn-sm btn-outline-secondary" data-accion="editar" data-id="${c.id_usuario}" title="Editar"><i class="bi bi-pencil"></i></button>
          <button class="btn btn-sm ${c.activa ? 'btn-outline-danger' : 'btn-outline-success'}" data-accion="estado" data-id="${c.id_usuario}">
            <i class="bi ${c.activa ? 'bi-person-slash' : 'bi-person-check'} me-1"></i>${c.activa ? 'Desactivar' : 'Activar'}</button>
        </td>
      </tr>`);
    zona.innerHTML = tablaHtml(['ID', 'Usuario', 'Nombre', 'Contacto', 'Creada', 'Estado', 'Acciones'], filas,
      'Todavía no hay cuentas de bibliotecario.').toString();
  }

  const camposPersonales = [
    { nombre: 'nombres', etiqueta: 'Nombres', requerido: true, ancho: 'col-md-6' },
    { nombre: 'apellidos', etiqueta: 'Apellidos', requerido: true, ancho: 'col-md-6' },
    { nombre: 'correo', etiqueta: 'Correo electrónico', tipo: 'email', requerido: true, ancho: 'col-md-7' },
    { nombre: 'telefono', etiqueta: 'Teléfono', tipo: 'tel', requerido: true, patron: '[0-9]{7,10}', ancho: 'col-md-5', ayuda: '7 a 10 dígitos.', invalido: 'El teléfono debe tener entre 7 y 10 dígitos.' },
  ];

  function formularioCuenta(cuenta) {
    const edicion = Boolean(cuenta);
    const campos = edicion
      ? [
        { nombre: 'usuario', etiqueta: 'Usuario', soloLectura: true, requerido: true, ancho: 'col-md-6' },
        { nombre: 'documento', etiqueta: 'Documento', soloLectura: true, requerido: true, ancho: 'col-md-6' },
        ...camposPersonales,
      ]
      : [
        { nombre: 'usuario', etiqueta: 'Usuario', requerido: true, ancho: 'col-md-4' },
        { nombre: 'documento', etiqueta: 'Documento', requerido: true, patron: '[0-9]{6,15}', ancho: 'col-md-4', ayuda: '6 a 15 dígitos.', invalido: 'El documento debe tener entre 6 y 15 dígitos.' },
        { nombre: 'contrasena', etiqueta: 'Contraseña', tipo: 'password', requerido: true, minlength: 8, maxlength: 72, ancho: 'col-md-4', ayuda: 'Mínimo 8 caracteres.', invalido: 'La contraseña debe tener entre 8 y 72 caracteres.' },
        ...camposPersonales,
      ];
    abrirFormulario({
      titulo: edicion ? `Editar cuenta «${cuenta.usuario}»` : 'Nueva cuenta de bibliotecario',
      textoEnviar: edicion ? 'Guardar cambios' : 'Crear cuenta',
      tamano: 'modal-lg', campos, valores: cuenta ?? {},
      alEnviar: async (d, cerrar) => {
        if (edicion) {
          await api(`/cuentas/${cuenta.id_usuario}`, {
            metodo: 'PUT', cuerpo: { nombres: d.nombres, apellidos: d.apellidos, correo: d.correo, telefono: d.telefono },
          });
          toast(`Se actualizó la cuenta «${cuenta.usuario}».`);
        } else {
          await api('/cuentas', { metodo: 'POST', cuerpo: d });
          toast(`Se creó la cuenta «${d.usuario}».`);
        }
        cerrar();
        cargar();
      },
    });
  }

  delegar(raiz, {
    reintentar: cargar,
    nueva: () => formularioCuenta(null),
    editar: (b) => formularioCuenta(cuentas.find((c) => String(c.id_usuario) === b.dataset.id)),
    estado: async (b) => {
      const cuenta = cuentas.find((c) => String(c.id_usuario) === b.dataset.id);
      const desactivar = cuenta.activa;
      const ok = await confirmar({
        titulo: desactivar ? 'Desactivar cuenta' : 'Activar cuenta', peligro: desactivar,
        textoBoton: desactivar ? 'Desactivar' : 'Activar',
        mensaje: desactivar
          ? h`¿Desactivar la cuenta <strong>${cuenta.usuario}</strong>? No podrá iniciar sesión y se cerrarán sus sesiones abiertas.`
          : h`¿Activar de nuevo la cuenta <strong>${cuenta.usuario}</strong>?`,
      });
      if (!ok) return;
      await conCarga(b, () => api(`/cuentas/${cuenta.id_usuario}`, { metodo: 'PATCH', cuerpo: { activa: !desactivar } }));
      toast(`La cuenta «${cuenta.usuario}» quedó ${desactivar ? 'desactivada' : 'activa'}.`);
      cargar();
    },
  });

  cargar();
}

/* --------------------------------------------------------------------------
   5.7 Reportes  (auditor)
   API: GET /reportes · GET /reportes/:nombre
   -------------------------------------------------------------------------- */

// Rótulos legibles y orden de columnas de cada reporte (ver reportes.js)
const REPORTES = {
  'top-libros': { titulo: 'Libros más prestados', columnas: { titulo: 'Título', prestamos: 'Préstamos' } },
  'lectores-que-mas-leen': { titulo: 'Lectores que más leen', columnas: { nombres: 'Nombres', apellidos: 'Apellidos', devueltos: 'Préstamos devueltos' } },
  morosos: { titulo: 'Lectores morosos', columnas: { documento: 'Documento', nombres: 'Nombres', apellidos: 'Apellidos' } },
  'avisos-mora': { titulo: 'Avisos de mora', columnas: { lector: 'Lector', correo: 'Correo', telefono: 'Teléfono', titulo: 'Libro', fecha_limite: 'Fecha límite', dias_mora: 'Días de mora' } },
};

// Evita que Excel interprete como fórmula un texto que empiece por = + - @
const celdaCsv = (v) => {
  let t = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@]/.test(t)) t = `'${t}`;
  return `"${t.replace(/"/g, '""')}"`;
};

async function vistaReportes(raiz) {
  raiz.innerHTML = h`${cabeceraVista('Reportes de auditoría', 'Consulte, imprima o exporte los reportes de gestión.')}<div data-contenido>${cargandoHtml()}</div>`;
  const zona = raiz.querySelector('[data-contenido]');
  let nombres = [];
  let actual = null;      // { nombre, filas, columnas }

  async function inicio() {
    zona.innerHTML = cargandoHtml('Cargando reportes…').toString();
    try {
      const lista = await api('/reportes');
      nombres = lista.map((r) => r.nombre);
      zona.innerHTML = h`
        <ul class="nav nav-pills gap-1 mb-3 no-imprimir" data-pestanas>
          ${lista.map((r) => h`<li class="nav-item"><button class="nav-link" data-accion="reporte" data-nombre="${r.nombre}" title="${r.descripcion}">${REPORTES[r.nombre]?.titulo ?? r.nombre}</button></li>`)}
        </ul>
        <div data-reporte></div>`.toString();
      if (nombres.length) await abrir(nombres[0]);
    } catch (err) { zona.innerHTML = h`<div class="tarjeta">${errorVistaHtml(err)}</div>`.toString(); }
  }

  async function abrir(nombre) {
    raiz.querySelectorAll('[data-pestanas] .nav-link').forEach((b) => b.classList.toggle('active', b.dataset.nombre === nombre));
    const cont = raiz.querySelector('[data-reporte]');
    cont.innerHTML = h`<div class="tarjeta">${cargandoHtml('Generando reporte…')}</div>`.toString();
    try {
      const filas = await api(`/reportes/${encodeURIComponent(nombre)}`);
      const columnas = REPORTES[nombre]?.columnas
        ?? Object.fromEntries(Object.keys(filas[0] ?? {}).map((k) => [k, k]));
      actual = { nombre, filas, columnas };
      pintar(cont);
    } catch (err) {
      actual = null;
      cont.innerHTML = h`<div class="tarjeta">${errorVistaHtml(err)}</div>`.toString();
    }
  }

  function celda(clave, valor) {
    if (clave.startsWith('fecha')) return fechaCorta(valor);
    if (clave === 'dias_mora') return h`<span class="badge text-bg-danger">${valor} ${Number(valor) === 1 ? 'día' : 'días'}</span>`;
    return valor ?? '—';
  }

  function pintar(cont) {
    const { nombre, filas, columnas } = actual;
    const titulo = REPORTES[nombre]?.titulo ?? nombre;
    const claves = Object.keys(columnas);
    const cuerpo = filas.map((f) => h`<tr>${claves.map((k) => h`<td>${celda(k, f[k])}</td>`)}</tr>`);
    cont.innerHTML = h`
      <div class="solo-imprimir">
        <h1 class="h4">${titulo}</h1>
        <div class="small">Generado el ${new Date().toLocaleString('es-CO')} por ${nombreCompleto(Sesion.leer())}</div>
      </div>
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2 no-imprimir">
        <div class="text-body-secondary"><strong>${titulo}</strong> · ${filas.length} ${filas.length === 1 ? 'fila' : 'filas'}</div>
        <div class="d-flex gap-2">
          <button class="btn btn-sm btn-outline-secondary" data-accion="actualizar"><i class="bi bi-arrow-clockwise me-1"></i>Actualizar</button>
          <button class="btn btn-sm btn-outline-secondary" data-accion="csv" ${atributos({ disabled: filas.length === 0 })}><i class="bi bi-filetype-csv me-1"></i>Exportar CSV</button>
          <button class="btn btn-sm btn-outline-primary" data-accion="imprimir"><i class="bi bi-printer me-1"></i>Imprimir</button>
        </div>
      </div>
      <div class="tarjeta">${tablaHtml(Object.values(columnas), cuerpo, 'Este reporte no tiene filas por ahora.')}</div>`.toString();
  }

  delegar(raiz, {
    reintentar: () => (actual ? abrir(actual.nombre) : inicio()),
    reporte: (b) => abrir(b.dataset.nombre),
    actualizar: () => abrir(actual.nombre),
    imprimir: () => window.print(),
    csv: () => {
      const claves = Object.keys(actual.columnas);
      const lineas = [Object.values(actual.columnas).map(celdaCsv).join(',')];
      actual.filas.forEach((f) => lineas.push(claves.map((k) => celdaCsv(f[k])).join(',')));
      // BOM al inicio para que Excel respete las tildes
      const blob = new Blob(['﻿' + lineas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const enlace = document.createElement('a');
      enlace.href = URL.createObjectURL(blob);
      enlace.download = `reporte-${actual.nombre}-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(enlace);
      enlace.click();
      enlace.remove();
      setTimeout(() => URL.revokeObjectURL(enlace.href), 1000);
    },
  });

  inicio();
}

/* ==========================================================================
   6. ENRUTADOR DEL PANEL (control de acceso en la interfaz)
   El menú y las rutas permitidas dependen del perfil. El control REAL lo hace
   la API (403); esto solo evita mostrar opciones que no corresponden.
   ========================================================================== */

const MENU = [
  { id: 'catalogo',      etiqueta: 'Catálogo',       icono: 'bi-book',               perfiles: ['lector', 'bibliotecario'] },
  { id: 'mis-prestamos', etiqueta: 'Mis préstamos',  icono: 'bi-journal-check',      perfiles: ['lector'] },
  { id: 'prestamos',     etiqueta: 'Préstamos',      icono: 'bi-arrow-left-right',   perfiles: ['bibliotecario'] },
  { id: 'lectores',      etiqueta: 'Lectores',       icono: 'bi-people',             perfiles: ['bibliotecario'] },
  { id: 'cuentas',       etiqueta: 'Cuentas',        icono: 'bi-person-badge',       perfiles: ['administrador'] },
  { id: 'reportes',      etiqueta: 'Reportes',       icono: 'bi-bar-chart-line',     perfiles: ['auditor'] },
];

// Rutas: qué función las dibuja, qué perfiles entran y qué ítem del menú resaltan
const VISTAS = {
  catalogo:        { montar: vistaCatalogo,    perfiles: ['lector', 'bibliotecario'], menu: 'catalogo',      titulo: 'Catálogo' },
  ejemplares:      { montar: vistaEjemplares,  perfiles: ['bibliotecario'],           menu: 'catalogo',      titulo: 'Ejemplares' },
  lectores:        { montar: vistaLectores,    perfiles: ['bibliotecario'],           menu: 'lectores',      titulo: 'Lectores' },
  prestamos:       { montar: vistaPrestamos,   perfiles: ['bibliotecario'],           menu: 'prestamos',     titulo: 'Préstamos' },
  'mis-prestamos': { montar: vistaMisPrestamos, perfiles: ['lector'],                 menu: 'mis-prestamos', titulo: 'Mis préstamos' },
  cuentas:         { montar: vistaCuentas,     perfiles: ['administrador'],           menu: 'cuentas',       titulo: 'Cuentas' },
  reportes:        { montar: vistaReportes,    perfiles: ['auditor'],                 menu: 'reportes',      titulo: 'Reportes' },
};

// Vista con la que arranca cada perfil
const INICIO = { lector: 'catalogo', bibliotecario: 'catalogo', administrador: 'cuentas', auditor: 'reportes' };

function navegar() {
  const sesion = Sesion.leer();
  if (!sesion) { cerrarSesionLocal('expirada'); return; }
  const [id, ...argumentos] = location.hash.slice(1).split('/').map(decodeURIComponent);
  const vista = VISTAS[id];
  if (!vista || !vista.perfiles.includes(sesion.perfil)) {
    location.replace(`#${INICIO[sesion.perfil]}`);     // dispara "hashchange" y vuelve aquí
    return;
  }
  document.querySelectorAll('#menu .nav-link').forEach((a) => {
    a.classList.toggle('active', a.dataset.vista === vista.menu);
    a.toggleAttribute('aria-current', a.dataset.vista === vista.menu);
  });
  document.title = `${vista.titulo} · Biblioteca`;
  const raiz = document.createElement('div');
  raiz.className = 'vista-entrada';
  document.getElementById('vista').replaceChildren(raiz);
  Promise.resolve(vista.montar(raiz, argumentos)).catch(mostrarError);
  window.scrollTo({ top: 0 });
}

/* ==========================================================================
   7. ARRANQUE
   ========================================================================== */

/* ---------- panel.html ---------- */
function iniciarPanel() {
  const sesion = Sesion.leer();
  if (!sesion) { location.replace('index.html'); return; }      // sin token → al login

  // Cabecera: nombre, usuario, insignia del perfil
  document.getElementById('nombreUsuario').textContent = nombreCompleto(sesion);
  document.getElementById('cuentaUsuario').textContent = `@${sesion.usuario}`;
  const insignia = document.getElementById('insigniaPerfil');
  insignia.textContent = PERFILES[sesion.perfil].etiqueta;
  insignia.classList.add(`perfil-${sesion.perfil}`);

  // Menú lateral: solo las secciones del perfil
  document.getElementById('menu').innerHTML = MENU
    .filter((m) => m.perfiles.includes(sesion.perfil))
    .map((m) => h`<a class="nav-link" href="#${m.id}" data-vista="${m.id}"><i class="bi ${m.icono}"></i>${m.etiqueta}</a>`)
    .join('');
  // En pantallas pequeñas, cerrar el menú deslizable al elegir una sección
  document.getElementById('menu').addEventListener('click', (ev) => {
    if (ev.target.closest('.nav-link')) bootstrap.Offcanvas.getInstance(document.getElementById('menuLateral'))?.hide();
  });

  // Cerrar sesión: avisa a la API (best-effort), limpia localStorage y vuelve al login
  document.getElementById('botonSalir').addEventListener('click', async (ev) => {
    await conCarga(ev.currentTarget, async () => {
      try { await api('/logout', { metodo: 'POST' }); } catch { /* si falla igual se cierra localmente */ }
    });
    cerrarSesionLocal('salida');
  });

  window.addEventListener('hashchange', navegar);
  navegar();
}

/* ---------- index.html ---------- */
function iniciarLogin() {
  if (Sesion.leer()) { location.replace('panel.html'); return; }   // ya hay sesión

  const form = document.getElementById('formLogin');
  const aviso = document.getElementById('avisoLogin');

  const mostrarAviso = (html, tipo = 'danger') => {
    aviso.className = `alert alert-${tipo}`;
    aviso.innerHTML = html;
  };

  // Motivo por el que se llegó aquí (redirección desde el panel)
  const motivo = new URLSearchParams(location.search).get('motivo');
  if (motivo === 'expirada') mostrarAviso('Su sesión expiró o ya no es válida. Inicie sesión de nuevo.', 'warning');
  if (motivo === 'salida') mostrarAviso('Sesión cerrada correctamente.', 'success');

  // Mostrar / ocultar contraseña
  document.getElementById('verClave').addEventListener('click', (ev) => {
    const campo = form.elements.contrasena;
    campo.type = campo.type === 'password' ? 'text' : 'password';
    ev.currentTarget.querySelector('i').className = campo.type === 'password' ? 'bi bi-eye' : 'bi bi-eye-slash';
  });

  // Ayuda rápida: rellena los campos con una cuenta de prueba
  document.querySelectorAll('[data-usuario]').forEach((b) => b.addEventListener('click', () => {
    form.elements.usuario.value = b.dataset.usuario;
    form.elements.contrasena.value = b.dataset.clave;
    form.elements.contrasena.focus();
  }));

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const usuario = form.elements.usuario.value.trim();
    const contrasena = form.elements.contrasena.value;
    if (!usuario || !contrasena) {
      mostrarAviso('Escriba su usuario y su contraseña.', 'warning');
      return;
    }
    aviso.className = 'alert d-none';
    const boton = document.getElementById('botonEntrar');
    try {
      const r = await conCarga(boton, () => api('/login', { metodo: 'POST', cuerpo: { usuario, contrasena }, autenticada: false }));
      // La API responde { token, perfil, nombres, apellidos }
      Sesion.guardar({ token: r.token, perfil: r.perfil, nombres: r.nombres, apellidos: r.apellidos, usuario });
      location.href = 'panel.html';
    } catch (err) {
      mostrarAviso(`<i class="bi bi-exclamation-octagon-fill me-1"></i>${esc(err.message)}`);
      form.elements.contrasena.select();
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  const pagina = document.body.dataset.pagina;
  if (pagina === 'login') iniciarLogin();
  else if (pagina === 'panel') iniciarPanel();
});
