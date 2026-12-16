#!/usr/bin/env bash
# A tárhelyen lévő mentések és blokkfotók letöltése a Macre FTP-vel (lftp).
#
#   ./lehuzas.sh            letölti az új és megváltozott fájlokat
#   ./lehuzas.sh --proba    csak kiírja, mit töltene le; semmit nem módosít
#
# Hova: a deploy.env MAC_MENTES_DIR beállítása, ha nincs megadva: ~/Documents/Penzugy-mentesek.
# A Macen semmi nem törlődik: a tárhely csak az utolsó 30 napi mentést tartja meg, itt viszont
# mind megmarad. A Time Machine ezt a mappát is menti.
#
# A blokkfotók nincsenek benne a JSON-mentésben, ezért fontos őket is lehúzni. Hetente egyszer elég.
set -euo pipefail
cd "$(dirname "$0")"

PROBA=0
for kapcsolo in "$@"; do
  case "$kapcsolo" in
    --proba) PROBA=1 ;;
    -h|--help) sed -n '2,11p' "$0"; exit 0 ;;
    *) echo "Ismeretlen kapcsoló: $kapcsolo" >&2; exit 1 ;;
  esac
done

source bin/deploy-env.sh

CEL="${MAC_MENTES_DIR:-$HOME/Documents/Penzugy-mentesek}"
CEL="${CEL/#\~/$HOME}"
if [[ $PROBA == 0 ]]; then
  mkdir -p "$CEL/mentesek" "$CEL/csatolmanyok"
  chmod 700 "$CEL" # pénzügyi adat: csak te olvashatod
fi
echo "Letöltés ide: $CEL"

PROBA_KAPCSOLO=""
[[ $PROBA == 1 ]] && PROBA_KAPCSOLO="--dry-run"

# --only-newer: csak az új vagy a tárhelyen újabb fájl jön le (a mai napi mentés napközben frissül).
# Törlés nincs (nincs --delete). A félkész (.tmp) fájlokat és a belső jelzőfájlokat kihagyjuk.
NAPLO="$(mktemp)"
trap 'rm -f "$NAPLO"' EXIT
LFTP_PASSWORD="$FTP_PASS" lftp <<EOF 2>&1 | tee "$NAPLO"
$(lftp_eleje)
mirror --only-newer --no-perms --verbose $PROBA_KAPCSOLO \
  --exclude-glob '*.tmp' --exclude-glob .zar --exclude-glob utolso.json \
  --exclude-glob .htaccess --exclude-glob index.html \
  $(lftp_szoveg "$FTP_ADAT_DIR/mentesek") $(lftp_szoveg "$CEL/mentesek")
mirror --only-newer --no-perms --verbose $PROBA_KAPCSOLO \
  --exclude-glob '*.tmp' --exclude-glob .htaccess --exclude-glob index.html \
  $(lftp_szoveg "$FTP_ADAT_DIR/csatolmanyok") $(lftp_szoveg "$CEL/csatolmanyok")
bye
EOF

if [[ $PROBA == 1 ]]; then
  echo "Próba volt, semmi nem töltődött le."
  exit 0
fi

# Ellenőrzés: minden letöltött tömörített mentés ép-e.
hibas=0
while IFS= read -r -d '' fajl; do
  if ! gzip -t "$fajl" 2>/dev/null; then
    echo "FIGYELEM: sérült mentésfájl: $fajl" >&2
    hibas=$((hibas + 1))
  fi
done < <(find "$CEL/mentesek" -name '*.json.gz' -print0)

mentesek="$(find "$CEL/mentesek" -type f -name 'penzugy-*.json*' | wc -l | tr -d ' ')"
fotok="$(find "$CEL/csatolmanyok" -type f | wc -l | tr -d ' ')"
legutobbi="$(find "$CEL/mentesek" -type f -name 'penzugy-[0-9]*.json*' -exec basename {} \; | sort | tail -1)"
uj="$(grep -c '^Transferring file' "$NAPLO" || true)"

echo
echo "Most letöltve: $uj fájl."
echo "A Macen összesen: $mentesek mentés, $fotok blokkfotó."
if [[ -n $legutobbi ]]; then
  echo "Legutóbbi napi mentés: $legutobbi"
else
  echo "FIGYELEM: még nincs napi mentés. Ez akkor készül, amikor a tablet szinkronizál." >&2
fi
if [[ $hibas -gt 0 ]]; then
  echo "FIGYELEM: $hibas sérült mentésfájl. Futtasd újra a letöltést; ha megmarad, a tárhelyen is sérült." >&2
  exit 1
fi
echo "Kész."
