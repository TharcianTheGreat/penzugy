<?php
/**
 * Átmeneti adatbázishiba szimulálása az API-tesztekhez: a szinkronszámláló zárolása
 * időtúllépéssel elszáll (mint amikor egy visszatöltés tartja a zárat). Adatbázis nem kell hozzá.
 * Kimenet: a valtozas_alkalmazasa eredménye JSON-ban.
 */
declare(strict_types=1);

require __DIR__ . '/../../public/api/_szinkron.php';

final class ZarolasiHibaPDO extends PDO
{
    public function exec(string $statement): int|false
    {
        if (str_contains($statement, 'szinkron_szamlalo')) {
            throw new PDOException('SQLSTATE[HY000]: General error: 1205 Lock wait timeout exceeded');
        }
        return parent::exec($statement);
    }
}

ini_set('error_log', PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null');
$pdo = new ZarolasiHibaPDO('sqlite::memory:');
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

echo json_encode(valtozas_alkalmazasa($pdo, [
    'tipus' => 'cimke',
    'adat' => ['id' => 'a0b1c2d3-e4f5-4a6b-8c7d-9e0f1a2b3c4d', 'nev' => 'Teszt', 'modositva' => '2026-12-01T10:00:00.000Z'],
])), "\n";
