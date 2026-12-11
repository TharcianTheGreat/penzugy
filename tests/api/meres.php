<?php
/**
 * Memóriamérés sok tétellel (E1): feltölti a teszt-adatbázist N tranzakcióval, majd megméri a napi
 * mentés és a visszatöltés csúcsmemóriáját. Csak _teszt végű adatbázison fut.
 * Használat: PENZUGY_CONFIG=… php -d memory_limit=… tests/api/meres.php <N>
 * (előtte érdemes alaphelyzetbe állítani: php tests/api/alaphelyzet.php)
 */
declare(strict_types=1);

require __DIR__ . '/../../public/api/_bootstrap.php';
require __DIR__ . '/../../public/api/_mentes.php';
restore_exception_handler();

if (!str_ends_with((string) (config()['db']['nev'] ?? ''), '_teszt')) {
    fwrite(STDERR, "Csak _teszt végű adatbázison fut.\n");
    exit(1);
}
$n = (int) ($argv[1] ?? 1000);
$pdo = db();

// Tesztadat: egy tárca, N kétsoros kiadás (a 45 alapkategóriából).
$kat = $pdo->query("SELECT id FROM kategoria WHERE tipus = 'kiadas' LIMIT 2")->fetchAll(PDO::FETCH_COLUMN);
$tarca = uuid4();
$most = gmdate('Y-m-d H:i:s.000');
$pdo->prepare("INSERT INTO tarca (id, nev, tipus, modositva, szerver_verzio) VALUES (?, 'Mérés', 'bankszamla', ?, 1)")
    ->execute([$tarca, $most]);
$pdo->beginTransaction();
$tr = $pdo->prepare("INSERT INTO tranzakcio (id, tipus, datum, vegosszeg, megjegyzes, letrehozva, modositva, szerver_verzio)
    VALUES (?, 'kiadas', ?, 3000, 'heti bevásárlás a sarki boltban', ?, ?, 1)");
$tt = $pdo->prepare('INSERT INTO tranzakcio_tetel (id, tranzakcio_id, kategoria_id, osszeg, sorrend) VALUES (?, ?, ?, ?, ?)');
$tf = $pdo->prepare('INSERT INTO tranzakcio_fizetes (id, tranzakcio_id, tarca_id, osszeg) VALUES (?, ?, ?, 3000)');
for ($i = 0; $i < $n; $i++) {
    $id = uuid4();
    $tr->execute([$id, date('Y-m-d', strtotime("-" . ($i % 3000) . " days")), $most, $most]);
    $tt->execute([uuid4(), $id, $kat[0], 2000, 0]);
    $tt->execute([uuid4(), $id, $kat[1], 1000, 1]);
    $tf->execute([uuid4(), $id, $tarca]);
}
$pdo->commit();
$pdo->exec('UPDATE szinkron_szamlalo SET ertek = ertek + 1');

$eredmeny = ['n' => $n, 'memory_limit' => ini_get('memory_limit')];
$alap = memory_get_usage();
$fajl = mentes_mappa() . '/meres' . mentes_kiterjesztes();

{
    memory_reset_peak_usage();
    $t = microtime(true);
    mentes_fajlba($pdo, $fajl);
    $eredmeny['mentes_csucs_mb'] = round((memory_get_peak_usage() - $alap) / 1048576, 1);
    $eredmeny['mentes_mp'] = round(microtime(true) - $t, 2);
    $eredmeny['fajl_kb'] = round(filesize($fajl) / 1024);
}
{
    $json = function_exists('gzdecode') && str_ends_with($fajl, '.gz') ? gzdecode(file_get_contents($fajl)) : file_get_contents($fajl);
    memory_reset_peak_usage();
    $alap = memory_get_usage();
    $t = microtime(true);
    $mentes = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
    $eredmeny['json_mb'] = round(strlen($json) / 1048576, 2);
    unset($json);
    $v = mentes_visszatoltese($pdo, $mentes);
    $eredmeny['visszatoltes_csucs_mb'] = round((memory_get_peak_usage() - $alap) / 1048576, 1);
    $eredmeny['visszatoltes_mp'] = round(microtime(true) - $t, 2);
    $eredmeny['visszatoltott'] = $v['darabszam']['tranzakcio'];
}
@unlink($fajl);
echo json_encode($eredmeny), PHP_EOL;
