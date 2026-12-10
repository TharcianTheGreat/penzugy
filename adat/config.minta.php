<?php
/**
 * Konfigurációs minta. Másold le:
 *   - helyi fejlesztéshez:  adat/config.php
 *   - a tárhelyhez:          adat/config.szerver.php  (a deploy.sh --config tölti fel config.php néven)
 * Egyik másolat sem kerülhet verziókezelésbe.
 */
return [
    'db' => [
        'host' => '127.0.0.1',
        'port' => 3306,
        'nev' => 'penzugy',
        'felhasznalo' => 'penzugy',
        'jelszo' => 'IDE_A_JELSZÓT',
    ],
    // true esetén a hibaüzenetek részletei is megjelennek a válaszban. Élesben false.
    'debug' => false,
];
