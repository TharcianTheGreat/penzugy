<?php
/**
 * A kétlépcsős belépés számításai adatbázis nélkül (a tests/ketlepcsos.test.mjs hívja):
 * TOTP-kódok adott időpontokra, base32 oda-vissza, tartalékkód-normalizálás.
 * Használat: php tests/api/totp.php '{"titok_ascii": "…", "idok": [59, …], "base32": "…", "tartalek": "…"}'
 */
declare(strict_types=1);

if (PHP_SAPI !== 'cli' || !isset($argv[1])) {
    exit(1);
}
require __DIR__ . '/../../public/api/_hitelesites.php';

$be = json_decode($argv[1], true, 10, JSON_THROW_ON_ERROR);
$titok = base32_kodolas((string) $be['titok_ascii']);
$ki = [
    'titok' => $titok,
    'vissza' => base32_dekodolas($titok),
    'kodok' => array_map(fn (int $t) => totp_kod((string) base32_dekodolas($titok), intdiv($t, TOTP_LEPES_MP)), $be['idok']),
    // Egy időpontban érvényes kód lépése (az ablak széle és a már felhasznált lépés is).
    'lepes_most' => totp_lepes($titok, totp_kod((string) base32_dekodolas($titok), intdiv(1_000_000_000, 30)), null, 1_000_000_000),
    'lepes_elozo' => totp_lepes($titok, totp_kod((string) base32_dekodolas($titok), intdiv(1_000_000_000, 30) - 1), null, 1_000_000_000),
    'lepes_regi' => totp_lepes($titok, totp_kod((string) base32_dekodolas($titok), intdiv(1_000_000_000, 30) - 2), null, 1_000_000_000),
    'lepes_hasznalt' => totp_lepes($titok, totp_kod((string) base32_dekodolas($titok), intdiv(1_000_000_000, 30)), intdiv(1_000_000_000, 30), 1_000_000_000),
    'rossz_base32' => base32_dekodolas('ABC1'),
    'tartalek' => tartalek_normalizalas((string) $be['tartalek']),
    'uj_titok_hossz' => strlen(uj_totp_titok()),
    'uri' => totp_uri('JBSWY3DPEHPK3PXP', 'teszt+a@example.test'),
];
echo json_encode($ki, JSON_UNESCAPED_SLASHES), "\n";
