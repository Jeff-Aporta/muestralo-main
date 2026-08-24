// Consola matriz de Muéstralo: tenants, métricas globales y cobros.
// Entra quien tenga el permiso SEG del listado de tenants: sin roles quemados.
const KIT = String(window.MSL_CDN || "https://cdn.jsdelivr.net/gh/Jeff-Aporta/muestralo-app@main/cdn").replace(/\/+$/, "");
const { cargarKit } = await import(`${KIT}/msl-loader.js`);
const { MslCliente, puede, cargarPermisos } = await import(`${KIT}/msl-cliente.js`);
const { dinero, aplicarTemaClaroOscuro, temaInicial, montarControlesTema } = await import(`${KIT}/msl-tema.js`);

const APP_MATRIZ = "matriz";
// Accion SEG = id del endpoint que abre la consola.
const ACC_TENANTS = "GET:/api/tenants";
const estado = { tenants: [], soporte: null }; // soporte = tenant en edición

// helpers cortos
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// aviso vía <is-toast> del kit
function toast(msg) {
  let t = document.querySelector("is-toast");
  if (!t) {
    t = document.createElement("is-toast");
    document.body.append(t);
  }
  if (typeof t.create === "function") t.create(msg);
  else {
    t.textContent = msg;
    t.hidden = false;
  }
}

// semáforo de vigencia: vencido / por vencer <30d / vigente
function vigencia(fecha) {
  if (!fecha) return { clase: "neutro", texto: "sin fecha" };
  const dias = Math.ceil((new Date(fecha) - Date.now()) / 86400000);
  if (dias < 0) return { clase: "rojo", texto: "vencido" };
  if (dias < 30) return { clase: "ambar", texto: `vence en ${dias}d` };
  return { clase: "verde", texto: "vigente" };
}

// ------------------------------------------------------------ sesión

async function arrancar() {
  await cargarKit();
  // La consola es herramienta de monitoreo: arranca oscura salvo preferencia.
  aplicarTemaClaroOscuro(localStorage.getItem("msl.tema") || "dark");
  // login y sesión viven bajo el tenant reservado
  MslCliente.configurar({ app: APP_MATRIZ });
  if (!MslCliente.token) return pintarLogin();
  await cargarPermisos();
  try {
    await cargarTenants(); // prueba token y permiso de una vez
  } catch {
    MslCliente.logout();
    return pintarLogin();
  }
  pintarConsola();
}

function pintarLogin() {
  $("#app").innerHTML = `
    <div class="login-wrap">
      <div class="login-caja">
        <div id="mtz-tema" class="mtz-tema-bar"></div>
        <h1><is-icon icon="mdi:view-grid-plus"></is-icon> Muéstralo <span>Matriz</span></h1>
        <p class="muted">Consola interna del equipo Muéstralo.</p>
        <msl-auth-form></msl-auth-form>
        <p class="msl-error" id="login-error" hidden></p>
      </div>
    </div>`;
  montarControlesTema($("#mtz-tema"), []);
  document.addEventListener("msl-login", async () => {
    // El login trae el mapa de permisos: manda el permiso, no el nombre del rol.
    await cargarPermisos();
    if (!puede(ACC_TENANTS)) {
      MslCliente.logout();
      const err = $("#login-error");
      err.textContent = "esta cuenta no tiene acceso a la consola matriz";
      err.hidden = false;
      return;
    }
    arrancar();
  });
}

// ------------------------------------------------------------ consola

function pintarConsola() {
  $("#app").innerHTML = `
    <header class="topbar">
      <div class="marca">
        <is-icon icon="mdi:view-grid-plus"></is-icon>
        <strong>Muéstralo Matriz</strong>
        <span class="chip" id="chip-app">x-app: ${esc(MslCliente.app)}</span>
      </div>
      <div class="acciones">
        <div id="mtz-tema"></div>
        <is-button variant="text" id="btn-salir"><is-icon icon="mdi:logout"></is-icon> Salir</is-button>
      </div>
    </header>
    <is-tab-group class="tabs" id="mtz-tabs" active="tenants">
      <is-tab slot="nav" panel="tenants"><is-icon icon="mdi:domain"></is-icon> Tenants</is-tab>
      <is-tab slot="nav" panel="metricas"><is-icon icon="mdi:chart-box"></is-icon> Métricas</is-tab>
      <is-tab slot="nav" panel="cobros"><is-icon icon="mdi:cash-clock"></is-icon> Cobros</is-tab>
    </is-tab-group>
    <main id="vista"></main>
    <div class="modal" id="modal" hidden></div>`;
  montarControlesTema($("#mtz-tema"), []);
  $("#btn-salir").onclick = () => { MslCliente.logout(); arrancar(); };
  $("#mtz-tabs").addEventListener("is-tab-show", (e) => ir(e.detail.name));
  ir("tenants");
}

// marca qué tab está activo y pinta su vista
async function ir(tab) {
  $("#vista").innerHTML = `<div class="cargando"><is-spinner></is-spinner></div>`;
  try {
    if (tab === "tenants") await vistaTenants();
    if (tab === "metricas") await vistaMetricas();
    if (tab === "cobros") await vistaCobros();
  } catch (e) {
    $("#vista").innerHTML = `<p class="msl-error">${esc(e.message)}</p>`;
  }
}

// Trae tenants con caché. `alCambiar` se llama solo si la red trajo algo
// distinto de lo ya pintado, para no rehacer la tabla por gusto.
async function cargarTenants(alCambiar) {
  await MslCliente.tenants.vivo(undefined, (datos, { origen }) => {
    estado.tenants = datos;
    if (origen === "red" && alCambiar) alCambiar();
  });
}

// ------------------------------------------------------------ tenants

async function vistaTenants() {
  // Pinta con lo cacheado; si la red trae novedades, repinta con los nuevos
  // datos (no vuelve a pedirlos: sería una recarga en cadena).
  await cargarTenants(pintarTenants);
  pintarTenants();
}

function pintarTenants() {
  const filas = estado.tenants.map((t) => {
    const v = vigencia(t.vigencia_suscripcion);
    return `<tr>
      <td><strong>${esc(t.app)}</strong></td>
      <td>${esc(t.nombre)}</td>
      <td>${esc(t.dns_personalizado || "—")}</td>
      <td>${esc(t.whatsapp_soporte || "—")}</td>
      <td><span class="semaforo ${v.clase}">${v.texto}</span></td>
      <td>${esc(t.plantilla_activa)}</td>
      <td><is-button variant="text" data-soporte="${esc(t.app)}">
        <is-icon icon="mdi:lifebuoy"></is-icon> Soporte</is-button></td>
    </tr>`;
  }).join("");
  $("#vista").innerHTML = `
    <section class="panel">
      <div class="panel-head">
        <h2><is-icon icon="mdi:domain"></is-icon> Tenants (${estado.tenants.length})</h2>
        <is-button id="btn-nuevo"><is-icon icon="mdi:plus"></is-icon> Nuevo tenant</is-button>
      </div>
      <div class="tabla-wrap">
        <table>
          <thead><tr>
            <th>App</th><th>Nombre</th><th>DNS</th><th>WhatsApp</th>
            <th>Vigencia</th><th>Plantilla</th><th></th>
          </tr></thead>
          <tbody>${filas || `<tr><td colspan="7" class="muted">sin tenants</td></tr>`}</tbody>
        </table>
      </div>
    </section>`;
  $("#btn-nuevo").onclick = abrirNuevoTenant;
  for (const b of document.querySelectorAll("[data-soporte]")) {
    b.onclick = () => abrirSoporte(b.dataset.soporte);
  }
}

// form alta de tenant en modal
function abrirNuevoTenant() {
  abrirModal(`
    <h3><is-icon icon="mdi:plus"></is-icon> Nuevo tenant</h3>
    <form id="form-tenant" class="form">
      <is-input name="app" label="App (slug)" required placeholder="tienda-x"
        hint="solo minúsculas, números y guiones"></is-input>
      <is-input name="nombre" label="Nombre" required placeholder="Tienda X"></is-input>
      <is-input name="whatsapp_soporte" type="tel" label="WhatsApp soporte" placeholder="573001112233"></is-input>
      <is-input name="dns_personalizado" label="DNS personalizado" placeholder="www.tiendax.com"></is-input>
      <is-input name="vigencia_suscripcion" type="date" label="Vigencia suscripción"></is-input>
      <is-input name="plantilla_activa" label="Plantilla" value="catalogo"></is-input>
      <p class="msl-error" hidden></p>
      <div class="form-acciones">
        <is-button type="submit"><is-icon icon="mdi:check"></is-icon> Crear</is-button>
        <is-button type="button" variant="text" data-cerrar>Cancelar</is-button>
      </div>
    </form>`);
  const form = $("#form-tenant");
  const err = form.querySelector(".msl-error");
  form.onsubmit = async (e) => {
    e.preventDefault();
    err.hidden = true;
    const app = form.app.value.trim();
    if (!/^[a-z0-9-]+$/.test(app)) {
      err.textContent = "El slug solo admite minúsculas, números y guiones.";
      err.hidden = false;
      return;
    }
    const datos = {
      app,
      nombre: form.nombre.value.trim(),
      whatsapp_soporte: form.whatsapp_soporte.value.trim() || null,
      dns_personalizado: form.dns_personalizado.value.trim() || null,
      vigencia_suscripcion: form.vigencia_suscripcion.value || null,
      plantilla_activa: form.plantilla_activa.value.trim() || "catalogo",
    };
    try {
      await MslCliente.crearTenant(datos);
      cerrarModal();
      toast(`tenant ${datos.app} creado`);
      vistaTenants();
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
    }
  };
}

// modo soporte: edita config del tenant con su propio x-app
async function abrirSoporte(app) {
  try {
    MslCliente.configurar({ app });
    const cfg = await MslCliente.config();
    estado.soporte = app;
    const chip = $("#chip-app");
    if (chip) chip.textContent = `x-app: ${app} (soporte)`;
    abrirModal(`
      <h3><is-icon icon="mdi:lifebuoy"></is-icon> Soporte: ${esc(app)}</h3>
      <form id="form-soporte" class="form">
        <is-input name="nombre" label="Nombre" required value="${esc(cfg.nombre)}"></is-input>
        <is-input name="whatsapp_soporte" type="tel" label="WhatsApp soporte"
          value="${esc(cfg.whatsapp_soporte || "")}"></is-input>
        <is-input name="dns_personalizado" label="DNS personalizado"
          value="${esc(cfg.dns_personalizado || "")}"></is-input>
        <is-input name="vigencia_suscripcion" type="date" label="Vigencia suscripción"
          value="${esc(String(cfg.vigencia_suscripcion || "").slice(0, 10))}"></is-input>
        <is-input name="plantilla_activa" label="Plantilla"
          value="${esc(cfg.plantilla_activa || "catalogo")}"></is-input>
        <is-textarea name="css_vars" label="css_vars (JSON)" rows="4"
          value="${esc(JSON.stringify(cfg.css_vars || {}, null, 2))}"></is-textarea>
        <is-textarea name="meta" label="meta (JSON)" rows="4"
          value="${esc(JSON.stringify(cfg.meta || {}, null, 2))}"></is-textarea>
        <p class="msl-error" hidden></p>
        <div class="form-acciones">
          <is-button type="submit"><is-icon icon="mdi:content-save"></is-icon> Guardar</is-button>
          <is-button type="button" variant="text" id="btn-volver">
            <is-icon icon="mdi:arrow-left"></is-icon> Volver a matriz</is-button>
        </div>
      </form>`);
    $("#btn-volver").onclick = volverAMatriz;
    const form = $("#form-soporte");
    const err = form.querySelector(".msl-error");
    form.onsubmit = async (e) => {
      e.preventDefault();
      err.hidden = true;
      let css_vars, meta;
      try {
        css_vars = JSON.parse(form.css_vars.value || "{}");
        meta = JSON.parse(form.meta.value || "{}");
      } catch {
        err.textContent = "JSON inválido en css_vars o meta";
        err.hidden = false;
        return;
      }
      try {
        await MslCliente.guardarConfig({
          nombre: form.nombre.value.trim(),
          whatsapp_soporte: form.whatsapp_soporte.value.trim() || null,
          dns_personalizado: form.dns_personalizado.value.trim() || null,
          vigencia_suscripcion: form.vigencia_suscripcion.value || null,
          plantilla_activa: form.plantilla_activa.value.trim() || "catalogo",
          css_vars, meta,
        });
        toast(`config de ${app} guardada`);
        volverAMatriz();
      } catch (ex) {
        err.textContent = ex.message;
        err.hidden = false;
      }
    };
  } catch (e) {
    volverAMatriz(false);
    toast(e.message);
  }
}

// restaura el tenant reservado y cierra el modal
function volverAMatriz(cerrar = true) {
  estado.soporte = null;
  MslCliente.configurar({ app: APP_MATRIZ });
  const chip = $("#chip-app");
  if (chip) chip.textContent = `x-app: ${APP_MATRIZ}`;
  if (cerrar) cerrarModal();
}

// ------------------------------------------------------------ métricas

async function vistaMetricas() {
  await MslCliente.metricas.vivo({}, (m) => {
  const canales = Object.entries(m.conversion || {}).map(([canal, n]) =>
    `<li><span class="chip">${esc(canal)}</span><strong>${n}</strong></li>`).join("");
  const top = (m.productos_top || []).map((p, i) =>
    `<tr><td>${i + 1}</td><td>#${esc(p.producto_id)}</td><td>${esc(p.peso)}</td><td>${esc(p.eventos)}</td></tr>`).join("");
  $("#vista").innerHTML = `
    <section class="grid-metricas">
      <msl-metrica-card icono="mdi:cash-multiple" etiqueta="Ingresos globales"
        valor="${dinero(m.ingresos_centavos)}"></msl-metrica-card>
      <msl-metrica-card icono="mdi:package-variant" etiqueta="Pedidos totales"
        valor="${m.pedidos?.total ?? 0}"></msl-metrica-card>
      <msl-metrica-card icono="mdi:clock-alert" etiqueta="Pedidos pendientes"
        valor="${m.pedidos?.pendientes ?? 0}"></msl-metrica-card>
      <msl-metrica-card icono="mdi:account-group" etiqueta="Usuarios"
        valor="${m.usuarios ?? 0}"></msl-metrica-card>
      <msl-metrica-card icono="mdi:eye" etiqueta="Visitas"
        valor="${m.visitas ?? 0}"></msl-metrica-card>
    </section>
    <div class="dos-col">
      <section class="panel">
        <h2><is-icon icon="mdi:swap-horizontal"></is-icon> Conversión por canal</h2>
        <ul class="lista-canales">${canales || `<li class="muted">sin pedidos</li>`}</ul>
      </section>
      <section class="panel">
        <h2><is-icon icon="mdi:trophy"></is-icon> Productos top (global)</h2>
        <div class="tabla-wrap">
          <table>
            <thead><tr><th>#</th><th>Producto</th><th>Peso</th><th>Eventos</th></tr></thead>
            <tbody>${top || `<tr><td colspan="4" class="muted">sin datos</td></tr>`}</tbody>
          </table>
        </div>
      </section>
    </div>`;
  });
}

// ------------------------------------------------------------ cobros

async function vistaCobros() {
  await cargarTenants();
  // lectura calculada en front: orden por vigencia, urgencia primero
  const ordenados = [...estado.tenants].sort((a, b) =>
    new Date(a.vigencia_suscripcion || "9999") - new Date(b.vigencia_suscripcion || "9999"));
  const filas = ordenados.map((t) => {
    const v = vigencia(t.vigencia_suscripcion);
    return `<tr class="fila-${v.clase}">
      <td><strong>${esc(t.app)}</strong></td>
      <td>${esc(t.nombre)}</td>
      <td>${esc(String(t.vigencia_suscripcion || "—").slice(0, 10))}</td>
      <td><span class="semaforo ${v.clase}">${v.texto}</span></td>
      <td><is-button variant="text" data-soporte="${esc(t.app)}">
        <is-icon icon="mdi:pencil"></is-icon> Editar</is-button></td>
    </tr>`;
  }).join("");
  $("#vista").innerHTML = `
    <section class="panel">
      <h2><is-icon icon="mdi:cash-clock"></is-icon> Suscripciones</h2>
      <p class="muted">Ordenadas por vigencia: primero las más urgentes.</p>
      <div class="tabla-wrap">
        <table>
          <thead><tr><th>App</th><th>Nombre</th><th>Vigencia</th><th>Estado</th><th></th></tr></thead>
          <tbody>${filas || `<tr><td colspan="5" class="muted">sin tenants</td></tr>`}</tbody>
        </table>
      </div>
    </section>`;
  for (const b of document.querySelectorAll("[data-soporte]")) {
    b.onclick = () => abrirSoporte(b.dataset.soporte);
  }
}

// ------------------------------------------------------------ modal

function abrirModal(html) {
  const m = $("#modal");
  m.innerHTML = `<div class="modal-caja">${html}</div>`;
  m.hidden = false;
  m.onclick = (e) => { if (e.target === m) cerrarModal(); };
  const c = m.querySelector("[data-cerrar]");
  if (c) c.onclick = cerrarModal;
}

function cerrarModal() {
  // si el modal era de soporte, vuelve a matriz al cerrar
  if (estado.soporte) volverAMatriz(false);
  const m = $("#modal");
  m.hidden = true;
  m.innerHTML = "";
}

arrancar();
