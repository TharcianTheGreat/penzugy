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

- **Napi mentés:** magától készül az `adat/mentesek/` mappába (a tárhelyen `penzugy_adat/mentesek/`), `penzugy-ÉÉÉÉ-HH-NN.json.gz` néven, amikor a szinkron változást talál. A legutóbbi 30 marad meg. Cron nem kell hozzá.
- **Kézi mentés:** Beállítások → Mentés és export → *Teljes mentés letöltése*. Ezt hetente érdemes máshová is eltenni.
- **Visszatöltés:** ugyanott, *Mentésfájl kiválasztása…*. A letöltött `.json` és a szerver napi `.json.gz` fájlja is jó. A szerver előtte elmenti a mostani állapotot (`penzugy-visszatoltes-elott-….json.gz`, a legutóbbi 5 marad).
- **Költözés a Macről a tárhelyre:** a Macen tölts le egy mentést, a tárhelyen lépj be, és töltsd vissza. A blokkfotókat külön kell átmásolni (`adat/csatolmanyok/` → `penzugy_adat/csatolmanyok/`).
- Nagy mentésnél a tárhely `post_max_size` beállítása lehet a korlát (alapból általában 8–64 MB); ilyenkor a program ezt írja ki.

## Tesztek

```bash
node --test tests/
```

Új JS-fájlnál a `public/sw.js` `FAJLOK` listáját is bővíteni kell, különben ez a teszt hibát jelez (és a fájl offline nem töltődne be).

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

A tárhely adatbázisában phpMyAdminban sorban futtasd le az `sql/` fájlokat (SQL fül, egy fájl teljes tartalma egyben): `001_alap.sql`, majd `002_alapadatok.sql` (alapkategóriák). Később csak az újakat; a `sema_verzio` tábla mutatja, melyik futott már. A fiókot a Macen így készíted el:

```bash
php bin/felhasznalo.php sajat@email.hu --sql
```

A kiírt `INSERT` utasítást szintén phpMyAdminban futtasd le.

## Kész, ha

- a tablet Chrome-jában a `http://localhost:8000` oldalon be tudsz lépni, minden sor zöld (a HTTPS sor helyben sárga, ez rendben van), és a belépés a Chrome bezárása és újranyitása után is megmarad;
- a tárhelyen a `https://<domain>/penzugy/` oldalon ugyanez igaz, a HTTPS-sel együtt.
