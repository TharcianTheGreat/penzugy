#!/usr/bin/env bash
# Feltöltés a tárhelyre FTP-vel (lftp).
#
#   ./deploy.sh            a public/ mappa változott fájljainak feltöltése, sw.js verzióemeléssel
#   ./deploy.sh --proba    csak kiírja, mit töltene fel; semmit nem módosít
#   ./deploy.sh --config   ezen felül feltölti az adat/config.szerver.php fájlt config.php néven,
#                          és létrehozza az adatmappa alkönyvtárait
#
# A hozzáférési adatok a deploy.env fájlban vannak (minta: deploy.env.minta).
set -euo pipefail
cd "$(dirname "$0")"

PROBA=0
CONFIG=0
for kapcsolo in "$@"; do
  case "$kapcsolo" in
    --proba) PROBA=1 ;;
    --config) CONFIG=1 ;;
    -h|--help) sed -n '2,9p' "$0"; exit 0 ;;
    *) echo "Ismeretlen kapcsoló: $kapcsolo" >&2; exit 1 ;;
  esac
done

if [[ ! -f deploy.env ]]; then
  echo "Hiányzik a deploy.env. Másold le a deploy.env.minta fájlt, és töltsd ki." >&2
  exit 1
fi
# shellcheck source=/dev/null
source deploy.env
: "${FTP_HOST:?FTP_HOST hiányzik a deploy.env-ből}"
: "${FTP_USER:?FTP_USER hiányzik a deploy.env-ből}"
: "${FTP_PASS:?FTP_PASS hiányzik a deploy.env-ből}"
: "${FTP_PUBLIC_DIR:?FTP_PUBLIC_DIR hiányzik a deploy.env-ből}"
: "${FTP_ADAT_DIR:?FTP_ADAT_DIR hiányzik a deploy.env-ből}"
FTP_SSL_KOTELEZO="${FTP_SSL_KOTELEZO:-yes}"

if ! command -v lftp >/dev/null; then
  echo "Az lftp nincs telepítve. Telepítés: brew install lftp" >&2
  exit 1
fi

if [[ $CONFIG == 1 && ! -f adat/config.szerver.php ]]; then
  echo "Hiányzik az adat/config.szerver.php (minta: adat/config.minta.php)." >&2
  exit 1
fi

# A service worker verziószámának emelése, hogy a tablet észrevegye az új verziót.
if [[ -f public/sw.js && $PROBA == 0 ]]; then
  perl -pi -e 's/const VERZIO = (\d+);/"const VERZIO = " . ($1 + 1) . ";"/e' public/sw.js
  echo "sw.js: $(grep -o 'const VERZIO = [0-9]*' public/sw.js)"
fi

PROBA_KAPCSOLO=""
[[ $PROBA == 1 ]] && PROBA_KAPCSOLO="--dry-run"

CONFIG_PARANCSOK=""
if [[ $CONFIG == 1 && $PROBA == 0 ]]; then
  CONFIG_PARANCSOK="mkdir -p -f \"$FTP_ADAT_DIR/csatolmanyok\"
mkdir -p -f \"$FTP_ADAT_DIR/mentesek\"
put adat/config.szerver.php -o \"$FTP_ADAT_DIR/config.php\"
put adat/.htaccess -o \"$FTP_ADAT_DIR/.htaccess\""
elif [[ $CONFIG == 1 ]]; then
  echo "(próba) feltöltené: adat/config.szerver.php -> $FTP_ADAT_DIR/config.php"
fi

# A parancsok a standard bemeneten mennek az lftp-nek, így a jelszó nem látszik a folyamatlistában.
lftp <<EOF
set cmd:fail-exit yes
set ftp:ssl-allow yes
set ftp:ssl-force $FTP_SSL_KOTELEZO
set ftp:ssl-protect-data $FTP_SSL_KOTELEZO
set ssl:verify-certificate yes
set net:max-retries 2
open --user "$FTP_USER" --password "$FTP_PASS" "$FTP_HOST"
mirror --reverse --only-newer --verbose $PROBA_KAPCSOLO \
  --exclude-glob .DS_Store \
  public/ "$FTP_PUBLIC_DIR"
$CONFIG_PARANCSOK
bye
EOF

echo "Kész."
