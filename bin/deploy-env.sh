# A deploy.env beolvasása (a deploy.sh és a lehuzas.sh közös része; nem önálló szkript).
#
# KULCS=érték soronként. Nem shell-szkriptként futtatjuk: így a jelszóban lévő $, ", ` vagy \ jel
# nem okoz gondot. Az érték körüli idézőjeleket elhagyjuk. Más fájlt a DEPLOY_ENV változóval
# lehet megadni (a tesztek használják).
DEPLOY_ENV="${DEPLOY_ENV:-deploy.env}"
if [[ ! -f $DEPLOY_ENV ]]; then
  echo "Hiányzik a deploy.env. Másold le a deploy.env.minta fájlt, és töltsd ki." >&2
  exit 1
fi

FTP_HOST="" FTP_USER="" FTP_PASS="" FTP_PUBLIC_DIR="" FTP_ADAT_DIR="" FTP_SSL_KOTELEZO="" APP_URL=""
MAC_MENTES_DIR=""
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
    FTP_HOST|FTP_USER|FTP_PASS|FTP_PUBLIC_DIR|FTP_ADAT_DIR|FTP_SSL_KOTELEZO|APP_URL|MAC_MENTES_DIR)
      printf -v "$kulcs" '%s' "$ertek" ;;
    *) echo "Ismeretlen beállítás a deploy.env-ben: $kulcs" >&2; exit 1 ;;
  esac
done < "$DEPLOY_ENV"

: "${FTP_HOST:?FTP_HOST hiányzik a deploy.env-ből}"
: "${FTP_USER:?FTP_USER hiányzik a deploy.env-ből}"
: "${FTP_PASS:?FTP_PASS hiányzik a deploy.env-ből}"
: "${FTP_ADAT_DIR:?FTP_ADAT_DIR hiányzik a deploy.env-ből}"
FTP_SSL_KOTELEZO="${FTP_SSL_KOTELEZO:-yes}"
APP_URL="${APP_URL%/}"

if ! command -v lftp >/dev/null; then
  echo "Az lftp nincs telepítve. Telepítés: brew install lftp" >&2
  exit 1
fi

# Idézés az lftp parancssorához (a " és a \ jel elé \ kell).
lftp_szoveg() {
  local s="${1//\\/\\\\}"
  s="${s//\"/\\\"}"
  printf '"%s"' "$s"
}

# A közös lftp-beállítások és a kapcsolódás (a jelszó az LFTP_PASSWORD környezeti változóban megy,
# nem kerül a parancsok közé).
lftp_eleje() {
  cat <<EOT
set cmd:fail-exit yes
set ftp:ssl-allow yes
set ftp:ssl-force $FTP_SSL_KOTELEZO
set ftp:ssl-protect-data $FTP_SSL_KOTELEZO
set ssl:verify-certificate yes
set net:max-retries 2
set net:reconnect-interval-base 5
set xfer:use-temp-file yes
open --user $(lftp_szoveg "$FTP_USER") --env-password $(lftp_szoveg "$FTP_HOST")
EOT
}
