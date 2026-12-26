<?php
/**
 * Felhasználó létrehozása vagy jelszavának cseréje. A jelszót bekéri, nem a parancssorban kapja.
 * Jelszócserénél minden eszköz kilép (pl. egy elveszett tablet is), újra be kell lépni.
 *
 *   php bin/felhasznalo.php email@cim.hu          a helyi adatbázisba írja
 *   php bin/felhasznalo.php email@cim.hu --sql    csak kiír egy SQL-utasítást, amit a tárhely
 *                                                 phpMyAdminjában kell lefuttatni
 *   php bin/felhasznalo.php email@cim.hu --ketlepcsos-ki [--sql]
 *        a kétlépcsős belépés kikapcsolása (ha a telefon és a tartalékkódok is elvesztek);
 *        jelszót nem kér, a jelszó nem változik
 */
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    exit(1);
}
require __DIR__ . '/../public/api/_bootstrap.php';
restore_exception_handler();

$argumentumok = array_slice($argv, 1);
$csak_sql = in_array('--sql', $argumentumok, true);
$ketlepcsos_ki = in_array('--ketlepcsos-ki', $argumentumok, true);
$argumentumok = array_values(array_filter($argumentumok, fn ($a) => $a !== '--sql' && $a !== '--ketlepcsos-ki'));
$email = mb_strtolower(trim($argumentumok[0] ?? ''));

// Egyszer, még az első olvasás előtt: ha a bemenet nem terminál (pl. csővezeték), PHP 8.1-en
// a már beolvasott, pufferelt bemenet mellett hívott stream_isatty() figyelmeztetést írna ki.
define('TERMINALBOL', stream_isatty(STDIN));

// Paraméter nélkül, terminálból futtatva az e-mail-címet is megkérdezi.
if ($email === '' && TERMINALBOL) {
    fwrite(STDERR, 'E-mail-cím: ');
    $email = mb_strtolower(trim((string) fgets(STDIN)));
}

if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 190) {
    fwrite(STDERR, "Használat: php bin/felhasznalo.php email@cim.hu [--sql] [--ketlepcsos-ki]\n");
    exit(1);
}

$sql_szoveg = fn (string $s) => "'" . str_replace(["\\", "'"], ["\\\\", "''"], $s) . "'";

if ($ketlepcsos_ki) {
    $ki = 'UPDATE felhasznalo SET totp_aktiv = 0, totp_titok = NULL, totp_utolso_lepes = NULL, '
        . 'totp_uj_titok = NULL, totp_uj_letrehozva = NULL WHERE email = ?';
    $torles = 'DELETE FROM tartalek_kod WHERE felhasznalo_id = (SELECT id FROM felhasznalo WHERE email = ?)';
    if ($csak_sql) {
        echo str_replace('?', $sql_szoveg($email), $ki) . ';' . PHP_EOL;
        echo str_replace('?', $sql_szoveg($email), $torles) . ';' . PHP_EOL;
        exit(0);
    }
    $st = db()->prepare($ki);
    $st->execute([$email]);
    db()->prepare($torles)->execute([$email]);
    echo $st->rowCount() > 0
        ? 'A kétlépcsős belépés kikapcsolva: ' . $email . PHP_EOL
        : 'Nincs ilyen fiók, vagy nem volt bekapcsolva: ' . $email . PHP_EOL;
    exit(0);
}

function jelszo_bekeres(string $kerdes): string
{
    fwrite(STDERR, $kerdes);
    if (TERMINALBOL) {
        system('stty -echo');
    }
    $jelszo = rtrim((string) fgets(STDIN), "\r\n");
    if (TERMINALBOL) {
        system('stty echo');
        fwrite(STDERR, PHP_EOL);
    }
    return $jelszo;
}

$jelszo = jelszo_bekeres('Jelszó (legalább 10 karakter): ');
if (mb_strlen($jelszo) < 10) {
    fwrite(STDERR, "Túl rövid jelszó.\n");
    exit(1);
}
if (jelszo_bekeres('Jelszó újra: ') !== $jelszo) {
    fwrite(STDERR, "A két jelszó nem egyezik.\n");
    exit(1);
}

$hash = password_hash($jelszo, PASSWORD_DEFAULT);
$id = uuid4();

if ($csak_sql) {
    $q = $sql_szoveg;
    echo 'INSERT INTO felhasznalo (id, email, jelszo_hash) VALUES ('
        . $q($id) . ', ' . $q($email) . ', ' . $q($hash)
        . ') ON DUPLICATE KEY UPDATE jelszo_hash = VALUES(jelszo_hash);' . PHP_EOL;
    // Jelszócserénél minden eddigi belépés érvénytelen lesz (új fióknál nincs mit visszavonni).
    echo 'UPDATE eszkoz_token SET visszavonva = 1 WHERE felhasznalo_id = '
        . '(SELECT id FROM felhasznalo WHERE email = ' . $q($email) . ');' . PHP_EOL;
    exit(0);
}

$st = db()->prepare(
    'INSERT INTO felhasznalo (id, email, jelszo_hash) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE jelszo_hash = VALUES(jelszo_hash)'
);
$st->execute([$id, $email, $hash]);
// MariaDB/MySQL: 1 = új sor, 2 = meglévő sor módosult.
if ($st->rowCount() === 1) {
    echo 'Létrehozva: ' . $email . PHP_EOL;
    exit(0);
}
$v = db()->prepare(
    'UPDATE eszkoz_token SET visszavonva = 1
      WHERE visszavonva = 0 AND felhasznalo_id = (SELECT id FROM felhasznalo WHERE email = ?)'
);
$v->execute([$email]);
echo 'Jelszó frissítve: ' . $email . ' (' . $v->rowCount() . ' eszköz kiléptetve, mindenhol újra be kell lépni)' . PHP_EOL;
