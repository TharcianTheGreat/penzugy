<?php
/**
 * D3-teszt: ha az adatmappa a webgyökéren belül van, a program létrehozza a tiltó .htaccess-t és az
 * üres index.html-t. A „webgyökér” itt a projektmappa, így az adat-teszt/ a belsejébe esik.
 */
declare(strict_types=1);

require __DIR__ . '/../../public/api/_bootstrap.php';
restore_exception_handler();

$_SERVER['DOCUMENT_ROOT'] = dirname(__DIR__, 2);
$mappa = adat_mappa();
echo json_encode([
    'webgyokerben' => adat_mappa_webgyokerben(),
    'htaccess' => is_file($mappa . '/.htaccess') ? file_get_contents($mappa . '/.htaccess') : null,
    'index' => is_file($mappa . '/index.html'),
    'mappa' => $mappa,
]);
