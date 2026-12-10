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

/** A teljes adatállomány egy konzisztens pillanatképből. */
function mentes_keszitese(PDO $pdo): array
{
    $pdo->exec('START TRANSACTION WITH CONSISTENT SNAPSHOT');
    try {
        $verzio = (int) $pdo->query('SELECT ertek FROM szinkron_szamlalo')->fetchColumn();
        $sema = (int) $pdo->query('SELECT MAX(verzio) FROM sema_verzio')->fetchColumn();
        $adatok = [];
        foreach (MENTES_SORREND as $tipus) {
            $sorok = $pdo->query("SELECT * FROM `$tipus` ORDER BY id")->fetchAll();
            $kimenet = [];
            // A gyerekek betöltése adagokban, hogy az IN (...) lista ne legyen túl hosszú.
            foreach (array_chunk($sorok, 500) as $adag) {
                foreach (gyerekek_betoltese($pdo, $tipus, $adag) as $sor) {
                    $kimenet[] = sor_kimenet($tipus, $sor);
                }
            }
            $adatok[$tipus] = $kimenet;
        }
        $pdo->exec('COMMIT');
    } catch (Throwable $e) {
        $pdo->exec('ROLLBACK');
        throw $e;
    }
    return [
        'formatum' => MENTES_FORMATUM,
        'formatum_verzio' => MENTES_FORMATUM_VERZIO,
        'sema_verzio' => $sema,
        'szerver_verzio' => $verzio,
        'keszult' => gmdate('Y-m-d\TH:i:s\Z'),
        'darabszam' => array_map('count', $adatok),
        'adatok' => $adatok,
    ];
}

function mentes_json(array $mentes): string
{
    return json_encode($mentes, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
}

/** Fájlba írás átmeneti fájlon keresztül, hogy félbeszakadt írás ne hagyjon sérült mentést. */
function mentes_fajlba(array $mentes, string $fajl): void
{
    $tartalom = mentes_json($mentes);
    if (function_exists('gzencode')) {
        $tartalom = gzencode($tartalom, 6);
    }
    $atmeneti = $fajl . '.tmp';
    if (file_put_contents($atmeneti, $tartalom, LOCK_EX) === false || !rename($atmeneti, $fajl)) {
        @unlink($atmeneti);
        throw new RuntimeException('A mentés nem írható: ' . basename($fajl));
    }
    @chmod($fajl, 0640);
}

function mentes_kiterjesztes(): string
{
    return function_exists('gzencode') ? '.json.gz' : '.json';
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
            $mentes = mentes_keszitese($pdo);
            mentes_fajlba($mentes, $mappa . '/' . $nev);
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
 * @return array{darabszam: array, torolve: int, verzio: int}
 */
function mentes_visszatoltese(PDO $pdo, mixed $mentes): array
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

    // Biztonsági mentés a mostani állapotról, a visszatöltés előtt.
    $elotte = 'penzugy-visszatoltes-elott-' . helyi_ido()->format('Y-m-d-His') . mentes_kiterjesztes();
    mentes_fajlba(mentes_keszitese($pdo), mentes_mappa() . '/' . $elotte);
    regi_mentesek_torlese('penzugy-visszatoltes-elott-*', ELOTTE_MENTES_MEGTART);

    $most = ido_be(gmdate('Y-m-d\TH:i:s\Z'), 'most');
    $pdo->beginTransaction();
    try {
        $verzio = (int) $pdo->query('SELECT ertek FROM szinkron_szamlalo FOR UPDATE')->fetchColumn();
        $darabszam = [];
        $torolt = 0;

        foreach (MENTES_SORREND as $tipus) {
            $sorok = $adatok[$tipus] ?? [];
            if (!is_array($sorok) || !array_is_list($sorok)) {
                throw new AdatHiba("Hibás lista a mentésben: $tipus");
            }
            if ($tipus === 'kategoria') {
                // Főkategóriák előbb, hogy az alkategóriák szülője már létezzen.
                $alkategoria = fn ($k) => is_array($k) && ($k['szulo_id'] ?? null) !== null;
                usort($sorok, fn ($a, $b) => (int) $alkategoria($a) <=> (int) $alkategoria($b));
            }
            $megtartott = [];
            foreach ($sorok as $i => $adat) {
                try {
                    [$sor, $gyerekek] = egyseg_beolvasasa($tipus, $adat);
                    if (isset($megtartott[$sor['id']])) {
                        throw new AdatHiba('Ismétlődő azonosító');
                    }
                    szabalyok_ellenorzese($pdo, $tipus, $sor, $gyerekek);
                } catch (AdatHiba $e) {
                    throw new AdatHiba(sprintf('%s, %d. rekord: %s', $tipus, $i + 1, $e->getMessage()));
                }
                // A visszatöltés a legfrissebb módosítás: egy régebbi tabletes szerkesztés ne írja felül.
                $sor['modositva'] = $most;
                upsert($pdo, $tipus, $sor + ['szerver_verzio' => ++$verzio]);
                gyerekek_mentese($pdo, $tipus, $sor['id'], $gyerekek);
                $megtartott[$sor['id']] = true;
            }
            $darabszam[$tipus] = count($megtartott);

            // Ami nincs a mentésben, törölt lesz (a tablet a szinkronnal értesül róla).
            $st = $pdo->query("SELECT id FROM `$tipus` WHERE torolve = 0");
            $torlendo = array_filter($st->fetchAll(PDO::FETCH_COLUMN), fn ($id) => !isset($megtartott[$id]));
            $torles = $pdo->prepare("UPDATE `$tipus` SET torolve = 1, modositva = ?, szerver_verzio = ? WHERE id = ?");
            foreach ($torlendo as $id) {
                $torles->execute([$most, ++$verzio, $id]);
                $torolt++;
            }
        }

        $pdo->prepare('UPDATE szinkron_szamlalo SET ertek = ?')->execute([$verzio]);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }

    return ['darabszam' => $darabszam, 'torolve' => $torolt, 'verzio' => $verzio, 'elotte_mentes' => $elotte];
}
