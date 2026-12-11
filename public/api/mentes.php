<?php
/**
 * Teljes JSON-mentés.
 *   GET  → a mentés letöltése fájlként (penzugy-mentes-ÉÉÉÉ-HH-NN.json).
 *   POST → egy mentés visszatöltése (a kérés törzse maga a mentés JSON-ja, az app gzip-pel
 *          tömörítve küldi, ezt az „X-Tomorites: gzip” fejléc jelzi).
 *          Előtte a szerver biztonsági mentést készít a jelenlegi állapotról.
 */
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';
require __DIR__ . '/_mentes.php';

const MAX_MENTES_BAJT = 50 * 1024 * 1024;
// Mért érték (tests/api/meres.php): a visszatöltés csúcsmemóriája a mentés JSON-méretének kb. ennyiszerese.
const VISSZATOLTES_MEMORIA_SZORZO = 6;

$metodus = metodus('GET', 'POST');
belepes_kotelezo();
$pdo = db();

if ($metodus === 'GET') {
    // A mentés darabonként egy átmeneti fájlba kerül (1 MB fölött lemezre), onnan megy a böngészőnek:
    // így a memória nem nő az adatmennyiséggel, és a pontos méret is ismert (E1).
    $atmeneti = fopen('php://temp/maxmemory:1048576', 'w+b');
    mentes_kiirasa($pdo, function (string $darab) use ($atmeneti): void {
        if (fwrite($atmeneti, $darab) !== strlen($darab)) {
            throw new RuntimeException('A mentés nem írható az átmeneti fájlba');
        }
    });
    $meret = ftell($atmeneti);
    rewind($atmeneti);
    header('Content-Type: application/json; charset=utf-8');
    header('Content-Disposition: attachment; filename="penzugy-mentes-' . helyi_ido()->format('Y-m-d') . '.json"');
    header('Content-Length: ' . $meret);
    fpassthru($atmeneti);
    exit;
}

// A PHP a post_max_size feletti kérés törzsét eldobja: erről érthető üzenet kell.
$hossz = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
$korlat = ini_get('post_max_size');
$korlat_bajt = (int) $korlat * match (strtoupper(substr((string) $korlat, -1))) {
    'G' => 1024 ** 3, 'M' => 1024 ** 2, 'K' => 1024, default => 1,
};
if ($korlat_bajt > 0 && $hossz > $korlat_bajt) {
    hiba("A mentés túl nagy a szerver beállításához (post_max_size = $korlat)", 413);
}

// Egyes tárhelyeken a set_time_limit le van tiltva: ott a beállított alapérték marad.
if (function_exists('set_time_limit')) {
    @set_time_limit(300);
}
// Nagy mentésnél több memória kell; ha a tárhely engedi, emeljük (E1).
memoria_legalabb('256M');

$nyers = file_get_contents('php://input', false, null, 0, MAX_MENTES_BAJT + 1);
if ($nyers === false || strlen($nyers) > MAX_MENTES_BAJT) {
    hiba('Túl nagy kérés', 413);
}
if (($_SERVER['HTTP_X_TOMORITES'] ?? '') === 'gzip') {
    if (!function_exists('gzdecode')) {
        hiba('A szerver nem tud tömörített mentést fogadni (hiányzik a zlib)', 415);
    }
    $nyers = @gzdecode($nyers, MAX_MENTES_BAJT + 1);
    if ($nyers === false) {
        hiba('A tömörített mentés sérült, vagy kicsomagolva túl nagy', 400);
    }
    if (strlen($nyers) > MAX_MENTES_BAJT) {
        hiba('Túl nagy kérés', 413);
    }
}

// Előzetes becslés: a feldolgozás a JSON méretének nagyjából ennyiszeresét kéri memóriából.
// Ha biztosan nem férne bele, érthető üzenet jobb, mint egy félbeszakadt kérés.
$memoria = (string) ini_get('memory_limit');
$memoria_bajt = (int) $memoria * match (strtoupper(substr($memoria, -1))) {
    'G' => 1024 ** 3, 'M' => 1024 ** 2, 'K' => 1024, default => 1,
};
if ($memoria !== '-1' && $memoria_bajt > 0 && strlen($nyers) * VISSZATOLTES_MEMORIA_SZORZO + memory_get_usage() > $memoria_bajt) {
    hiba(sprintf(
        'A mentés (%.1f MB) túl nagy a szerver memóriakorlátjához (memory_limit = %s). '
        . 'Kérd a tárhelyszolgáltatót, hogy emelje meg, vagy állítsd be a tárhely PHP-beállításainál.',
        strlen($nyers) / 1048576,
        $memoria
    ), 413);
}

try {
    $mentes = json_szovegbol($nyers);
    $nyers = null; // a nyers szöveg ne maradjon a memóriában a feldolgozás alatt
    $eredmeny = mentes_visszatoltese($pdo, $mentes);
} catch (AdatHiba $e) {
    hiba($e->getMessage(), 422);
}
json_valasz($eredmeny);
