"""Servidor Flask que controla mpv por su socket IPC."""
import atexit        # ejecutar algo al cerrar el programa (cerrar mpv)
import json          # convertir entre dict de Python y texto JSON
import os            # comprobar y borrar archivos
import socket        # comunicación con mpv
import subprocess    # lanzar mpv como proceso aparte
import time          # pausas entre comprobaciones

from flask import Flask, render_template

# Ruta del "buzón" por el que mpv recibe órdenes
SOCKET_PATH = "/tmp/mpv-socket"

# Lista de canciones. Cada URL entre comillas y con coma al final.
# Cambia los XXXX por vídeos reales.
CANCIONES = [
    "https://www.youtube.com/watch?v=XXXXXXXXXXX",
    "https://www.youtube.com/watch?v=YYYYYYYYYYY",
]

app = Flask(__name__)


def esperar_socket(ruta, intentos=20, pausa=0.5):
    """Espera a que mpv cree el socket. Devuelve True si aparece, False si no."""
    for _ in range(intentos):
        if os.path.exists(ruta):
            return True
        time.sleep(pausa)  # evita comprobar a toda velocidad
    return False


def enviar(orden):
    """Manda una orden a mpv y devuelve su respuesta (un dict)."""
    # dict -> texto JSON, con salto de línea final (fin de mensaje)
    mensaje = json.dumps({"command": orden}) + "\n"
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
        s.settimeout(5)                 # no quedarse colgado si mpv no responde
        s.connect(SOCKET_PATH)          # "llamar" a mpv
        s.sendall(mensaje.encode())     # los sockets envían bytes
        for linea in s.makefile("r"):   # leer línea a línea
            datos = json.loads(linea)
            if "error" in datos:        # solo las respuestas llevan "error"
                return datos            # (el resto son eventos de mpv)


def poner_volumen(nivel):
    """Fija el volumen de mpv."""
    return enviar(["set_property", "volume", nivel])


def obtener_titulo():
    """Devuelve el título de lo que suena, o None si aún no ha cargado."""
    respuesta = enviar(["get_property", "media-title"]) or {}
    return respuesta.get("data")


# --- Arranque: se ejecuta UNA sola vez, fuera de las rutas ---
if os.path.exists(SOCKET_PATH):
    os.remove(SOCKET_PATH)  # borrar restos de una ejecución anterior

# Popen lanza mpv de fondo y el programa sigue
proceso = subprocess.Popen(
    ["mpv", "--no-video", f"--input-ipc-server={SOCKET_PATH}", CANCIONES[0]]
)
atexit.register(proceso.terminate)  # cerrar mpv al salir

if not esperar_socket(SOCKET_PATH):
    print("Aviso: mpv no creó el socket a tiempo")


# --- Rutas ---
@app.route("/")
def inicio():
    """Página principal (templates/index.html)."""
    return render_template("index.html")


@app.route("/pausa")
def pausa():
    """Alterna pausa y reanudar."""
    return enviar(["cycle", "pause"])


@app.route("/volumen/<int:nivel>")
def volumen(nivel):
    """Cambia el volumen, limitado entre 0 y 100."""
    nivel = min(100, max(0, nivel))
    return poner_volumen(nivel)


@app.route("/titulo")
def titulo():
    """Título de la canción actual."""
    return {"titulo": obtener_titulo()}


@app.route("/estado")
def estado():
    """Pausa, volumen y título en un solo JSON."""
    # "or {}" y .get() evitan errores si mpv no responde
    return {
        "pausa": (enviar(["get_property", "pause"]) or {}).get("data"),
        "volumen": (enviar(["get_property", "volume"]) or {}).get("data"),
        "titulo": (enviar(["get_property", "media-title"]) or {}).get("data"),
    }


@app.route("/cargar/<int:n>")
def cargar(n):
    """Carga la canción número n de CANCIONES (empieza en 0)."""
    if n >= len(CANCIONES):
        return {"error": "esa canción no existe"}, 404
    return enviar(["loadfile", CANCIONES[n]])


if __name__ == "__main__":
    # 0.0.0.0 permite entrar desde otros dispositivos de la red
    app.run(host="0.0.0.0", port=5000)
