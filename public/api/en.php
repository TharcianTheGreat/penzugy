<?php
/**
 * GET → a belépett felhasználó adatai, vagy 401, ha nincs érvényes eszköztoken.
 * Az app indításkor ezzel nézi meg, kell-e a belépő képernyő.
 */
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

metodus('GET');
$f = belepes_kotelezo();

json_valasz(['email' => $f['email']]);
