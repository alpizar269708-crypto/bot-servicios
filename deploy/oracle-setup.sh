#!/usr/bin/env bash
set -euo pipefail

REPO_URL="https://github.com/alpizar269708-crypto/bot-servicios.git"
APP_DIR="/opt/bot-servicios"
SERVICE_USER="botdeploy"
SERVICE_NAME="bot-servicios"
ENV_FILE="/etc/bot-servicios.env"

if [[ "${EUID}" -ne 0 ]]; then
  echo "Ejecuta como root: sudo DEPLOY_PUBLIC_KEY='ssh-ed25519 ...' bash oracle-setup.sh"
  exit 1
fi

DEPLOY_PUBLIC_KEY="${DEPLOY_PUBLIC_KEY:-}"
if [[ -z "$DEPLOY_PUBLIC_KEY" ]]; then
  read -r -p "Pega la clave PUBLICA SSH (ssh-ed25519 ...): " DEPLOY_PUBLIC_KEY
fi
if [[ "$DEPLOY_PUBLIC_KEY" != ssh-ed25519\ * && "$DEPLOY_PUBLIC_KEY" != ssh-rsa\ * && "$DEPLOY_PUBLIC_KEY" != ecdsa-sha2-*\ * ]]; then
  echo "La clave pública SSH no tiene un formato reconocido."
  exit 1
fi

# Detectar el gestor de paquetes: Oracle Linux/RHEL usa dnf o yum;
# Ubuntu/Debian usa apt-get.
if command -v dnf >/dev/null 2>&1; then
  PKG_MANAGER=dnf
elif command -v yum >/dev/null 2>&1; then
  PKG_MANAGER=yum
elif command -v apt-get >/dev/null 2>&1; then
  PKG_MANAGER=apt-get
else
  echo "No se encontró dnf, yum ni apt-get. Sistema no compatible."
  exit 1
fi

if [[ "$PKG_MANAGER" == "apt-get" ]]; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update
  apt-get install -y ca-certificates curl git openssh-server openssl
  if ! command -v node >/dev/null 2>&1 || [[ "$(node -p 'Number(process.versions.node.split(".")[0])')" -lt 20 ]]; then
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
    apt-get install -y nodejs
  fi
else
  "$PKG_MANAGER" install -y ca-certificates curl git openssh-server openssl
  if ! command -v node >/dev/null 2>&1 || [[ "$(node -p 'Number(process.versions.node.split(".")[0])')" -lt 20 ]]; then
    curl -fsSL https://rpm.nodesource.com/setup_20.x | bash -
    "$PKG_MANAGER" install -y nodejs
  fi
fi

if ! command -v systemctl >/dev/null 2>&1; then
  echo "Este sistema no tiene systemd; no se puede instalar el servicio."
  exit 1
fi

if ! id "$SERVICE_USER" >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash "$SERVICE_USER"
fi
install -d -o "$SERVICE_USER" -g "$SERVICE_USER" "$APP_DIR"
install -d -o "$SERVICE_USER" -g "$SERVICE_USER" "/home/$SERVICE_USER/.ssh"
touch "/home/$SERVICE_USER/.ssh/authorized_keys"
grep -qxF "$DEPLOY_PUBLIC_KEY" "/home/$SERVICE_USER/.ssh/authorized_keys" || echo "$DEPLOY_PUBLIC_KEY" >> "/home/$SERVICE_USER/.ssh/authorized_keys"
chown -R "$SERVICE_USER:$SERVICE_USER" "/home/$SERVICE_USER/.ssh"
chmod 700 "/home/$SERVICE_USER/.ssh"
chmod 600 "/home/$SERVICE_USER/.ssh/authorized_keys"

if [[ ! -d "$APP_DIR/.git" ]]; then
  runuser -u "$SERVICE_USER" -- git clone --branch main "$REPO_URL" "$APP_DIR"
fi

if [[ ! -f "$ENV_FILE" ]]; then
  PANEL_PASSWORD="$(openssl rand -hex 32)"
  printf 'PORT=3107\nPANEL_PASSWORD=%s\n' "$PANEL_PASSWORD" > "$ENV_FILE"
  chown root:"$SERVICE_USER" "$ENV_FILE"
  chmod 640 "$ENV_FILE"
else
  echo "El archivo $ENV_FILE ya existe; no se modificó."
fi

cat > /etc/systemd/system/bot-servicios.service <<'UNIT'
[Unit]
Description=Bot Servicios WhatsApp (Baileys)
Wants=network-online.target
After=network-online.target

[Service]
Type=simple
User=botdeploy
Group=botdeploy
WorkingDirectory=/opt/bot-servicios
EnvironmentFile=/etc/bot-servicios.env
Environment=NODE_ENV=production
ExecStart=/usr/bin/node /opt/bot-servicios/src/index.js
Restart=always
RestartSec=5
TimeoutStopSec=30
KillSignal=SIGINT
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT

cat > /usr/local/sbin/deploy-bot-servicios <<'DEPLOY'
#!/usr/bin/env bash
set -euo pipefail
APP_DIR="/opt/bot-servicios"
SERVICE_USER="botdeploy"
runuser -u "$SERVICE_USER" -- bash -lc "cd '$APP_DIR' && git fetch --prune origin main && git reset --hard origin/main && npm install --omit=dev"
systemctl restart bot-servicios
sleep 2
curl --fail --silent --show-error http://127.0.0.1:3107/health
echo
DEPLOY
chmod 750 /usr/local/sbin/deploy-bot-servicios
chown root:root /usr/local/sbin/deploy-bot-servicios

cat > /etc/sudoers.d/bot-servicios-deploy <<'SUDO'
botdeploy ALL=(root) NOPASSWD: /usr/local/sbin/deploy-bot-servicios
SUDO
chmod 440 /etc/sudoers.d/bot-servicios-deploy
visudo -cf /etc/sudoers.d/bot-servicios-deploy

runuser -u "$SERVICE_USER" -- bash -lc "cd '$APP_DIR' && npm install --omit=dev"
systemctl daemon-reload
systemctl enable bot-servicios

echo
echo "Instalación base lista. El servicio NO se ha iniciado todavía."
echo "Siguiente: copia tu archivo .env a $ENV_FILE y conserva PORT=3107 y PANEL_PASSWORD."
echo "Edita: sudo nano $ENV_FILE"
echo "Luego: sudo systemctl start bot-servicios"
echo "Panel: http://IP_PUBLICA_DE_ORACLE:3107 (protegido con usuario cualquiera y PANEL_PASSWORD)."
echo "Abre TCP 3107 en la regla de entrada de Oracle y en UFW si está activo."
if grep -q '^PANEL_PASSWORD=' "$ENV_FILE"; then
  echo "PANEL_PASSWORD generado (guárdalo ahora):"
  grep '^PANEL_PASSWORD=' "$ENV_FILE"
fi
echo "Instala la clave privada correspondiente como secreto ORACLE_SSH_KEY en GitHub."
