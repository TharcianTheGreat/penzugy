#!/usr/bin/env bash
# Feltöltés a tárhelyre FTP-vel (lftp).
#
#   ./deploy.sh               tesztek, majd a public/ mappa feltöltése, sw.js verzióemeléssel
#   ./deploy.sh --proba       csak kiírja, mit töltene fel; semmit nem módosít
#   ./deploy.sh --config      ezen felül feltölti az adat/config.szerver.php fájlt config.php néven,
#                             és létrehozza az adatmappa alkönyvtárait
#   ./deploy.sh --teszt-nelkul  a tesztek kihagyása (csak ha tudod, miért)
#
# A hozzáférési adatok a deploy.env fájlban vannak (minta: deploy.env.minta).
#
# Sorrend: előbb minden más fájl, a végén az sw.js. A tablet csak az új sw.js-ből tudja meg, hogy
# frissítés van, és akkor már minden új fájl a helyén van. A fájlok ideiglenes néven mennek fel, és
# csak a teljes átvitel után kapják meg a végleges nevüket, így félbeszakadt feltöltés nem marad élesben.
set -euo pipefail
cd "$(dirname "$0")"

PROBA=0
CONFIG=0
TESZT=1
for kapcsolo in "$@"; do
  case "$kapcsolo" in
    --proba) PROBA=1 ;;
    --config) CONFIG=1 ;;
    --teszt-nelkul) TESZT=0 ;;
    -h|--help) sed -n '2,10p' "$0"; exit 0 ;;
    *) echo "Ismeretlen kapcsoló: $kapcsolo" >&2; exit 1 ;;
  esac
done

if [[ ! -f deploy.env ]]; then
  echo "Hiányzik a deploy.env. Másold le a deploy.env.minta fájlt, és töltsd ki." >&2
  exit 1
fi

# A deploy.env beolvasása KULCS=érték soronként. Nem shell-szkriptként futtatjuk: így a jelszóban
# lévő $, ", ` vagy \ jel nem okoz gondot. Az érték körüli idézőjeleket elhagyjuk.
FTP_HOST="" FTP_USER="" FTP_PASS="" FTP_PUBLIC_DIR="" FTP_ADAT_DIR="" FTP_SSL_KOTELEZO="" APP_URL=""
RE_SOR='^[[:space:]]*(export[[:space:]]+)?([A-Z_][A-Z0-9_]*)=(.*)$'
RE_URES='^[[:space:]]*(#.*)?$'
RE_KETTOS='^"(.*)"[[:space:]]*$'
RE_EGYES="^'(.*)'[[:space:]]*\$"
while IFS= read -r sor || [[ -n $sor ]]; do
  sor="${sor%$'\r'}"
  [[ $sor =~ $RE_URES ]] && continue
  if ! [[ $sor =~ $RE_SOR ]]; then
    echo "Érthetetlen sor a deploy.env-ben: ${sor%%=*}=…" >&2
    exit 1
  fi
  kulcs="${BASH_REMATCH[2]}"
  ertek="${BASH_REMATCH[3]}"
  if [[ $ertek =~ $RE_KETTOS || $ertek =~ $RE_EGYES ]]; then
    ertek="${BASH_REMATCH[1]}"
  fi
  case "$kulcs" in
    FTP_HOST|FTP_USER|FTP_PASS|FTP_PUBLIC_DIR|FTP_ADAT_DIR|FTP_SSL_KOTELEZO|APP_URL) printf -v "$kulcs" '%s' "$ertek" ;;
    *) echo "Ismeretlen beállítás a deploy.env-ben: $kulcs" >&2; exit 1 ;;
  esac
done < deploy.env

: "${FTP_HOST:?FTP_HOST hiányzik a deploy.env-ből}"
: "${FTP_USER:?FTP_USER hiányzik a deploy.env-ből}"
: "${FTP_PASS:?FTP_PASS hiányzik a deploy.env-ből}"
: "${FTP_PUBLIC_DIR:?FTP_PUBLIC_DIR hiányzik a deploy.env-ből}"
: "${FTP_ADAT_DIR:?FTP_ADAT_DIR hiányzik a deploy.env-ből}"
FTP_SSL_KOTELEZO="${FTP_SSL_KOTELEZO:-yes}"
APP_URL="${APP_URL%/}"

if ! command -v lftp >/dev/null; then
  echo "Az lftp nincs telepítve. Telepítés: brew install lftp" >&2
  exit 1
fi

if [[ $CONFIG == 1 && ! -f adat/config.szerver.php ]]; then
  echo "Hiányzik az adat/config.szerver.php (minta: adat/config.minta.php)." >&2
  exit 1
fi

# Tesztek feltöltés előtt: hibás változat ne kerüljön élesbe.
if [[ $TESZT == 1 && $PROBA == 0 ]]; then
  if ! command -v node >/dev/null; then
    echo "A tesztekhez Node.js kell (brew install node). Kihagyás: ./deploy.sh --teszt-nelkul" >&2
    exit 1
  fi
  if command -v php >/dev/null; then
    while IFS= read -r -d '' fajl; do
      if ! php -l "$fajl" >/dev/null 2>&1; then
        php -l "$fajl" >&2 || true
        echo "PHP-szintaxishiba: nem töltök fel." >&2
        exit 1
      fi
    done < <(find public -name '*.php' -print0)
  fi
  echo "Tesztek futnak…"
  if ! kimenet="$(node --test tests/ 2>&1)"; then
    printf '%s\n' "$kimenet" | grep -E 'not ok|Error|expected|actual' | head -30 >&2 || true
    echo "A tesztek nem futottak le hibátlanul: nem töltök fel. Részletek: node --test tests/" >&2
    echo "(Ha a szerveroldali tesztek azért buknak, mert nem fut a helyi adatbázis: brew services start mariadb)" >&2
    exit 1
  fi
  printf '%s\n' "$kimenet" | grep -E '^# (pass|fail|skipped)' | tr '\n' ' '
  echo
fi

# A service worker verziószámának emelése, hogy a tablet észrevegye az új verziót.
UJ_VERZIO=""
if [[ -f public/sw.js && $PROBA == 0 ]]; then
  perl -pi -e 's/const VERZIO = (\d+);/"const VERZIO = " . ($1 + 1) . ";"/e' public/sw.js
  UJ_VERZIO="$(sed -n 's/.*const VERZIO = \([0-9]*\);.*/\1/p' public/sw.js | head -1)"
  echo "sw.js: VERZIO = $UJ_VERZIO"
fi

# Idézés az lftp parancssorához (a " és a \ jel elé \ kell).
lftp_szoveg() {
  local s="${1//\\/\\\\}"
  s="${s//\"/\\\"}"
  printf '"%s"' "$s"
}

PROBA_KAPCSOLO=""
[[ $PROBA == 1 ]] && PROBA_KAPCSOLO="--dry-run"

CONFIG_PARANCSOK=""
if [[ $CONFIG == 1 && $PROBA == 0 ]]; then
  CONFIG_PARANCSOK="mkdir -p -f $(lftp_szoveg "$FTP_ADAT_DIR/csatolmanyok")
mkdir -p -f $(lftp_szoveg "$FTP_ADAT_DIR/mentesek")
put adat/config.szerver.php -o $(lftp_szoveg "$FTP_ADAT_DIR/config.php")
put adat/.htaccess -o $(lftp_szoveg "$FTP_ADAT_DIR/.htaccess")"
elif [[ $CONFIG == 1 ]]; then
  echo "(próba) feltöltené: adat/config.szerver.php -> $FTP_ADAT_DIR/config.php"
fi

SW_PARANCS="put public/sw.js -o $(lftp_szoveg "$FTP_PUBLIC_DIR/sw.js")"
[[ $PROBA == 1 ]] && SW_PARANCS='echo "próba: a végén feltöltené: public/sw.js"'

# A jelszó környezeti változóban megy az lftp-nek (--env-password): nem kerül a parancsok közé.
# A mirror nem csak az újabb fájlokat nézi, hanem a méretet is (--upload-older: a szerveren lévő,
# újabb dátumú, de eltérő fájlt is lecseréli), így egy korábbi félbeszakadt feltöltés is kijavul.
LFTP_PASSWORD="$FTP_PASS" lftp <<EOF
set cmd:fail-exit yes
set ftp:ssl-allow yes
set ftp:ssl-force $FTP_SSL_KOTELEZO
set ftp:ssl-protect-data $FTP_SSL_KOTELEZO
set ssl:verify-certificate yes
set net:max-retries 2
set xfer:use-temp-file yes
open --user $(lftp_szoveg "$FTP_USER") --env-password $(lftp_szoveg "$FTP_HOST")
mirror --reverse --upload-older --verbose $PROBA_KAPCSOLO \
  --exclude-glob .DS_Store --exclude-glob sw.js \
  public/ $(lftp_szoveg "$FTP_PUBLIC_DIR")
$CONFIG_PARANCSOK
$SW_PARANCS
bye
EOF

# Ellenőrzés a böngésző szemszögéből (ha a deploy.env-ben meg van adva az APP_URL).
if [[ $PROBA == 0 && -n $APP_URL ]]; then
  echo "Ellenőrzés: $APP_URL"
  if curl -fsS --max-time 20 "$APP_URL/sw.js" 2>/dev/null | grep -q "const VERZIO = $UJ_VERZIO;"; then
    echo "  sw.js: az új verzió ($UJ_VERZIO) elérhető"
  else
    echo "  FIGYELEM: a szerveren nem az új sw.js látszik (gyorsítótár vagy rossz FTP_PUBLIC_DIR?)" >&2
  fi
  kod="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 20 "$APP_URL/api/en.php" 2>/dev/null || true)"
  case "$kod" in
    200|401) echo "  API: válaszol ($kod)" ;;
    *) echo "  FIGYELEM: az API nem a várt módon válaszol ($kod). Nézd meg a tárhely hibanaplóját." >&2 ;;
  esac
fi

echo "Kész."
