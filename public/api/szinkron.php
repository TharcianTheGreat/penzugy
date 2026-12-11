<?php
/**
 * GET  ?ota_verzio=N&adatbazis=ID  → a változások az N. verzió óta.
 * POST {ota_verzio, adatbazis, valtozasok: [{tipus, adat}, …]} → a változások mentése egyenként
 *      (mindegyik a saját adatbázis-tranzakciójában), majd ugyanaz a válasz, mint a GET-nél,
 *      kiegészítve az eredmenyek listával.
 *
 * Az „adatbazis” az az adatbázis-azonosító, amelyet az eszköz eddig ismert (első szinkronnál üres).
 * Ha eltér a szerverétől, vagy a szerver régebbi az eszköznél, a válasz ujraepites = true: ilyenkor
 * a feltöltött változások feldolgozatlanok maradnak („kesobb”), és az eszköz teljes újraszinkront végez.
 *
 * Válasz: {eredmenyek?, valtozasok: {tipus: [rekord, …]}, verzio, tobb, ujraepites, adatbazis, szerver_ido}
 */
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';
require __DIR__ . '/_szinkron.php';
require __DIR__ . '/_mentes.php';

const MAX_VALTOZAS = 500;

$metodus = metodus('GET', 'POST');
belepes_kotelezo();
$pdo = db();

function ota_verzio(mixed $ertek): int
{
    if (is_string($ertek) && ctype_digit($ertek)) {
        $ertek = (int) $ertek;
    }
    if (!is_int($ertek) || $ertek < 0) {
        hiba('Hibás ota_verzio', 400);
    }
    return $ertek;
}

function kliens_azonosito(mixed $ertek): string
{
    if ($ertek === null || $ertek === '') {
        return '';
    }
    if (!is_string($ertek) || strlen($ertek) > 64) {
        hiba('Hibás adatbázis-azonosító', 400);
    }
    return $ertek;
}

$valtozasok = null;
if ($metodus === 'POST') {
    $be = json_bemenet(10_000_000);
    $ota = ota_verzio($be['ota_verzio'] ?? 0);
    $kliens = kliens_azonosito($be['adatbazis'] ?? null);
    $valtozasok = $be['valtozasok'] ?? [];
    if (!is_array($valtozasok) || !array_is_list($valtozasok) || count($valtozasok) > MAX_VALTOZAS) {
        hiba('Hibás változáslista (legfeljebb ' . MAX_VALTOZAS . ' elem)', 400);
    }
} else {
    $ota = ota_verzio($_GET['ota_verzio'] ?? '0');
    $kliens = kliens_azonosito($_GET['adatbazis'] ?? null);
}

// Még a változások alkalmazása előtt: egy régebbi vagy másik adatbázisra nem szabad úgy írni,
// mintha az eszköz ugyanazt látná.
[$azonosito, $ujraepites] = visszaugras_figyeles($pdo, $ota, $kliens);
if ($ujraepites) {
    $valasz = ['ujraepites' => true, 'valtozasok' => new stdClass(), 'verzio' => 0, 'tobb' => true];
    if ($valtozasok !== null) {
        $ok = 'Teljes újraszinkron szükséges';
        $valasz = ['eredmenyek' => array_map(fn ($v) => halasztott_eredmeny($v, $ok), $valtozasok)] + $valasz;
    }
} else {
    $eredmenyek = $valtozasok === null ? null : valtozasok_alkalmazasa($pdo, $valtozasok);
    $valasz = letoltes($pdo, $ota);
    if ($eredmenyek !== null) {
        $valasz = ['eredmenyek' => $eredmenyek] + $valasz;
    }
    csucs_frissites($azonosito, $valasz['verzio']);
}
$valasz['adatbazis'] = $azonosito;
$valasz['szerver_ido'] = gmdate('Y-m-d\TH:i:s\Z');

// Előbb a válasz megy el, és csak utána készül a napi automatikus mentés (ha az adat változott;
// hibánál csak naplóz). Így a mentés sosem lassítja és nem rontja el a szinkront.
json_valasz_es_folytatas($valasz);
napi_mentes($pdo);
exit;
