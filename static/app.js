// 1 = sin corrección, 2 = suave, 3 = fuerte. Ajústalo de oído.
const EXPONENTE = 3;

function sliderAMpv(s) {
  return Math.round(100 * Math.pow(s / 100, 1 / EXPONENTE));
}

function mpvASlider(m) {
  return Math.round(100 * Math.pow(m / 100, EXPONENTE));
}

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
      document.getElementById("titulo").textContent = datos.titulo || "Cargando...";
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

cargarVolumenInicial();
actualizarEstado();
setInterval(actualizarEstado, 3000);
