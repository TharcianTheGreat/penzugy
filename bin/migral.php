<?php
/**
 * Lefuttatja az sql/ mappa még nem alkalmazott fájljait, sorszám szerint.
 * Használat (a projektmappából): php bin/migral.php
 */
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    exit(1);
}
require __DIR__ . '/../public/api/_bootstrap.php';
restore_exception_handler();

$pdo = db();
$van_tabla = (bool) $pdo->query("SHOW TABLES LIKE 'sema_verzio'")->fetch();
$kesz = $van_tabla
    ? array_map('intval', $pdo->query('SELECT verzio FROM sema_verzio')->fetchAll(PDO::FETCH_COLUMN))
    : [];

$fajlok = glob(__DIR__ . '/../sql/*.sql') ?: [];
sort($fajlok, SORT_STRING);

$futott = 0;
foreach ($fajlok as $fajl) {
    if (!preg_match('/^(\d+)_/', basename($fajl), $m)) {
        continue;
    }
    $verzio = (int) $m[1];
    if (in_array($verzio, $kesz, true)) {
        continue;
    }
    echo 'Futtatás: ' . basename($fajl) . PHP_EOL;
    // A megjegyzések kihagyásával utasításonként fut; a sémafájlokban nincs pontosvessző szövegben.
    $sql = preg_replace('/--[^\n]*/', '', (string) file_get_contents($fajl));
    foreach (preg_split('/;\s*(?:\n|$)/', $sql) as $utasitas) {
        if (trim($utasitas) !== '') {
            $pdo->exec($utasitas);
        }
    }
    $pdo->prepare('INSERT IGNORE INTO sema_verzio (verzio, alkalmazva) VALUES (?, UTC_TIMESTAMP())')
        ->execute([$verzio]);
    $futott++;
}

echo $futott > 0 ? "Kész, $futott fájl futott le." . PHP_EOL : 'A séma naprakész.' . PHP_EOL;
