# Fejlesztési lista (2026-12-10)

> **Történeti dokumentum.** A régi, PHP + MySQL alapú változathoz készült (a git-előzményekben: `php-valtozat` címke). 2026 decemberében a program átköltözött a GitHub Pages + Supabase párosra; a mostani felépítés: [FEJLESZTES.md](FEJLESZTES.md). Az itt leírt funkciók és döntések nagy része ma is érvényes, de a szerverre (PHP, MySQL, FTP) vonatkozó részek már nem.

Javasolt fejlesztések fontossági sorrendben. A hibák részletei a [HIBALISTA.md](HIBALISTA.md)-ben vannak (A1, B4…). A v2 és v3 funkciók leírása a [TERV.md](TERV.md) „Későbbi verziók” részében található.

**Jelölések**
- **Méret:**
  - kicsi: egy rövid munkamenet;
  - közepes: egy-két munkamenet;
  - nagy: több munkamenet, alapos teszteléssel.
- **Haszon:** ★ hasznos, ★★ érezhetően jobb, ★★★ sokat számít.

## Javasolt sorrend röviden

1. **v0.9 – Stabilizálás:** a hibák javítása és biztonsági háló az élesítés előtt. Amíg nincs valódi adat a szerveren, a hibák javítása olcsó és kockázatmentes.
2. **v1.0 – Élesítés:** tárhely, domain, egy hét valós használat a tableten.
3. **v1.1 – Kényelmi fejlesztések:** kis munka, nagy haszon. Főleg a bontásos rögzítést gyorsítják.
4. **v2 – Tervezés és gyorsabb rögzítés:** a TERV.md szerint.
5. **v3 – Extrák.**

## 1. v0.9 – Stabilizálás (élesítés előtt)

| # | Fejlesztés | Miért | Méret | Haszon |
|---|---|---|---|---|
| ✅ S1 | Az adatvesztést okozó hibák javítása (HIBALISTA A1–A9). | Valódi adat vész el, ha előjönnek. | nagy | ★★★ |
| ✅ S2 | **„Újrapróbálás” gomb** az elutasított tételekhez, és egy lista arról, melyik tétel akadt el (ma csak az „eldobás” van, és nehéz kideríteni, melyik tételről van szó). | A legtöbb adatvesztéses hiba ezen a zsákutcán múlik. | közepes | ★★★ |
| ✅ S3 | **Automata tesztek a szerveroldalra** (szinkron, visszatöltés, fotófeltöltés), külön teszt-adatbázison. | Ma csak a tableten futó számolásnak van tesztje, a súlyos hibák többsége viszont a szerveroldalon volt. A javítások ellenőrzéséhez is kell. | közepes | ★★★ |
| ✅ S4 | **Biztonságos feltöltés** (`deploy.sh`): feltöltés előtt lefutnak a tesztek, a `sw.js` megy fel utoljára, a fájlok ideiglenes néven érkeznek, a végén egy gyors ellenőrzés jön. | A félbeszakadt feltöltés miatt a tablet nem indulna (A7). | kicsi | ★★★ |
| ✅ S5 | **Mentések és blokkfotók lehúzása a Macre** egy paranccsal, FTP-n. | A blokkfotók nincsenek benne a JSON-mentésben: ha a tárhely elveszik, a fotók is. A Macen a Time Machine is elmenti őket. | kicsi | ★★★ |
| ✅ S6 | **Eszközök kezelése és jelszócsere** a Beállításokban: látszik, melyik eszköz van belépve, és egyenként kiléptethető. | Egy elveszett tablet ma nem léptethető ki (D1). | közepes | ★★ |
| ✅ S7 | A többi fontos hiba: B1, B4, B5, B6, C1, C2, C3. | Rossz számok és kezelési csapdák. | közepes | ★★ |
| ✅ S8 | **Automatikus ellenőrzés a GitHubon** (GitHub Actions): minden feltöltéskor lefutnak a tesztek. | Azonnal látszik, ha egy módosítás elront valamit. Privát repóhoz is van ingyenes keret. | kicsi | ★★ |
| ✅ S9 | **Kétlépcsős belépés** hitelesítő appal (Google / Microsoft Authenticator) és 10 tartalékkóddal, a Beállításokban kapcsolható. | Az app az interneten lesz elérhető: így a jelszó önmagában nem elég senkinek. | közepes | ★★★ |
| S10 | **Reszponzív átnézés:** telefonon, tableten és számítógépen minden képernyő jól használható. | Bármilyen eszközről meg akarod nyitni. | közepes | ★★ |

## 2. v1.0 – Élesítés

| # | Lépés | Ki csinálja |
|---|---|---|
| E1 | A tárhely és a domain megrendelése | te |
| E2 | Telepítés lépésről lépésre: HTTPS, adatbázis, beállítófájlok, első feltöltés, felhasználó, a kétlépcsős belépés bekapcsolása | együtt |
| E3 | **Próba-példány a tárhelyen:** külön aldomain (pl. `penzugy-teszt.…`) és a csomag második adatbázisa. Minden új verzió előbb ide kerül, és csak kipróbálás után az élesbe. | együtt |
| E4 | Az adatok áthozása a Macről (mentés letöltése, visszatöltése és a fotók átmásolása) | együtt |
| E5 | Tesztek a tableten: telepítés, offline mód, fotó, PIN, elforgatás | te, én segítek |
| E6 | **Egy hét valós használat.** Közben írd fel, mi zavar vagy lassú. Ebből lesz a v1.1 véglegesített listája. | te |
| E7 | A `v1.0` címke a GitHubon | én |

## 3. v1.1 – Kényelmi fejlesztések

| # | Fejlesztés | Miért | Méret | Haszon |
|---|---|---|---|---|
| K1 | **„Bontás később”:** a kasszánál elég a végösszeg és egy fotó. Otthon egy „Bontásra vár” lista mutatja ezeket a tételeket, és a bontás a felnagyított blokkfotó mellett történik (fekvő módban egymás mellett). | A program fő célja a bontás, de a boltban nincs idő rá. Így a papírblokkot sem kell megőrizni. | közepes | ★★★ |
| K2 | **Számológép a billentyűzeten:** „+” gomb, például `450+1290+899` egy bontássorba. | Egy kategóriához a blokkon több tétel tartozik, ma ezeket fejben kell összeadni. | kicsi | ★★★ |
| K3 | **Tétel másolása:** egy korábbi tételből új tétel lesz mai dátummal, ugyanazzal a bolttal és bontással. | Gyakran ismétlődő vásárlások. | kicsi | ★★ |
| K4 | **Törlés visszavonása:** a megerősítő ablak helyett egy „Tétel törölve – Visszavonás” sáv jelenik meg. | Gyorsabb és biztonságosabb. A megerősítő ablak a PIN-zárat is feltartja. | kicsi | ★★ |
| K5 | **Gyakoriság szerinti sorrend:** rögzítéskor a legtöbbet használt kategóriák és boltok kerülnek előre (vagy kézzel rendezhetők). | Kevesebb görgetés, gyorsabb rögzítés. | kicsi | ★★ |
| K6 | **Egyenleg-egyeztetés:** beírod, mennyit mutat a bank, az app kiszámolja az eltérést, és felajánl egy korrekciós tételt. | Havi ellenőrzéshez. A terv már említi, hogy hiányzik. | kicsi | ★★ |
| K7 | **Mentett szűrők:** például „#gyerek – idei év” egy koppintással. | A gyakori kérdésekre azonnali válasz. | kicsi | ★★ |
| K8 | Feltöltött blokkfotó törlése és cseréje. | Az elrontott fotó ma nem cserélhető. | közepes | ★★ |
| K9 | A bontássor saját megjegyzése (például „ajándék”). | Egyben megszűnik egy apró hiba: ma szerkesztéskor törlődne a megjegyzés (R1-40). | kicsi | ★ |

## 4. v2 – Tervezés és gyorsabb rögzítés

A javasolt sorrend:

| # | Funkció | Miért ebben a sorrendben | Méret |
|---|---|---|---|
| V1 | Ismétlődő tételek (rezsi, előfizetések) | Minden hónapban időt spórol, és a jövőbeli egyenleg is pontosabb lesz. | közepes |
| V2 | Bolt-sablonok (a bolt szokásos bontása) | A gyakori boltoknál a bontás egy koppintás. | közepes |
| V3 | Kimutatások grafikonnal | Megválaszolja, hova megy el a pénz: havi alakulás, címkék, boltok rangsora. | közepes–nagy |
| V4 | Költségvetés (havi keret, 80%-os figyelmeztetés) | Az előző három után már van mihez viszonyítani. | nagy |
| V5 | Félretétel az éves kiadásokra | A költségvetésre épül. | közepes |
| V6 | Visszáru, jóváírás | Ritkább, de ma nincs rá jó megoldás. | közepes |
| V7 | Banki CSV-import | Kártyás fizetéseknél sokat spórol, de bankonként más a formátum, ezért ez a legtöbb munka. | nagy |

## 5. v3 – Extrák

A terv szerint: közös kiadások, termékszintű rögzítés, garancia-figyelő, több pénznem, értesítések, APK-csomag. Ezekről a v2 után érdemes újra dönteni.

## 6. Folyamatos karbantartás

| # | Teendő | Miért | Méret |
|---|---|---|---|
| M1 | A napi mentés részletekben íródjon (ne egyben a memóriában). | Évek múlva, sok tételnél a tárhely memóriakorlátja miatt leállna (HIBALISTA E). | közepes |
| M2 | A szerver hibanaplója a Rendszerállapotban. | Tárhelyhiba esetén FTP nélkül is látszik, mi történt. | kicsi |
| M3 | Változásnapló (`VALTOZASOK.md`) verziónként. | Visszakereshető, melyik verzióban mi változott. | kicsi |
| M4 | Évente: a beépített könyvtárak (Preact, htm, idb) frissítése. | Biztonsági és hibajavítások miatt. | kicsi |

## A javaslatom most

1. **Először az S1–S5:** az adatvesztéses hibák, az „Újrapróbálás” gomb, a szerveroldali tesztek, a biztonságos feltöltés és a mentés a Macre. Ezekkel lesz biztonságos valódi adatot rábízni a programra.
2. **Utána élesítés (v1.0),** amint megvan a tárhely.
3. **Az élesítés után elsőként a K1 és a K2:** ezek a program fő célját, a bontásos rögzítést teszik sokkal gyorsabbá.
