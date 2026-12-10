<?php
/**
 * Teljes JSON-mentés.
 *   GET  → a mentés letöltése fájlként (penzugy-mentes-ÉÉÉÉ-HH-NN.json).
 *   POST → egy mentés visszatöltése (a kérés törzse maga a mentés JSON-ja).
 *          Előtte a szerver biztonsági mentést készít a jelenlegi állapotról.
 */
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';
require __DIR__ . '/_mentes.php';

const MAX_MENTES_BAJT = 50 * 1024 * 1024;

$metodus = metodus('GET', 'POST');
belepes_kotelezo();
$pdo = db();

if ($metodus === 'GET') {
    $json = mentes_json(mentes_keszitese($pdo));
    header('Content-Type: application/json; charset=utf-8');
    header('Content-Disposition: attachment; filename="penzugy-mentes-' . helyi_ido()->format('Y-m-d') . '.json"');
    header('Content-Length: ' . strlen($json));
    echo $json;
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
try {
    $eredmeny = mentes_visszatoltese($pdo, json_bemenet(MAX_MENTES_BAJT));
} catch (AdatHiba $e) {
    hiba($e->getMessage(), 422);
}
json_valasz($eredmeny);
