# Átállás GitHub Pages + Supabase alapra

Döntés: 2026-12-28. A program a fizetős PHP-tárhely helyett ingyenes szolgáltatásokon fut:
a felület a GitHub Pages-ről töltődik be, az adatbázis, a belépés és a fájlok a Supabase-ben vannak.
A munka a `supabase` ágon folyik; a `main` ág a mostani, működő PHP-s változat marad, amíg az új el nem készül.

## Mi hova kerül

| Most (PHP + MySQL) | Supabase-en |
| --- | --- |
| `public/` statikus fájlok FTP-n | ugyanezek a GitHub Pages-en (GitHub Actions tölti fel) |
| MySQL-adatbázis | Supabase Postgres (frankfurti régió) |
| `belepes.php`, `kilepes.php`, `en.php`, eszköztoken | Supabase Auth (e-mail + jelszó), a munkamenetet a `supabase-js` kezeli |
| saját kétlépcsős belépés (`ketlepcsos.php`) | Supabase Auth TOTP (hitelesítő app); tartalékkód helyett két regisztrált eszköz |
| próbálkozás-korlát | a Supabase Auth beépített korlátja |
| `eszkozok.php` | a Supabase munkamenetei (`auth.sessions`) egy adatbázis-függvényen át |
| `szinkron.php` + `_szinkron.php` | `szinkron(jsonb)` adatbázis-függvény, **ugyanazzal a kérés- és válaszformával** |
| `csatolmany.php` + `csatolmanyok/` mappa | Supabase Storage, privát `csatolmanyok` tároló |
| `mentes.php`, napi mentés a szerver mappájába | `mentes_*` adatbázis-függvények; a napi pillanatkép az adatbázis egy táblájába kerül |
| `export.php` (CSV) | a felület maga készíti a helyi adatokból |
| `allapot.php` | egy kisebb `allapot()` függvény |
| `deploy.sh`, `lehuzas.sh`, `bin/` | nem kell: a `main` ágra küldés után a GitHub tölti fel |

## Biztonság

- **Csak függvényeken át.** A táblákon be van kapcsolva a sorszintű védelem (RLS), szabály nélkül,
  és a táblajogok vissza vannak vonva. A felület a táblákat nem éri el közvetlenül, csak a
  `SECURITY DEFINER` függvényeket, és azokat is csak belépve (`authenticated` szerep).
- **Ki léphet be?** Minden függvény a `jogosult()` ellenőrzéssel kezdődik:
  - a felhasználó szerepel a `jogosult_felhasznalo` táblában (ezt a Supabase SQL-szerkesztőjében kell kitölteni), és
  - ha van megerősített hitelesítő appja, akkor a munkamenet kétlépcsős (`aal2`).
  
  A regisztráció ki van kapcsolva, a fiókot a Supabase felületén kell létrehozni.
- **A kulcsok.** A felületbe csak a nyilvános (anon) kulcs kerül; ez a Supabase szerint is nyilvános,
  a védelmet a fenti szabályok adják. A `service_role` kulcs sehova nem kerül.
- **A repó.** GitHub Pages ingyen csak nyilvános repóból megy. Nyilvánossá tétel előtt át kell nézni a
  teljes git-előzményt, hogy nincs-e benne jelszó vagy személyes adat.

## Ami elveszik vagy másképp működik

- **Elalvás:** az ingyenes projekt egy hét használat nélkül leáll. Egy napi GitHub Actions-feladat
  meghívja, így ébren marad.
- **Mentés:** az ingyenes csomagban nincs a Supabase-től automatikus mentés. Helyette:
  - napi pillanatkép az adatbázisban (a hibás szinkron vagy törlés ellen véd);
  - a felületről letölthető teljes mentés, amire a Beállítások 7 nap után figyelmeztet.
- **Visszaugrás-figyelés:** a szerver mappájában tárolt csúcsérték (`szinkron-csucs.json`) megszűnik.
  Az adatbázis-azonosító és az „eszköz előbbre jár” ellenőrzés marad.
- **Szinkron tranzakciói:** egy függvényhívás egy adatbázis-tranzakció. A változások ezen belül
  egyenként, saját mentési pontban (`BEGIN … EXCEPTION`) futnak, így egy hibás változás a többit nem
  rontja el, ugyanúgy, mint most.
- **Próba-példány (E3):** két ingyenes projekt fér egy fiókba, és az egyik a Projektkövető. A
  szerveroldali tesztek ezért helyben, a PGlite-tal (böngésző nélküli, valódi Postgres) futnak; a
  felületet az éles projekten próbáljuk ki, mielőtt valódi adat kerül bele.
- **Fotók:** az ingyenes keretbe 1 GB fér (kb. 3000 blokkfotó). A feltöltés két lépés: a felület
  a fájlt a Storage-ba tölti (`<azonosító>.jpg`), utána a `csatolmany_rogzitese()` függvénnyel
  bejegyzi; a válasz `kod` mezője ugyanaz, mint eddig a `csatolmany.php` 409-es válaszáé, plusz
  `nincs_fajl` (újra kell tölteni). A megjelenítés aláírt, rövid ideig érvényes címmel vagy a fájl
  letöltésével megy. Két eltérés: a Storage a böngésző által megadott típust ellenőrzi, nem a fájl
  tartalmát (a tároló privát, így ez csak a saját feltöltéseidet érinti); és csak a be nem
  jegyzett fájl törölhető, így egy félbemaradt feltöltés maradéka eltakarítható.
- **Napi pillanatkép helye:** az adatbázisban van, ahová az ingyenes csomagban 500 MB fér. Egy
  pillanatkép 3000 tranzakciónál kb. 1,5 MB (tömörítve kevesebb), a 30 napé így legfeljebb néhány
  tíz MB. Ha egyszer szűkös lenne, kevesebb napot tartunk meg.
- **Időkorlát:** a Supabase a belépett felhasználó kéréseit 8 másodperc után leállítja. Sok ezer
  tranzakció visszatöltése ennél tovább tart (a teszt-adatbázisban 3000 tranzakció kb. 7 s), ezért
  a visszatöltő függvény saját, 2 perces korlátot kap (`set statement_timeout`). Ha a Supabase ezt
  mégsem venné figyelembe, a beállítás a `authenticated` szerepkörre is megadható.
- **Adatok áthozása:** a PHP-s program letöltött mentése (4-es séma) közvetlenül visszatölthető
  (a Supabase-séma az 5-ös számmal folytatja). Ez lesz az átköltözés módja.

## Lépések

| # | Lépés | Kész, ha |
| --- | --- | --- |
| 1 | Ez a terv, `supabase` ág | – |
| 2 | Adatbázis Postgresben (`supabase/001_alap.sql`), `jogosult()`, a tesztkörnyezet (PGlite + az `auth` séma utánzata) | a séma lefut PGlite-on, a jogosultság-tesztek zöldek |
| 3 | Belépés, kétlépcsős belépés, eszközök a Supabase Auth-tal; a `supabase-js` a `public/assets/lib`-be | a felületen be lehet lépni, és be lehet kapcsolni a hitelesítő appot |
| 4 | `szinkron(jsonb)` függvény; a mostani API-tesztek szinkronrésze átírva PGlite-ra | minden szinkronteszt zöld; a tablet ugyanúgy szinkronizál |
| 5 | Fotók a Storage-ba | fotófeltöltés és -megjelenítés működik |
| 6 | Mentés, visszatöltés, napi pillanatkép, CSV-export a felületen | a mentés–visszatöltés teszt zöld |
|   | *Állapot (2026-12-29): az 1–6. lépés kész, és az éles projekten kipróbálva: belépés, kétlépcsős belépés, szinkron, fotók, belépett eszközök (`050`), mentés letöltése/visszatöltése, tárolt mentések, CSV a böngészőben. A felület már nem hív PHP-t. 7. lépés: a PHP-s részek törölve (a `php-valtozat` címkénél megvannak), közzététel és ébresztés megírva (`kozzetetel.yml`, `ebresztes.yml`); a régi adatot nem hoztuk át (egyetlen próbatétel volt).* | |
| 7 | GitHub Actions: tesztek, közzététel a Pages-re, napi ébresztő; a PHP-s részek törlése; leírások | az éles címen működik, az adatok áthozva |

## A felhasználó lépései (amikor odaérünk)

1. Supabase: új projekt (`penzugy`, Frankfurt), erős adatbázis-jelszóval, amit csak a jelszókezelőbe ír.
2. Auth beállítások: regisztráció ki, e-mail-megerősítés ki, a felhasználó létrehozása.
3. Az SQL-fájlok lefuttatása a Supabase SQL-szerkesztőjében.
4. GitHub: a repó két titka (`SUPABASE_URL`, `SUPABASE_ANON_KEY`), a Pages bekapcsolása.

Jelszót, kulcsot vagy belépési kódot soha nem kell a beszélgetésbe másolni.
