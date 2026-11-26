import atexit
import json
import os
import socket
import subprocess
import time

from flask import Flask, render_template

SOCKET_PATH = "/tmp/mpv-socket"

# Cambia estas URLs por las tuyas (una por elemento, con coma entre ellas)
CANCIONES = [
    "https://youtu.be/n61ULEU7CO0?si=CLrh3omlCk3CSEjb",
    "https://www.youtube.com/live/6ThvF81lMBI?si=V91qzoOLlDgADFsT",
    "https://www.youtube.com/live/sF80I-TQiW0?si=nvOAJQfEtKj9MsJE",
]

app = Flask(__name__)


def esperar_socket(ruta, intentos=20, pausa=0.5):
    for _ in range(intentos):
        if os.path.exists(ruta):
            return True
        time.sleep(pausa)
    return False


def enviar(orden):
    mensaje = json.dumps({"command": orden}) + "\n"
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
        s.settimeout(5)
        s.connect(SOCKET_PATH)
        s.sendall(mensaje.encode())
        for linea in s.makefile("r"):
            datos = json.loads(linea)
            if "error" in datos:
                return datos


def poner_volumen(nivel):
    return enviar(["set_property", "volume", nivel])


def obtener_titulo():
    respuesta = enviar(["get_property", "media-title"]) or {}
    return respuesta.get("data")


# --- Arranque: se ejecuta una sola vez ---
if os.path.exists(SOCKET_PATH):
    os.remove(SOCKET_PATH)

proceso = subprocess.Popen(
    ["mpv", "--no-video", f"--input-ipc-server={SOCKET_PATH}", CANCIONES[0]]
)
atexit.register(proceso.terminate)

if not esperar_socket(SOCKET_PATH):
    print("Aviso: mpv no creó el socket a tiempo")


# --- Rutas ---
@app.route("/")
def inicio():
    return render_template("index.html")


@app.route("/pausa")
def pausa():
    return enviar(["cycle", "pause"])


@app.route("/volumen/<int:nivel>")
def volumen(nivel):
    nivel = min(100, max(0, nivel))
    return poner_volumen(nivel)


@app.route("/titulo")
def titulo():
    return {"titulo": obtener_titulo()}


@app.route("/estado")
def estado():
    return {
        "pausa": (enviar(["get_property", "pause"]) or {}).get("data"),
        "volumen": (enviar(["get_property", "volume"]) or {}).get("data"),
        "titulo": (enviar(["get_property", "media-title"]) or {}).get("data"),
    }


@app.route("/cargar/<int:n>")
def cargar(n):
    if n >= len(CANCIONES):
        return {"error": "esa canción no existe"}, 404
    return enviar(["loadfile", CANCIONES[n]])


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)
