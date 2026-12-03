# reproductor

//Reproductor que se va a utilizar para una raspberry Pi que se abre
//desde el navegador web para una red local con
//http://DireccionIpRaspberryPi:5000

//Para no usar la ip como direccion, hacer esto en la Raspberry Pi:
//sudo hostnamectl set-hostname reproductor
//sudo systemctl restart avahi-daemon

//sudo apt install -y nginx
//sudo tee /etc/nginx/sites-available/reproductor > /dev/null << 'EOF'
//server {
//    listen 80 default_server;
//    server_name _;
//
//    location / {
//        proxy_pass http://127.0.0.1:5000;   # reenvía a Flask
//        proxy_set_header Host $host;
//    }
//}
//EOF
//sudo ln -sf /etc/nginx/sites-available/reproductor /etc/nginx/sites-enabled/reproductor
//sudo rm -f /etc/nginx/sites-enabled/default
//sudo nginx -t && sudo systemctl reload nginx

//Asi la direccion quedaria como: http://reproductor.local
