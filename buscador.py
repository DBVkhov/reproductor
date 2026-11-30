"""Búsqueda de vídeos con yt-dlp (solo título y duración, sin descargar)."""
import json
import subprocess


def formatear_duracion(segundos):
    """Convierte segundos a 'h:mm:ss' o 'm:ss'."""
    horas, resto = divmod(segundos, 3600)   # divmod = cociente y resto
    minutos, segs = divmod(resto, 60)
    if horas:
        return f"{horas}:{minutos:02d}:{segs:02d}"  # :02d = dos dígitos
    return f"{minutos}:{segs:02d}"


def buscar(consulta, n=10):
    """Busca n vídeos 'ambient' y devuelve una lista de dicts."""
    # run (no Popen): aquí sí hay que esperar el resultado
    r = subprocess.run(
        ["yt-dlp", "--flat-playlist", "--dump-json",
         f"ytsearch{n}:ambient {consulta}"],
        capture_output=True,  # guardar la salida en r.stdout
        text=True,            # como texto, no bytes
    )
    if r.returncode != 0:
        print("yt-dlp falló:", r.stderr)
        return []

    videos = []
    for linea in r.stdout.splitlines():     # un JSON por línea
        datos = json.loads(linea)
        if datos.get("duration") is None:   # directos: sin duración
            continue
        videos.append({
            "id": datos["id"],              # necesario para descargar después
            "titulo": datos["title"],
            "duracion": formatear_duracion(int(datos["duration"])),
        })
    return videos


if __name__ == "__main__":
    # Solo se ejecuta al lanzar este archivo directamente
    for v in buscar("rain"):
        print(v["titulo"], "|", v["duracion"], "|", v["id"])
