# Pénzügyi kezelő – fejlesztési terv Android tabletre

> **Történeti dokumentum.** A régi, PHP + MySQL alapú változathoz készült (a git-előzményekben: `php-valtozat` címke). 2026 decemberében a program átköltözött a GitHub Pages + Supabase párosra; a mostani felépítés: [FEJLESZTES.md](FEJLESZTES.md). Az itt leírt funkciók és döntések nagy része ma is érvényes, de a szerverre (PHP, MySQL, FTP) vonatkozó részek már nem.

> Ez a fájl egy új fejlesztési session indításához készült. Benne van a program célja, a technikai döntések, a felület, az adatmodell, az API és az ütemterv. A fejlesztést az „Ütemterv” fejezet 0. lépésével érdemes kezdeni.
>
> **2. változat (2026-11-26).** Az első változathoz képest: szerveroldali verziószámos szinkron, a tranzakció mint szinkronegység pontos szabályai, új segédtáblák (szinkronszámláló, belépési próbálkozások, sémaverzió), Preact + htm a felülethez, offline fotósor és tartós tárhely, CSRF-védelem, helyi fejlesztői környezet és egy új 0. lépés az ütemtervben.

## Kontextus

- Saját, személyes pénzügyi kezelő programot készítünk.
- **Fő motiváció:** a meglévő appok a fizetési mód szerint csoportosítanak. Itt egy vásárlást (egy blokkot) több kategóriára kell tudni bontani, pl. ugyanabból a bevásárlásból mennyi volt élelmiszer, háztartási cikk vagy drogéria.
- **Kért alapfunkciók:** költségvetési kategóriák, szűréshez hozzáadható címkék, több különálló tárca (együtt is megjeleníthetők), dátumválasztás, bolt/szolgáltatás választása.
- **Fő eszköz:** Android tablet.
- **Fejlesztési környezet:** PHP, saját webtárhely, telepítés FTP-vel. A fájloknak build-lépés nélkül, egy az egyben felmásolhatónak kell lenniük.

## Összefoglaló és fő döntés

A program telepíthető webappként (PWA) készül. A tableten saját ikonnal, teljes képernyőn, böngészősáv nélkül fut, a szerveroldal pedig PHP + MySQL a saját tárhelyen. Így marad a megszokott PHP-s fejlesztés és az FTP-s telepítés, az adatok a szerveren vannak, és internet nélkül is lehet rögzíteni: a tablet később szinkronizál.

A program lényege a bontásos rögzítés: egy blokk több kategóriára és több fizetési forrásra osztható.

| Megoldás | Mire jó | Miért nem ez az első választás |
| --- | --- | --- |
| **PWA + PHP/MySQL (javasolt)** | Ismert technológia, FTP-s telepítés, gépről is elérhető, offline rögzítés | HTTPS kell a tárhelyen |
| Csak a tableten tárolt webapp | Nem kell szerver | Ha törlődnek a böngészőadatok, minden elveszhet; más eszközről nem elérhető |
| Natív Android-app (Kotlin) | A legszorosabb rendszerintegráció | Teljesen új nyelv és eszközkészlet, APK-kezelés |
| Flutter / React Native | Egy kódból Android és iOS | Új technológia és build-folyamat; itt nem hoz annyit, amennyibe kerül |

Ha később mégis APK-s vagy Play Áruházas telepítés kell, a PWA újraírás nélkül becsomagolható Android-appba (Trusted Web Activity).

## Feltételezések és nyitott kérdések

A terv az alábbi feltételezésekre épül. Ha valamelyik nem igaz, csak az érintett rész változik.

- Egy felhasználó van, a fő eszköz egy Android tablet friss Chrome-mal.
- A tablet többnyire otthon, Wi-Fin van, de a rögzítésnek internet nélkül is működnie kell.
- A tárhely tud PHP 8.1-et (vagy újabbat) és MySQL 5.7+ vagy MariaDB 10.3+ adatbázist (a `DATETIME(3)` miatt), és van rajta HTTPS (vagy bekapcsolható ingyenes tanúsítvány). Az automatikus tesztek PHP 8.1, 8.3 és 8.4, valamint MariaDB 10.6, MariaDB 11.4 és MySQL 8.4 alatt futnak; ennél régebbi adatbázison a program nincs kipróbálva.
- Az alap pénznem a forint, a több pénznem a v3-ban jön.

Nyitott kérdések:

- [ ] Csak a tableten használod, vagy telefonról és gépről is? A verziószámos szinkron több eszközt is kezel, ez inkább a tesztelés mennyiségét érinti.
- [ ] Van HTTPS a tárhelyen, és lehet rajta ütemezett feladatot (cront) futtatni az automatikus mentéshez? Elérhető-e a `mysqldump`?
- [ ] Egyedül használod, vagy a háztartásban más is rögzít? Ha más is, a tranzakció kap egy `letrehozta` mezőt; teljes többfelhasználós szétválasztás nem kell.
- [ ] Inkább fekvő vagy álló helyzetben tartod a tabletet?
- [ ] Mekkora a tablet kijelzője (8, 10 vagy 11 hüvelyk feletti)?

A tájolás és a kijelzőméret csak a CSS-t érinti, az architektúrát nem.

## Architektúra

A program három részből áll: a tableten futó felületből, a tablet helyi adattárából, és a szerveren futó PHP API-ból a MySQL-adatbázissal.

```
ANDROID TABLET                                   SAJÁT TÁRHELY (HTTPS)
[Service worker]                                 [MySQL]  [Blokkfotók]
   | betölti az appot                               ^          ^
   v                                                |          |
[Felület: Preact + htm, CSS]                        +----+-----+
   | azonnali mentés                                     |
   v                         ---- feltöltés --->         |
[Helyi adattár: IndexedDB                           [PHP API: belépés,
 + kimenő sor + fotósor]     <--- változások ----    szinkron, export]
```

Mentéskor az adat először a tablet helyi adattárába kerül, a szerverre pedig a kimenő sorból jut el, amint van internet.

- **Felület:** egyoldalas app build-lépés nélkül, natív ES-modulokkal (`<script type="module">`), így a fájlok FTP-vel egy az egyben felmásolhatók. A komponensekhez **Preact + htm** (kb. 15 kB, JSX és build nélkül), az IndexedDB-hez az **idb** minikönyvtár, a grafikonokhoz a **Chart.js**. Mind helyben van, nem CDN-ről töltődik, hogy offline is működjön.
- **Service worker:** eltárolja az app fájljait, így a program internet nélkül is elindul. Élesben előbb a gyorsítótárból szolgál ki (gyors indulás gyenge hálózaton is), helyben (`localhost`) előbb a hálózatot kérdezi, hogy fejlesztés közben minden mentés azonnal látsszon. Az API-hívásokat soha nem tárolja. Új JS-fájlnál az `sw.js` `FAJLOK` listáját is bővíteni kell; ezt a `tests/sw-lista.test.mjs` ellenőrzi.
- **Helyi adattár (IndexedDB):** a törzsadatok (tárcák, kategóriák, boltok, címkék) és az utóbbi hónapok tranzakcióinak másolata, egy kimenő sor a még fel nem töltött változásokról, és egy külön fotósor.
- **PHP API + MySQL:** az adatok végleges helye, JSON-t fogad és ad vissza. Keretrendszer nélkül, PDO-val.

### Szinkronegységek

A szinkron nem táblánként, hanem egységenként dolgozik. Egy egység mindig teljes egészében utazik, és a szerver egy adatbázis-tranzakcióban menti.

| Egység | Mit tartalmaz |
| --- | --- |
| Tranzakció | `tranzakcio` + a bontássorai (`tranzakcio_tetel`) + a címkéik (`tetel_cimke`) + a fizetési sorai (`tranzakcio_fizetes`) |
| Tárcacsoport | `tarca_csoport` + a tagok listája (`tarca_csoport_tag`) |
| Minden más | Egy rekord: tárca, kategória, bolt, címke, átvezetés, csatolmány |

Módosításkor a szerver az egység gyereksorait törli, és a beküldött listából újra beszúrja. Ezért a gyerektábláknak nincs saját `modositva`, `torolve` és `szerver_verzio` mezője.

### A szinkron szabályai

1. Minden új rekord már a tableten egyedi azonosítót kap (`crypto.randomUUID()`), így az offline létrehozott tételek sem ütköznek a szerveren lévőkkel.
2. Mentéskor a változás először a helyi adattárba és a kimenő sorba kerül, a felület azonnal frissül.
3. **A szerver minden elfogadott változáshoz egy folyamatosan növekvő verziószámot ad** (`szerver_verzio`). A tablet azt jegyzi meg, melyik verzióig kapta meg a változásokat, és legközelebb csak az annál újabbakat kéri le. A kliens órája így nem számít: a később feltöltött offline tételt is minden eszköz megkapja.
4. Ha van internet, a kimenő sor feltöltődik, és a szerver ugyanabban a válaszban visszaküldi a tablet utolsó ismert verziója óta máshol történt változásokat.
5. Törlés helyett „törölve” jelölés kerül a rekordra, hogy a törlés is szinkronizálható legyen.
6. Ütközésnél (ugyanazt a rekordot két helyen módosították) a kliens által beállított `modositva` időbélyeg dönt: a későbbi módosítás nyer. A `modositva` csak erre való, a letöltés sorrendjét nem befolyásolja. A tablet a szinkronnál mért óraeltéréssel korrigálja (30 mp felett), és egy rekord új ideje mindig legalább 1 ms-mal későbbi az előzőnél. A szerver a 2 percnél jobban a jövőbe mutató időbélyeget a saját idejére cseréli, és a már eltárolt jövőbeli idő nem nyerhet.
7. A blokkfotók külön fotósorban várnak (Blobként az IndexedDB-ben), és csak akkor töltődnek fel, ha a hozzájuk tartozó tranzakciót a szerver már elfogadta.
8. Első indításkor az app meghívja a `navigator.storage.persist()` függvényt, hogy a Chrome helyhiány esetén se törölje a helyi adattárat a még fel nem töltött tételekkel együtt.
9. A szerver minden beküldött változásra egyenként válaszol:
   - `elfogadva`;
   - `regebbi`: a szerveren újabb vagy ugyanaz a változat van. Ilyenkor a válasz a szerver aktuális változatát is tartalmazza, és az kerül a tabletre;
   - `hibas`: érvénytelen adat, az okkal együtt;
   - `kesobb`: átmeneti szerverhiba, például zárolási időtúllépés. A változás a kimenő sorban marad, és a következő szinkron újraküldi.

   Az elutasított (`hibas`) változás megjelölve a kimenő sorban marad, és nem küldődik újra magától. A Beállításokban látszik, melyik tételről van szó (koppintásra megnyílik), és újrapróbálható vagy eldobható. Eldobás után teljes újraszinkron jön (lásd a 11. pontot).
10. A letöltött változás nem írja felül azt a rekordot, amelynek helyi változata még a kimenő sorban vár.
11. Minden adatbázisnak saját, véletlen azonosítója van (`szinkron_szamlalo.azonosito`), és a tablet minden kérésben elküldi, amelyiket ismeri. Visszaugrott a szerver, ha a tablet verziója nagyobb a számlálónál, vagy ha a számláló az adatmappában feljegyzett csúcsérték (`szinkron-csucs.json`) alá esett: ez utóbbi akkor történik, ha a tárhely egy régebbi adatbázis-mentést töltött vissza. Ilyenkor az adatbázis új azonosítót kap.
    - Ha a tablet más azonosítót ismer, vagy a szerver régebbi a tabletnél, a szerver nem dolgozza fel a feltöltött változásokat (`kesobb` választ adnak), és `ujraepites` jelzést küld.
    - A tablet ekkor nem törli a helyi másolatot. Minden helyi rekordot visszatesz a kimenő sorba az eredeti módosítási idejével: ahol a szerveren újabb változat van, az marad meg, ami pedig a szerverről elveszett, visszakerül. Ezután 0-tól mindent letölt.
    - A teljes letöltés végén csak az a helyi rekord törlődik, ami a szerveren nincs meg, és nem is vár feltöltésre.
    - Ugyanez a teljes újraszinkron (visszaküldés nélkül) fut le az elutasított változások eldobása után is.
    - A jelző egyedi érték, így egy közben futó szinkronkör nem törölheti.
    - A napi mentés visszaugrás után nem írja felül a mai, teljesebb fájlt: azt `penzugy-visszaugras-elott-…` néven megtartja.
    - A Beállításokból indított visszatöltés nem cserél azonosítót. Minden visszatöltött rekord új verziót és a visszatöltés idejét kapja módosítási időként, így a tabletek a rendes szinkronnal is megkapják.
    - A napi mentés a szinkronválasz elküldése után készül, és táblánként 500 soros adagokban, egyenesen a (tömörített) fájlba íródik: a memóriaigénye nem nő az adatmennyiséggel. A próbálkozás idejét előre rögzíti, így egy félbeszakadt mentés legfeljebb 10 percenként ismétlődik.
    - A visszatöltést az app gzip-pel tömörítve küldi (`X-Tomorites: gzip`), a szerver ha lehet 256 MB-ra emeli a memóriakorlátot, és ha a mentés biztosan nem férne bele, előre érthető hibát ad.
12. A letöltés lapozva történik (táblánként legfeljebb 500 rekord egy válaszban, `tobb: true` jelzéssel), egy konzisztens adatbázis-pillanatképből.
13. Kilépéskor előbb lefut a szinkron; ha marad fel nem töltött vagy elutasított változás, a kilépés nem történik meg. Kivétel az elfelejtett PIN: a PIN-zár képernyőjén ilyenkor „Kilépés mindenképp” is választható, megerősítés után (a fel nem töltött változások elvesznek). A kilépés előtt az automatikus szinkron leáll, a még futó kör befejeződik, és sikeres kilépés után a helyi adatbázis törlődik. Ha a helyi tár üres, a tablet a tárolt verziószámtól függetlenül 0-tól tölt le.
14. A szinkron indul belépéskor, helyi mentés után 1,5 másodperccel, a hálózat visszatérésekor, az app előtérbe kerülésekor és percenként, amíg az app látszik.
15. A kimenő sor típus szerinti sorrendben megy fel: tárca, tárcacsoport, kategória (a főkategória előbb), címke, bolt, tranzakció, átvezetés. Így a hivatkozott rekord előbb ér fel. Ha egy kérésen belül mégis előbb jön a hivatkozó, a szerver a kérés végén újrapróbálja.
16. A kategóriák kétszintűek: aminek alkategóriája van, az nem tehető más alá. Egy kategória típusa (kiadás/bevétel) létrehozás után nem változik. A törlést nem akasztja meg a szerkezet.
17. A tablet csak a szerver valódi válaszát fogadja el: a nem JSON 200-as választ (pl. egy wifi-bejelentkező oldalt) „nem érhető el”-nek veszi, és a szinkronválasz alakját is ellenőrzi.

## Tabletre szabott felület

Fekvő helyzetben a felület két panelt mutat, álló helyzetben egyet. A váltást a képernyő szélessége dönti el (CSS-töréspontok), így ugyanaz a kód telefonon is használható.

| Képernyő szélessége | Elrendezés | Navigáció |
| --- | --- | --- |
| 900 px felett (fekvő tablet) | Bal oldalt lista vagy szűrők, jobb oldalt részletek vagy űrlap | Keskeny ikonsáv a bal szélen |
| 600–900 px (álló tablet) | Egy oszlop, a részletek külön nézetben nyílnak | Alsó menüsor |
| 600 px alatt (telefon) | Egy oszlop, tömörebb sorok | Alsó menüsor |

Érintési szabályok:

- Minden gomb és sor legalább 48 × 48 px, köztük legalább 8 px hely.
- Legördülő menük helyett ikonos kategóriarács és címke-chipek, egy koppintással választhatók.
- Összegbevitelhez saját, nagy számbillentyűzet, mert a rendszerbillentyűzet eltakarná az űrlap nagy részét.
- Dátum: natív dátumválasztó, mellette „Ma” és „Tegnap” gyorsgomb.
- A leggyakoribb művelet, az „+ Új kiadás”, lebegő gombként a jobb alsó sarokban van, a hüvelykujj közelében.
- Sötét és világos téma, a rendszerbeállítást követve.
- Blokkfotó a tablet kamerájával; a kép mentés előtt a tableten kb. 1600 px-re kicsinyítődik.
- Az app ikonjának hosszú lenyomására gyorsmenü nyílik: „Új kiadás”, „Átvezetés” (a manifest `shortcuts` mezője).
- Új programverziónál „Új verzió elérhető – újratöltés” sáv jelenik meg; a váltás nem csendben történik, nehogy egy félig kitöltött űrlap elvesszen.

Képernyők az első verzióban:

| Képernyő | Mit tud |
| --- | --- |
| Áttekintő | Tárcaegyenlegek a választott tárcacsoportra, havi költés kategóriánként, utolsó 10 tétel, gyors „+” gomb |
| Új vagy szerkesztett kiadás | Bontásos rögzítés: fejléc, bontássorok, fizetési sorok |
| Bevétel | Ugyanaz az űrlap bevétel típussal |
| Átvezetés | Honnan, hova, összeg, dátum |
| Tranzakciólista | Szűrők: dátumtartomány, tárcák, kategória, címke, bolt, összeg, szöveg; fekvő módban a szűrőpanel mindig látszik |
| Tranzakció részletei | Bontások, fizetések, fotó, szerkesztés, törlés |
| Törzsadatok | Tárcák és tárcacsoportok, kategóriák (fő és al), boltok, címkék |
| Beállítások | Export, PIN-kód, téma, szinkron állapota (fel nem töltött tételek és fotók száma) |

## A bontásos rögzítés folyamata

Egy átlagos blokk rögzítése néhány koppintás. A végösszeg, a bontások és a fizetések egyezését a program folyamatosan ellenőrzi.

Vázlat: a rögzítő képernyő fekvő tableten (bal oldalt a fejléc és a számbillentyűzet, jobb oldalt a bontás- és fizetési sorok):

```
┌──────────────────────────────────────────────────────────────────────┐
│ Új kiadás                                        Mégse   [ Mentés ]  │
├───────────────────────────────┬──────────────────────────────────────┤
│ Végösszeg                     │ Bontás                         3 sor │
│ 18 450 Ft                     │ [ Élelmiszer (maradék)      11 250 ] │
│                               │ [ Háztartás                  4 200 ] │
│ Bolt                          │ [ Drogéria  #gyerek          3 000 ] │
│ (Lidl) (Spar) (MOL) (Keresés) │ [ + Bontás                         ] │
│                               │ Ellenőrzés: bontások = végösszeg     │
│ Dátum                         │                                      │
│ (Ma) (Tegnap) (Másik nap)     │ Fizetés                              │
│                               │ [ Bankkártya                15 000 ] │
│ [ 1 ] [ 2 ] [ 3 ]             │ [ Készpénz                   3 450 ] │
│ [ 4 ] [ 5 ] [ 6 ]             │ + Fizetés                            │
│ [ 7 ] [ 8 ] [ 9 ]             │                                      │
│ [00 ] [ 0 ] [Töröl]           │                                      │
└───────────────────────────────┴──────────────────────────────────────┘
```

Az Élelmiszer sor a maradékot kapja, így azt nem kell beírni.

1. **Végösszeg:** a nagy számbillentyűzeten beírod, pl. 18 450.
2. **Bolt:** a legutóbb használt boltok chipként látszanak, vagy kereshetsz. A bolt alapkategóriája és alap tárcája automatikusan kitöltődik: egy bontássor és egy fizetési sor, mindkettő a teljes összeggel.
3. **Bontás:** „+ Bontás”, kategória a rácsból, összeg. Az alapkategória sora mindig a maradékot mutatja és magától csökken, így az utolsó tételt nem kell beírni.
4. **Címkék:** soronként chipekkel (pl. #gyerek), vagy egyszerre az egész blokkra.
5. **Fizetés:** ha több tárcából fizettél, „+ Fizetés”, tárca, összeg. Itt is a maradék számolódik.
6. **Dátum, megjegyzés, fotó:** a dátum alapból a mai nap, a többi nem kötelező.
7. **Mentés.**

Ellenőrzések mentés előtt:

- A bontások összege és a fizetések összege is egyezik a végösszeggel. Eltérésnél a különbözet piros sávban látszik, és a mentés gomb nem aktív.
- Bontássor összege nem lehet 0 vagy negatív. A visszáru külön típus lesz a v2-ben.
- Minden bontássorhoz kötelező a kategória.
- Egy blokkon belül ugyanaz a kategória többször is szerepelhet, pl. eltérő címkével.

A maradékszámítás, az ellenőrzések és az egyenlegszámítás tiszta, DOM nélküli függvények a `logic/` mappában, így build nélkül, `node --test` paranccsal tesztelhetők.

## Adatmodell

A tranzakció a bontásaival, fizetéseivel és címkéivel együtt egy egységként mentődik és szinkronizálódik (lásd: Szinkronegységek). Így a szerver soha nem kap félkész blokkot.

Alapszabályok minden táblára:

- Az azonosító UUID (`CHAR(36)`), amit a tablet generál.
- Minden szinkronizált főtáblában van `modositva` időbélyeg (a kliens állítja, ütközéskezeléshez), `szerver_verzio` (a szerver állítja, letöltéshez) és `torolve` jelző.
- Az összegek egész számok (`BIGINT`) a pénznem legkisebb egységében: forintnál forint, eurónál cent. Lebegőpontos típus sehol. (JavaScriptben ez 2^53-ig pontos, ami bőven elég.)
- A séma számozott SQL-fájlokból épül (`sql/001_alap.sql`, `sql/002_…`), az aktuális állapotot a `sema_verzio` tábla mutatja.

```sql
-- Segédtáblák ---------------------------------------------------------

CREATE TABLE sema_verzio (
  verzio INT NOT NULL PRIMARY KEY,
  alkalmazva DATETIME NOT NULL
);

CREATE TABLE szinkron_szamlalo (        -- egyetlen sor, a globális verziószám
  ertek BIGINT NOT NULL
);
INSERT INTO szinkron_szamlalo VALUES (0);

-- Belépés ---------------------------------------------------------------

CREATE TABLE felhasznalo (
  id CHAR(36) PRIMARY KEY,
  email VARCHAR(190) NOT NULL UNIQUE,
  jelszo_hash VARCHAR(255) NOT NULL
);

CREATE TABLE eszkoz_token (             -- tartós belépés a tableten
  id CHAR(36) PRIMARY KEY,
  felhasznalo_id CHAR(36) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  eszkoz_nev VARCHAR(60),
  letrehozva DATETIME NOT NULL,
  utolso_hasznalat DATETIME NOT NULL,
  lejar DATETIME NOT NULL,
  visszavonva TINYINT(1) NOT NULL DEFAULT 0,
  UNIQUE KEY (token_hash),
  INDEX (felhasznalo_id)
);

CREATE TABLE belepes_probalkozas (      -- 5 hiba után 15 perc szünet
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(190) NOT NULL,
  ip VARCHAR(45) NOT NULL,
  idopont DATETIME NOT NULL,
  sikeres TINYINT(1) NOT NULL,
  INDEX (email, idopont), INDEX (ip, idopont)
);

-- Törzsadatok -----------------------------------------------------------

CREATE TABLE tarca (
  id CHAR(36) PRIMARY KEY,
  nev VARCHAR(60) NOT NULL,
  tipus ENUM('keszpenz','bankszamla','hitelkartya','megtakaritas','szep','egyeb') NOT NULL,
  penznem CHAR(3) NOT NULL DEFAULT 'HUF',
  nyito_egyenleg BIGINT NOT NULL DEFAULT 0,
  sorrend INT NOT NULL DEFAULT 0,
  archivalt TINYINT(1) NOT NULL DEFAULT 0,
  modositva DATETIME(3) NOT NULL,
  szerver_verzio BIGINT NOT NULL,
  torolve TINYINT(1) NOT NULL DEFAULT 0,
  INDEX (szerver_verzio)
);

CREATE TABLE tarca_csoport (            -- pl. Saját, Közös háztartás
  id CHAR(36) PRIMARY KEY,
  nev VARCHAR(60) NOT NULL,
  modositva DATETIME(3) NOT NULL,
  szerver_verzio BIGINT NOT NULL,
  torolve TINYINT(1) NOT NULL DEFAULT 0,
  INDEX (szerver_verzio)
);

CREATE TABLE tarca_csoport_tag (        -- a csoport egységének része
  csoport_id CHAR(36) NOT NULL,
  tarca_id CHAR(36) NOT NULL,
  PRIMARY KEY (csoport_id, tarca_id)
);

CREATE TABLE kategoria (
  id CHAR(36) PRIMARY KEY,
  nev VARCHAR(60) NOT NULL,
  szulo_id CHAR(36) NULL,               -- NULL = főkategória
  tipus ENUM('kiadas','bevetel') NOT NULL,
  ikon VARCHAR(40),
  szin CHAR(7),
  sorrend INT NOT NULL DEFAULT 0,
  archivalt TINYINT(1) NOT NULL DEFAULT 0,
  modositva DATETIME(3) NOT NULL,
  szerver_verzio BIGINT NOT NULL,
  torolve TINYINT(1) NOT NULL DEFAULT 0,
  INDEX (szerver_verzio)
);

CREATE TABLE bolt (
  id CHAR(36) PRIMARY KEY,
  nev VARCHAR(100) NOT NULL,
  alap_kategoria_id CHAR(36) NULL,
  alap_tarca_id CHAR(36) NULL,
  archivalt TINYINT(1) NOT NULL DEFAULT 0,
  modositva DATETIME(3) NOT NULL,
  szerver_verzio BIGINT NOT NULL,
  torolve TINYINT(1) NOT NULL DEFAULT 0,
  INDEX (szerver_verzio)
);

CREATE TABLE cimke (
  id CHAR(36) PRIMARY KEY,
  nev VARCHAR(40) NOT NULL,
  szin CHAR(7),
  modositva DATETIME(3) NOT NULL,
  szerver_verzio BIGINT NOT NULL,
  torolve TINYINT(1) NOT NULL DEFAULT 0,
  INDEX (szerver_verzio)
);

-- Tranzakciók -----------------------------------------------------------

CREATE TABLE tranzakcio (
  id CHAR(36) PRIMARY KEY,
  tipus ENUM('kiadas','bevetel') NOT NULL,
  datum DATE NOT NULL,
  bolt_id CHAR(36) NULL,
  vegosszeg BIGINT NOT NULL,
  megjegyzes TEXT,
  letrehozva DATETIME(3) NOT NULL,
  modositva DATETIME(3) NOT NULL,
  szerver_verzio BIGINT NOT NULL,
  torolve TINYINT(1) NOT NULL DEFAULT 0,
  INDEX (datum), INDEX (szerver_verzio)
);

CREATE TABLE tranzakcio_tetel (         -- a bontássorok, a tranzakció egységének része
  id CHAR(36) PRIMARY KEY,
  tranzakcio_id CHAR(36) NOT NULL,
  kategoria_id CHAR(36) NOT NULL,
  osszeg BIGINT NOT NULL,
  megjegyzes VARCHAR(255),
  sorrend INT NOT NULL DEFAULT 0,
  INDEX (tranzakcio_id), INDEX (kategoria_id)
);

CREATE TABLE tetel_cimke (              -- a tranzakció egységének része
  tetel_id CHAR(36) NOT NULL,
  cimke_id CHAR(36) NOT NULL,
  PRIMARY KEY (tetel_id, cimke_id)
);

CREATE TABLE tranzakcio_fizetes (       -- melyik tárcából mennyi; a tranzakció egységének része
  id CHAR(36) PRIMARY KEY,
  tranzakcio_id CHAR(36) NOT NULL,
  tarca_id CHAR(36) NOT NULL,
  osszeg BIGINT NOT NULL,
  INDEX (tranzakcio_id), INDEX (tarca_id)
);

CREATE TABLE atvezetes (
  id CHAR(36) PRIMARY KEY,
  datum DATE NOT NULL,
  honnan_tarca_id CHAR(36) NOT NULL,
  hova_tarca_id CHAR(36) NOT NULL,
  osszeg BIGINT NOT NULL,
  megjegyzes VARCHAR(255),
  modositva DATETIME(3) NOT NULL,
  szerver_verzio BIGINT NOT NULL,
  torolve TINYINT(1) NOT NULL DEFAULT 0,
  INDEX (szerver_verzio)
);

CREATE TABLE csatolmany (               -- blokkfotók
  id CHAR(36) PRIMARY KEY,
  tranzakcio_id CHAR(36) NOT NULL,
  fajlnev VARCHAR(100) NOT NULL,
  mime VARCHAR(40) NOT NULL,
  meret INT NOT NULL,
  letrehozva DATETIME(3) NOT NULL,
  modositva DATETIME(3) NOT NULL,
  szerver_verzio BIGINT NOT NULL,
  torolve TINYINT(1) NOT NULL DEFAULT 0,
  INDEX (tranzakcio_id), INDEX (szerver_verzio)
);
```

Új verziószám kérése mentéskor, az adatbázis-tranzakción belül (a sorzár miatt két egyidejű mentés sem kap azonos számot):

```sql
UPDATE szinkron_szamlalo SET ertek = LAST_INSERT_ID(ertek + 1);
SELECT LAST_INSERT_ID();
```

A tárca egyenlege nincs tárolva, hanem mindig számítódik: nyitó egyenleg + bevételek fizetési sorai − kiadások fizetési sorai + bejövő átvezetések − kimenő átvezetések (a törölt rekordok nélkül). Hitelkártyánál a negatív egyenleg a tartozás. A „Minden” nézet beépített, nem kell hozzá csoport.

## API-végpontok

Minden létrehozás, módosítás és törlés a szinkron-végponton keresztül megy. Ettől lesz kevés végpont, és ugyanaz az út működik online és offline rögzítésnél is.

| Végpont | Módszer | Mit csinál |
| --- | --- | --- |
| `/api/belepes.php` | POST | E-mail és jelszó (bekapcsolt kétlépcsős belépésnél a hitelesítő app kódja vagy tartalékkód is) alapján beléptet, és tartós eszköztokent ad. Kód nélkül, helyes jelszónál 401 és `kell_kod: true` |
| `/api/kilepes.php` | POST | Visszavonja az eszköztokent |
| `/api/ketlepcsos.php` | GET / POST | A kétlépcsős belépés állapota, bekapcsolása (jelszó → titok és QR-kód → az app első kódjával megerősítés → 10 tartalékkód), új tartalékkódok, kikapcsolás (jelszó + kód) |
| `/api/eszkozok.php` | GET / POST | A fiókba belépett eszközök listája; POST `{id}` egy másik eszközt, `{mindenMas: true}` minden más eszközt kiléptet (pl. elveszett tablet) |
| `/api/en.php` | GET | A belépett felhasználó adatai, vagy 401; az app ezzel dönti el, kell-e a belépő képernyő |
| `/api/allapot.php` | GET | Szerverállapot (PHP, bővítmények, adatbázis, HTTPS, óraeltérés), csak belépve |
| `/api/szinkron.php?ota_verzio=<szám>` | GET | Visszaadja az adott verzió óta történt összes változást (egységenként) és a legutóbbi verziószámot. `ota_verzio=0` a teljes adatbázist adja (első indítás, helyi adattár újraépítése) |
| `/api/szinkron.php` | POST | Fogadja a kimenő sort (`{ota_verzio, valtozasok: [{tipus, adat}]}`, legfeljebb 500 elem) és a tablet utolsó ismert verzióját; minden egységet a saját adatbázis-tranzakciójában ment, és tételenként visszaadja az eredményt (`elfogadva` / `regebbi` + aktuális változat / `hibas` + ok), valamint a közben máshol történt változásokat. A válaszban: `valtozasok` típusonként, `verzio`, `tobb`, `ujraepites`, `szerver_ido` (óraeltérés-figyelmeztetéshez) |
| `/api/csatolmany.php` | POST | Blokkfotó feltöltése multipart formában (`id`, `tranzakcio_id`, `letrehozva`, `fajl`), csak a szerveren már meglévő tranzakcióhoz (különben 409). Ugyanazzal az azonosítóval megismételve nem hiba, így a tablet nyugodtan újrapróbálhatja |
| `/api/csatolmany.php?id=<uuid>` | GET | Blokkfotó letöltése jogosultság-ellenőrzéssel |
| `/api/kimutatas.php` | GET | Összesítések kategória, címke, bolt vagy tárca szerint, tetszőleges időszakra |
| `/api/export.php?tol=&ig=` | GET | CSV-export a bontássorokkal, soronként egy bontás |
| `/api/mentes.php` | GET / POST | Teljes JSON-mentés letöltése, illetve visszatöltése |

Minden kéréshez kell az app saját `X-Requested-With: penzugy` fejléce, a GET-hez is: a böngésző címsorába beírt API-cím így nem ad ki adatot (pl. egy PIN-nel zárt tableten). Kivétel a blokkfotó letöltése, mert azt képként és új lapon is megnyitja az app. Jelszócserénél (`bin/felhasznalo.php`) minden eszköz kilép.

A szerver mentés előtt újra ellenőrzi a szabályokat (összegek egyezése, létező kategória és tárca). A tabletes ellenőrzés csak kényelmi funkció, nem védelem.

## Mappaszerkezet és telepítés

A teljes program FTP-vel, build-lépés nélkül telepíthető. A jelszavakat tartalmazó konfiguráció, a blokkfotók és a mentések a webgyökéren kívül vannak, így közvetlenül nem tölthetők le.

Helyi projekt (a Macen):

```
penzugy/
├── .github/workflows/tesztek.yml   GitHub Actions: minden feltöltéskor a tesztek.sh (PHP 8.1, 8.3 és 8.4; MariaDB és MySQL)
├── TERV.md
├── FEJLESZTES.md        a fejlesztői környezet beállítása
├── deploy.sh            FTP-feltöltés (lftp mirror), sw.js verzióemelés; csak GitHubon zöld commitot tölt fel
├── lehuzas.sh           a tárhely mentéseinek és blokkfotóinak letöltése a Macre (lftp mirror)
├── tesztek.sh           az összes teszt futtatása (PHP-szintaxis + tests/); ezt hívja a deploy.sh és a GitHub is
├── bin/
│   ├── migral.php       az sql/ még nem alkalmazott fájljainak futtatása
│   ├── felhasznalo.php  felhasználó létrehozása, jelszócsere, a kétlépcsős belépés vészkikapcsolása (--sql: phpMyAdminhoz)
│   └── deploy-env.sh    a deploy.env beolvasása (a deploy.sh és a lehuzas.sh közös része)
├── sql/
│   ├── 001_alap.sql     a fenti séma
│   ├── 002_alapadatok.sql  21 fő- és 24 alkategória (kiadás és bevétel), emoji ikonnal és színnel
│   ├── 003_adatbazis_azonosito.sql  az adatbázis saját azonosítója (visszaugrás felismerése)
│   └── 004_ketlepcsos.sql  kétlépcsős belépés: TOTP-titok, tartalékkódok, hibás kódok számlálása
├── tests/               ./tesztek.sh – a logic/ függvényei, az sw.js fájllistája és a szerveroldali (API-) tesztek
├── public/              → public_html/penzugy/
└── adat/                → penzugy_adat/
```

A szerveren:

```
public_html/penzugy/
├── index.html           importmap (preact, preact/hooks, htm), betölti a main.js-t
├── manifest.json        név, ikonok (192 és 512 px, maskable is), önálló ablak, gyorsmenü
├── sw.js                service worker, verziószámmal és fájllistával
├── assets/
│   ├── css/app.css
│   ├── js/
│   │   ├── main.js      indítás, belépés, képernyőválasztás az útvonal alapján
│   │   ├── router.js    hash alapú útválasztás (#/rogzites, #/lista/<id> …)
│   │   ├── html.js      htm + Preact sablonfüggvény
│   │   ├── api.js       API-hívások CSRF-fejlécekkel; 401-nél kiléptetés
│   │   ├── fiok.js      belépés, kilépés, offline indulás a mentett belépéssel
│   │   ├── sw-kliens.js service worker regisztrálása, frissítési sáv, programverzió
│   │   ├── helyi.js     localStorage apróságokhoz, hibatűrően
│   │   ├── online.js    hálózati állapot
│   │   ├── db.js        IndexedDB (idb): helyi másolat, kimenő sor, mentés/törlés, változásértesítés
│   │   ├── sync.js      szinkron menete, automatikus indítás, állapot, fotósor feltöltése
│   │   ├── adat.js      Preact hookok: useTipus, useKimenoKulcsok, useSzinkron
│   │   ├── foto.js      blokkfotó kicsinyítése (≤ 1600 px, JPEG 85%)
│   │   ├── pin.js       PIN-zár: PBKDF2-hash, hibás próbák utáni várakozás, tétlenségfigyelés
│   │   ├── mentes.js    mentés letöltése, beolvasása (.json vagy .json.gz), visszatöltése, CSV-export
│   │   ├── logic/       tiszta függvények, DOM nélkül (node --test)
│   │   │   ├── penz.js        forintformázás, összeg beolvasása
│   │   │   ├── rogzites.js    maradékszámítás, számbillentyűzet, ellenőrzés, rekord ↔ űrlap, dátumok, javaslatok
│   │   │   ├── szures.js      időszakok, szűrés (bontássor-, fizetésszintű összegekkel), összesítés, napi csoportok
│   │   │   ├── torzsadat.js   rendezés (magyar ábécé), kategóriafa, névellenőrzés, tárcatípusok, színek, ikonok
│   │   │   ├── egyenleg.js    tárcaegyenlegek, havi költés kategóriánként, arányos szétosztás csoportra
│   │   │   └── qr.js          QR-kód készítése (a hitelesítő app beállításához), külső könyvtár nélkül
│   │   ├── components/  navigáció, két panel, fejléc, ikonok, frissítési sáv, urlap.js (mezők, chipek,
│   │   │                szín-, ikonválasztó, kapcsoló), kategoria-racs.js, tarca-valaszto.js,
│   │   │                szambillentyuzet.js, bolt-valaszto.js, datum-valaszto.js, uzenet.js (visszajelzés),
│   │   │                pin-zar.js (zárképernyő)
│   │   └── screens/     belepes, attekinto (utolsó 10 tétel), rogzites, atvezetes, lista (szűrőpanellel),
│   │                    reszletek, beallitasok, biztonsag (mentés, export, kétlépcsős belépés, PIN kártyái),
│   │                    torzsadat.js + torzsadat/ (kategoriak, tarcak, csoportok, boltok, cimkek, kozos)
│   ├── lib/             preact 10.29.8, htm 3.1.1, idb 8.0.4 (később chart.js) – helyben, verziók a VERZIOK.txt-ben
│   └── icons/
└── api/
    ├── _bootstrap.php   adatbázis-kapcsolat, jogosultság, CSRF-ellenőrzés, JSON-válasz
    ├── _hitelesites.php próbálkozási korlát, TOTP-kód (RFC 6238), tartalékkódok
    ├── _szinkron.php    mezőszabályok, üzleti ellenőrzések, mentés verziószámmal, letöltés lapozva
    ├── _mentes.php      teljes JSON-mentés, napi automatikus mentés, visszatöltés
    ├── belepes.php
    ├── ketlepcsos.php
    ├── eszkozok.php
    ├── kilepes.php
    ├── en.php
    ├── allapot.php
    ├── szinkron.php
    ├── csatolmany.php
    ├── kimutatas.php
    ├── export.php
    └── mentes.php

penzugy_adat/            a webgyökéren kívül
├── config.php           adatbázis-hozzáférés (a repóban csak config.minta.php)
├── csatolmanyok/        blokkfotók
└── mentesek/            napi mentések (penzugy-ÉÉÉÉ-HH-NN.json.gz, a legutóbbi 30) és visszatöltés előttiek
```

Ha a tárhely nem enged a webgyökéren kívülre írni, a `penzugy_adat` mappa belülre kerül, egy minden hozzáférést tiltó `.htaccess` fájllal. Ezt és egy üres `index.html`-t a program magától is létrehozza, ha hiányzik, a Beállítások / Rendszerállapot pedig figyelmeztet, hogy az adatmappa a webgyökéren belül van. (Nginx-alapú tárhelyen a `.htaccess` nem hat, ott az adatmappának kívül kell lennie.)

### Helyi fejlesztés

Nem kell minden változtatás után FTP-zni.

- A Macen `php -S localhost:8000 -t public` és egy helyi MariaDB.
- A tablet USB-n, fejlesztői módban: `adb reverse tcp:8000 tcp:8000`. Így a tablet Chrome-jában a `localhost:8000` a Macen futó szerver. Ez biztonságos eredetnek számít, tehát a service worker és a `crypto.randomUUID()` HTTPS nélkül is működik.
- Hibakeresés a Mac Chrome-jából: `chrome://inspect`.

### Telepítés a tárhelyre

1. A tárhelyen bekapcsolod a HTTPS-t, létrehozod a MySQL-adatbázist, és phpMyAdminban sorban lefuttatod az `sql/` fájlokat. A felhasználót a Macen a `php bin/felhasznalo.php <e-mail> --sql` paranccsal készíted el, és a kiírt utasítást szintén phpMyAdminban futtatod.
2. Kitöltöd a `config.php` fájlt, és a többi fájllal együtt feltöltöd (`deploy.sh` vagy FTP-kliens).
3. A tableten Chrome-ban megnyitod a címet, és belépsz.
4. A Chrome menüjében az „Alkalmazás telepítése” vagy a „Hozzáadás a kezdőképernyőhöz” pontot választod. Innentől a program saját ikonnal, teljes képernyőn indul.
5. Frissítéskor a `deploy.sh` feltölti a változott fájlokat, és megemeli az `sw.js` verziószámát. A tablet a következő indításkor felajánlja az új verziót.

## Biztonság és adatmentés

Pénzügyi adatról van szó, ezért a belépés, a titkosított kapcsolat és a napi mentés már az első verzióba bekerül.

- **HTTPS:** csak titkosított kapcsolat. A service worker és a telepíthetőség HTTPS nélkül amúgy sem működik (kivéve a `localhost`-ot fejlesztéskor).
- **Jelszó:** `password_hash` és `password_verify`; 5 hibás próbálkozás után 15 perc szünet, a `belepes_probalkozas` tábla alapján.
- **Kétlépcsős belépés (bekapcsolható):** új eszközön a jelszó mellé egy hitelesítő app 6 jegyű kódja (TOTP, RFC 6238: HMAC-SHA1, 30 másodperc, ±30 mp óraeltérés) vagy egy egyszer használható tartalékkód (10 db, a szerveren csak SHA-256 hash-ük). Egy elfogadott kód másodszor nem jó. A hibás kódok a 15 perces korlátba is beleszámítanak, és fiókonként naponta legfeljebb 20 lehet, így a jelszót ismerő támadó sem próbálgathat. A bekapcsolás és az új tartalékkód jelszót, a kikapcsolás jelszót és kódot kér. A titkot a hitelesítő app QR-kódból olvassa be; a QR-kódot az app maga rajzolja, a titok nem megy külső szolgáltatáshoz.
- **Eszköztoken:** véletlen 32 bájt, a szerveren csak a SHA-256 hash-e tárolódik, és visszavonható. A lejárat gördülő: minden használattal (naponta legfeljebb egyszer) újra 90 napra tolódik, így csak a 90 napig nem használt eszköz lép ki magától. `HttpOnly`, `Secure`, `SameSite=Strict` sütiben utazik.
- **CSRF:** a `SameSite=Strict` mellett a szerver minden módosító kérésnél megköveteli az `X-Requested-With` fejlécet és a JSON tartalomtípust.
- **PIN-zár a tableten:** indításkor és 5 perc tétlenség után 4–6 jegyű PIN-kód. Ez csak a helyi felületet védi, ha más is használja a tabletet.
- **Adatbázis:** minden lekérdezés PDO prepared statementtel, minden kimenet escape-elve.
- **Feltöltött fotók:** csak JPEG, PNG vagy WebP (a tartalom alapján ellenőrizve, nem a kiterjesztés alapján), legfeljebb 5 MB, UUID-ből képzett fájlnévvel, a webgyökéren kívül.

Mentés:

- Napi automatikus mentés a `penzugy_adat/mentesek/` mappába, tömörített JSON-ban; a legutóbbi 30 marad meg. Cron és `mysqldump` nem kell hozzá: az adat csak szinkronnal változik, ezért a szinkron végén készül, ha az adat változott (naponta egy fájl, legfeljebb 10 percenként frissítve).
- Az appból bármikor letölthető egy teljes JSON-mentés, és vissza is tölthető. Hetente érdemes letölteni és máshol is eltenni; a Beállítások 7 nap után figyelmeztet.
- A mentés minden adattáblát tartalmaz (a törölt rekordokat is), fiókadatot, jelszó-hasht és eszköztokent nem. A blokkfotók fájljai nincsenek benne, azok a `csatolmanyok/` mappában maradnak.
- A tablet helyi adattára csak másolat: ha törlődik, egy `ota_verzio=0` szinkron visszaállítja. A még fel nem töltött változások és fotók számát a felület folyamatosan mutatja.

## Ütemterv: az első verzió

Kilenc lépés, mindegyik kipróbálható eredménnyel zárul. A sorrend azért ilyen, mert a szinkronnak a rögzítő űrlap előtt késznek kell lennie: utólag beleilleszteni sokkal több munka.

0. **Fejlesztői környezet:** projektmappa, helyi PHP-szerver és MariaDB, `adb reverse` a tablethez, `deploy.sh`, `config.minta.php`.
    - Kész, ha a tablet Chrome-jában megnyílik a Macen futó tesztoldal, és a `deploy.sh` feltölt egy próbafájlt a tárhelyre.
1. **Alapok:** HTTPS a tárhelyen, adatbázis, séma (`001_alap.sql`), `_bootstrap.php`, belépés, eszköztoken, próbálkozás-korlát.
    - Kész, ha a tableten be tudsz lépni, és a belépés újraindítás után is megmarad.
2. **App-váz és telepíthetőség:** `index.html`, Preact + htm, útválasztás, két- és egypaneles elrendezés, manifest, service worker, frissítési sáv.
    - Kész, ha a program telepíthető, saját ikonnal indul, és repülőgép-üzemmódban is betölt.
3. **Helyi adattár és szinkron:** `db.js`, `sync.js`, verziószámos szinkron-végpont, `storage.persist()`.
    - Kész, ha egy offline létrehozott próbarekord a net visszatérésekor megjelenik a szerveren, és fordítva; és egy rossz órájú eszközről feltöltött rekord is megérkezik.
4. **Törzsadatok:** tárcák, tárcacsoportok, kategóriák, boltok, címkék kezelése, előre feltöltött alapkategóriákkal (`002_alapadatok.sql`).
    - Kész, ha mindegyik létrehozható, szerkeszthető és archiválható.
    - Megvalósítva: tárca, kategória és bolt archiválható (rejtve a választókból, a régi tételeknél megmarad); a címke és a tárcacsoport törölhető, mert nincs archivált mezője. Az archivált főkategória az alkategóriáit is elrejti. Kategóriaikonként emoji szolgál (Androidon színes, nem kell ikonkészlet). Névütközést a felület jelez (kategóriánál típuson és szülőn belül). Sorrend-átrendezés még nincs: az új elem a lista végére kerül.
5. **Bontásos rögzítés:** számbillentyűzet, bontás- és fizetési sorok, maradékszámítás, ellenőrzések (tesztekkel), bevétel, blokkfotó a fotósorral.
    - Kész, ha egy háromfelé bontott, két tárcából fizetett blokk egy percen belül rögzíthető, offline készült fotóval együtt.
    - Megvalósítva: a terv példablokkja (18 450 Ft, három bontás, kártya + készpénz) böngészőben, kattintásokkal 59 mp alatt lett kész. Az első bontás- és fizetési sor a maradék; a bolt kiválasztása kitölti az alapkategóriát és -tárcát (amíg kézzel nem írod felül). Helyben új bolt is felvehető a keresőből. Gépen a számbillentyűk és a Backspace is működnek. Szerkesztés: `#/rogzites/<id>`, törlés gombbal. A fizetési soroknak nincs tárolt sorrendje, ezért betöltéskor a legnagyobb kerül előre (ő lesz a maradék). A fotó a mentéskor kerül a fotósorba, és a tranzakció elfogadása után töltődik fel. Még nincs: feltöltött fotó törlése, bontássor saját megjegyzése, visszáru (v2).
6. **Lista, szűrők, átvezetés:** tranzakciólista szűrőpanellel, részletnézet, szerkesztés, törlés, átvezetés.
    - Kész, ha bármely címkére és időszakra szűrve helyes az összeg.
    - Megvalósítva. Összeg-szabályok: kategóriára vagy címkére szűrve csak az egyező bontássorok számítanak (a listában „−3 000 Ft / 18 450 Ft” formában látszik); csak tárcára szűrve a tárcából fizetett rész; kategória + tárca esetén a tárca csak kiválaszt. Főkategória az alkategóriáival együtt szűr, alkategóriára szűkíthető. Az átvezetés nem kiadás és nem bevétel; tárcaszűrésnél a kiválasztott tárcák nettó változásaként jelenik meg. Szűrők: időszak (e hónap, előző hónap, 30 nap, idei év, mind, egyedi), típus, szöveg (ékezetfüggetlen), címkék, kategóriák, tárcák (tárcacsoporttal egy koppintással), boltok, összeghatár. A szűrők az app futása alatt megmaradnak. Ellenőrzés: a felület címke- és időszak-összegei egyeztek a szerveren SQL-lel számoltakkal (#gyerek: 8 000 / 2 500 / 10 500 / 17 500 Ft). Az átvezetés szerkesztése: `#/atvezetes/<id>`.
7. **Áttekintő és egyenlegek:** tárcaegyenlegek csoportonként, havi költés kategóriánként.
    - Kész, ha az egyenlegek egyeznek a valós banki és készpénzegyenleggel.
    - Megvalósítva. Az egyenleg a mai napig számol (a jövőbeli dátumú tételek külön jelzéssel). Tárcacsoport választható (megjegyzi), a havi költés ilyenkor csak a csoport tárcáiból fizetett részt mutatja, a bontássorok között arányosan, forintra pontosan elosztva (legnagyobb maradék módszer). Havi költés: hónapléptető, kiadás/bevétel, előző hónap összevetése, főkategóriánként sáv, kibontva az alkategóriák, és átkattintás a szűrt listára. Tárcára koppintva a lista arra a tárcára szűr. Az egyenleg a Törzsadatok → Tárcák listájában is látszik. Ellenőrzés: az egyenlegek és a havi összegek egyeztek a szerveren SQL-lel számoltakkal; a valós banki egyenleggel való egyeztetés élő adatokkal, a te dolgod. Ha eltérés van, a tárca nyitó egyenlegével vagy egy korrekciós tétellel igazítható (külön egyeztető funkció még nincs).
8. **Mentés és élesítés:** napi mentés, JSON-export és visszatöltés, PIN-zár, egy hét valós használat a tableten.
    - Kész, ha egy teljes visszatöltés hibátlanul helyreállítja az adatokat.
    - Megvalósítva (a valós használat még hátravan). Visszatöltéskor a szerver előbb elmenti a mostani állapotot, aztán egyetlen adatbázis-tranzakcióban ellenőrzi és beírja a mentést (bármilyen hibánál semmi nem változik); minden rekord új verziószámot kap, ami nincs a mentésben, törölt lesz, így a tablet a szokásos szinkronnal kapja meg az állapotot. A tablet csak üres kimenő sorral enged visszatölteni. Ugyanez az út visz át mindent a Macről a tárhelyre. CSV-export (Excelhez) időszakra, soronként egy bontássor. PIN-zár: 4–6 jegy, PBKDF2-hash a tableten, indításkor és 5 perc tétlenség után; 5 hibás próba után 30 mp-től duplázódó várakozás; elfelejtett PIN esetén kilépés és jelszavas belépés. Ellenőrzés: API-teszt (hibás mentés elutasítva változás nélkül, visszatöltés után a tablet megkapja a törléseket), böngészőben letöltés, .json.gz visszatöltés, zár, tétlenség, telefonméret; `tests/pin.test.mjs`.

## Későbbi verziók

A v2 a tervezést és a gyorsabb rögzítést hozza, a v3 a ritkábban kellő, de hasznos extrákat. Az adatmodell mindkettőhöz csak új táblákat kap (új számozott SQL-fájlokkal), a meglévők nem változnak.

| Verzió | Funkció | Részletek |
| --- | --- | --- |
| v2 | Költségvetés | Havi keret főkategóriánként, maradék átvitele, figyelmeztetés 80%-nál, fizetésnaptól fizetésnapig tartó időszak is |
| v2 | Félretétel az éves kiadásokra | Biztosítás, matrica, karácsony havi részletekre bontva |
| v2 | Ismétlődő tételek | Rezsi, előfizetések; függő tételként jelennek meg, egy koppintással jóváhagyhatók |
| v2 | Bolt-sablonok | A bolt szokásos bontása százalékban, egy koppintással alkalmazható |
| v2 | Banki CSV-import | Szabályalapú kategorizálás, duplikátumszűrés; az importált sor utólag bontható. A fájl a tablet Letöltések mappájából választható |
| v2 | Kimutatások | Címke-riport, boltok rangsora, idei és tavalyi hónap összevetése; fekvő módban grafikon és táblázat egymás mellett |
| v2 | Visszáru, jóváírás | Az eredeti tételhez kötve, a kategóriából vonódik le |
| v3 | Közös kiadások | Ki kivel osztozik, ki kinek tartozik, elszámolás |
| v3 | Termékszintű rögzítés | Termék, mennyiség, egységár; árváltozás boltonként |
| v3 | Garancia-figyelő | Lejárati dátum a blokkfotó mellett, emlékeztetővel |
| v3 | Több pénznem | Átszámolás a tranzakció napjának árfolyamán |
| v3 | Értesítések | Keret túllépése, esedékes számla; a telepített PWA Androidon tud értesítést fogadni |
| v3 | APK-csomag | Trusted Web Activity, ha a böngészős telepítés helyett alkalmazásfájl kell |
