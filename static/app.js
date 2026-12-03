// ====== Volumen (curva) ======
// mpv usa una curva cúbica: los valores bajos casi no se oyen.
// 1 = sin corrección, 2 = suave, 3 = fuerte. Ajústalo de oído.
const EXPONENTE = 3;

function sliderAMpv(s) {
  return Math.round(100 * Math.pow(s / 100, 1 / EXPONENTE));
}

function mpvASlider(m) {
  return Math.round(100 * Math.pow(m / 100, EXPONENTE));
}

// ====== Reproductor básico ======
function pausa() {
  fetch("/pausa");
}

function cambiarVolumen(valor) {
  document.getElementById("vol-valor").textContent = valor;
  fetch("/volumen/" + sliderAMpv(valor));
}

function actualizarEstado() {
  fetch("/estado")
    .then(r => r.json())
    .then(datos => {
      document.getElementById("titulo").textContent = datos.titulo || "Nada en reproducción";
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
        const v = mpvASlider(datos.volumen);
        document.getElementById("vol").value = v;
        document.getElementById("vol-valor").textContent = v;
      }
    });
}

// ====== Utilidades ======
// Envía datos JSON por POST y devuelve la respuesta ya convertida a objeto
function enviarPost(ruta, datos) {
  return fetch(ruta, {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify(datos),
  }).then(r => r.json());
}

// Crea un <li> con un texto y un botón.
// Se usa textContent (no innerHTML): los títulos vienen de internet y
// así nunca se interpretan como código.
function crearItem(texto, textoBoton, accion) {
  const li = document.createElement("li");
  const span = document.createElement("span");
  span.textContent = texto;
  const boton = document.createElement("button");
  boton.className = "chico";
  boton.textContent = textoBoton;
  boton.onclick = accion;
  li.append(span, boton);
  return li;
}

// ====== Menú: elegir entre descargas y búsqueda online ======
const PANELES = ["menu", "panel-descargas", "panel-online"];

function mostrar(idPanel) {
  for (const id of PANELES) {
    // classList.toggle(clase, true) la añade; con false la quita
    document.getElementById(id).classList.toggle("oculto", id !== idPanel);
  }
  if (idPanel === "panel-descargas") cargarBiblioteca();
}

// ====== Opción 1: reproducir lo descargado ======
function cargarBiblioteca() {
  fetch("/biblioteca")
    .then(r => r.json())
    .then(datos => {
      const lista = document.getElementById("biblioteca");
      lista.replaceChildren();   // vacía la lista
      document.getElementById("msg-biblioteca").textContent =
        datos.canciones.length ? "" : "Todavía no hay descargas";
      for (const c of datos.canciones) {
        const li = document.createElement("li");
        const titulo = document.createElement("span");
        titulo.textContent = c.titulo;   // textContent: nunca se interpreta como código

        const acciones = document.createElement("div");   // agrupa los dos botones
        acciones.className = "acciones";

        const play = document.createElement("button");
        play.className = "chico";
        play.textContent = "▶ Reproducir";
        play.onclick = () => enviarPost("/reproducir", {id: c.id});

        const borrar = document.createElement("button");
        borrar.className = "chico peligro";
        borrar.textContent = "🗑 Borrar";
        borrar.onclick = () => borrarDescarga(c);

        acciones.append(play, borrar);
        li.append(titulo, acciones);
        lista.append(li);
      }
    });
}

function borrarDescarga(c) {
  // confirm() muestra un cuadro Aceptar/Cancelar antes de hacer nada irreversible
  if (!confirm(`¿Borrar "${c.titulo}"? No se puede deshacer.`)) return;
  enviarPost("/borrar", {id: c.id}).then(r => {
    if (r.error) {
      document.getElementById("msg-biblioteca").textContent = r.error;
    }
    cargarBiblioteca();
    actualizarDescargas();
  });
}

// ====== Opción 2: buscar y reproducir online ======
function buscar() {
  const consulta = document.getElementById("consulta").value.trim();
  const ambient = document.getElementById("ambient").checked ? "1" : "0";
  const msg = document.getElementById("msg-busqueda");
  const lista = document.getElementById("resultados");
  if (!consulta) return;

  msg.textContent = "Buscando...";
  lista.replaceChildren();

  // encodeURIComponent protege los caracteres especiales del texto escrito
  fetch(`/buscar?q=${encodeURIComponent(consulta)}&ambient=${ambient}`)
    .then(r => r.json())
    .then(datos => {
      msg.textContent = datos.resultados.length ? "" : "Sin resultados";
      for (const v of datos.resultados) {
        // Solo se muestran título y duración
        lista.append(crearItem(`${v.titulo} (${v.duracion})`, "▶ Reproducir",
                               () => reproducirOnline(v)));
      }
    })
    .catch(() => { msg.textContent = "Error al buscar"; });
}

let pendiente = null;   // vídeo por el que estamos preguntando si se descarga

function reproducirOnline(v) {
  enviarPost("/reproducir_online", {id: v.id}).then(r => {
    if (r.error) {
      document.getElementById("msg-busqueda").textContent = r.error;
      return;
    }
    document.getElementById("titulo").textContent = v.titulo;
    // Si ya estaba descargado no tiene sentido preguntar
    if (!r.descargado) preguntarDescarga(v);
  });
}

// Convierte bytes a un texto legible (MB o GB)
function formatearBytes(n) {
  if (n >= 1024 ** 3) return (n / 1024 ** 3).toFixed(1) + " GB";
  return Math.round(n / 1024 ** 2) + " MB";
}

function preguntarDescarga(v) {
  pendiente = v;
  const texto = document.getElementById("pregunta-texto");
  const botonSi = document.querySelector("#pregunta button");   // el primero es "Sí"

  texto.textContent = `¿Descargar "${v.titulo}"? Calculando tamaño...`;
  botonSi.disabled = true;   // bloqueado hasta saber si cabe
  document.getElementById("pregunta").classList.remove("oculto");

  fetch("/espacio/" + v.id)
    .then(r => r.json())
    .then(e => {
      if (pendiente !== v) return;   // ya se respondió o se eligió otro vídeo
      const libre = formatearBytes(e.libre);
      if (e.tamano === null) {
        texto.textContent = `¿Descargar "${v.titulo}"? No se pudo calcular el tamaño. Espacio libre: ${libre}.`;
        botonSi.disabled = false;
      } else if (e.cabe) {
        texto.textContent = `¿Descargar "${v.titulo}"? Pesa unos ${formatearBytes(e.tamano)}. Espacio libre: ${libre}.`;
        botonSi.disabled = false;
      } else {
        texto.textContent = `No hay espacio suficiente para "${v.titulo}": hacen falta ${formatearBytes(e.necesario)} y quedan ${libre}.`;
        botonSi.disabled = true;   // no se puede aceptar
      }
    })
    .catch(() => {
      texto.textContent = `¿Descargar "${v.titulo}"? No se pudo comprobar el espacio.`;
      botonSi.disabled = false;
    });
}

function respuestaDescarga(acepta) {
  document.getElementById("pregunta").classList.add("oculto");
  if (acepta && pendiente) {
    enviarPost("/descargar", {id: pendiente.id, titulo: pendiente.titulo})
      .then(actualizarDescargas);
  }
  pendiente = null;
}

// ====== Seguimiento de descargas ======
let terminadasAntes = 0;   // recarga la biblioteca solo cuando termina una

function actualizarDescargas() {
  fetch("/descargas")
    .then(r => r.json())
    .then(datos => {
      const lista = document.getElementById("descargas");
      lista.replaceChildren();
      let terminadas = 0;
      const ids = Object.keys(datos);
      for (const id of ids) {
        const d = datos[id];
        let texto = `${d.titulo || id}: ${d.estado}`;
        if (d.estado === "en curso") texto += ` ${d.progreso}%`;
        if (d.estado === "error") texto += ` (${d.error})`;
        if (d.estado === "terminada") terminadas++;
        const li = document.createElement("li");
        li.textContent = texto;
        lista.append(li);
      }
      // La sección solo se ve si hay alguna descarga
      document.getElementById("seccion-descargas").classList.toggle("oculto", ids.length === 0);
      if (terminadas !== terminadasAntes) {
        terminadasAntes = terminadas;
        cargarBiblioteca();
      }
    });
}

// ====== Arranque de la página ======
cargarVolumenInicial();
actualizarEstado();
actualizarDescargas();
setInterval(actualizarEstado, 3000);
setInterval(actualizarDescargas, 3000);

// ====== Barra de tiempo ======
let arrastrando = false;   // mientras la arrastras, no la actualizamos solos

// Convierte segundos a "m:ss" o "h:mm:ss"
function formatearTiempo(s) {
  s = Math.max(0, Math.floor(s));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const seg = s % 60;
  const dos = n => String(n).padStart(2, "0");   // 5 -> "05"
  return h ? `${h}:${dos(m)}:${dos(seg)}` : `${m}:${dos(seg)}`;
}

// Pide la posición a Flask y mueve la barra
function actualizarProgreso() {
  if (arrastrando) return;   // no pelear con el dedo del usuario
  fetch("/progreso")
    .then(r => r.json())
    .then(d => {
      const barra = document.getElementById("barra");
      if (d.posicion === null || d.duracion === null) {
        // Nada sonando todavía (o cargando): barra apagada
        barra.disabled = true;
        barra.value = 0;
        document.getElementById("tiempo-actual").textContent = "0:00";
        document.getElementById("tiempo-total").textContent = "--:--";
        return;
      }
      barra.disabled = false;
      barra.max = Math.floor(d.duracion);
      barra.value = d.posicion;
      document.getElementById("tiempo-actual").textContent = formatearTiempo(d.posicion);
      document.getElementById("tiempo-total").textContent = formatearTiempo(d.duracion);
    })
    .catch(() => {});   // si falla una consulta, se reintenta en un segundo
}

// Mientras arrastras: solo cambia el número, sin saltar todavía
function moviendoBarra(valor) {
  arrastrando = true;
  document.getElementById("tiempo-actual").textContent = formatearTiempo(valor);
}

// Al soltar: ahora sí se salta a ese momento
function soltarBarra(valor) {
  enviarPost("/saltar", {segundos: Number(valor)})
    .then(() => {
      arrastrando = false;
      actualizarProgreso();   // refresca ya, sin esperar al siguiente segundo
    });
}

actualizarProgreso();
setInterval(actualizarProgreso, 1000);   // una vez por segundo
