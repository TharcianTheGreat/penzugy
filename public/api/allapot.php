<?php
/**
 * Állapotjelző: fut-e a PHP, megvannak-e a bővítmények, eléri-e az adatbázist.
 * Csak belépve érhető el, mert a verziószámok támadónak hasznosak lehetnek.
 */
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';
require __DIR__ . '/_mentes.php';

metodus('GET');
belepes_kotelezo();

$bovitmenyek = [];
foreach (['pdo_mysql', 'fileinfo', 'json', 'mbstring', 'ctype'] as $b) {
    $bovitmenyek[$b] = extension_loaded($b);
}

$adatbazis = ['allapot' => 'nincs config.php'];
if (config_utvonal() !== null) {
    try {
        $verzio = db()->query('SELECT VERSION()')->fetchColumn();
        $adatbazis = ['allapot' => 'ok', 'verzio' => $verzio];
    } catch (Throwable $e) {
        $adatbazis = ['allapot' => 'hiba'];
        if (debug_mod()) {
            $adatbazis['reszletek'] = $e->getMessage();
        }
    }
}

// Az automatikus napi mentések (a legutóbbi néhány).
$mentesek = null;
if (config_utvonal() !== null) {
    try {
        $lista = mentesek_listaja();
        $mentesek = ['darab' => count($lista), 'legutobbi' => array_slice($lista, 0, 5)];
    } catch (Throwable $e) {
        $mentesek = ['hiba' => 'A mentések mappája nem olvasható'];
    }
}

$https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
    || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');

json_valasz([
    'php_verzio' => PHP_VERSION,
    'php_ok' => version_compare(PHP_VERSION, '8.1', '>='),
    'bovitmenyek' => $bovitmenyek,
    'https' => $https,
    'szerver_ido_utc' => gmdate('Y-m-d\TH:i:s\Z'),
    'adatbazis' => $adatbazis,
    'mentesek' => $mentesek,
    'gzip' => function_exists('gzencode'),
    'adatmappa_webgyokerben' => config_utvonal() !== null && adat_mappa_webgyokerben(),
]);
