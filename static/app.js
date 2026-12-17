// ====== Volumen (curva) ======
// mpv usa una curva cúbica: los valores bajos casi no se oyen.
const EXPONENTE = 3;
const sliderAMpv = s => Math.round(100 * Math.pow(s / 100, 1 / EXPONENTE));
const mpvASlider = m => Math.round(100 * Math.pow(m / 100, EXPONENTE));

// Pinta el relleno de una barra (la variable CSS --p)
function pintar(input) {
  const min = Number(input.min) || 0;
  const max = Number(input.max) || 100;
  const pct = max > min ? ((input.value - min) / (max - min)) * 100 : 0;
  input.style.setProperty("--p", pct + "%");
}

// ====== Utilidades ======
function enviarPost(ruta, datos) {
  return fetch(ruta, {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify(datos),
  }).then(r => r.json());
}

// Iconos fijos (texto nuestro, no viene de internet: se puede usar innerHTML)
const ICONO_PLAY = '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg>';
const ICONO_BORRAR = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
const ICONO_CHECK = '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>';
const ICONO_BAJAR = '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></svg>';

// Crea un elemento con clase y texto. Los textos que vienen de internet
// (títulos) siempre van con textContent, nunca con innerHTML.
function el(etiqueta, clase, texto) {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

// ====== Reproductor básico ======
let tituloActual = "";

function pausa() {
  fetch("/pausa");
}

function cambiarVolumen(valor) {
  pintar(document.getElementById("vol"));
  fetch("/volumen/" + sliderAMpv(valor));
}

function actualizarEstado() {
  fetch("/estado")
    .then(r => r.json())
    .then(datos => {
      tituloActual = datos.titulo || "";
      document.getElementById("titulo").textContent = tituloActual || "Nada en reproducción";
      marcarSonando();
    })
    .catch(() => {
      document.getElementById("titulo").textContent = "Sin conexión con el servidor";
    });
}

function cargarVolumenInicial() {
  fetch("/estado")
    .then(r => r.json())
    .then(datos => {
      if (datos.volumen !== null) {
        const vol = document.getElementById("vol");
        vol.value = mpvASlider(datos.volumen);
        pintar(vol);
      }
    });
}

// ====== Pestañas ======
function mostrar(pestana) {
  const esBuscar = pestana === "buscar";
  document.getElementById("panel-buscar").classList.toggle("oculto", !esBuscar);
  document.getElementById("panel-biblioteca").classList.toggle("oculto", esBuscar);
  document.getElementById("tab-buscar").classList.toggle("activa", esBuscar);
  document.getElementById("tab-biblioteca").classList.toggle("activa", !esBuscar);
  if (!esBuscar) cargarBiblioteca();
}

// ====== Estado compartido ======
let biblio = [];            // [{id, titulo}] descargado
let descargas = {};         // {id: {estado, progreso, ...}}
let resultados = [];        // últimos resultados de búsqueda
const sinEspacio = new Set();   // ids que el servidor rechazó por falta de disco

const estaDescargada = id => biblio.some(c => c.id === id);

// Reproduce: si ya está descargada suena del disco, si no, online
function reproducir(id, titulo) {
  const ruta = estaDescargada(id) ? "/reproducir" : "/reproducir_online";
  enviarPost(ruta, {id}).then(r => {
    if (r.error) {
      document.getElementById("msg-busqueda").textContent = r.error;
      return;
    }
    document.getElementById("titulo").textContent = titulo;
    tituloActual = titulo;
    marcarSonando();
  });
}

function marcarSonando() {
  // Resalta la fila cuyo título coincide con lo que suena
  document.querySelectorAll(".fila").forEach(f => {
    f.classList.toggle("sonando", !!tituloActual && f.dataset.titulo === tituloActual);
  });
}

function descargar(v) {
  enviarPost("/descargar", {id: v.id, titulo: v.titulo}).then(r => {
    if (r.error) {
      // Sin espacio (507) u otro error: la fila lo muestra
      sinEspacio.add(v.id);
      pintarResultados();
      return;
    }
    actualizarDescargas();
  });
}

// ====== Pestaña Buscar ======
function buscar() {
  const consulta = document.getElementById("consulta").value.trim();
  const msg = document.getElementById("msg-busqueda");
  if (!consulta) return;

  msg.textContent = "Buscando...";
  resultados = [];
  pintarResultados();

  fetch(`/buscar?q=${encodeURIComponent(consulta)}`)
    .then(r => r.json())
    .then(datos => {
      resultados = datos.resultados;
      msg.textContent = resultados.length ? "" : "Sin resultados";
      pintarResultados();
    })
    .catch(() => { msg.textContent = "Error al buscar"; });
}

// Cada fila muestra su estado: descargada / descargando / descargar / sin espacio
function pintarResultados() {
  const lista = document.getElementById("resultados");
  lista.replaceChildren();

  for (const v of resultados) {
    const li = el("li", "fila");
    li.dataset.titulo = v.titulo;

    const play = el("button", "redondo");
    play.innerHTML = ICONO_PLAY;
    play.setAttribute("aria-label", "Reproducir");
    play.onclick = () => reproducir(v.id, v.titulo);

    const datos = el("div", "datos");
    datos.append(el("div", "nombre", v.titulo), el("div", "detalle", v.duracion));

    const d = descargas[v.id];
    let estado;
    if (estaDescargada(v.id)) {
      estado = el("div", "pastilla hecha");
      estado.innerHTML = ICONO_CHECK;
      estado.append("Descargada");
    } else if (d && d.estado === "en curso") {
      estado = el("div", "pastilla en-curso", `Descargando ${d.progreso}%`);
      const barra = el("div", "mini-barra");
      const relleno = el("div");
      relleno.style.width = d.progreso + "%";
      barra.append(relleno);
      datos.append(barra);
    } else if (sinEspacio.has(v.id)) {
      estado = el("div", "pastilla sin-sitio", "Sin espacio");
    } else if (d && d.estado === "error") {
      estado = el("div", "pastilla error", "Error, reintentar");
      estado = el("button", "pastilla descargar");
      estado.append("Reintentar");
      estado.onclick = () => descargar(v);
    } else {
      estado = el("button", "pastilla descargar");
      estado.innerHTML = ICONO_BAJAR;
      estado.append("Descargar");
      estado.onclick = () => descargar(v);
    }

    li.append(play, datos, estado);
    lista.append(li);
  }
  marcarSonando();
}

// ====== Pestaña Biblioteca ======
function cargarBiblioteca() {
  return fetch("/biblioteca")
    .then(r => r.json())
    .then(datos => {
      biblio = datos.canciones;
      pintarBiblioteca();
      pintarResultados();   // los resultados también muestran "Descargada"
    });
}

function pintarBiblioteca() {
  const lista = document.getElementById("biblioteca");
  lista.replaceChildren();
  document.getElementById("msg-biblioteca").textContent =
    biblio.length ? `${biblio.length} pista(s) descargada(s)` : "Todavía no hay descargas";

  for (const c of biblio) {
    const li = el("li", "fila");
    li.dataset.titulo = c.titulo;

    const play = el("button", "redondo");
    play.innerHTML = ICONO_PLAY;
    play.setAttribute("aria-label", "Reproducir");
    play.onclick = () => reproducir(c.id, c.titulo);

    const datos = el("div", "datos");
    datos.append(el("div", "nombre", c.titulo));

    const borrar = el("button", "redondo borrar");
    borrar.innerHTML = ICONO_BORRAR;
    borrar.setAttribute("aria-label", "Borrar");
    borrar.onclick = () => borrarDescarga(c);

    li.append(play, datos, borrar);
    lista.append(li);
  }
  marcarSonando();
}

function borrarDescarga(c) {
  if (!confirm(`¿Borrar "${c.titulo}"? Se eliminará el archivo.`)) return;
  enviarPost("/borrar", {id: c.id}).then(r => {
    if (r.error) alert(r.error);
    sinEspacio.delete(c.id);   // al liberar disco, puede volver a caber
    cargarBiblioteca();
  });
}

// ====== Seguimiento de descargas ======
let terminadasAntes = 0;

function actualizarDescargas() {
  fetch("/descargas")
    .then(r => r.json())
    .then(datos => {
      descargas = datos;
      const terminadas = Object.values(datos).filter(d => d.estado === "terminada").length;
      if (terminadas !== terminadasAntes) {
        terminadasAntes = terminadas;
        cargarBiblioteca();     // repinta biblioteca y resultados
      } else {
        pintarResultados();     // actualiza los porcentajes
      }
    });
}

// ====== Barra de tiempo ======
let arrastrando = false;

function formatearTiempo(s) {
  s = Math.floor(s);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const seg = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${seg}` : `${m}:${seg}`;
}

function actualizarProgreso() {
  if (arrastrando) return;
  fetch("/progreso")
    .then(r => r.json())
    .then(d => {
      const barra = document.getElementById("barra");
      if (d.posicion === null || d.duracion === null) {
        barra.disabled = true;
        barra.value = 0;
        pintar(barra);
        document.getElementById("tiempo-actual").textContent = "0:00";
        document.getElementById("tiempo-total").textContent = "--:--";
        return;
      }
      barra.disabled = false;
      barra.max = Math.floor(d.duracion);
      barra.value = d.posicion;
      pintar(barra);
      document.getElementById("tiempo-actual").textContent = formatearTiempo(d.posicion);
      document.getElementById("tiempo-total").textContent = formatearTiempo(d.duracion);
    })
    .catch(() => {});
}

function moviendoBarra(valor) {
  arrastrando = true;
  pintar(document.getElementById("barra"));
  document.getElementById("tiempo-actual").textContent = formatearTiempo(valor);
}

function soltarBarra(valor) {
  enviarPost("/saltar", {segundos: Number(valor)}).then(() => {
    arrastrando = false;
    actualizarProgreso();
  });
}

// ====== Arranque ======
cargarVolumenInicial();
actualizarEstado();
cargarBiblioteca();
actualizarDescargas();
actualizarProgreso();
setInterval(actualizarEstado, 3000);
setInterval(actualizarDescargas, 3000);
setInterval(actualizarProgreso, 1000);