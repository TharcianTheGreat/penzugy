# Hibalista (kritikus átnézés, 2026-12-10)

> **Történeti dokumentum.** A régi, PHP + MySQL alapú változathoz készült (a git-előzményekben: `php-valtozat` címke). 2026 decemberében a program átköltözött a GitHub Pages + Supabase párosra; a mostani felépítés: [FEJLESZTES.md](FEJLESZTES.md). Az itt leírt funkciók és döntések nagy része ma is érvényes, de a szerverre (PHP, MySQL, FTP) vonatkozó részek már nem.

Tíz automatikus átnéző talált 114 jelzést, ezek összevonva 72 különböző hibát adtak.
A magas és közepes súlyúakat kézzel is ellenőriztem a kódban; az alacsonyaknak csak egy részét.
Az R1-… számok a lap alján lévő technikai függelékre mutatnak.

## A) Adatvesztést okozhat — ✅ mind javítva (1. javítási csomag, lásd lent)

| # | Mi a hiba, egyszerűen | Mikor jön elő | Hivatkozás |
|---|---|---|---|
| ✅ A1 | Offline rögzített tételt még a feltöltés előtt újra megnyitsz, és új boltot vagy címkét adsz hozzá: a tétel a bolt előtt megy fel, a szerver végleg elutasítja, és csak eldobni lehet. | Offline használat, utólagos javítás | R1-1 |
| ✅ A2 | Átmeneti szerverhiba (túlterhelés, megszakadt kapcsolat, betelt tárhely) esetén a tétel vagy fotó „végleg elutasított” lesz, nincs újrapróbálás. | Ritka, de akkor adat vész el | R1-2, R1-4 |
| ✅ A3 | Ha a blokkfotó készítése után azonnal a Mentésre koppintasz, amíg a kép még feldolgozás alatt van, a fotó elveszik. | Gyors használat | R1-31 |
| ✅ A4 | Fotós tételt törölsz, mielőtt feltöltődött: a fotó „elutasított” lesz, ez blokkolja a kilépést és a visszatöltést; elfelejtett PIN esetén pedig zsákutca. | Offline rögzítés, majd törlés | R1-5, R1-41 |
| ✅ A5 | A kategóriák átrendezése után egy régebbi mentés visszatöltése olyan állapotot hagy, amitől minden későbbi mentés visszatölthetetlen lesz. | Visszatöltés után | R1-13 |
| ✅ A6 | Ha a tárhely a saját régi adatbázis-mentését tölti vissza, a tablet szó nélkül törli a helyi másolatát (benne a szerveren már nem lévő tételekkel), és a napi mentés is felülíródik a régebbi állapottal. | Tárhely-oldali visszaállítás | R1-8, R1-9, R1-14 |
| ✅ A7 | Feltöltéskor (deploy.sh) a `sw.js` előbb megy fel, mint a többi fájl, és egy félbeszakadt feltöltést a következő sem javít ki: a tablet félkész verziót tárolhat el, és nem indul. | Ha feltöltés közben nyitod meg az appot | R1-6 |
| ✅ A8 | Ha a szerver nem rendes választ ad (pl. nyilvános wifi bejelentkező oldala), az app sikernek veszi: a fotó feltöltés nélkül törlődik a sorból, a szinkron összezavarodik. | Nyilvános wifi | R1-16 |
| ✅ A9 | Az „Elutasított változások eldobása” offline megnyomva kiüríti az egész helyi adatot, amíg nincs net. | Offline | R1-10, R1-11 |

## B) Rossz szám vagy félrevezető kijelzés — ✅ mind javítva (2. javítási csomag)

| # | Mi a hiba | Hivatkozás |
|---|---|---|
| ✅ B1 | A bolt alapértelmezett tárcája akkor is kitöltődik, ha azt a tárcát már archiváltad, így a kiadás a régi tárcára megy. | R1-27 |
| ✅ B2 | Tárcacsoport nézetben a „Tételek megnyitása” más tételeket és összeget mutat, mint az áttekintő. | R1-20 |
| ✅ B3 | A lista szűrőjében bent maradhat egy nem látható kategóriaválasztás, ezért üres vagy hiányos a lista. | R1-22 |
| ✅ B4 | Törölt címke továbbra is látszik a tételeken, a keresésben és a CSV-ben, és szerkesztéskor nem vehető le. | R1-21 |
| ✅ B5 | Törzsadatoknál a Mentés dupla koppintása két tárcát (két nyitóegyenleget) hoz létre. | R1-60 |
| ✅ B6 | Ha egy eszköz órája siet, az onnan mentett tételeket később a helyes órájú eszköz nem tudja módosítani: a javítás szó nélkül visszaáll. | R1-47, R1-48 |
| ✅ B7 | A lista napi összesítője a 150 tételes lapozás határán csak részösszeg. Éjfél után a nyitva hagyott app a tegnapi napot tekinti mainak. | R1-25, R1-50 |

## C) Kezelési hibák a tableten — ✅ mind javítva (2–3. javítási csomag)

| # | Mi a hiba | Hivatkozás |
|---|---|---|
| ✅ C1 | Álló tableten a szinkronállapot-jelző („Offline”) rálóg a számbillentyűzet 0 gombjára; rákoppintva a Beállítások nyílik meg, a félig kitöltött űrlap elvész. | R1-32 |
| ✅ C2 | Gyenge térerőn indításkor a „Betöltés…” felirat nagyon sokáig áll, pedig a helyi adatokkal már működhetne. | R1-17 |
| ✅ C3 | A kilépés és egy éppen futó szinkron összeakadhat, ezért újbóli belépés után üresnek látszik az app. | R1-18 |

## D) Biztonság — ✅ mind javítva (4. javítási csomag)

| # | Mi a hiba | Hivatkozás |
|---|---|---|
| ✅ D1 | Elveszett vagy ellopott tablet belépését nem lehet visszavonni, és a jelszócsere sem léptet ki más eszközöket. | R1-63 |
| ✅ D2 | A PIN megkerülhető: „Elfelejtettem” → Kilépés → a Chrome-ban mentett jelszóval újra be lehet lépni. A PIN a böngészőben beírt API-címeket sem védi. | R1-42, R1-43 |
| ✅ D3 | Ha az adatmappa a nyilvános mappába kerülne (`public_html` alá), egyetlen `.htaccess` védené. A Tárhely.Eu-nál a `public_html`-en kívülre tesszük, ott ez nem gond. | R1-64, R1-65 |
| ✅ D4 | A `deploy.env`-ben a jelszó bizonyos karakterei (`$`, `"`, `` ` ``, `\`) elrontják a feltöltést. | R1-72 |

## E) Hosszú táv — ✅ javítva (5. javítási csomag)

- ✅ A napi mentés a teljes adatbázist a memóriában állítja össze. Nagyjából 10–20 ezer tétel felett (évek múlva) kifogyhat a tárhely memóriakorlátjából. (R1-7)

A többi, kb. 35 apró hiba a függelékben van (pl. „12.5” beírva 125 lesz, apró kijelzési pontatlanságok, asztali gépes billentyűzetkezelés).

## Javítások – 1. csomag (2026-12-10)

| # | Mit csinál most a program |
|---|---|
| A1 | A tablet a kimenő sort típus szerinti sorrendben küldi: tárca, tárcacsoport, kategória (a főkategória előbb), címke, bolt, és csak utána a tétel. Ha egy kérésen belül mégis előbb jön a hivatkozó rekord, a szerver a kérés végén újrapróbálja. |
| A2 | Átmeneti szerverhibánál a változás „később” választ kap, a sorban marad, és a következő szinkron újraküldi. A fotóknál ugyanígy (szerverhiba, 403/404/408/429, betelt tárhely). Az elutasított tételek listája megmutatja, melyik tételről van szó (koppintásra megnyílik), és van „Újrapróbálás” gomb. |
| A3 | A Mentés megvárja a még feldolgozás alatt álló fotót (a gombon ilyenkor „Mentés…” látszik). |
| A4 | Tétel törlésekor a fel nem töltött fotói is törlődnek. Ha a szerveren már törölt tételhez érkezik fotó, a szerver külön kóddal jelzi, és a tablet eldobja. Elfelejtett PIN esetén a hibaüzenet alatt „Kilépés mindenképp” gomb jelenik meg. |
| A5 | A szerver tartja a két szintet: aminek alkategóriája van, az nem tehető más alá. A kategória típusa utólag nem változik, és a törlés nem akad el a szerkezeten. A visszatöltés a szülőt a gyereke előtt írja be. A törölt rekordoknál csak a mezőket nézi, a szerkezetet pedig a végén egyben ellenőrzi. |
| A6 | Az adatbázis egyedi azonosítót kap (`sql/003`). Ha a szerver egy régebbi állapotra ugrik vissza, vagy új adatbázist kap, a tablet nem törli a helyi másolatot: mindent visszaküld, aztán mindent újra letölt. A visszaugrás előtti napi mentés külön néven megmarad. |
| A7 | A `deploy.sh` előbb lefuttatja a teszteket. A fájlok ideiglenes néven mennek fel, és az `sw.js` utoljára. Egy félbeszakadt fájlt a következő feltöltés kijavít. A végén a szkript ellenőrzi az eredményt, ha a `deploy.env`-ben meg van adva az `APP_URL`. |
| A8 | A nem a szervertől érkező 200-as válasz „nem érhető el”-nek számít. A szinkronválasz alakját is ellenőrzi a program. A fotónál csak a valódi szerverválasz számít sikernek. |
| A9 | Az eldobás nem üríti ki a helyi adatokat. A teljes újraszinkron a következő sikeres szinkronnál fut le (a Beállítások jelzi), és egy közben futó szinkron sem veszítheti el. A végén csak az törlődik helyben, ami a szerveren nincs meg. |
| C2 | Indításkor a program legfeljebb 6 másodpercet vár a szerverre, utána a helyi adatokkal indul. |
| D4 | A `deploy.env`-et a szkript nem futtatja, csak beolvassa. A jelszó környezeti változóban jut el az lftp-hez. |
| Apróbbak | R1-3: ugyanannak a fotónak a párhuzamos feltöltése. R1-15: a visszatöltés előtti biztonsági mentés a zár alatt készül, és csak sikeres visszatöltés után marad meg. R1-19: a fotóelőnézetek memóriája felszabadul. R1-62: a visszatöltés olyan tárhelyen is működik, ahol a `set_time_limit` le van tiltva. |

Ellenőrzés: 50 automata teszt fut, ebből 11 szerveroldali, külön teszt-adatbázison. Böngészőben is kipróbáltam a teszt-adatbázissal:
- a szerver visszaugrása után az elveszett tételek visszakerülnek;
- az offline eldobás után megmaradnak a helyi adatok;
- az „Újrapróbálás” gomb működik;
- elfelejtett PIN mellett működik a kényszerített kilépés;
- a fotó a közvetlenül utána nyomott Mentéssel is megmarad.

Fontos: az új `sql/003_adatbazis_azonosito.sql` fájlt minden adatbázison le kell futtatni (helyben: `php bin/migral.php`, a tárhelyen phpMyAdminban). Enélkül a szinkron „frissítésre vár” hibát ad.

## Javítások – 2. csomag (2026-12-11)

| # | Mit csinál most a program |
|---|---|
| B1 | A bolt kiválasztásakor az archivált alaptárcát és alapkategóriát nem tölti ki (az archivált főkategória alatti alkategóriát sem). Ilyenkor a megszokott alaptárca marad. |
| B2 | Az áttekintő tárcacsoportos nézetéből a „Tételek megnyitása” a csoport tárcáit is átadja, és a lista ugyanúgy arányosan számol, mint a kártya. A lista ezt egy megjegyzésben jelzi, és a szűrőpanelen egy koppintással kikapcsolható. |
| B3 | Ha egy főkategóriát kiveszel a szűrőből, az alkategóriái is kikerülnek. Típusváltáskor a másik típus kategóriái törlődnek. Ami mégis szűr, de a panelen nem látszik (pl. archivált kategória, törölt címke), az a panel tetején törölhető chipként jelenik meg. |
| B4 | A törölt címke nem látszik a tételeken, a részleteknél, a keresésben és a CSV-ben. A tétel szerkesztésekor lekerül róla, így mentéskor a szerverről is. |
| B5 | A törzsadat-űrlapok Mentés gombja mentés közben tiltott („Mentés…”). Az új rekord már az űrlap megnyitásakor azonosítót kap, így egy dupla koppintás sem hoz létre két tárcát. |
| B6 | A tablet a szinkronnál mért óraeltéréssel korrigál (30 mp felett). Egy rekord új módosítási ideje mindig későbbi az előzőnél. A szerver a 2 percnél jobban a jövőbe mutató időbélyeget a saját idejére cseréli, és egy korábban így eltárolt jövőbeli idő sem akadályozza meg a javítást. |
| B7 | A lista napi összege a 150 tételes lapozás határán is a teljes napot mutatja. Az áttekintő és a lista éjfélkor (és az app előtérbe kerülésekor) átvált a következő napra. Hónapváltáskor a havi nézet is továbblép, ha éppen az aktuális hónapot mutatta. |

Ellenőrzés: 60 automata teszt fut (13 szerveroldali). Böngészőben a teszt-adatbázissal kipróbáltam a B1–B5-öt. A dupla mentés tesztjében három gyors kattintásra is egy tárca jött létre. A csoportnézetben a kártya és a lista is 5 000 Ft-ot mutatott.

## Javítások – 3. csomag (2026-12-11)

| # | Mit csinál most a program |
|---|---|
| C1 | Alsó menüs elrendezésben (álló tablet, telefon) a szinkronjelző rejtve van, amíg a számbillentyűzet látszik, így nem lóg a 0 gombra. Ha félig kitöltött tételnél a menüre koppintasz, az app előbb rákérdez. Érintetlen űrlapnál és a Mégse gombnál nem kérdez. |
| C3 | Kilépéskor az app leállítja az automatikus szinkront, megvárja a még futó kört, és csak utána törli a helyi adatokat. Ha a kilépés nem sikerül (pl. nincs net), a szinkron folytatódik. Végső védelemként, ha a helyi tár üres, a tárolt verziószámtól függetlenül mindent letölt. |

Ellenőrzés böngészőben, a teszt-adatbázissal (álló tablet méret):
- az „Offline” jelző a billentyűzet alatt rejtve, bezárás után látszik;
- a menüre koppintás félig kitöltött tételnél rákérdez, „Mégse” után az összeg megmarad;
- kilépés után egy újabb szinkronhívás sem hozza létre a helyi adatbázist;
- üres tár és a szerverével egyező verziószám mellett mind a 45 kategória visszajön.

## Javítások – 4. csomag (2026-12-11)

| # | Mit csinál most a program |
|---|---|
| D1 | A Beállításokban új „Belépett eszközök” kártya van: látszik, mely eszközök vannak belépve (név, belépés ideje, utolsó használat). Egyenként vagy egyszerre mind kiléptethetők. Jelszócserénél (`bin/felhasznalo.php`, helyben és a `--sql` kimenettel a tárhelyen is) minden eszköz kilép. |
| D2 | Elfelejtett PIN miatti kilépés után a következő belépésnél kézzel kell beírni a jelszót: a böngésző által kitöltött jelszót az app nem fogadja el. Az adat-API-k (mentés, szinkron, CSV, eszközlista, fiók) a böngésző címsorába beírva nem adnak ki adatot, csak az app kérésére. |
| D3 | Ha az adatmappa a webgyökéren belülre kerülne, a program magától létrehozza a tiltó `.htaccess`-t (Apache 2.2 és 2.4 formában) és egy üres `index.html`-t, a Rendszerállapot pedig figyelmeztet. A PHP-figyelmeztetések nem kerülnek a válaszba (`display_errors` ki), és az open_basedir-korlátozás sem rontja el a válaszokat. |

Ami megmarad: ha a jelszó el van mentve a Chrome-ban, a böngésző adatainak törlése után azzal a PIN megkerülhető. Ezt programból nem lehet teljesen kizárni. A PIN-zár kártyája ezért azt tanácsolja, hogy ne mentsd el a jelszót, és legyen képernyőzár a tableten. Elveszett tabletnél az eszközlistából vagy jelszócserével kiléptethető.

Ellenőrzés: 64 automata teszt fut (17 szerveroldali). Böngészőben, a teszt-adatbázissal:
- az eszközlista megjelenik, és a második eszköz kiléptethető;
- elfelejtett PIN után a belépőképernyő figyelmeztet, és a kézzel beírt jelszóval be lehet lépni;
- a böngészőbe beírt `api/mentes.php` 403-as választ ad.

## Javítások – 5. csomag (2026-12-11)

| # | Mit csinál most a program |
|---|---|
| E1 | A napi mentés darabonként (500 soronként) készül, és egyenesen a tömörített fájlba íródik. A memóriaigénye tételszámtól függetlenül kb. 3 MB (előtte 10 000 tételnél kb. 48 MB). A szinkron előbb válaszol, és a mentés csak utána, a háttérben készül, így akkor sem rontja el a szinkront, ha egyszer hibára fut. A próbálkozás idejét előre feljegyzi, így egy félbeszakadt mentés legfeljebb 10 percenként ismétlődik. A „Teljes mentés letöltése” is darabonként készül. |
| E1 | Visszatöltés: az app tömörítve küldi a mentést (kb. negyed-ötöd akkora), így a tárhely feltöltési korlátja sokkal később jön el. A szerver menet közben elengedi a már beírt rekordokat, és újrahasznosítja az adatbázis-utasításokat. 10 000 tételnél kb. 37 MB memória kell (előtte 117 MB), és gyorsabb is. Ha a tárhely engedi, a szerver 256 MB-ra emeli a memóriakorlátot. Ha a mentés így sem férne bele, előre érthető üzenetet ad. |

Mérés (`tests/api/meres.php`, 128 MB-os korláttal): 30 000 tétel napi mentése 3 MB memóriával, 0,7 másodperc alatt kész. A szinkronválasz ilyenkor is kb. 40 ms alatt megérkezik, a mentés utána készül el. A visszatöltés 128 MB-tal kb. 20 000 tételig fér el (előtte kb. 11 000 volt a határ), 256 MB-tal becslés szerint kb. 50 000 tételig.

Ellenőrzés: 66 automata teszt fut. Böngészőben a teszt-adatbázissal a visszatöltés tömörítve ment ki (12,7 KB → 2,9 KB), és rendben visszaállt.

## Függelék: a teljes technikai lista (angolul, fejlesztéshez)

### R1-1 [magas] Outbox keeps a re-saved record's original sorszam, so a record edited to reference a later-created shop/category/tag/wallet uploads before it, is rejected 'hibas' for good, and discarding it loses the data
- Hely: `public/assets/js/db.js:88`
- Forgatókönyv: Offline: record expense T (sorszam 1), then reopen T and tap '+ „Pék” új boltként' (bolt B gets sorszam 2) and save T with bolt_id=B (T keeps sorszam 1). Online: batch [T, B] → T 'hibas: Ismeretlen bolt', B 'elfogadva'. T is never resent; discarding deletes it. Same with a new tag/category added to queued transactions, moving a queued subcategory under a new main category, or adding a new wallet to a queued group. Reproduced with the real _szinkron.php on SQLite harnesses (a2_cimke.php, a_eloremutato.php, k1-sorrend.mjs, sorszam.mjs).
- Javaslat: Give a re-saved item a new highest sorszam (or send in dependency order: tarca, tarca_csoport, kategoria parents first, cimke, bolt, tranzakcio, atvezetes). Server: retry 'unknown reference' changes after the rest of the batch until no progress, or return a non-final status so the client retries. Client: offer 'retry' for rejected items, not only discard.

### R1-2 [magas] Any non-validation server exception (lock wait timeout during a restore, deadlock, lost connection) is returned as permanent 'hibas', so valid changes are never retried and the UI only offers to discard them
- Hely: `public/api/_szinkron.php:473`
- Forgatókönyv: A large restore runs ~2 min from the desktop. Meanwhile the tablet syncs 3 offline expenses; each waits 50 s on the counter lock, times out and comes back 'hibas: Mentési hiba a szerveren'. They are flagged rejected and never retried (k2-atmeneti.mjs verified two later syncs only send GET). Discarding, the only action offered, deletes them; they are not in the restored backup either.
- Javaslat: Return 'hibas' only for AdatHiba. For other Throwables (SQLSTATE 40001, 1205, 1213, 2006, 2013, etc.) roll back and answer 503 for the request (or a non-final per-item status) so the client retries. Take the counter lock before building the safety snapshot. Add a per-item retry action in the UI.

### R1-3 [közepes] Concurrent uploads of the same photo: the losing request's duplicate-key cleanup unlinks the file the committed row points to
- Hely: `public/api/csatolmany.php:121`
- Forgatókönyv: PWA window and a Chrome tab (shared IndexedDB fotosor) both run fotokFeltoltese when the network returns. Request A inserts and commits; request B overwrites, fails on duplicate, unlinks the file, returns 500. Tab A deletes the blob from fotosor. The row exists but GET csatolmany.php?id=… returns 404 'Nincs ilyen fotó' forever.
- Javaslat: Move the upload to a unique temp name, INSERT, rename into place only after commit; on duplicate key delete only the temp file and return the existing row. Or take GET_LOCK per photo id before the existence check. Client: wrap szinkron() in navigator.locks.request.

### R1-4 [közepes] Transient server-side upload failures return 4xx, and the client treats every 4xx photo response as permanent: the receipt photo is never retried and can only be discarded
- Hely: `public/api/csatolmany.php:87`
- Forgatókönyv: Hosting disk quota or per-user /tmp is full for an hour. Each photo upload gets error 7 → 400 'A feltöltés nem sikerült' → marked rejected. After the host frees space nothing is retried; discarding deletes the only copy of the receipt photo. A mod_security 403 ends the same way.
- Javaslat: Return 503 for NO_TMP_DIR, CANT_WRITE, EXTENSION, PARTIAL and empty $_FILES with CONTENT_LENGTH > 0; keep 4xx only for truly permanent cases. Client: retry with backoff and add a 'retry' action for rejected photos.

### R1-5 [közepes] Deleting a transaction leaves its queued photos; their upload gets 409 'A tranzakciót törölték', becomes a permanent rejected item that blocks logout and restore, and discarding it forces a full rebuild
- Hely: `public/assets/js/sync.js:52`
- Forgatókönyv: Offline: record expense with receipt photo, notice duplicate, delete it. Online: deletion accepted, photo gets 409, Settings shows '1 elutasított változás', logout says 'Még 1 változás vagy fotó nincs a szerveren (1 elutasítva)', restore refuses. Discard triggers full rebuild (k6-torolt-foto.mjs verified).
- Javaslat: In torles('tranzakcio', id) delete that transaction's fotosor entries in the same IDB transaction; in fotokFeltoltese drop photos whose local transaction is deleted/missing or on a 409 'törölték'. Discarding a photo error should not require a full rebuild.

### R1-6 [magas] deploy.sh uploads the version-bumped sw.js before the changed assets, writes files in place, and --only-newer never repairs a truncated upload: a tablet can install the new SW with old, mixed or half-written modules cached
- Hely: `deploy.sh:75`
- Forgatókönyv: Change db.js and sync.js (rename an export), run ./deploy.sh. While assets/ is still uploading, the user foregrounds the PWA → reg.update() → v8 installs with new db.js and old/truncated sync.js → user taps 'Újratöltés' → module link error / SyntaxError → app stuck on 'Betöltés…' online and offline until another deploy. Clearing site data to recover destroys the unsynced outbox. An FTP drop mid-file leaves a truncated PHP endpoint across all later deploys.
- Javaslat: Exclude sw.js from the mirror and `put public/sw.js` only after the mirror succeeded; `set xfer:use-temp-file yes`; drop --only-newer (size+time comparison). Optionally embed per-file SHA-256 into sw.js and use Request integrity during install.

### R1-7 [közepes] Daily backup runs synchronously inside every sync request and builds the whole DB in memory; once data outgrows memory_limit the fatal error kills every sync response permanently (restore fails much earlier)
- Hely: `public/api/szinkron.php:53`
- Forgatókönyv: Measured with the real functions: ~4.7–5.4 MB extra per 1000 transactions for the daily backup; with memory_limit=128M a ~20–25k-transaction DB dies with 'Allowed memory size … exhausted … gzencode', and from that day every sync returns 500. Restore fails at ~11–12k transactions at 128M (~5k at 64M).
- Javaslat: Send the sync response first (fastcgi_finish_request or ignore_user_abort+flush), then back up. Stream the backup (unbuffered query, row-by-row into gzopen/gzwrite). Record the attempt time in utolso.json before starting. For restore: reuse prepared statements, batch inserts, compress the upload, check memory_limit/post_max_size up front.

### R1-8 [közepes] Server rollback detection relies only on 'ota_verzio > counter' and runs after the POST's own changes are applied, so a rolled-back or re-created/restored server DB often goes undetected and devices diverge permanently
- Hely: `public/api/_szinkron.php:615`
- Forgatókönyv: Tablet at verzio 12 with 10 transactions; server DB restored to counter 6. Tablet's next request is a POST with 6 offline expenses → counter 12, `12 > 12` false → ujraepites=false; tablet shows 16 transactions, server 10, forever (b_ujraepites.php, k7-visszaallitas.mjs). Fresh-DB restore: desktop at 202, restored counter 708 → no rebuild, desktop ends with 515 of 600 transactions and without a wallet (exp8_lemarado.php).
- Javaslat: Compare ota with the counter before applying a POST. Add a random database epoch/incarnation id (created with the schema, regenerated on restore and when the counter is below a high-water mark kept outside the DB in penzugy_adat/), return it in every sync response and force a rebuild when it changes.

### R1-9 [közepes] When 'ujraepites' fires, the client wipes its local copy without re-uploading, destroying the only remaining copy of records the server lost
- Hely: `public/assets/js/sync.js:137`
- Forgatókönyv: The host restores last night's DB dump. Today's 20 synced expenses exist only on the tablet. Next sync gets ujraepites=true → masolatTorlese() → rebuild from server: the 20 expenses are gone everywhere, with no prompt.
- Javaslat: Before clearing, queue all local records (master data first) into the outbox with their original modositva, or send a reconcile POST; at minimum ask the user and offer a JSON export of the local copy first.

### R1-10 [közepes] A pending rebuild (after discarding rejected changes, or an interrupted server rebuild) wipes the local copy before any network request, and again on every failed attempt, leaving an empty app offline
- Hely: `public/assets/js/sync.js:114`
- Forgatókönyv: Offline, the user taps 'Elutasított változások eldobása' (e.g. for a rejected photo). Local stores become empty; ujraepites stays true; Áttekintő shows 0 Ft, the recording form has no wallets/categories until the server is reachable (k4-ujraepites.mjs verified).
- Javaslat: Download the full snapshot into staging and swap in one transaction after the last page; at minimum wipe only after the first successful response. Disable discard while offline; avoid a full rebuild for a rejected photo.

### R1-11 [közepes] Discarding rejected changes while a sync round is running loses the rebuild flag, so the rejected local versions stay in IndexedDB
- Hely: `public/assets/js/sync.js:153`
- Forgatókönyv: An automatic sync is running; the user taps discard (button enabled during sync). The outbox entries are deleted but the local store keeps the refused edit; tablet balances differ from the server until some later full rebuild (stubbed simulation confirmed).
- Javaslat: Clear the flag right after masolatTorlese (or use an epoch counter); disable the discard button while syncing.

### R1-12 [alacsony] One malformed outbox entry (impossible date in modositva, or a lone UTF-16 surrogate from a truncated shop name) fails the whole sync request, is never marked rejected, and blocks all syncing for good
- Hely: `public/api/_szinkron.php:444`
- Forgatókönyv: User types a >100-unit shop search where an emoji straddles position 100 and taps '+ új boltként': every subsequent sync fails with 'Hibás JSON' (verified in node and php). Or a batch with modositva '2026-13-01T00:00:00.000Z' throws out of the per-change loop (e_ido.php).
- Javaslat: Range-check month/day (or createFromFormat) and turn parse failures into AdatHiba; catch Throwable per change. Client: truncate by code points (Array.from) and toWellFormed() before saving.

### R1-13 [magas] Category hierarchy invariant is not enforced (a category with children can become a subcategory; restore soft-deletes children but keeps szulo_id), yet restore re-validates every row including deleted ones, so a 3-level tree appears and every later backup becomes unrestorable
- Hely: `public/api/_szinkron.php:290`
- Forgatókönyv: Two devices: desktop adds 'Pékáru' under 'Élelmiszer'; stale tablet moves 'Élelmiszer' under 'Háztartás'; both accepted → 3 levels, Pékáru invisible. Or: backup B1 has 'Autó' under 'Közlekedés'; user makes 'Autó' main, adds 'Biztosítás', restores B1 (succeeds, Biztosítás soft-deleted with szulo_id=Autó). Every later backup restore then fails, on same and fresh server (exp1_kategoria.php, d_harom_szint.php).
- Javaslat: Reject giving a parent to a category with any children (including deleted), and tipus changes conflicting with children. In restore, apply only field validation to torolve=1 rows and validate the live hierarchy after all categories are written; tolerate/flatten existing bad chains so current backups remain restorable.

### R1-14 [magas] After a DB rollback/re-creation the daily backup overwrites today's good file with the older/empty state, in the same request that makes the tablet wipe its local copy
- Hely: `public/api/_mentes.php:125`
- Forgatókönyv: 7 expenses recorded today; today's file at counter 15. DB rolled back to counter 8. Tablet syncs: ujraepites → local wipe; napi_mentes sees 8 !== 15, rewrites penzugy-<today>.json.gz with counter 8 / 5 transactions (verified exp7_napi.php). The 7 expenses exist nowhere.
- Javaslat: If $jelenlegi < stored verzio, never overwrite: write under a distinct name, keep and exempt the previous daily file from retention, log it. Consider a DB incarnation id.

### R1-15 [közepes] Restore attempts (even failed ones) write a new safety backup and rotate out the oldest by count, so the one valuable pre-restore snapshot is lost after 5 attempts
- Hely: `public/api/_mentes.php:200`
- Forgatókönyv: User restores wrong file A (safety S1 holds today's 10 new transactions). Then tries file B 5 times (fails validation) or 5 other daily files. S1 is deleted (exp5_rotacio.php: 'S1 still exists? false'); today's 10 transactions are in no file.
- Javaslat: Validate first and delete the new safety file on failure; retain safety backups by age, or never delete the latest safety backup whose source state was not itself a restore result.

### R1-16 [közepes] A 2xx response with a non-JSON body (PHP warning with display_errors=On, captive portal, host error page) is treated as success: queued photo deleted unuploaded, sync loops 1000 times and reports success with verzio undefined, saved e-mail wiped, false 'Visszatöltve'
- Hely: `public/assets/js/api.js:21`
- Forgatókönyv: Host with display_errors=On and a full disk: sync responses start with 'Warning: file_put_contents()…' at status 200. One szinkron() call sends 1000 POSTs, ends hiba=null, meta verzio=undefined, outbox unchanged (run.mjs). Captive portal answering 200 HTML: queued receipt photo disappears from fotosor and is never stored (k3-nemjson.mjs); later offline start refused 'Az első belépéshez internetkapcsolat kell.'.
- Javaslat: Server: ini_set('display_errors','0') in _bootstrap.php, buffer/clean napi_mentes output. Client: treat non-JSON 2xx as an error in api(); require adat.csatolmany?.id === foto.id; validate Number.isInteger(adat.verzio) and eredmenyek length; stop when a round makes no progress; only store a non-empty e-mail; require numeric torolve in restore result.

### R1-17 [közepes] Cold start blocks on the en.php request with no timeout: on a weak/hanging network or hung host DB the app shows only 'Betöltés…' although a saved login and local data exist
- Hely: `public/assets/js/main.js:59`
- Forgatókönyv: At a checkout with one bar of signal the user opens the PWA to record a purchase; the shell loads instantly but stays on 'Betöltés…' until the request times out (k9-indulas.mjs: still pending after 3 s with a never-settling fetch).
- Javaslat: If a saved e-mail exists, start immediately as logged-in/offline and verify in the background (switch to login only on 401); add AbortSignal.timeout to api().

### R1-18 [közepes] Logout races with an in-flight sync round, which re-creates the just-deleted IndexedDB with meta 'verzio'=N, so after re-login older data is never downloaded
- Hely: `public/assets/js/main.js:83`
- Forgatókönyv: Tap Kilépés as the minute timer fires; GET ?ota_verzio=1234 is authenticated before revocation; DB deleted; response arrives and writes verzio=1234 to a new empty DB. Re-login: Áttekintő empty, no wallets/categories, list empty — looks like total data loss; user may re-enter data.
- Javaslat: Stop triggers before kilepes(), await or abort any running sync, use a generation counter/'deleting' flag that makes adatbazis() and egyKor writes abort; treat verzio>0 with empty stores as a rebuild.

### R1-19 [alacsony] Object URLs of recording-form photos are never revoked (unmount cleanup closes over the initial empty ujFotok)
- Hely: `public/assets/js/screens/rogzites.js:197`
- Forgatókönyv: Harness t-url.mjs: 2 photos added, form unmounted → 0 of 2 revoked. Over weeks without reload, tens of MB retained on a memory-constrained tablet, raising the risk of the renderer being killed.
- Javaslat: Keep the list in a ref updated on every render and revoke ref.current in the cleanup.

### R1-20 [közepes] Áttekintő wallet-group view: 'Tételek megnyitása' drops the group's wallets, so the list shows different items and totals than the figure it came from
- Hely: `public/assets/js/screens/attekinto.js:104`
- Forgatókönyv: Group 'Közös'={Közös bank}. t1 12 000 (Élelmiszer 10 000 + Háztartás 2 000) paid half from Közös bank; t2 8 000 Élelmiszer paid elsewhere. Card shows Élelmiszer 5 000; drill-down list shows −18 000 including t2 (reproduced).
- Javaslat: Pass tarcak of the group and add a proportional filter mode (csoportReszek) so the list total equals the card; at least label the difference.

### R1-21 [közepes] Deleting a tag promises 'A tételekről is lekerül' but only soft-deletes the tag: it still shows on items, in search and CSV, cannot be removed in the edit form, and is copied to new split rows
- Hely: `public/assets/js/screens/torzsadat/cimkek.js:55`
- Forgatókönyv: Delete #gyerek and confirm 'A tételekről is lekerül'. List/details still show '#gyerek', searching 'gyerek' still finds the items, CSV still lists it; opening an item shows no chip to remove, saving keeps it.
- Javaslat: On tag delete, re-save every referencing transaction without that id (or remove links server-side with version bump); otherwise drop deleted tag ids consistently in display, search, export and on save, and fix the confirm text.

### R1-22 [közepes] List filter can hold an active but invisible category selection (subcategory left after deselecting its main, other-type ids after switching Típus, archived ids from drill-down)
- Hely: `public/assets/js/screens/lista.js:205`
- Forgatókönyv: Select Rezsi, narrow to Áram, deselect Rezsi → no chip active but only Áram items shown. Select Élelmiszer then switch to Bevétel → 'Nincs a szűrőknek megfelelő tétel.' with no selected chip visible (reproduced).
- Javaslat: When deselecting a main, remove its subcategories; when the type changes, drop other-type ids; render any selected id without a visible chip as a removable chip.

### R1-23 [alacsony] Archived categories cannot be chosen in the list filter (archived wallets and shops can)
- Hely: `public/assets/js/screens/lista.js:204`
- Forgatókönyv: Archive 'Autó' after selling the car; Lista → 'Mind' → Kategóriák offers no 'Autó' chip, so last year's car costs cannot be totalled.
- Javaslat: Use archivalttal:true in the filter panel with archived chips marked, or add an 'archiváltak is' toggle.

### R1-24 [alacsony] osszegBeolvasas strips every dot, silently turning '12.5' into 125 (and rejects the app's own U+2212 minus sign)
- Hely: `public/assets/js/logic/penz.js:23`
- Forgatókönyv: Nyitó egyenleg '12.5' saves 125 with no error, skewing every balance of that wallet; 'Legalább 2.5' filters at 25; pasting '−45 000' from Áttekintő fails.
- Javaslat: Map U+2212/U+2013 to '-', accept plain digits or 3-digit groups separated by space/NBSP/dot, otherwise null.

### R1-25 [alacsony] List day-header total is partial for the day cut by the 150-item page limit
- Hely: `public/assets/js/screens/lista.js:88`
- Forgatókönyv: 151 × 100 Ft on one day: header −15 000 while the day totals −15 100 and the summary says 15 100 (reproduced; also lapozas.mjs).
- Javaslat: Compute day totals from the full talalatok and slice only rendered rows.

### R1-26 [alacsony] Deleting the remainder (first) row while another row is active: the promoted row's typed amount is discarded and keypad input goes into an invisible value
- Hely: `public/assets/js/screens/rogzites.js:159`
- Forgatókönyv: Végösszeg 18 450; '+ Bontás' Háztartás, type 4200; tap ✕ on Élelmiszer: Háztartás becomes 'maradék 18 450 Ft' and further typing has no visible effect.
- Javaslat: If the row becoming index 0 is active, switch aktiv to 'vegosszeg'; consider not offering ✕ on the remainder row.

### R1-27 [közepes] Choosing a shop auto-fills its default wallet/category even when archived, so new expenses are charged to archived wallets/categories
- Hely: `public/assets/js/screens/rogzites.js:121`
- Forgatókönyv: 'Régi OTP' is archived after a card change but is still Lidl's alap_tarca_id; every new Lidl expense is charged to it, the archived wallet goes negative and reappears, the real card is overstated (t-archivalt.mjs verified).
- Javaslat: Add !archivalt checks (and archived parent for subcategories); fall back to alapTarca / empty category; optionally flag archived defaults in the shop editor.

### R1-28 [alacsony] Áttekintő hides archived wallets with zero current balance even when they have future-dated items, so the 'jövőbeli' note is wrong
- Hely: `public/assets/js/screens/attekinto.js:26`
- Forgatókönyv: Archived 'Régi számla' (0 balance) has a future transfer of 500 to 'Bank'; overview shows future +500 although the net is 0 (reproduced).
- Javaslat: Also keep archived wallets with non-zero jovobeli, or compute jovobeli over all wallets.

### R1-29 [alacsony] Havi költés: expanding a main category shows no subcategory when all spending is in a single subcategory
- Hely: `public/assets/js/screens/attekinto.js:102`
- Forgatókönyv: Rezsi 12 000 all in Áram; expanding Rezsi shows no 'Áram 12 000 Ft' line.
- Javaslat: Render when length > 1 or the single entry is a real subcategory (id !== k.id).

### R1-30 [alacsony] Server-rejected records are labelled 'feltöltésre vár' in list, overview and details, and Settings cannot identify which record failed
- Hely: `public/assets/js/adat.js:28`
- Forgatókönyv: A transaction is rejected ('Hibás dátum'); its list row and details keep saying 'Feltöltésre vár' indefinitely, its amount stays in local balances but never reaches the server; the user cannot find which entry to fix.
- Javaslat: Return pending and rejected separately; show 'Elutasítva: <ok>' on rows/details and link Settings entries to the record.

### R1-31 [közepes] A receipt photo is silently lost if Mentés is tapped while the photo is still being processed
- Hely: `public/assets/js/screens/rogzites.js:204`
- Forgatókönyv: Take the receipt photo last and tap Mentés right away (prep 0.3–2 s): transaction saved, 'Kiadás mentve', 0 photos in fotosor (t-foto.mjs).
- Javaslat: Track pending photo preparations, show a placeholder and disable Mentés (or await pending promises and read the latest list from a ref).

### R1-32 [közepes] In portrait the sync-status pill overlaps the keypad's '0' key; tapping it navigates to Settings and discards the half-filled form
- Hely: `public/assets/css/app.css:219`
- Forgatókönyv: Tablet portrait, offline ('Offline' pill). Typing 18 450, one '0' tap lands low on the pill → Settings opens, the in-progress expense is discarded without confirmation.
- Javaslat: Hide or pointer-events:none the pill while the keypad is shown (or move it / raise keypad z-index); add a leave-guard for unsaved changes.

### R1-33 [közepes] Desktop: after 'Másik nap', focus stays on the invisible date input, so typed amount digits change the date (year not shown); file input similarly swallows keys
- Hely: `public/assets/js/components/datum-valaszto.js:26`
- Forgatókönyv: Desktop Chrome: click 'Másik nap', pick 8 Dec, type '2000' for the amount → datum becomes e.g. '2000-12-08', form shows 'dec. 8., péntek'; saved expense drops out of the current month. Years outside 1900–2200 produce a rejected 'Hibás dátum' change. Transfer form same.
- Javaslat: Blur the date/file input after change (tabindex=-1), add min and client-side range validation, show the year when not current.

### R1-34 [alacsony] Save/delete IndexedDB failures are unhandled: Mentés stays disabled forever, no message, and the transaction may be half saved
- Hely: `public/assets/js/screens/rogzites.js:199`
- Forgatókönyv: Storage nearly full: transaction stored, photo put throws; screen unchanged, button disabled; user cancels and re-records → duplicate expense, photo lost (t-hiba.mjs).
- Javaslat: try/catch/finally with an error message and setMentes(false); write transaction and photos in one IDB transaction.

### R1-35 [alacsony] Defaults from a mis-tapped or deselected shop stay in the form
- Hely: `public/assets/js/screens/rogzites.js:113`
- Forgatókönyv: Mis-tap 'MOL' (Üzemanyag / Céges kártya), then pick a shop without defaults or deselect: expense keeps Üzemanyag and Céges kártya (t-bolt2.mjs).
- Javaslat: When rows are still alapbol and the new shop has no default or is cleared, reset to kategoria_id null and alapTarca().

### R1-36 [alacsony] Editing a transaction of an archived/deleted shop: one tap on its chip removes the shop and it cannot be picked again
- Hely: `public/assets/js/components/bolt-valaszto.js:21`
- Forgatókönyv: Open an old expense of an archived shop, tap the chip: shop gone, search shows only '+ új boltként'; saving drops bolt_id (t-bolt3.mjs).
- Javaslat: Keep the originally loaded shop in the chip list after deselection, or include archived shops in search marked as archived.

### R1-37 [alacsony] '+ új boltként' can create duplicate shops (repeat taps during a slow write; exact name of an archived shop)
- Hely: `public/assets/js/components/bolt-valaszto.js:59`
- Forgatókönyv: During a large sync, tap '+ „Pék Józsi” új boltként' twice → two shops (harness: 'shops created: 2').
- Javaslat: Disable while in flight; match exact name against all non-deleted shops and offer reactivation for archived ones.

### R1-38 [alacsony] Transfer form: physical keys edit the amount even when the keypad is hidden
- Hely: `public/assets/js/screens/atvezetes.js:52`
- Forgatókönyv: Open a 50 000 Ft transfer, click a wallet chip, press Backspace twice → 500 Ft, saved on Mentés (t-atv2.mjs).
- Javaslat: Ignore keys while the keypad is hidden (via ref) or open it on first digit.

### R1-39 [alacsony] PIN lock: keys typed with focus inside the 'forgot PIN' box reach the recording/transfer form behind the lock
- Hely: `public/assets/js/components/pin-zar.js:75`
- Forgatókönyv: Focus on the help-box button, type 1234 → PIN dots empty, hidden expense amount becomes '1 234 Ft' (t-pin.mjs).
- Javaslat: Always stopPropagation; or have form listeners return when locked.

### R1-40 [alacsony] Editing and saving a transaction erases existing split-row notes (tetel.megjegyzes)
- Hely: `public/assets/js/logic/rogzites.js:98`
- Forgatókönyv: A transaction with a split-row note (from a restored backup) is opened, date changed, saved → note gone on server and in later backups.
- Javaslat: Carry megjegyzes through allapotRekordbol and tranzakcioRekord.

### R1-41 [közepes] Forgotten PIN plus any rejected/unsendable outbox item is a dead end: lock-screen 'Kilépés' refuses and the discard button is behind the lock
- Hely: `public/assets/js/main.js:79`
- Forgatókönyv: A photo of a deleted transaction is rejected; weeks later the user forgets the PIN: Kilépés always answers 'Még 1 változás … (1 elutasítva) …'. Only clearing site data helps, losing other unsent data.
- Javaslat: On the forgot-PIN path revoke the token but keep IndexedDB/outbox, show login, and clear the PIN only after password login; or offer discard (with warning) on the lock screen.

### R1-42 [közepes] PIN can be bypassed via the forgot-PIN logout and a Chrome-saved password on the login screen
- Hely: `public/assets/js/main.js:102`
- Forgatókönyv: Owner once saved the password in Chrome. Another person: lock screen → Elfelejtettem → Kilépés → pick saved credential → Belépés → full data re-downloaded, ~10 s, no PIN or typed password.
- Javaslat: On the post-forgot-PIN/401-with-PIN path require a typed password (reject autofill, drop autocomplete), warn in the PIN card, optionally notify on new-device login.

### R1-43 [alacsony] PIN does not protect the data GET endpoints: Chrome on the same tablet sends the session cookie to a typed API URL
- Hely: `public/api/_bootstrap.php:122`
- Forgatókönyv: App PIN-locked; someone opens Chrome on the tablet and enters https://domain/penzugy/api/mentes.php → full JSON backup downloads.
- Javaslat: Reject top-level navigations on data GETs (Sec-Fetch-Mode: navigate) or require the X-Requested-With header on GET too, sent from api() and fajlLetoltes().

### R1-44 [alacsony] 'Programverzió' and 'Service worker' rows misreport: a waiting version or an empty cache from a failed install is shown as installed
- Hely: `public/assets/js/sw-kliens.js:71`
- Forgatókönyv: A deploy leaves a FAJLOK file 404 so every install fails: Settings shows 'Programverzió: 8' and 'Service worker: igen' while v7 runs and no banner appears.
- Javaslat: Ask the controller for its VERZIO via postMessage, show 'nincs aktív SW' when controller is null, delete the cache on addAll failure.

### R1-45 [alacsony] Multiple windows: 'Újratöltés' in one window silently reloads all others (losing forms), and locking applies to one window only
- Hely: `public/assets/js/sw-kliens.js:41`
- Forgatókönyv: Desktop tab B has a half-filled expense; 'Újratöltés' in tab A reloads B, form lost. 'Zárolás most' in tab A leaves tab B open.
- Javaslat: Reload only the requesting window (sessionStorage flag), banner elsewhere; broadcast lock/unlock via BroadcastChannel or storage events.

### R1-46 [alacsony] Native confirm() dialogs block the idle lock indefinitely and leave the app content visible and the destructive action confirmable
- Hely: `public/assets/js/pin.js:136`
- Forgatókönyv: User taps Törlés, confirm dialog appears, user leaves; 20 min later data is still visible and anyone can press OK.
- Javaslat: Replace confirm() with an in-app dialog under the PIN overlay.

### R1-47 [közepes] Last-write-wins uses the raw device clock and does not make modositva monotonic per record, so edits/deletes from a device whose clock is behind are silently reverted
- Hely: `public/assets/js/db.js:80`
- Forgatókönyv: Tablet clock 3 min fast when a 10 000 Ft expense is synced; clock corrected; user changes it to 25 000 → after sync it is back to 10 000, nothing pending, no message (k5-ora.mjs). A desktop 3 min fast makes a later tablet delete lose.
- Javaslat: modositva = max(now (+ skew correction), prev.modositva + 1 ms); show a notice when a local edit is replaced by 'regebbi'.

### R1-48 [közepes] Server accepts any modositva up to year 9999, so one fast or wrong clock freezes records against all later edits
- Hely: `public/api/_szinkron.php:176`
- Forgatókönyv: Tablet clock one day (or one year) ahead; 20 transactions edited; afterwards every correction from correct clocks is silently reverted for that period (ido_be('9999-12-31T23:59:59.999Z') accepted).
- Javaslat: Clamp incoming modositva to server now + small tolerance or reject with a clear clock message; validate letrehozva too.

### R1-49 [alacsony] Restore stamps every row's modositva with server 'now': last-modified info lost, transfers reordered, and edits from a slightly slow device right after a restore are silently discarded
- Hely: `public/api/_mentes.php:232`
- Forgatókönyv: 30 s after a restore the user changes 5000 → 5500 on a tablet 60–90 s behind: 'regebbi', server keeps 5000, edit replaced (exp6_ora.php).
- Javaslat: Keep the backup's modositva; enforce restore precedence via a server-side restore version marker compared with the client's ota_verzio.

### R1-50 [alacsony] Overview balances and current month stay on yesterday's 'today' after midnight while the app remains open
- Hely: `public/assets/js/screens/attekinto.js:176`
- Forgatókönyv: Rent dated the 1st recorded on the 30th; PWA left on Áttekintő overnight; on the 1st the balance still excludes it and the monthly view shows last month.
- Javaslat: A 'today' hook with a midnight timer and visibilitychange refresh used by date-dependent screens.

### R1-51 [alacsony] Login lockout message and Retry-After overstate the wait (computed from last failure, while the window is sliding)
- Hely: `public/api/belepes.php:53`
- Forgatókönyv: Failures at 10:00, :03, :06, :09, :14 → told to wait 15 min at 10:14, but login works at 10:15:01.
- Javaslat: Compute from the k-th newest failure (OFFSET korlat-1).

### R1-52 [alacsony] PIN brute-force back-off can be skipped by moving the device clock forward
- Hely: `public/assets/js/pin.js:63`
- Forgatókönyv: Attacker holding the tablet moves Android clock forward after each lockout and keeps guessing without delays.
- Javaslat: Also store last-failure time and treat clock jumps as locked; force password logout after N failures.

### R1-53 [alacsony] Daily backup throttle has no trailing write, so changes from the end of a short session are in no backup until a later session
- Hely: `public/api/_mentes.php:128`
- Forgatókönyv: 10:00 first save backed up; 10:01–10:04 four more receipts throttled; app closed; DB lost overnight and restored from today's file → four receipts missing (and wiped from the tablet by ujraepites).
- Javaslat: Record a pending flag and flush it later (client follow-up sync or another endpoint), or drop the throttle and rewrite whenever the version changed.

### R1-54 [alacsony] Transfers are ordered by modositva instead of creation time, so editing one moves it within its day (list and CSV)
- Hely: `public/assets/js/logic/szures.js:190`
- Forgatókönyv: 09:00 withdrawal and 12:00 purchase; editing the transfer's note in the evening moves it above the purchase in list and CSV.
- Javaslat: Add letrehozva to atvezetes (migration, validation, client) and sort by it.

### R1-55 [alacsony] Settings shows the same clock skew with opposite signs in the sync card and in Rendszerállapot
- Hely: `public/assets/js/screens/beallitasok.js:137`
- Forgatókönyv: Tablet 120 s fast: card says '2 perccel siet', diagnostics shows '-120 mp'.
- Javaslat: Use one convention and label siet/késik.

### R1-56 [alacsony] Beállítások Fiók card keeps showing 'offline (a mentett belépéssel)' for the whole session
- Hely: `public/assets/js/screens/beallitasok.js:165`
- Forgatókönyv: App started offline; network returns and sync succeeds; Settings still says offline.
- Javaslat: Clear the flag after the first successful API response or derive from live status.

### R1-57 [alacsony] List filter section collapses when its last selected chip is deselected
- Hely: `public/assets/js/screens/lista.js:188`
- Forgatókönyv: Open 'Címkék', tap #gyerek then tap again: section closes under the finger.
- Javaslat: Keep open state in component state initialised from db > 0 and updated by onToggle.

### R1-58 [alacsony] Category master-data list opens on the expense type when an income category URL is loaded directly
- Hely: `public/assets/js/screens/torzsadat/kategoriak.js:20`
- Forgatókönyv: Reload on #/torzsadat/kategoriak?id=<income category>: expense tree shown, edited category not visible.
- Javaslat: Put ?tipus= in the URL or set the type in an effect once data loads.

### R1-59 [alacsony] Backup card shows 'Automatikus napi mentés: még nem volt' when the 5 newest server files are safety backups, and '…' forever if allapot.php fails
- Hely: `public/api/allapot.php:37`
- Forgatókönyv: 5 restore attempts in a day → card warns no daily backup although up to 30 exist; offline → '…' forever.
- Javaslat: Return the newest daily backup separately (filter before slicing) and handle request errors.

### R1-60 [közepes] Master-data forms have no in-flight guard: a double tap creates duplicate wallets, categories, shops or groups
- Hely: `public/assets/js/screens/torzsadat/kozos.js:59`
- Forgatókönyv: During a sync, double-tap Mentés on new wallet 'Bankkártya' with 100 000 opening balance → two wallets, Összesen +200 000.
- Javaslat: Disable while saving; generate the new id once when the form is created; catch and show errors.

### R1-61 [alacsony] CSV amount columns are not safely summable: Végösszeg repeated per split row, transfers in both amount columns, no sign
- Hely: `public/api/export.php:91`
- Forgatókönyv: A three-way split of 18 450 adds 55 350 to the Végösszeg sum; a 200 000 transfer and a 450 000 salary add to 'Bontás összege' like spending.
- Javaslat: Write Végösszeg only on the first split row (or add a transaction id), separate transfer amount column, add a signed amount column.

### R1-62 [alacsony] set_time_limit() is called unguarded in mentes.php; on hosts that disable it every restore fails with 500
- Hely: `public/api/mentes.php:38`
- Forgatókönyv: Host with disable_functions=set_time_limit: every 'Visszatöltés' returns 500 'Szerverhiba'; migration impossible.
- Javaslat: `if (function_exists('set_time_limit')) { @set_time_limit(300); }`

### R1-63 [közepes] A lost/stolen device's token cannot be revoked, and changing the password leaves every device logged in (rolling 90-day expiry)
- Hely: `bin/felhasznalo.php:71`
- Forgatókönyv: Tablet stolen; thief opens api/mentes.php in Chrome (shared cookie jar) and downloads the backup. Owner resets the password via `bin/felhasznalo.php --sql`; the thief's eszkoz_token row stays valid and keeps refreshing.
- Javaslat: Revoke all user tokens on password change (also in --sql output); add a device list / 'log out other devices' tool.

### R1-64 [közepes] In-webroot penzugy_adat fallback is protected only by one .htaccess (not written by PHP, ineffective on nginx/OpenLiteSpeed/AllowOverride None), and backups have guessable names plus a utolso.json index
- Hely: `public/api/_mentes.php:123`
- Forgatókönyv: FTP_ADAT_DIR=/public_html/penzugy/penzugy_adat on a host that ignores .htaccess (or config copied via FTP client without the dotfile): GET …/penzugy_adat/mentesek/utolso.json reveals the file name; downloading it yields the full financial history.
- Javaslat: Add unguessable names/subfolder, write deny .htaccess + index.html on folder creation, warn in allapot.php when the data folder is under DOCUMENT_ROOT, require explicit opt-in for the in-webroot fallback.

### R1-65 [közepes] open_basedir restricted to the webroot (the documented fallback case) makes the config probe emit a warning on every request; with display_errors on it breaks JSON and the login cookie
- Hely: `public/api/_bootstrap.php:25`
- Forgatókönyv: Host with open_basedir=/home/user/public_html and FTP_ADAT_DIR inside the webroot: every response starts with 'Warning: is_file(): open_basedir restriction in effect', login cookie never set, all API answers 'Érvénytelen válasz'.
- Javaslat: Skip/suppress probes outside open_basedir (@is_file or check ini), prefer an explicit configured path, and ini_set('display_errors','0') at the top of _bootstrap.php.

### R1-66 [alacsony] Login timing reveals whether an e-mail has an account (two bcrypt computations for unknown accounts vs one)
- Hely: `public/api/belepes.php:76`
- Forgatókönyv: Measured 167 ms vs 335 ms; one or two requests per candidate reveal the login address, which can then be locked out or targeted.
- Javaslat: Verify against a constant precomputed dummy hash with matching cost; no password_hash on the failure path.

### R1-67 [alacsony] Login lockout check and attempt insert are not atomic: parallel requests get far more than 5 guesses per 15 minutes
- Hely: `public/api/belepes.php:80`
- Forgatókönyv: 40 concurrent POSTs for the user's e-mail all read count 0 and are all checked; ~40 guesses per window instead of 5.
- Javaslat: Insert the attempt as failed before verifying and update on success, or serialise per e-mail with GET_LOCK.

### R1-68 [alacsony] HTTPS is never enforced: login accepts the password over plain HTTP and then silently fails because the cookie is Secure
- Hely: `public/api/belepes.php:14`
- Forgatókönyv: User opens http://domain/penzugy/ on public Wi-Fi: password sent in cleartext, login 'succeeds', first sync 401 'A belépés lejárt', repeat.
- Javaslat: Ship public/.htaccess with HTTPS redirect and HSTS; reject non-HTTPS logins except on localhost.

### R1-69 [alacsony] Receipt photos are cached privately for a year with 'immutable' and remain viewable from browser history after logout
- Hely: `public/api/csatolmany.php:60`
- Forgatókönyv: After logout on a shared desktop, the next person opens a csatolmany.php?id=… URL from history; Chrome serves it from cache without contacting the server.
- Javaslat: Send Clear-Site-Data: "cache" from kilepes.php, or serve photos with no-cache + validators.

### R1-70 [alacsony] Subfolder deployment gives no isolation: any other content on the same origin can read the API with the user's cookie and pass the CSRF/Origin checks
- Hely: `public/api/_bootstrap.php:141`
- Forgatókönyv: A stored XSS in a WordPress plugin at the domain root fetches /penzugy/api/szinkron.php?ota_verzio=0 and exfiltrates everything, or POSTs an empty backup to mentes.php to soft-delete all data.
- Javaslat: Deploy on a dedicated origin (subdomain) and document that nothing else may be hosted on the origin.

### R1-71 [alacsony] Cookie Path is derived from SCRIPT_NAME, which differs from the public URL under rewrite-based domain mapping, causing an endless login loop
- Hely: `public/api/_bootstrap.php:197`
- Forgatókönyv: Public /penzugy/api/belepes.php is internally /domainhu/penzugy/…; cookie set with Path=/domainhu/penzugy/; first sync 401 'A belépés lejárt', forever.
- Javaslat: Derive from REQUEST_URI path, allow an explicit cookie path in config, or use Path=/.

### R1-72 [alacsony] deploy.env is sourced as shell and the password is pasted into lftp's script text, so passwords containing $, backtick, backslash or double quote break deployment
- Hely: `deploy.sh:29`
- Forgatókönyv: FTP_PASS="Xk9$mQ2!pw" → './deploy.sh: deploy.env: line 3: mQ2: unbound variable' (reproduced); a password with " fails to log in/parse.
- Javaslat: Use single quotes in the template (or parse KEY=VALUE), pass the password via LFTP_PASSWORD and `open --env-password`.

