# Fejlesztői környezet beállítása (0. lépés)

Egyszer kell végigcsinálni. A végén a tablet Chrome-ja a Macen futó szervert látja, a `deploy.sh` pedig fel tud tölteni a tárhelyre.

## 1. Eszközök telepítése a Macre

A Homebrew telepítéséhez a gép jelszava kell, ezért ezt neked kell lefuttatnod a Terminálban:

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
```

A telepítő a végén kiír két sort („Next steps”), amivel a `brew` parancs bekerül az elérési útba. Ezeket is futtasd le, aztán:

```bash
brew install php mariadb lftp
```

```bash
brew install --cask android-platform-tools
```

A tesztekhez Node.js is kell (20-as vagy újabb). Ezen a Macen már van telepítve (az `nvm` mappájában); a `tesztek.sh` akkor is megtalálja, ha a Terminálban a `node` parancs nem érhető el. Új gépen: `brew install node`.

## 2. Helyi adatbázis

```bash
brew services start mariadb
```

```bash
sudo mariadb -e "CREATE DATABASE penzugy CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; CREATE USER 'penzugy'@'localhost' IDENTIFIED BY 'helyi-jelszo'; GRANT ALL ON penzugy.* TO 'penzugy'@'localhost';"
```

A `helyi-jelszo` helyett adj meg egy saját jelszót. Ezután:

```bash
cp adat/config.minta.php adat/config.php
```

Az `adat/config.php` fájlban írd át a jelszót, és helyben állítsd a `debug` értékét `true`-ra.

A séma létrehozása, illetve később az új SQL-fájlok lefuttatása:

```bash
php bin/migral.php
```

Saját fiók létrehozása (a jelszót bekéri, gépelés közben nem látszik; ugyanezzel cserélhető is):

```bash
php bin/felhasznalo.php sajat@email.hu
```

## 3. Helyi szerver

A Claude előnézetében a `penzugy` konfiguráció indítja, vagy kézzel a projektmappából:

```bash
php -S 127.0.0.1:8000 -t public
```

A Macen a <http://localhost:8000> címen megnyílik a környezetteszt.

## 4. A tablet csatlakoztatása

1. A tableten: Beállítások → A táblagépről → a Buildszámra hétszer koppints. Ezzel bekapcsolnak a Fejlesztői beállítások.
2. Fejlesztői beállítások → USB-hibakeresés bekapcsolása.
3. USB-kábellel csatlakoztasd a Machez, és a tableten engedélyezd a hibakeresést.
4. A Macen:

```bash
adb devices
```

```bash
adb reverse tcp:8000 tcp:8000
```

5. A tablet Chrome-jában nyisd meg a `http://localhost:8000` címet. Ez a Macen futó szerver, és biztonságos eredetnek számít, így a service worker HTTPS nélkül is működik.
6. A tablet oldalát a Mac Chrome-jából vizsgálhatod: `chrome://inspect`.

Az `adb reverse` a kábel kihúzása vagy a tablet újraindítása után megszűnik, ilyenkor újra le kell futtatni.

Telepítés és offline próba a tableten:

1. Belépés után a Chrome menüjében: „Alkalmazás telepítése” (vagy „Hozzáadás a kezdőképernyőhöz”).
2. Indítsd el a kezdőképernyőről: saját ikonnal, böngészősáv nélkül nyílik. Az ikon hosszú lenyomására megjelenik az „Új kiadás” és az „Átvezetés” gyorsmenü.
3. Kapcsold be a repülőgép-üzemmódot, zárd be és indítsd újra az appot: be kell töltenie, alul „Offline” jelzéssel.

## A szinkron kipróbálása

A Törzsadatok → Címkék képernyőn a legegyszerűbb.

1. Hozz létre egy címkét: azonnal megjelenik, „feltöltésre vár” jelzéssel, majd 1–2 másodperc múlva felmegy.
2. Repülőgép-üzemmódban (vagy leállított szerverrel) hozz létre néhányat: a menüsorban látszik, hány vár feltöltésre.
3. Hálózat vissza: magától feltöltődik (vagy „Szinkronizálás most”).
4. Egy másik eszközön vagy böngészőben létrehozott címke a következő szinkronnal megjelenik.

A szerveren ellenőrzés:

```bash
mariadb --default-character-set=utf8mb4 penzugy -e "SELECT szerver_verzio, nev, torolve FROM cimke ORDER BY szerver_verzio"
```

## Blokkfotók

A fotók a `adat/csatolmanyok/` mappába kerülnek (a tárhelyen `penzugy_adat/csatolmanyok/`), a webgyökéren kívül, és csak belépve tölthetők le. A tablet feltöltés előtt 1600 px-re kicsinyíti őket (általában 100–500 kB), így a PHP alapértelmezett 2 MB-os `upload_max_filesize` korlátja is elég. A szerver ettől függetlenül legfeljebb 5 MB-ot fogad el.

## Mentés és visszatöltés

- **Napi mentés:** magától készül az `adat/mentesek/` mappába (a tárhelyen `penzugy_adat/mentesek/`), `penzugy-ÉÉÉÉ-HH-NN.json.gz` néven, amikor a szinkron változást talál. A legutóbbi 30 marad meg. Cron nem kell hozzá. A mentés a szinkronválasz elküldése után, a háttérben készül, és darabonként íródik, így sok ezer tételnél sem lassítja a szinkront, és nem fogy ki a memóriából.
- **Kézi mentés:** Beállítások → Mentés és export → *Teljes mentés letöltése*. Ezt hetente érdemes máshová is eltenni.
- **Mentések és blokkfotók lehúzása a Macre (hetente):** a projektmappában futtasd:

  ```bash
  ./lehuzas.sh
  ```

  A deploy.env adataival csatlakozik, és a tárhely `mentesek/` és `csatolmanyok/` mappájából letölti az új és megváltozott fájlokat a `~/Documents/Penzugy-mentesek` mappába (más hely: `MAC_MENTES_DIR` a deploy.env-ben). A Macen semmi nem törlődik, így ott a 30 napnál régebbi mentések is megmaradnak, és a Time Machine is elmenti őket. A végén ellenőrzi, hogy a mentésfájlok épek-e, és kiírja a legutóbbi napi mentés nevét. `./lehuzas.sh --proba` csak megmutatja, mit töltene le. **Ez az egyetlen hely, ahol a blokkfotók biztonsági másolata megvan** (a JSON-mentésben nincsenek benne).
- **Visszatöltés:** ugyanott, *Mentésfájl kiválasztása…*. A letöltött `.json` és a szerver napi `.json.gz` fájlja is jó. A szerver előtte elmenti a mostani állapotot (`penzugy-visszatoltes-elott-….json.gz`, a legutóbbi 5 marad).
- **Költözés a Macről a tárhelyre:** a Macen tölts le egy mentést, a tárhelyen lépj be, és töltsd vissza. A blokkfotókat külön kell átmásolni (`adat/csatolmanyok/` → `penzugy_adat/csatolmanyok/`).
- Nagy mentésnél a tárhely `post_max_size` beállítása lehet a korlát (alapból általában 8–64 MB); ilyenkor a program ezt írja ki.

## Tesztek

```bash
./tesztek.sh
```

Ez egyszerre ellenőrzi a PHP-fájlok szintaxisát és lefuttatja az összes tesztet; a végén kiírja, hogy „Minden teszt rendben”, vagy azt, hogy mi a hiba. Hibának számít az is, ha egy tesztcsoport kimarad (például a szerveroldali tesztek, mert nincs meg a lenti beállítófájl). Ugyanez a szkript fut a `deploy.sh`-ban feltöltés előtt és a GitHubon is, így mindenhol ugyanazt jelenti, hogy a tesztek rendben vannak. A `./tesztek.sh --rovid` csak az eredményt írja ki.

Ne a `node --test tests/` parancsot használd: az a Node egyes verzióin nem működik (a 24-esen hibát ad), és az összesítő formátuma is verziónként más. Egyetlen tesztfájl futtatása viszont mindenhol megy, például: `node --test tests/logic.test.mjs`.

Új JS-fájlnál a `public/sw.js` `FAJLOK` listáját is bővíteni kell, különben ez a teszt hibát jelez (és a fájl offline nem töltődne be).

### Szerveroldali tesztek

A `tests/api/` tesztjei egy külön teszt-adatbázison futnak (`penzugy_teszt`), a valódi adataidhoz nem nyúlnak. Minden teszt előtt kiürítik és újra feltöltik. Egyszeri beállítás:

```bash
mysql -e "CREATE DATABASE penzugy_teszt CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; GRANT ALL ON penzugy_teszt.* TO 'penzugy'@'localhost';"
```

Ezután hozd létre az `adat-teszt/config.php` fájlt (nem kerül a GitHubra) ezzel a tartalommal:

```php
<?php
$cfg = require __DIR__ . '/../adat/config.php';
$cfg['db']['nev'] = 'penzugy_teszt';
$cfg['debug'] = true;
return $cfg;
```

Ha ez a fájl nincs meg, a szerveroldali tesztek kimaradnak, és a `tesztek.sh` ezt hibának veszi (így a `deploy.sh` sem tölt fel). Ha megvan, de nem fut a helyi adatbázis, a tesztek hibát jeleznek (indítás: `brew services start mariadb`).

Böngészős próba a teszt-adatbázissal (másik porton, így a 8000-es port helyi adataihoz sem nyúl):

```bash
PENZUGY_CONFIG="$PWD/adat-teszt/config.php" php -S 127.0.0.1:8001 -t public
```

A böngészőben a `http://127.0.0.1:8001` címet nyisd meg, ne a `localhost:8001`-et. A belépési süti a portszámtól függetlenül közös minden `localhost` címen, ezért a tesztfiókos belépés kiléptetne a 8000-es (valódi) appból. A `127.0.0.1` a böngésző szemében másik cím, így a két belépés nem zavarja egymást. A teszt-adatbázis belépési adatait a `tests/api/alaphelyzet.php` hozza létre.

**Memóriamérés sok tétellel:** a `tests/api/meres.php` a teszt-adatbázist N tranzakcióval tölti fel, és kiírja, mennyi memóriát kér a napi mentés és a visszatöltés:

```bash
PENZUGY_CONFIG="$PWD/adat-teszt/config.php" php tests/api/alaphelyzet.php
```

```bash
PENZUGY_CONFIG="$PWD/adat-teszt/config.php" php -d memory_limit=1G tests/api/meres.php 10000
```

2026-12-11-i mérés: a napi mentés tételszámtól függetlenül kb. 3 MB. A visszatöltés a mentés JSON-méretének kb. 5,5-szeresét kéri: 10 000 tétel (6,8 MB) kb. 37 MB, 30 000 tétel (20 MB) kb. 111 MB.

### Automatikus tesztek a GitHubon

Minden `git push` után a GitHub egy ideiglenes gépen magától lefuttatja a `./tesztek.sh`-t (`.github/workflows/tesztek.yml`), saját, eldobható adatbázissal és 26-os Node-dal. Három összeállításban fut, mert a tárhely még nincs kiválasztva:

| PHP | Adatbázis | Miért |
|---|---|---|
| 8.1 | MariaDB 10.6 | a legrégebbi PHP, amit a tárhelytől elvárunk |
| 8.4 | MariaDB 11.4 | friss PHP és friss MariaDB |
| 8.3 | MySQL 8.4 | ha a tárhelyen nem MariaDB, hanem MySQL van |

Így kiderül, ha egy módosítás régebbi PHP-n vagy a másik adatbázison nem működne. (A legfrissebb PHP-t a Mac adja: a `deploy.sh` feltöltés előtt helyben is lefuttatja a teszteket.)

Tárhelyválasztásnál ezek a verziók (vagy újabbak) a biztosak. Ennél régebbi adatbázison (MariaDB 10.3–10.5, MySQL 5.7) a program elvileg működik, de nincs kipróbálva.

Az eredmény a repó **Actions** fülén látszik (zöld pipa: minden rendben, piros X: valami elromlott). Hibánál a GitHub e-mailt is küld. Terminálból:

```bash
gh run list --limit 5
```

A futások a privát repó ingyenes havi keretéből mennek (egy futás néhány perc).

**A PHP-telepítő kiegészítő frissítése:** a `shivammathur/setup-php` sorában a hosszú azonosító egy konkrét kiadást (2.41.0) rögzít. Ha egyszer frissíteni kell (például a GitHub figyelmeztet, hogy elavult), az új kiadás azonosítóját ez írja ki, és ezt kell a sorba beírni a verziószámmal együtt:

```bash
gh api repos/shivammathur/setup-php/git/ref/tags/2.41.0 -q .object.sha
```

### Adatbázis-frissítés

Az új `sql/` fájlokat a helyi adatbázison ez futtatja le:

```bash
php bin/migral.php
```

## 5. Feltöltés a tárhelyre

```bash
cp deploy.env.minta deploy.env && chmod 600 deploy.env
```

```bash
cp adat/config.minta.php adat/config.szerver.php
```

Töltsd ki a `deploy.env` fájlt az FTP-adatokkal, a `config.szerver.php` fájlt pedig a tárhelyen létrehozott adatbázis adataival. Ezután először csak próbaként:

```bash
./deploy.sh --proba
```

Ha a lista jónak tűnik, az első feltöltés a konfigurációval együtt:

```bash
./deploy.sh --config
```

Később elég a `./deploy.sh`.

A tárhely adatbázisában phpMyAdminban sorban futtasd le az `sql/` fájlokat (SQL fül, egy fájl teljes tartalma egyben): `001_alap.sql`, `002_alapadatok.sql` (alapkategóriák), `003_adatbazis_azonosito.sql`, majd `004_ketlepcsos.sql` (kétlépcsős belépés). Később csak az újakat; a `sema_verzio` tábla mutatja, melyik futott már. Ha egy fájl kimarad, a szinkron „A szerver adatbázisa frissítésre vár” hibát ad.

A `deploy.sh` feltöltés előtt két dolgot ellenőriz, és ha valamelyik nem stimmel, nem tölt fel:

1. **GitHub:** a `public/` mappában nincs el nem mentett (nem commitolt) változás, és az utolsó commit tesztjei a GitHubon zöldek. A Mac ugyanis csak a saját, friss PHP-jával tesztel; azt, hogy a program a tárhely régebbi PHP-ján és MySQL-en is működik, a GitHub ellenőrzi. Ezért a sorrend: `git commit`, `git push`, a zöld pipa megvárása (`gh run watch`), és csak utána `./deploy.sh`. Egyetlen eltérés megengedett: az `sw.js` verziószáma, mert azt maga a `deploy.sh` emeli minden feltöltéskor (ezt a változást nyugodtan commitolhatod a következő módosítással együtt). Ehhez a `gh` programnak bejelentkezve kell lennie (`gh auth status`).
2. **Helyi tesztek:** a `./tesztek.sh` (PHP-szintaxis és minden teszt).

Vészhelyzetben (például ha a GitHub nem érhető el) az első kihagyható: `./deploy.sh --github-nelkul`, a második: `./deploy.sh --teszt-nelkul`. Csak akkor használd, ha tudod, miért. A `--proba` ezeket is lefuttatja, de hibánál csak kiírja, hogy élesben megállna.

A fájlok ideiglenes néven mennek fel, az `sw.js` utoljára. Ha a `deploy.env`-ben megadod az `APP_URL`-t, a végén ellenőrzi, hogy az új verzió elérhető-e. A `deploy.env` értékeit egyszeres idézőjelbe tedd (lásd a mintát). A fiókot a Macen így készíted el:

```bash
php bin/felhasznalo.php sajat@email.hu --sql
```

A kiírt két utasítást (`INSERT` és `UPDATE`) szintén phpMyAdminban futtasd le. Ugyanígy cserélhetsz jelszót is: ilyenkor minden eszköz kilép, és mindenhol újra be kell lépni.

**Elveszett vagy ellopott tablet:** egy másik eszközön lépj be, és a Beállítások / Belépett eszközök résznél léptesd ki. Ha nincs másik eszközöd, cserélj jelszót a fenti módon: az minden eszközt kiléptet.

### Kétlépcsős belépés

A Beállítások / Kétlépcsős belépés résznél kapcsolható be (jelszó, majd a QR-kód beolvasása egy hitelesítő appal, pl. Google vagy Microsoft Authenticator). Utána új eszközön a jelszó mellé az app 6 jegyű kódja is kell; a már belépett eszközök belépve maradnak. Bekapcsoláskor 10 tartalékkód jelenik meg: ezeket írd fel vagy nyomtasd ki, és tedd el biztos helyre. Mindegyik egyszer használható, ha nincs nálad a telefon.

Ha a telefon és a tartalékkódok is elvesztek, a Macen ez kiírja a kikapcsoláshoz szükséges két SQL-utasítást, amit a tárhely phpMyAdminjában kell lefuttatni (a jelszó nem változik):

```bash
php bin/felhasznalo.php sajat@email.hu --ketlepcsos-ki --sql
```

(Helyben `--sql` nélkül közvetlenül kikapcsolja.) Utána belépve újra bekapcsolhatod, új telefonnal.

Fontos: a kódok a telefon órájához igazodnak. Ha a kódot a program nem fogadja el, nézd meg, hogy a telefonon be van-e kapcsolva az automatikus időbeállítás.

## Kész, ha

- a tablet Chrome-jában a `http://localhost:8000` oldalon be tudsz lépni, minden sor zöld (a HTTPS sor helyben sárga, ez rendben van), és a belépés a Chrome bezárása és újranyitása után is megmarad;
- a tárhelyen a `https://<domain>/penzugy/` oldalon ugyanez igaz, a HTTPS-sel együtt.
