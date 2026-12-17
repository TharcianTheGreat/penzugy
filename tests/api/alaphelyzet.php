<?php
/**
 * A teszt-adatbázis alaphelyzetbe állítása az API-tesztekhez:
 * minden tábla törlése, az sql/ fájlok lefuttatása, egy tesztfelhasználó,
 * és a teszt-adatmappa (mentések, fotók) kiürítése.
 *
 * Biztonsági korlát: csak a tesztekből (PENZUGY_CONFIG-gal), csak _teszt végű adatbázison
 * és csak az adat-teszt mappán fut, így a valódi adatokhoz nem nyúlhat.
 *
 * Kimenet: {"email": …, "jelszo": …} JSON.
 */
declare(strict_types=1);

if (PHP_SAPI !== 'cli' || !getenv('PENZUGY_CONFIG')) {
    fwrite(STDERR, "Csak a tesztekből, PENZUGY_CONFIG-gal futtatható.\n");
    exit(1);
}
require __DIR__ . '/../../public/api/_bootstrap.php';
restore_exception_handler();

$nev = (string) (config()['db']['nev'] ?? '');
if (!str_ends_with($nev, '_teszt')) {
    fwrite(STDERR, "Csak _teszt végű adatbázison fut (most: $nev).\n");
    exit(1);
}
$mappa = adat_mappa();
if (basename($mappa) !== 'adat-teszt') {
    fwrite(STDERR, "Váratlan adatmappa: $mappa\n");
    exit(1);
}

// Az előző teszt utolsó szinkronja után a szerver a háttérben még készítheti a napi mentést
// (a válasz elküldése után fut). Megvárjuk, amíg végez, és az alaphelyzetbe állítás idejére
// a mentés zárját mi tartjuk: így egy elkésett mentés nem írhat az új teszt mappájába.
// (A zár a szkript végén magától felszabadul.)
$mentes_mappa = $mappa . '/mentesek';
if (!is_dir($mentes_mappa) && !mkdir($mentes_mappa, 0750, true) && !is_dir($mentes_mappa)) {
    fwrite(STDERR, "A mentések mappája nem hozható létre: $mentes_mappa\n");
    exit(1);
}
$zar = fopen($mentes_mappa . '/.zar', 'c');
if ($zar === false || !flock($zar, LOCK_EX)) {
    fwrite(STDERR, "A mentés zárja nem foglalható le.\n");
    exit(1);
}

$pdo = db();
$pdo->exec('SET FOREIGN_KEY_CHECKS = 0');
foreach ($pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN) as $tabla) {
    $pdo->exec("DROP TABLE `$tabla`");
}
$pdo->exec('SET FOREIGN_KEY_CHECKS = 1');

// A sémafájlok sorban, ugyanúgy, mint a bin/migral.php-ban.
$fajlok = glob(__DIR__ . '/../../sql/*.sql') ?: [];
sort($fajlok, SORT_STRING);
foreach ($fajlok as $fajl) {
    if (!preg_match('/^(\d+)_/', basename($fajl), $m)) {
        continue;
    }
    $sql = preg_replace('/--[^\n]*/', '', (string) file_get_contents($fajl));
    foreach (preg_split('/;\s*(?:\n|$)/', $sql) as $utasitas) {
        if (trim($utasitas) !== '') {
            $pdo->exec($utasitas);
        }
    }
    $pdo->prepare('INSERT IGNORE INTO sema_verzio (verzio, alkalmazva) VALUES (?, UTC_TIMESTAMP())')
        ->execute([(int) $m[1]]);
}

$email = 'teszt@example.test';
$jelszo = 'teszt-jelszo-123';
$pdo->prepare('INSERT INTO felhasznalo (id, email, jelszo_hash) VALUES (?, ?, ?)')
    ->execute([uuid4(), $email, password_hash($jelszo, PASSWORD_DEFAULT)]);

foreach (['mentesek', 'csatolmanyok'] as $al) {
    $hely = $mappa . '/' . $al;
    if (!is_dir($hely)) {
        continue;
    }
    foreach (scandir($hely) ?: [] as $f) {
        // A .zar marad: épp mi tartjuk rajta a zárat, és a szerver is ugyanezt a fájlt zárolja.
        if ($f !== '.' && $f !== '..' && $f !== '.zar' && is_file("$hely/$f")) {
            unlink("$hely/$f");
        }
    }
}

// A számláló csúcsértéke a régi adatbázisé volt.
if (is_file($mappa . '/szinkron-csucs.json')) {
    unlink($mappa . '/szinkron-csucs.json');
}

echo json_encode(['email' => $email, 'jelszo' => $jelszo]), "\n";
