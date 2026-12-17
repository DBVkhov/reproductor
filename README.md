Reproductor de música de fondo

Reproductor de música ambiente para clases, pensado para una Raspberry Pi con pantalla táctil. Se controla desde una página web (en la propia pantalla o desde un móvil de la misma red).


Busca música en YouTube (título y duración).
Reproduce online o descarga el audio para escucharlo sin conexión.
Biblioteca de pistas descargadas, con opción de borrar.
Control de pausa, volumen y barra de tiempo.
Funciona con mpv (reproduce), yt-dlp (busca y descarga) y Flask (servidor web).


Requisitos
Raspberry Pi 3, 4 o 5 con Raspberry Pi OS (Bookworm o posterior) y conexión a internet.
Salida de audio configurada (jack, HDMI o altavoz USB/Bluetooth).
Unos 2 GB libres en la tarjeta SD para empezar. Las descargas ocupan sitio: una hora de audio son unos 60-100 MB.


Instalación


1. Actualiza el sistema e instala los programas
sudo apt update && sudo apt upgrade -y
sudo apt install -y mpv nodejs python3 python3-venv python3-pip git

nodejs es necesario para que yt-dlp pueda leer YouTube.


2. Descarga el proyecto
cd ~
git clone https://github.com/TU_USUARIO/reproductor.git
cd reproductor


Cambia TU_USUARIO por el usuario de GitHub donde esté publicado.


3. Crea el entorno virtual e instala las librerías
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt


4. Pruébalo
python3 reproductor.py


Abre http://localhost:5000 en la Raspberry Pi. Desde otro dispositivo de la misma red, usa http://IP_DE_LA_PI:5000 (la IP se ve con hostname -I) o http://NOMBRE.local:5000 (ver Acceder con un nombre).
Para pararlo: Ctrl+C.
No uses sudo para ejecutarlo ni debug=True en Flask: arrancaría dos veces mpv.
Arranque automático al encender
Con un servicio de systemd de usuario el reproductor arranca solo y se reinicia si falla.


1. Crea el archivo del servicio:
mkdir -p ~/.config/systemd/user
nano ~/.config/systemd/user/reproductor.service


Contenido (ajusta la ruta si clonaste en otra carpeta):

```
[Unit]
Description=Reproductor de musica de fondo
After=network-online.target sound.target


[Service]
WorkingDirectory=%h/reproductor
ExecStart=%h/reproductor/venv/bin/python reproductor.py
Restart=on-failure
RestartSec=3


[Install]
WantedBy=default.target
```

2. Actívalo:
systemctl --user daemon-reload
systemctl --user enable --now reproductor.service
loginctl enable-linger $USER


enable-linger hace que el servicio arranque al encender la Pi aunque nadie haya iniciado sesión.


3. Comprueba que funciona:
systemctl --user status reproductor.service
journalctl --user -u reproductor.service -f


Para reiniciarlo tras cambiar el código: systemctl --user restart reproductor.service.
Pantalla táctil en modo quiosco (opcional)
Para que la página se abra sola a pantalla completa al encender la Pi, añade Chromium al arranque del escritorio. En Raspberry Pi OS con labwc, edita:
nano ~/.config/labwc/autostart

y añade al final:
chromium-browser --kiosk --noerrdialogs --disable-infobars http://localhost:5000 &


En versiones anteriores con X11, el archivo es ~/.config/lxsession/LXDE-pi/autostart.
Acceder con un nombre en vez de la IP
Se puede entrar con http://reproductor.local en lugar de http://192.168.1.45:5000. Funciona con mDNS (avahi), que viene incluido en Raspberry Pi OS y no necesita configurar el router.


1. Ponle nombre a la Raspberry Pi
sudo hostnamectl set-hostname reproductor
sudo apt install -y avahi-daemon
sudo systemctl enable --now avahi-daemon
sudo reboot

Después del reinicio, desde otro dispositivo de la misma red:
http://reproductor.local:5000

El nombre solo puede tener letras minúsculas, números y guiones. Si tienes varias Raspberry Pi en la misma red, usa un nombre distinto en cada una (por ejemplo reproductor-aula1).


2. Quitar el :5000 (opcional)
Un proxy inverso con nginx recibe las visitas en el puerto 80 (el que usa el navegador por defecto) y las pasa al programa.
sudo apt install -y nginx
sudo nano /etc/nginx/sites-available/reproductor


Contenido:

```

server {
    listen 80 default_server;
    server_name _;

    location / {
        proxy_pass http://127.0.0.1:5000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

Actívalo y recarga nginx:
sudo rm -f /etc/nginx/sites-enabled/default
sudo ln -s /etc/nginx/sites-available/reproductor /etc/nginx/sites-enabled/reproductor
sudo nginx -t
sudo systemctl reload nginx


nginx -t debe decir syntax is ok. Ya puedes entrar con:
http://reproductor.local


Si usas el modo quiosco, puedes cambiar la dirección de Chromium a http://localhost.
Si reproductor.local no funciona
Dispositivo	Qué hacer
Windows 10/11, macOS, iPhone, Linux	Suelen funcionar sin más. En Linux, instala y activa avahi-daemon y nss-mdns.
Android	Chrome reciente lo resuelve. Si no, usa la IP de la Pi (hostname -I).
Redes de colegio o con aislamiento de clientes	El mDNS suele estar bloqueado. Pide al administrador que reserve una IP fija para la Pi y cree un nombre en su DNS.


Una alternativa sin mDNS es reservar una IP fija a la Pi en el router y crear allí un nombre local, si el router lo permite.
Uso
1.	Buscar: escribe lo que quieras oír y pulsa Buscar.
2.	Pulsa ▶ en un resultado para reproducirlo online.
3.	Pulsa Descargar para guardarlo en la Raspberry Pi. Verás el progreso y, al terminar, "Descargada". Si no cabe en el disco, aparece "Sin espacio".
4.	En Mi biblioteca están las pistas descargadas; desde ahí puedes reproducirlas o borrarlas.
Solución de problemas

Problema	Qué hacer

No suena nada	Comprueba la salida de audio con raspi-config (System Options → Audio) y el volumen del sistema con alsamixer.

Error ytdl_hook failed o "page needs to be reloaded"	

Instala nodejs (sudo apt install nodejs) y actualiza yt-dlp:

source venv/bin/activate && pip install -U "yt-dlp[default]".

/tmp/mpv-socket da Permission denied	

Bórralo con rm /tmp/mpv-socket (sin sudo) y reinicia el programa.

ModuleNotFoundError: flask	

No está activado el entorno virtual: source venv/bin/activate.

No abre desde el móvil	Comprueba que están en la misma red y que usas la IP de la Pi (hostname -I).


Seguridad

La aplicación no tiene contraseña: cualquiera conectado a tu red puede controlar la música y descargar o borrar archivos. Úsala solo en redes de confianza y no abras el puerto 5000 a internet.
