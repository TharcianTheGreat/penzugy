<?php
/**
 * Egy SQL-utasítás a teszt-adatbázison (a tesztek így szimulálnak pl. tárhely-oldali visszaállítást).
 * Használat: PENZUGY_CONFIG=… php tests/api/sql.php "SELECT …"  → a sorok JSON-ban.
 * Csak _teszt végű adatbázison fut.
 */
declare(strict_types=1);

if (PHP_SAPI !== 'cli' || !getenv('PENZUGY_CONFIG') || !isset($argv[1])) {
    fwrite(STDERR, "Használat: PENZUGY_CONFIG=… php tests/api/sql.php \"SQL\"\n");
    exit(1);
}
require __DIR__ . '/../../public/api/_bootstrap.php';
restore_exception_handler();

if (!str_ends_with((string) (config()['db']['nev'] ?? ''), '_teszt')) {
    fwrite(STDERR, "Csak _teszt végű adatbázison fut.\n");
    exit(1);
}
$st = db()->query($argv[1]);
echo json_encode($st->columnCount() > 0 ? $st->fetchAll() : ['erintett' => $st->rowCount()], JSON_UNESCAPED_UNICODE), "\n";
