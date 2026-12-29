# Fejlesztés és üzemeltetés

A program egy telepíthető webapp (PWA). Két részből áll:

- **a felület** (`public/` mappa): sima HTML és JavaScript, fordítás (build) nélkül. A GitHub Pages
  szolgálja ki, és a böngésző a telefonon vagy tableten offline is futtatja (service worker + IndexedDB);
- **az adatbázis**: egy ingyenes **Supabase**-projekt (Postgres + belépés + fájltár a blokkfotóknak).

A régi, PHP + MySQL alapú változat a git-előzményekben van, a `php-valtozat` címkénél
(`git checkout php-valtozat`). Az átállás terve és indoklása: [SUPABASE_TERV.md](SUPABASE_TERV.md).

## Mappák

| Mappa / fájl | Mi van benne |
| --- | --- |
| `public/` | a teljes app, ez kerül ki a webre |
| `public/assets/js/supabase.js` | a Supabase-kapcsolat: belépés, `rpc()` hívások, offline felismerés |
| `public/assets/js/supabase-beallitas.js` | a projekt címe és nyilvános kulcsa. **Nincs a gitben**: helyben kézzel készül (minta: `supabase/beallitas.minta.js`), közzétételkor a GitHub titkaiból |
| `supabase/*.sql` | az adatbázis: táblák, szabályok és a függvények, amiken át az app az adatokat éri el |
| `tests/` | automatikus tesztek; a `tests/supabase/` a Supabase utánzata a PGlite-hoz |
| `scripts/beallitas-generalas.mjs` | közzétételkor elkészíti a beállításfájlt, és visszautasítja a titkos kulcsot |
| `.github/workflows/` | tesztek, közzététel, napi ébresztés |

## Biztonság röviden

- A táblák a `penzugy` sémában vannak, amit a Supabase nem tesz ki a webre. Az app csak a `public` séma
  függvényeit hívhatja, és mindegyik első lépése a `penzugy.jogosult()` ellenőrzés:
  - be kell lépni, és a felhasználónak szerepelnie kell a `penzugy.jogosult_felhasznalo` táblában;
  - ha van regisztrált hitelesítő app, csak kóddal történt belépés (`aal2`) fogadható el;
  - a kiléptetett eszköz (törölt munkamenet) azonnal ki van zárva.
- Új felhasználó nem regisztrálhat (a Supabase-ben a regisztráció ki van kapcsolva).
- A webes kódban csak a **nyilvános** (publishable) kulcs van. A titkos (secret) kulcs sehova nem kerül.

## Helyi futtatás

1. Készítsd el a beállításfájlt: másold a `supabase/beallitas.minta.js` fájlt
   `public/assets/js/supabase-beallitas.js` néven, és írd bele a projekt címét és a nyilvános kulcsot
   (Supabase: Project Settings → API Keys).
2. Indíts egy egyszerű webszervert a `public/` mappára:

   ```bash
   python3 -m http.server 8003 --bind 127.0.0.1 --directory public
   ```

3. Nyisd meg: http://127.0.0.1:8003

Kódváltozás után a service worker a régi fájlokat adhatja. Ilyenkor a böngésző fejlesztői eszközeiben
(Application → Service workers) töröld a regisztrációt és a gyorsítótárat, majd töltsd újra az oldalt.

**Vigyázz:** a helyi app is az éles Supabase-projekthez kapcsolódik, tehát valódi adatokkal dolgozik.

## Tesztek

```bash
./tesztek.sh
```

Egyszer kell hozzá a PGlite (memóriában futó Postgres a Supabase-adatbázis tesztjeihez):

```bash
npm install --no-save --no-package-lock @electric-sql/pglite@0.3.15
```

A tesztek a GitHubon minden feltöltéskor lefutnak (`tesztek.yml`), és közzététel előtt is.

## Az adatbázis

### Új projekt

A Supabase SQL-szerkesztőjében (SQL Editor → New query) sorban futtasd le a `supabase/` mappa fájljait:
`001` → `010` → `020` → `030` → `040` → `050`. Ha rákérdez az RLS-re: **Run and enable RLS**.

Utána engedélyezd a felhasználót. Az azonosítója az Authentication → Users listában van:

```sql
insert into penzugy.jogosult_felhasznalo (user_id, megjegyzes)
values ('<a felhasználó azonosítója>', 'saját fiók');
```

### Frissítés

Az `010`–`050` fájlok újra lefuttathatók (`create or replace`). A `001` nem, mert táblákat hoz létre:
ha abban változik egy függvény, csak azt az egy függvényt kell lefuttatni.

## Közzététel (GitHub Pages)

Minden feltöltés a `main` ágra elindítja a `kozzetetel.yml` munkafolyamatot:

1. lefutnak a tesztek;
2. a `SUPABASE_URL` és a `SUPABASE_KULCS` titokból elkészül a beállításfájl;
3. a service worker új verziószámot kap (ebből tudja meg a telepített app, hogy frissítés van);
4. a `public/` mappa kikerül a webre.

A titkok helye: GitHub → a tároló **Settings → Secrets and variables → Actions**.
A Pages beállítása: **Settings → Pages → Source: GitHub Actions**.

Ingyenes GitHub-fiókkal a Pages csak **nyilvános** tárolóval működik. Ez rendben van: a kódban nincs
titok, az adatokat a belépés és az adatbázis szabályai védik.

## Napi ébresztés

Az ingyenes Supabase-projekt egy hét tétlenség után elalszik. Az `ebresztes.yml` naponta egyszer
megszólítja; ha a projekt nem válaszol rendesen, a futás piros lesz, és a GitHub e-mailt küld.

- Elaludt projekt felébresztése: Supabase → a projekt → **Restore project**.
- A GitHub 60 nap tétlenség után kikapcsolja az időzített futásokat egy nyilvános tárolóban. Előtte
  e-mailben szól; újra bekapcsolás: **Actions → Ébresztés (Supabase) → Enable workflow**.

## Mentés

- **Automatikus:** a szerver naponta pillanatképet készít a `penzugy.mentes` táblába (30 napig őrzi),
  és minden visszatöltés előtt is elmenti az addigi állapotot.
- **Kézi:** az appban Beállítások → Mentés és export → **Teljes mentés letöltése**. Hetente érdemes,
  és máshová is eltenni (pl. Google Drive), mert ha a Supabase-fiókkal baj történik, ebből minden
  visszaállítható. A régi, PHP-s változat mentései is visszatölthetők.
- A blokkfotók nincsenek a mentésben: a Supabase fájltárában (`csatolmanyok`) maradnak.

## Kétlépcsős belépés

Beállítások → Kétlépcsős belépés. A kódot egy hitelesítő app adja (Google vagy Microsoft
Authenticator). Tartalékkód nincs: helyette érdemes **egy második telefont** is hozzáadni.

**Ha minden telefon elveszett:** Supabase → Authentication → Users → a felhasználó → a hitelesítő
appok (MFA factors) törlése. Utána jelszóval be lehet lépni, és újra beállítható a kétlépcsős belépés.
