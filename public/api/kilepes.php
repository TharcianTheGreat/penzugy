<?php
/**
 * POST → visszavonja ennek az eszköznek a tokenjét, és törli a sütit.
 */
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

metodus('POST');

$f = aktualis_felhasznalo();
if ($f !== null) {
    db()->prepare('UPDATE eszkoz_token SET visszavonva = 1 WHERE id = ?')->execute([$f['token_id']]);
}
token_suti_beallitas('', time() - 3600);

json_valasz(['ok' => true]);
