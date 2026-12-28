#!/usr/bin/env bash
# Az összes teszt futtatása. A Macen, a deploy.sh-ban és a GitHubon is ez fut, így mindenhol
# ugyanazt jelenti, hogy „a tesztek rendben vannak”.
#
#   ./tesztek.sh            minden teszt, részletes kimenettel
#   ./tesztek.sh --rovid    csak az eredmény; hibánál a hibás tesztek (a deploy.sh ezt használja)
#
# Mit ellenőriz:
#   1. a PHP-fájlok szintaxisát (public/, bin/, tests/);
#   2. az összes tesztet (a tests/ mappa *.test.mjs fájljai);
#   3. hogy egyetlen tesztcsoport sem maradt ki (pl. a szerveroldali tesztek, ha nincs
#      adat-teszt/config.php – beállítás: FEJLESZTES.md, „Szerveroldali tesztek”).
#
# A teszteket kifejezett fájllistával és rögzített kimeneti formátummal indítja, ezért a Node 20-as,
# 24-es és 26-os verziójával is ugyanúgy működik. (A `node --test tests/` mappanévvel nem minden
# Node-verzión megy, és az összesítő formátuma is verziófüggő.)
set -Eeuo pipefail
cd "$(dirname "$0")"
# Ha egy parancs váratlanul hibázik, ne álljon meg szó nélkül a szkript.
trap 'echo "Váratlan hiba a tesztek.sh $LINENO. sorában." >&2' ERR

ROVID=0
# A PGlite rögzített verziója (a GitHubon is ezt telepíti a tesztek.yml).
PGLITE_VERZIO=0.3.15
for kapcsolo in "$@"; do
  case "$kapcsolo" in
    --rovid) ROVID=1 ;;
    -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
    *) echo "Ismeretlen kapcsoló: $kapcsolo" >&2; exit 1 ;;
  esac
done

# A saját Terminálban az nvm-mel telepített Node nincs mindig az útvonalon (PATH): ilyenkor
# megkeressük a telepített verziók közül a legújabbat.
if ! command -v node >/dev/null; then
  nvm_node=""
  legjobb=""
  for jelolt in "$HOME"/.nvm/versions/node/v*/bin/node; do
    [[ -x "$jelolt" ]] || continue
    # A verziószámot számként hasonlítjuk össze (betűrendben a v9 a v24 után jönne).
    verzio="${jelolt#"$HOME"/.nvm/versions/node/v}"
    verzio="${verzio%%/*}"
    IFS=. read -r fo al jav <<<"$verzio"
    [[ "$fo$al$jav" =~ ^[0-9]+$ ]] || continue
    kulcs="$(printf '%05d%05d%05d' "$((10#$fo))" "$((10#$al))" "$((10#$jav))")"
    if [[ -z "$legjobb" || "$kulcs" > "$legjobb" ]]; then
      legjobb="$kulcs"
      nvm_node="$jelolt"
    fi
  done
  if [[ -n "$nvm_node" ]]; then
    PATH="$(dirname "$nvm_node"):$PATH"
  fi
fi
if ! command -v node >/dev/null; then
  echo "A tesztekhez Node.js kell (telepítés: brew install node)." >&2
  exit 1
fi
if ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)'; then
  echo "A tesztekhez legalább 20-as Node.js kell (most: $(node -v))." >&2
  exit 1
fi
if ! command -v php >/dev/null; then
  echo "A tesztekhez PHP kell (telepítés: brew install php)." >&2
  exit 1
fi

# A Supabase-adatbázis tesztjei a PGlite-ot (memóriában futó Postgres) használják.
if [[ ! -f node_modules/@electric-sql/pglite/package.json ]]; then
  echo "A Supabase-tesztekhez kell a PGlite. Telepítés: npm install --no-save @electric-sql/pglite@$PGLITE_VERZIO" >&2
  exit 1
fi

# 1. PHP-szintaxis
hibas=0
while IFS= read -r -d '' fajl; do
  if ! php -l "$fajl" >/dev/null 2>&1; then
    php -l "$fajl" >&2 || true
    hibas=1
  fi
done < <(find public bin tests -name '*.php' -print0)
if [[ $hibas == 1 ]]; then
  echo "PHP-szintaxishiba." >&2
  exit 1
fi

# 2. A tesztek
fajlok=()
while IFS= read -r -d '' fajl; do
  fajlok+=("$fajl")
done < <(find tests -name '*.test.mjs' -print0)
if [[ ${#fajlok[@]} -eq 0 ]]; then
  echo "Nem találok tesztfájlt a tests/ mappában." >&2
  exit 1
fi

# Az eredmény gépi (TAP) formában egy ideiglenes fájlba is bekerül: ebből olvasható ki megbízhatóan,
# hogy mi futott le. (A képernyőre szánt formátum Node-verziónként más.)
TAP="$(mktemp "${TMPDIR:-/tmp}/penzugy-tesztek.XXXXXX")"
NAPLO="$(mktemp "${TMPDIR:-/tmp}/penzugy-tesztek.XXXXXX")"
trap 'rm -f "$TAP" "$NAPLO"' EXIT

allapot=0
if [[ $ROVID == 1 ]]; then
  node --test --test-reporter=tap --test-reporter-destination="$TAP" "${fajlok[@]}" >"$NAPLO" 2>&1 || allapot=$?
else
  node --test --test-reporter=spec --test-reporter-destination=stdout \
    --test-reporter=tap --test-reporter-destination="$TAP" "${fajlok[@]}" || allapot=$?
fi

if [[ $allapot != 0 ]]; then
  if [[ $ROVID == 1 ]]; then
    grep -E 'not ok|Error|expected|actual' "$TAP" | head -30 >&2 || true
    # Ha a tesztek el sem indultak, a hiba oka itt van.
    if [[ -s "$NAPLO" ]]; then
      tail -20 "$NAPLO" >&2
    fi
  fi
  echo "A tesztek nem futottak le hibátlanul." >&2
  exit 1
fi

# 3. Semmi nem maradt ki. A kihagyott tesztcsoportot az összesítő nem számolja a „skipped” közé,
# a TAP-ban viszont ott a # SKIP jelzés.
if grep -q '# SKIP' "$TAP"; then
  echo "Egyes tesztek kimaradtak, ezért az eredmény nem teljes:" >&2
  grep '# SKIP' "$TAP" | sed 's/^ *//' >&2
  echo "(A szerveroldali tesztekhez kell az adat-teszt/config.php – beállítás: FEJLESZTES.md, „Szerveroldali tesztek”.)" >&2
  exit 1
fi
if ! grep -qE '^ok [0-9]+ - API( |$)' "$TAP"; then
  echo "A szerveroldali tesztek (az „API” csoport) nem futottak le." >&2
  exit 1
fi

if ! grep -qE '^ok [0-9]+ - Supabase: ' "$TAP"; then
  echo "A Supabase-adatbázis tesztjei nem futottak le." >&2
  exit 1
fi

osszes="$(sed -n 's/^# tests //p' "$TAP" | head -1)"
echo "Minden teszt rendben ($osszes teszt; Node $(node -v), PHP $(php -r 'echo PHP_VERSION;'))."
