#!/usr/bin/env bash
# Feltöltés a tárhelyre FTP-vel (lftp).
#
#   ./deploy.sh               ellenőrzések, majd a public/ mappa feltöltése, sw.js verzióemeléssel
#   ./deploy.sh --proba       csak kiírja, mit töltene fel; semmit nem módosít
#   ./deploy.sh --config      ezen felül feltölti az adat/config.szerver.php fájlt config.php néven,
#                             és létrehozza az adatmappa alkönyvtárait
#   ./deploy.sh --teszt-nelkul   a helyi tesztek kihagyása (csak ha tudod, miért)
#   ./deploy.sh --github-nelkul  a GitHub-ellenőrzés kihagyása (csak ha tudod, miért)
#
# Feltöltés előtt két ellenőrzés fut:
#   1. GitHub: a public/ mappa egyezik az utolsó committal, és ennek a commitnak a tesztjei a GitHubon
#      zöldek (ott a tárhelyhez hasonló, régebbi PHP- és adatbázis-verziókon is futnak). Így csak
#      olyan változat kerül élesbe, ami fent van a GitHubon, és ott átment a teszteken.
#   2. Helyi tesztek: ./tesztek.sh.
#
# A hozzáférési adatok a deploy.env fájlban vannak (minta: deploy.env.minta).
# A mentések és blokkfotók letöltése a Macre: ./lehuzas.sh
#
# Sorrend: előbb minden más fájl, a végén az sw.js. A tablet csak az új sw.js-ből tudja meg, hogy
# frissítés van, és akkor már minden új fájl a helyén van. A fájlok ideiglenes néven mennek fel, és
# csak a teljes átvitel után kapják meg a végleges nevüket, így félbeszakadt feltöltés nem marad élesben.
set -Eeuo pipefail
cd "$(dirname "$0")"
# Ha egy parancs váratlanul hibázik, ne álljon meg szó nélkül a szkript.
trap 'echo "Váratlan hiba a deploy.sh $LINENO. sorában: a feltöltés megszakadt." >&2' ERR

PROBA=0
CONFIG=0
TESZT=1
GITHUB=1
for kapcsolo in "$@"; do
  case "$kapcsolo" in
    --proba) PROBA=1 ;;
    --config) CONFIG=1 ;;
    --teszt-nelkul) TESZT=0 ;;
    --github-nelkul) GITHUB=0 ;;
    -h|--help) sed -n '2,18p' "$0"; exit 0 ;;
    *) echo "Ismeretlen kapcsoló: $kapcsolo" >&2; exit 1 ;;
  esac
done

source bin/deploy-env.sh
: "${FTP_PUBLIC_DIR:?FTP_PUBLIC_DIR hiányzik a deploy.env-ből}"

if [[ $CONFIG == 1 && ! -f adat/config.szerver.php ]]; then
  echo "Hiányzik az adat/config.szerver.php (minta: adat/config.minta.php)." >&2
  exit 1
fi

# Egy ellenőrzés sikertelen: élesben itt megállunk, próbánál (--proba) csak kiírjuk.
leallas() {
  printf '%s\n' "$@" >&2
  if [[ $PROBA == 1 ]]; then
    echo "(próba: élesben itt megállna a feltöltés)" >&2
  else
    echo "Nem töltök fel. (Az ellenőrzés kihagyása, csak ha tudod, miért: ./deploy.sh --github-nelkul)" >&2
    exit 1
  fi
}

# 1. GitHub: csak a GitHubon tesztelt, változatlan public/ mappa mehet fel.
github_ellenorzes() {
  if ! git rev-parse --git-dir >/dev/null 2>&1; then
    leallas "A mappa nem git-tároló, így nem tudom ellenőrizni, mi van fent a GitHubon."
    return
  fi

  # A public/ mappában nincs el nem mentett (nem commitolt) változás. Kivétel az sw.js
  # verziószáma: azt ez a szkript emeli minden feltöltéskor.
  local elteres sw_elteres
  elteres="$(git status --porcelain --untracked-files=all -- public ':(exclude)public/sw.js')"
  sw_elteres="$(git diff -U0 HEAD -- public/sw.js | grep -E '^[-+]' | grep -vE '^(\+\+\+|---) ' \
    | grep -vE '^[-+]const VERZIO = [0-9]+;$' || true)"
  if [[ -n $sw_elteres ]]; then
    elteres+="${elteres:+$'\n'} M public/sw.js"
  fi
  if [[ -n $elteres ]]; then
    leallas "A public/ mappában van el nem mentett (nem commitolt) változás:" "$elteres" \
      "Előbb commitold és pushold (git add, git commit, git push), és várd meg a zöld pipát a GitHubon."
    return
  fi

  if ! command -v gh >/dev/null; then
    leallas "A GitHub-ellenőrzéshez a gh program kell: brew install gh, majd gh auth login"
    return
  fi
  local sha rovid adat allapot eredmeny cim gh_valasz gh_hiba hiba
  sha="$(git rev-parse HEAD)"
  rovid="$(git rev-parse --short HEAD)"
  # A gh válasza és figyelmeztetései (pl. új verzió érhető el) külön fájlba mennek, hogy ne keveredjenek.
  gh_valasz="$(mktemp "${TMPDIR:-/tmp}/penzugy-deploy.XXXXXX")"
  gh_hiba="$(mktemp "${TMPDIR:-/tmp}/penzugy-deploy.XXXXXX")"
  if ! gh run list --commit "$sha" --workflow tesztek.yml --limit 1 \
      --json status,conclusion,url --jq '.[] | "\(.status)|\(.conclusion)|\(.url)"' \
      >"$gh_valasz" 2>"$gh_hiba"; then
    hiba="$(head -5 "$gh_hiba")"
    rm -f "$gh_valasz" "$gh_hiba"
    leallas "Nem érem el a GitHubot:" "$hiba" \
      "(Van internet? Be vagy jelentkezve? Ellenőrzés: gh auth status)"
    return
  fi
  adat="$(head -1 "$gh_valasz")"
  rm -f "$gh_valasz" "$gh_hiba"
  if [[ -z $adat ]]; then
    leallas "A mostani változat ($rovid) tesztjeit nem találom a GitHubon." \
      "Ha még nem pusholtad: git push. Ha most pusholtad, várj egy percet, és próbáld újra."
    return
  fi
  IFS='|' read -r allapot eredmeny cim <<<"$adat"
  if [[ $allapot != completed ]]; then
    leallas "A GitHubon még futnak a mostani változat ($rovid) tesztjei. Megvárás: gh run watch" "$cim"
    return
  fi
  if [[ $eredmeny != success ]]; then
    leallas "A GitHubon a mostani változat ($rovid) tesztjei nem mentek át ($eredmeny):" "$cim"
    return
  fi
  echo "GitHub: a mostani változat ($rovid) tesztjei zöldek."
}
if [[ $GITHUB == 1 ]]; then
  github_ellenorzes
fi

# 2. Helyi tesztek feltöltés előtt: hibás változat ne kerüljön élesbe. Ugyanaz a szkript fut, mint a GitHubon
# (PHP-szintaxis, minden teszt, és hiba, ha egy tesztcsoport kimaradna).
if [[ $TESZT == 1 && $PROBA == 0 ]]; then
  echo "Tesztek futnak…"
  if ! ./tesztek.sh --rovid; then
    echo "Nem töltök fel. Részletek: ./tesztek.sh" >&2
    echo "(Ha a szerveroldali tesztek azért buknak, mert nem fut a helyi adatbázis: brew services start mariadb)" >&2
    echo "(A tesztek kihagyása, csak ha tudod, miért: ./deploy.sh --teszt-nelkul)" >&2
    exit 1
  fi
fi

# A service worker verziószámának emelése, hogy a tablet észrevegye az új verziót.
UJ_VERZIO=""
if [[ -f public/sw.js && $PROBA == 0 ]]; then
  perl -pi -e 's/const VERZIO = (\d+);/"const VERZIO = " . ($1 + 1) . ";"/e' public/sw.js
  UJ_VERZIO="$(sed -n 's/.*const VERZIO = \([0-9]*\);.*/\1/p' public/sw.js | head -1)"
  echo "sw.js: VERZIO = $UJ_VERZIO"
fi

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
$(lftp_eleje)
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
  # Az app saját fejlécével: anélkül az API szándékosan 403-at ad (D2).
  kod="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 20 -H 'X-Requested-With: penzugy' "$APP_URL/api/en.php" 2>/dev/null || true)"
  case "$kod" in
    200|401) echo "  API: válaszol ($kod)" ;;
    *) echo "  FIGYELEM: az API nem a várt módon válaszol ($kod). Nézd meg a tárhely hibanaplóját." >&2 ;;
  esac
fi

echo "Kész."
