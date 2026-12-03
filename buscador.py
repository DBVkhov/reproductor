"""Búsqueda, descarga y biblioteca de audio, usando yt-dlp como librería."""
import json
import os
import re
import shutil
import threading

from yt_dlp import YoutubeDL
from yt_dlp.utils import DownloadError

CARPETA = "musica"                              # donde se guardan los audios
INDICE = os.path.join(CARPETA, "indice.json")   # id -> título
ID_VALIDO = re.compile(r"^[A-Za-z0-9_-]{11}$")  # formato de un id de YouTube

RESERVA = 1 * 1024**3           # 1 GB que siempre debe quedar libre tras descargar
ESPACIO_SIN_ESTIMACION = 2 * 1024**3   # mínimo libre si no se conoce el tamaño
MARGEN = 1.10                   # la estimación se aumenta un 10 %

# Estado de las descargas: {id: {"titulo", "estado", "progreso"}}
DESCARGAS = {}
_candado = threading.Lock()  # evita que dos hilos escriban el índice a la vez


def formatear_duracion(segundos):
    """Convierte segundos a 'h:mm:ss' o 'm:ss'."""
    horas, resto = divmod(segundos, 3600)
    minutos, segs = divmod(resto, 60)
    if horas:
        return f"{horas}:{minutos:02d}:{segs:02d}"
    return f"{minutos}:{segs:02d}"


def formatear_bytes(n):
    """Convierte bytes a un texto legible (MB o GB)."""
    if n >= 1024**3:
        return f"{n / 1024**3:.1f} GB"
    return f"{n / 1024**2:.0f} MB"


def buscar(consulta, n=10, ambient=False):
    """Busca n vídeos con el texto exacto del usuario.

    Si ambient=True, añade la palabra 'ambient' a la búsqueda.
    Devuelve [{id, titulo, duracion}].
    """
    texto = f"ambient {consulta}" if ambient else consulta
    # extract_flat = solo datos básicos (como --flat-playlist), sin analizar cada vídeo
    opciones = {"extract_flat": True, "quiet": True}
    try:
        with YoutubeDL(opciones) as ydl:
            info = ydl.extract_info(f"ytsearch{n}:{texto}", download=False)
    except DownloadError as error:
        print("Error al buscar:", error)
        return []

    resultados = []
    for e in info.get("entries", []):
        if not e.get("duration"):   # directos o sin duración: se descartan
            continue
        resultados.append({
            "id": e["id"],          # necesario para reproducir y descargar
            "titulo": e["title"],
            "duracion": formatear_duracion(int(e["duration"])),
        })
    return resultados


# --- Comprobación de espacio ---
def estimar_tamano(id_video):
    """Tamaño aproximado (bytes) del mejor audio, o None si no se puede saber."""
    opciones = {"format": "bestaudio", "quiet": True}
    try:
        with YoutubeDL(opciones) as ydl:
            # download=False: solo pide la información, no descarga nada
            info = ydl.extract_info(f"https://www.youtube.com/watch?v={id_video}",
                                    download=False)
    except DownloadError:
        return None

    # Con el formato ya elegido, sus datos están en el nivel principal de info
    tamano = info.get("filesize") or info.get("filesize_approx")
    if not tamano:
        # Plan B: bitrate (kbit/s) -> bytes por segundo, por la duración
        bitrate = info.get("abr") or info.get("tbr")
        duracion = info.get("duration")
        if bitrate and duracion:
            tamano = bitrate * 1000 / 8 * duracion
    return int(tamano) if tamano else None


def espacio_libre():
    """Bytes libres en el disco donde se guardan los audios."""
    os.makedirs(CARPETA, exist_ok=True)   # la carpeta debe existir para medirla
    return shutil.disk_usage(CARPETA).free


def comprobar_espacio(id_video):
    """Compara el tamaño estimado con el espacio libre.

    Devuelve {tamano, libre, necesario, cabe} (todo en bytes salvo 'cabe').
    """
    tamano = estimar_tamano(id_video)
    libre = espacio_libre()
    if tamano:
        necesario = int(tamano * MARGEN) + RESERVA
    else:
        necesario = ESPACIO_SIN_ESTIMACION
    return {"tamano": tamano, "libre": libre, "necesario": necesario,
            "cabe": libre >= necesario}


# --- Índice de títulos (los archivos se llaman por id, el título va aparte) ---
def _leer_indice():
    try:
        with open(INDICE, encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def _guardar_titulo(id_video, titulo):
    with _candado:
        indice = _leer_indice()
        indice[id_video] = titulo
        with open(INDICE, "w", encoding="utf-8") as f:
            json.dump(indice, f, ensure_ascii=False)


def archivo_de(id_video):
    """Ruta del audio ya descargado de ese id, o None."""
    if not ID_VALIDO.match(id_video) or not os.path.isdir(CARPETA):
        return None
    for nombre in os.listdir(CARPETA):
        if nombre.startswith(id_video + ".") and not nombre.endswith((".part", ".ytdl")):
            return os.path.abspath(os.path.join(CARPETA, nombre))
    return None


def biblioteca():
    """Lista lo descargado: [{id, titulo}]."""
    if not os.path.isdir(CARPETA):
        return []
    indice = _leer_indice()
    lista = []
    for nombre in sorted(os.listdir(CARPETA)):
        if nombre == "indice.json" or nombre.endswith((".part", ".ytdl")):
            continue
        id_video = nombre.split(".")[0]
        lista.append({"id": id_video, "titulo": indice.get(id_video, id_video)})
    return lista


def descargar(id_video, titulo=""):
    """Lanza la descarga en un hilo. Devuelve (respuesta, código HTTP)."""
    if not ID_VALIDO.match(id_video):           # valida el id antes de usarlo
        return {"error": "id no válido"}, 400
    if archivo_de(id_video):
        return {"estado": "ya descargado"}, 200
    if DESCARGAS.get(id_video, {}).get("estado") == "en curso":
        return {"estado": "ya en curso"}, 200
    if espacio_libre() < RESERVA:               # comprobación rápida, sin red
        return {"error": "poco espacio libre en el disco"}, 507

    DESCARGAS[id_video] = {"titulo": titulo, "estado": "en curso", "progreso": 0}

    def gancho(d):
        """yt-dlp llama a esta función con el avance de la descarga."""
        if d["status"] == "downloading":
            total = d.get("total_bytes") or d.get("total_bytes_estimate")
            if total:
                DESCARGAS[id_video]["progreso"] = round(100 * d["downloaded_bytes"] / total)

    def tarea():
        # Dentro del hilo para no bloquear Flask mientras se estima el tamaño
        espacio = comprobar_espacio(id_video)
        if not espacio["cabe"]:
            DESCARGAS[id_video].update(
                estado="error",
                error=f"no hay espacio: hacen falta {formatear_bytes(espacio['necesario'])} "
                      f"y quedan {formatear_bytes(espacio['libre'])}")
            return

        opciones = {
            "format": "bestaudio",                        # audio original, sin recodificar
            "outtmpl": f"{CARPETA}/%(id)s.%(ext)s",       # musica/ID.extensión
            "quiet": True,
            "progress_hooks": [gancho],
        }
        try:
            with YoutubeDL(opciones) as ydl:
                ydl.download([f"https://www.youtube.com/watch?v={id_video}"])
            _guardar_titulo(id_video, titulo or id_video)
            DESCARGAS[id_video].update(estado="terminada", progreso=100)
        except Exception as error:   # cualquier fallo se muestra en la interfaz
            DESCARGAS[id_video].update(estado="error", error=str(error))

    # daemon=True: el hilo no impide cerrar el programa
    threading.Thread(target=tarea, daemon=True).start()
    return {"estado": "iniciada"}, 202


def borrar(id_video):
    """Borra un audio descargado y su título del índice. Devuelve (respuesta, código)."""
    if not ID_VALIDO.match(id_video):
        return {"error": "id no válido"}, 400
    if DESCARGAS.get(id_video, {}).get("estado") == "en curso":
        return {"error": "esa descarga sigue en curso"}, 409
    archivo = archivo_de(id_video)   # solo busca dentro de CARPETA
    if not archivo:
        return {"error": "ese audio no está descargado"}, 404

    os.remove(archivo)
    with _candado:                   # mismo candado que al guardar títulos
        indice = _leer_indice()
        if indice.pop(id_video, None) is not None:
            with open(INDICE, "w", encoding="utf-8") as f:
                json.dump(indice, f, ensure_ascii=False)
    DESCARGAS.pop(id_video, None)    # quita su estado ("terminada" o "error")
    return {"estado": "borrado"}, 200


if __name__ == "__main__":
    for v in buscar("rain", 5):
        print(v["titulo"], "|", v["duracion"], "|", v["id"])
