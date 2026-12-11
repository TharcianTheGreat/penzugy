<?php
/**
 * Teljes adatmentés JSON-ban, és visszatöltése.
 *
 * A mentés minden adattáblát tartalmaz, a törölt rekordokat is (egy régi tétel hivatkozhat
 * törölt boltra vagy tárcára). Fiókadatot, jelszó-hasht és eszköztokent nem tartalmaz,
 * és a blokkfotók fájljait sem: azok a szerveren, a csatolmanyok/ mappában maradnak.
 *
 * Visszatöltéskor minden rekord új verziószámot kap, és ami a mentésben nincs, törölt lesz.
 * Így a tablet a szokásos szinkronnal kapja meg a visszaállított állapotot.
 */
declare(strict_types=1);

require_once __DIR__ . '/_szinkron.php';

const MENTES_FORMATUM = 'penzugy-mentes';
const MENTES_FORMATUM_VERZIO = 1;
const NAPI_MENTES_MEGTART = 30;      // ennyi napi mentés marad meg (naponta legfeljebb egy fájl)
const ELOTTE_MENTES_MEGTART = 5;     // visszatöltés előtti biztonsági mentések
const NAPI_MENTES_SZUNET_MP = 600;   // a napi fájl legfeljebb 10 percenként íródik újra

/** Visszatöltési sorrend: előbb amire hivatkoznak, utána ami hivatkozik. */
const MENTES_SORREND = ['tarca', 'kategoria', 'cimke', 'bolt', 'tarca_csoport', 'tranzakcio', 'atvezetes', 'csatolmany'];

function mentes_mappa(): string
{
    $mappa = adat_mappa() . '/mentesek';
    if (!is_dir($mappa) && !mkdir($mappa, 0750, true) && !is_dir($mappa)) {
        throw new RuntimeException('A mentések mappája nem hozható létre');
    }
    return $mappa;
}

function helyi_ido(): DateTimeImmutable
{
    return new DateTimeImmutable('now', new DateTimeZone('Europe/Budapest'));
}

// Mentés ----------------------------------------------------------------------------------

/**
 * A visszatöltendő kategóriák sorrendje: minden szülő a gyerekei előtt, ha benne van a mentésben
 * (a mentés azonosító szerint rendez, így egy alkategória a szülője elé kerülhet).
 * Ami után nem lehet a szülőjét elhelyezni (hiányzik vagy kör), a végére kerül.
 */
function kategoriak_szulo_elott(array $lista): array
{
    $kesz = [];
    $eredmeny = [];
    while ($lista) {
        $maradek = [];
        foreach ($lista as $elem) {
            $szulo = $elem[0]['szulo_id'];
            if ($szulo === null || isset($kesz[$szulo])) {
                $eredmeny[] = $elem;
                $kesz[$elem[0]['id']] = true;
            } else {
                $maradek[] = $elem;
            }
        }
        if (count($maradek) === count($lista)) {
            return [...$eredmeny, ...$maradek];
        }
        $lista = $maradek;
    }
    return $eredmeny;
}

/** Ennyi sort olvas be egyszerre a mentés; így a memóriahasználat nem nő az adatmennyiséggel (E1). */
const MENTES_ADAG = 500;

function json_szoveg(mixed $ertek): string
{
    return json_encode($ertek, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
}

/**
 * A teljes adatállomány kiírása egy konzisztens pillanatképből, darabonként: a $ir függvény kapja
 * a JSON egymás utáni darabjait. A táblákat adagokban olvassa (azonosító szerint lapozva), így
 * sok ezer tételnél sem kell az egész adatbázist egyszerre a memóriában tartani.
 * Ha a hívó már nyitott tranzakciót ($sajat_tranzakcio = false, pl. a visszatöltés zárolt
 * állapotában), abban olvas.
 *
 * @param callable(string): void $ir
 * @return array{szerver_verzio: int, darabszam: array<string, int>}
 */
function mentes_kiirasa(PDO $pdo, callable $ir, bool $sajat_tranzakcio = true): array
{
    if ($sajat_tranzakcio) {
        $pdo->exec('START TRANSACTION WITH CONSISTENT SNAPSHOT');
    }
    try {
        $verzio = (int) $pdo->query('SELECT ertek FROM szinkron_szamlalo')->fetchColumn();
        $sema = (int) $pdo->query('SELECT MAX(verzio) FROM sema_verzio')->fetchColumn();
        $fej = json_szoveg([
            'formatum' => MENTES_FORMATUM,
            'formatum_verzio' => MENTES_FORMATUM_VERZIO,
            'sema_verzio' => $sema,
            'szerver_verzio' => $verzio,
            'keszult' => gmdate('Y-m-d\TH:i:s\Z'),
        ]);
        $ir(substr($fej, 0, -1) . ',"adatok":{');
        $darabszam = [];
        foreach (MENTES_SORREND as $n => $tipus) {
            $ir(($n ? ',' : '') . json_szoveg($tipus) . ':[');
            $db = 0;
            $utolso = '';
            $st = $pdo->prepare("SELECT * FROM `$tipus` WHERE id > ? ORDER BY id LIMIT " . MENTES_ADAG);
            do {
                $st->execute([$utolso]);
                $sorok = $st->fetchAll();
                $st->closeCursor();
                $darab = '';
                foreach (gyerekek_betoltese($pdo, $tipus, $sorok) as $sor) {
                    $darab .= ($db++ ? ',' : '') . json_szoveg(sor_kimenet($tipus, $sor));
                }
                if ($darab !== '') {
                    $ir($darab);
                }
                if ($sorok) {
                    $utolso = $sorok[count($sorok) - 1]['id'];
                }
            } while (count($sorok) === MENTES_ADAG);
            $ir(']');
            $darabszam[$tipus] = $db;
        }
        $ir('},"darabszam":' . json_szoveg($darabszam) . '}');
        if ($sajat_tranzakcio) {
            $pdo->exec('COMMIT');
        }
    } catch (Throwable $e) {
        if ($sajat_tranzakcio) {
            $pdo->exec('ROLLBACK');
        }
        throw $e;
    }
    return ['szerver_verzio' => $verzio, 'darabszam' => $darabszam];
}

/**
 * A teljes mentés fájlba írása (tömörítve, ha a tárhelyen van zlib), átmeneti fájlon keresztül,
 * hogy félbeszakadt írás ne hagyjon sérült mentést.
 *
 * @return array{szerver_verzio: int, darabszam: array<string, int>}
 */
function mentes_fajlba(PDO $pdo, string $fajl, bool $sajat_tranzakcio = true): array
{
    $gz = function_exists('gzopen');
    $atmeneti = $fajl . '.tmp';
    $f = $gz ? gzopen($atmeneti, 'wb6') : fopen($atmeneti, 'wb');
    if ($f === false) {
        throw new RuntimeException('A mentés nem írható: ' . basename($fajl));
    }
    try {
        $eredmeny = mentes_kiirasa($pdo, function (string $darab) use ($f, $gz, $fajl): void {
            $irt = $gz ? gzwrite($f, $darab) : fwrite($f, $darab);
            if ($irt !== strlen($darab)) {
                throw new RuntimeException('A mentés nem írható (betelt a tárhely?): ' . basename($fajl));
            }
        }, $sajat_tranzakcio);
        $lezarva = $gz ? gzclose($f) : fclose($f);
        $f = null;
        if (!$lezarva || !rename($atmeneti, $fajl)) {
            throw new RuntimeException('A mentés nem írható: ' . basename($fajl));
        }
    } catch (Throwable $e) {
        if ($f) {
            $gz ? gzclose($f) : fclose($f);
        }
        @unlink($atmeneti);
        throw $e;
    }
    @chmod($fajl, 0640);
    return $eredmeny;
}

function mentes_kiterjesztes(): string
{
    return function_exists('gzopen') ? '.json.gz' : '.json';
}

/** A minta szerinti fájlokból csak a legújabb $megtart darab marad. */
function regi_mentesek_torlese(string $minta, int $megtart): void
{
    $fajlok = glob(mentes_mappa() . '/' . $minta) ?: [];
    rsort($fajlok, SORT_STRING); // a dátum a fájlnévben van, így a név szerinti sorrend időrend
    foreach (array_slice($fajlok, $megtart) as $fajl) {
        @unlink($fajl);
    }
}

/**
 * Napi automatikus mentés, a szinkron végén hívva: ha az adat változott az utolsó mentés óta,
 * a mai fájl elkészül vagy frissül (legfeljebb 10 percenként). Cron nem kell hozzá, mert
 * az adat is csak szinkronnal változik. Hiba esetén csak naplóz, a szinkront nem akasztja meg.
 */
function napi_mentes(PDO $pdo): void
{
    try {
        $mappa = mentes_mappa();
        $allapot_fajl = $mappa . '/utolso.json';
        $allapot = is_file($allapot_fajl) ? json_decode((string) file_get_contents($allapot_fajl), true) : null;
        $jelenlegi = (int) $pdo->query('SELECT ertek FROM szinkron_szamlalo')->fetchColumn();
        $nev = 'penzugy-' . helyi_ido()->format('Y-m-d') . mentes_kiterjesztes();

        if (is_array($allapot) && ($allapot['verzio'] ?? null) === $jelenlegi && is_file($mappa . '/' . ($allapot['fajl'] ?? ''))) {
            return; // semmi nem változott
        }
        if (is_array($allapot) && ($allapot['fajl'] ?? '') === $nev && time() - (int) ($allapot['ido'] ?? 0) < NAPI_MENTES_SZUNET_MP) {
            return; // ma már volt mentés az elmúlt percekben
        }

        // Két egyszerre futó kérés ne írja ugyanazt a fájlt.
        $zar = fopen($mappa . '/.zar', 'c');
        if ($zar === false || !flock($zar, LOCK_EX | LOCK_NB)) {
            return;
        }
        try {
            // Visszaugrott a számláló (a tárhely régebbi adatbázist töltött vissza, vagy új adatbázis
            // lett): a mai fájl a korábbi, teljesebb állapotot őrzi. Nem írjuk felül, hanem
            // külön néven megtartjuk (ezt az automatikus takarítás sem törli).
            $allapot = is_file($allapot_fajl) ? json_decode((string) file_get_contents($allapot_fajl), true) : null;
            if (is_array($allapot) && is_int($allapot['verzio'] ?? null) && $allapot['verzio'] > $jelenlegi
                && ($allapot['fajl'] ?? '') === $nev && is_file($mappa . '/' . $nev)) {
                $megorzott = 'penzugy-visszaugras-elott-' . helyi_ido()->format('Y-m-d-His') . mentes_kiterjesztes();
                if (!rename($mappa . '/' . $nev, $mappa . '/' . $megorzott)) {
                    throw new RuntimeException('A mai mentés nem nevezhető át');
                }
                error_log("[penzugy] a számláló visszaugrott ({$allapot['verzio']} → $jelenlegi), a mai mentés megőrizve: $megorzott");
            }
            // A próbálkozás idejét előre rögzítjük: ha a mentés közben a PHP leállna (pl. memória- vagy
            // időkorlát), a következő kérések ne kezdjék újra azonnal, csak 10 perc múlva.
            file_put_contents($allapot_fajl, json_encode([
                'fajl' => $nev,
                'verzio' => is_array($allapot) ? ($allapot['verzio'] ?? null) : null,
                'ido' => time(),
                'folyamatban' => true,
            ]), LOCK_EX);
            $mentes = mentes_fajlba($pdo, $mappa . '/' . $nev);
            file_put_contents($allapot_fajl, json_encode([
                'fajl' => $nev,
                'verzio' => $mentes['szerver_verzio'],
                'ido' => time(),
            ]), LOCK_EX);
            regi_mentesek_torlese('penzugy-[0-9]*.json*', NAPI_MENTES_MEGTART);
        } finally {
            flock($zar, LOCK_UN);
            fclose($zar);
        }
    } catch (Throwable $e) {
        error_log('[penzugy] napi mentés: ' . $e);
    }
}

/** A szerveren lévő automatikus mentések (a Beállítások képernyőhöz). */
function mentesek_listaja(): array
{
    $lista = [];
    foreach (glob(mentes_mappa() . '/penzugy-*.json*') ?: [] as $fajl) {
        if (str_ends_with($fajl, '.tmp')) {
            continue;
        }
        $lista[] = [
            'fajl' => basename($fajl),
            'meret' => filesize($fajl),
            'ido' => gmdate('Y-m-d\TH:i:s\Z', (int) filemtime($fajl)),
        ];
    }
    usort($lista, fn ($a, $b) => strcmp($b['ido'], $a['ido']));
    return $lista;
}

// Visszatöltés -----------------------------------------------------------------------------

/**
 * Egy mentés visszatöltése egyetlen adatbázis-tranzakcióban: bármilyen hibánál semmi nem változik.
 * Előtte a jelenlegi állapotról biztonsági mentés készül.
 *
 * A $mentes hivatkozással jön, és a függvény kiüríti: így a beírt rekordokat menet közben el tudja
 * engedni, és a memóriában nem marad a teljes mentés még egy példányban (E1).
 *
 * @return array{darabszam: array, torolve: int, verzio: int}
 */
function mentes_visszatoltese(PDO $pdo, mixed &$mentes): array
{
    if (!is_array($mentes) || ($mentes['formatum'] ?? null) !== MENTES_FORMATUM) {
        throw new AdatHiba('Ez nem a pénzügyi program mentésfájlja');
    }
    if (($mentes['formatum_verzio'] ?? null) !== MENTES_FORMATUM_VERZIO) {
        throw new AdatHiba('Ismeretlen mentésformátum-verzió');
    }
    $sema = (int) $pdo->query('SELECT MAX(verzio) FROM sema_verzio')->fetchColumn();
    if (!is_int($mentes['sema_verzio'] ?? null) || $mentes['sema_verzio'] > $sema) {
        throw new AdatHiba('A mentés a program egy újabb változatából való; előbb frissítsd a szervert');
    }
    $adatok = $mentes['adatok'] ?? null;
    if (!is_array($adatok)) {
        throw new AdatHiba('A mentésből hiányoznak az adatok');
    }
    // A mentés innentől csak az $adatok-ban van, így a beírt rekordokat menet közben el lehet engedni.
    $mentes = null;

    // 1. Minden rekord mezőinek ellenőrzése, mielőtt bármihez nyúlnánk. Itt csak a sorrend marad meg
    //    (a rekordok indexe), a beíráskor a rekordot újra beolvassuk.
    $sorrend = [];
    foreach (MENTES_SORREND as $tipus) {
        $sorok = $adatok[$tipus] ?? [];
        if (!is_array($sorok) || !array_is_list($sorok)) {
            throw new AdatHiba("Hibás lista a mentésben: $tipus");
        }
        $idk = [];
        $kategoriak = [];
        foreach ($sorok as $i => $adat) {
            try {
                [$sor] = egyseg_beolvasasa($tipus, $adat);
                if (isset($idk[$sor['id']])) {
                    throw new AdatHiba('Ismétlődő azonosító');
                }
            } catch (AdatHiba $e) {
                throw new AdatHiba(sprintf('%s, %d. rekord: %s', $tipus, $i + 1, $e->getMessage()));
            }
            $idk[$sor['id']] = true;
            if ($tipus === 'kategoria') {
                $kategoriak[] = [['id' => $sor['id'], 'szulo_id' => $sor['szulo_id']], null, $i];
            }
        }
        $sorrend[$tipus] = $tipus === 'kategoria'
            ? array_column(kategoriak_szulo_elott($kategoriak), 2)
            : array_keys($sorok);
        unset($sorok);
    }

    $most = ido_be(gmdate('Y-m-d\TH:i:s\Z'), 'most');
    // Egyedi név: egy hibás visszatöltés csak a saját biztonsági mentését törölheti, egy korábbiét nem.
    $elotte = 'penzugy-visszatoltes-elott-' . helyi_ido()->format('Y-m-d-His') . '-' . bin2hex(random_bytes(2))
        . mentes_kiterjesztes();
    $elotte_fajl = mentes_mappa() . '/' . $elotte;

    $pdo->beginTransaction();
    try {
        // A számláló zárolása: amíg a visszatöltés tart, más nem írhat (minden mentés ezzel kezdődik).
        $verzio = (int) $pdo->query('SELECT ertek FROM szinkron_szamlalo FOR UPDATE')->fetchColumn();

        // 2. Biztonsági mentés a mostani állapotról, már a zár alatt: közben semmi nem csúszhat be,
        //    ami se ebben, se a visszatöltött adatban nem lenne benne.
        mentes_fajlba($pdo, $elotte_fajl, false);

        // 3. Beírás. Ami a mentésben nincs, törölt lesz (a tablet a szinkronnal értesül róla).
        $darabszam = [];
        $torolt = 0;
        foreach ($sorrend as $tipus => $indexek) {
            $megtartott = [];
            foreach ($indexek as $i) {
                [$sor, $gyerekek] = egyseg_beolvasasa($tipus, $adatok[$tipus][$i]);
                unset($adatok[$tipus][$i]);
                // A törölt rekordoknál elég a mezők ellenőrzése: a régi, azóta átrendezett adatok
                // (pl. egy törölt alkategória áthelyezett szülővel) ne tegyék visszatölthetetlenné a mentést.
                if (!$sor['torolve']) {
                    try {
                        szabalyok_ellenorzese($pdo, $tipus, $sor, $gyerekek, true);
                    } catch (AdatHiba $e) {
                        throw new AdatHiba(sprintf('%s, %d. rekord: %s', $tipus, $i + 1, $e->getMessage()));
                    }
                }
                // A visszatöltés a legfrissebb módosítás: egy régebbi tabletes szerkesztés ne írja felül.
                $sor['modositva'] = $most;
                upsert($pdo, $tipus, $sor + ['szerver_verzio' => ++$verzio]);
                gyerekek_mentese($pdo, $tipus, $sor['id'], $gyerekek);
                $megtartott[$sor['id']] = true;
            }
            $darabszam[$tipus] = count($megtartott);

            $st = $pdo->query("SELECT id FROM `$tipus` WHERE torolve = 0");
            $torlendo = array_filter($st->fetchAll(PDO::FETCH_COLUMN), fn ($id) => !isset($megtartott[$id]));
            $torles = $pdo->prepare("UPDATE `$tipus` SET torolve = 1, modositva = ?, szerver_verzio = ? WHERE id = ?");
            foreach ($torlendo as $id) {
                $torles->execute([$most, ++$verzio, $id]);
                $torolt++;
            }
            if ($tipus === 'kategoria') {
                kategoriak_szerkezete_ellenorzes($pdo);
            }
        }

        $pdo->prepare('UPDATE szinkron_szamlalo SET ertek = ?')->execute([$verzio]);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        // Nem változott semmi, így a biztonsági mentés felesleges; ne szorítson ki egy korábbit.
        @unlink($elotte_fajl);
        throw $e;
    }
    regi_mentesek_torlese('penzugy-visszatoltes-elott-*', ELOTTE_MENTES_MEGTART);

    return ['darabszam' => $darabszam, 'torolve' => $torolt, 'verzio' => $verzio, 'elotte_mentes' => $elotte];
}
