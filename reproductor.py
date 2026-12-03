"""Servidor Flask que controla mpv por su socket IPC."""
import atexit
import json
import os
import socket
import subprocess
import time

from flask import Flask, render_template, request

import buscador  # búsqueda, descargas y biblioteca

SOCKET_PATH = "/tmp/mpv-socket"

app = Flask(__name__)


def esperar_socket(ruta, intentos=20, pausa=0.5):
    """Espera a que mpv cree el socket."""
    for _ in range(intentos):
        if os.path.exists(ruta):
            return True
        time.sleep(pausa)
    return False


def enviar(orden):
    """Manda una orden a mpv y devuelve su respuesta (dict)."""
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


# --- Arranque: una sola vez ---
if os.path.exists(SOCKET_PATH):
    os.remove(SOCKET_PATH)

# --idle=yes: mpv arranca sin reproducir nada y se queda esperando órdenes.
# --ytdl-format: para URLs de YouTube pide solo audio (más rápido, menos datos).
proceso = subprocess.Popen([
    "mpv", "--no-video", "--idle=yes",
    "--ytdl-format=bestaudio/best",
    f"--input-ipc-server={SOCKET_PATH}",
])
atexit.register(proceso.terminate)

if not esperar_socket(SOCKET_PATH):
    print("Aviso: mpv no creó el socket a tiempo")


# --- Rutas de reproducción ---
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


@app.route("/estado")
def estado():
    return {
        "pausa": (enviar(["get_property", "pause"]) or {}).get("data"),
        "volumen": (enviar(["get_property", "volume"]) or {}).get("data"),
        "titulo": (enviar(["get_property", "media-title"]) or {}).get("data"),
    }


# --- Búsqueda, descargas y biblioteca ---
@app.route("/buscar")
def ruta_buscar():
    """GET /buscar?q=texto&ambient=1 -> título y duración de cada resultado."""
    q = request.args.get("q", "").strip()
    if not q:
        return {"resultados": []}
    ambient = request.args.get("ambient") == "1"
    return {"resultados": buscador.buscar(q, ambient=ambient)}


@app.route("/reproducir_online", methods=["POST"])
def ruta_reproducir_online():
    """POST {"id": "..."} -> reproduce un vídeo sin descargarlo.

    Responde también si ese audio ya estaba descargado.
    """
    datos = request.get_json(silent=True) or {}
    id_video = datos.get("id", "")
    if not buscador.ID_VALIDO.match(id_video):   # evita órdenes con ids manipulados
        return {"error": "id no válido"}, 400
    respuesta = enviar(["loadfile", f"https://www.youtube.com/watch?v={id_video}"])
    return {"mpv": respuesta, "descargado": bool(buscador.archivo_de(id_video))}


@app.route("/reproducir", methods=["POST"])
def ruta_reproducir():
    """POST {"id": "..."} -> reproduce un audio ya descargado."""
    datos = request.get_json(silent=True) or {}
    ruta = buscador.archivo_de(datos.get("id", ""))
    if not ruta:
        return {"error": "ese audio no está descargado"}, 404
    return enviar(["loadfile", ruta])


@app.route("/descargar", methods=["POST"])
def ruta_descargar():
    """POST {"id": "...", "titulo": "..."} -> inicia la descarga en segundo plano."""
    datos = request.get_json(silent=True) or {}
    return buscador.descargar(datos.get("id", ""), datos.get("titulo", ""))


@app.route("/descargas")
def ruta_descargas():
    """Estado de las descargas (la interfaz lo consulta cada pocos segundos)."""
    return buscador.DESCARGAS


@app.route("/biblioteca")
def ruta_biblioteca():
    """Lo ya descargado."""
    return {"canciones": buscador.biblioteca()}


@app.route("/espacio/<id_video>")
def ruta_espacio(id_video):
    """Tamaño estimado del audio y espacio libre, para decidir si descargar."""
    if not buscador.ID_VALIDO.match(id_video):
        return {"error": "id no válido"}, 400
    return buscador.comprobar_espacio(id_video)


@app.route("/progreso")
def ruta_progreso():
    """Posición actual y duración total, en segundos (None si no hay nada sonando)."""
    return {
        "posicion": (enviar(["get_property", "time-pos"]) or {}).get("data"),
        "duracion": (enviar(["get_property", "duration"]) or {}).get("data"),
    }


@app.route("/saltar", methods=["POST"])
def ruta_saltar():
    """POST {"segundos": 120} -> salta a ese momento de la canción."""
    datos = request.get_json(silent=True) or {}
    try:
        segundos = float(datos.get("segundos"))
    except (TypeError, ValueError):
        return {"error": "segundos no válidos"}, 400
    # Esta comparación también rechaza NaN y valores absurdos
    if not 0 <= segundos < 10**7:
        return {"error": "segundos fuera de rango"}, 400
    # "absolute" = ir a ese segundo exacto (sin él, mpv avanzaría esa cantidad)
    return enviar(["seek", segundos, "absolute"])


@app.route("/borrar", methods=["POST"])
def ruta_borrar():
    """POST {"id": "..."} -> borra un audio descargado."""
    datos = request.get_json(silent=True) or {}
    id_video = datos.get("id", "")
    archivo = buscador.archivo_de(id_video)
    if archivo:
        # Si ese archivo es el que suena, se detiene antes de borrarlo
        actual = (enviar(["get_property", "path"]) or {}).get("data")
        if actual == archivo:
            enviar(["stop"])
    return buscador.borrar(id_video)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)
