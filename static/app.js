// Curva de volumen: mpv usa una curva cúbica y los valores bajos casi no se oyen.
// 1 = sin corrección, 2 = suave, 3 = fuerte. Ajústalo de oído.
const EXPONENTE = 3;

// Valor del slider (0-100) -> valor que se envía a mpv (raíz)
function sliderAMpv(s) {
  return Math.round(100 * Math.pow(s / 100, 1 / EXPONENTE));
}

// Operación inversa: volumen real de mpv -> posición del slider
function mpvASlider(m) {
  return Math.round(100 * Math.pow(m / 100, EXPONENTE));
}

// Pide a Flask alternar pausa (en segundo plano, sin recargar la página)
function pausa() {
  fetch("/pausa");
}

// Muestra el número y envía el volumen corregido a mpv
function cambiarVolumen(valor) {
  document.getElementById("vol-valor").textContent = valor;
  fetch("/volumen/" + sliderAMpv(valor));
}

// Consulta /estado y escribe el título en la página
function actualizarEstado() {
  fetch("/estado")
    .then(r => r.json())                      // respuesta -> objeto
    .then(datos => {
      document.getElementById("titulo").textContent = datos.titulo || "Cargando...";
    })
    .catch(() => {                            // servidor parado o error de red
      document.getElementById("titulo").textContent = "Sin conexión con el servidor";
    });
}

// Coloca el slider según el volumen real de mpv (una sola vez, al abrir)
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

cargarVolumenInicial();
actualizarEstado();
setInterval(actualizarEstado, 3000);  // repetir cada 3 s (sin paréntesis)
