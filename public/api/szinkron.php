<?php
/**
 * GET  ?ota_verzio=N  → a változások az N. verzió óta.
 * POST {ota_verzio, valtozasok: [{tipus, adat}, …]} → a változások mentése egyenként
 *      (mindegyik a saját adatbázis-tranzakciójában), majd ugyanaz a válasz, mint a GET-nél,
 *      kiegészítve az eredmenyek listával.
 *
 * Válasz: {eredmenyek?, valtozasok: {tipus: [rekord, …]}, verzio, tobb, ujraepites, szerver_ido}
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

$eredmenyek = null;
if ($metodus === 'POST') {
    $be = json_bemenet(10_000_000);
    $ota = ota_verzio($be['ota_verzio'] ?? 0);
    $valtozasok = $be['valtozasok'] ?? [];
    if (!is_array($valtozasok) || !array_is_list($valtozasok) || count($valtozasok) > MAX_VALTOZAS) {
        hiba('Hibás változáslista (legfeljebb ' . MAX_VALTOZAS . ' elem)', 400);
    }
    $eredmenyek = array_map(fn ($v) => valtozas_alkalmazasa($pdo, $v), $valtozasok);
} else {
    $ota = ota_verzio($_GET['ota_verzio'] ?? '0');
}

$valasz = letoltes($pdo, $ota);
if ($eredmenyek !== null) {
    $valasz = ['eredmenyek' => $eredmenyek] + $valasz;
}
$valasz['szerver_ido'] = gmdate('Y-m-d\TH:i:s\Z');

// Napi automatikus mentés, ha az adat változott (hibánál csak naplóz).
napi_mentes($pdo);

json_valasz($valasz);
