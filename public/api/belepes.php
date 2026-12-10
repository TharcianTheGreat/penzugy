<?php
/**
 * POST {email, jelszo, eszkoz_nev?} → tartós eszköztoken HttpOnly sütiben.
 * 5 hibás próbálkozás után (e-mail-címenként) 15 perc szünet; IP-címenként 20 után.
 */
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

const ZAR_PERC = 15;
const KORLAT_EMAIL = 5;
const KORLAT_IP = 20;

metodus('POST');
$be = json_bemenet(10_000);

$email = mb_strtolower(trim((string) ($be['email'] ?? '')));
$jelszo = (string) ($be['jelszo'] ?? '');
$eszkoz_nev = mb_substr(trim((string) ($be['eszkoz_nev'] ?? '')), 0, 60);

if ($email === '' || $jelszo === '') {
    hiba('Add meg az e-mail-címet és a jelszót.', 400);
}
if (strlen($email) > 190 || strlen($jelszo) > 1000) {
    hiba('Hibás e-mail-cím vagy jelszó.', 401);
}

$pdo = db();
$ip = kliens_ip();

$pdo->exec('DELETE FROM belepes_probalkozas WHERE idopont < UTC_TIMESTAMP() - INTERVAL 30 DAY');

/**
 * Hány másodpercig zárolt az adott e-mail-cím vagy IP. A legutóbbi sikeres belépés
 * előtti hibák nem számítanak.
 */
function zarolas_mp(PDO $pdo, string $mezo, string $ertek, int $korlat): int
{
    $st = $pdo->prepare(
        "SELECT COUNT(*) AS db, MAX(idopont) AS utolso
           FROM belepes_probalkozas
          WHERE $mezo = ? AND sikeres = 0
            AND idopont > UTC_TIMESTAMP() - INTERVAL " . ZAR_PERC . " MINUTE
            AND idopont > COALESCE(
                  (SELECT MAX(idopont) FROM belepes_probalkozas WHERE $mezo = ? AND sikeres = 1),
                  '1970-01-01')"
    );
    $st->execute([$ertek, $ertek]);
    $sor = $st->fetch();
    if ((int) $sor['db'] < $korlat) {
        return 0;
    }
    return max(1, strtotime($sor['utolso'] . ' UTC') + ZAR_PERC * 60 - time());
}

$varj = max(
    zarolas_mp($pdo, 'email', $email, KORLAT_EMAIL),
    zarolas_mp($pdo, 'ip', $ip, KORLAT_IP)
);
if ($varj > 0) {
    header('Retry-After: ' . $varj);
    json_valasz([
        'hiba' => 'Túl sok sikertelen próbálkozás. Próbáld újra ' . (int) ceil($varj / 60) . ' perc múlva.',
        'varj_mp' => $varj,
    ], 429);
}

$st = $pdo->prepare('SELECT id, email, jelszo_hash FROM felhasznalo WHERE email = ?');
$st->execute([$email]);
$f = $st->fetch() ?: null;

if ($f !== null) {
    $ok = password_verify($jelszo, $f['jelszo_hash']);
} else {
    // Nem létező fióknál is ugyanannyi ideig tart, így a válaszidőből nem derül ki, létezik-e.
    password_verify($jelszo, password_hash('ures', PASSWORD_DEFAULT));
    $ok = false;
}

$pdo->prepare('INSERT INTO belepes_probalkozas (email, ip, idopont, sikeres) VALUES (?, ?, UTC_TIMESTAMP(), ?)')
    ->execute([$email, $ip, $ok ? 1 : 0]);

if (!$ok) {
    hiba('Hibás e-mail-cím vagy jelszó.', 401);
}

if (password_needs_rehash($f['jelszo_hash'], PASSWORD_DEFAULT)) {
    $pdo->prepare('UPDATE felhasznalo SET jelszo_hash = ? WHERE id = ?')
        ->execute([password_hash($jelszo, PASSWORD_DEFAULT), $f['id']]);
}

$token = bin2hex(random_bytes(32));
$pdo->prepare(
    'INSERT INTO eszkoz_token
        (id, felhasznalo_id, token_hash, eszkoz_nev, letrehozva, utolso_hasznalat, lejar)
     VALUES (?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP(), UTC_TIMESTAMP() + INTERVAL ' . TOKEN_NAPOK . ' DAY)'
)->execute([uuid4(), $f['id'], hash('sha256', $token), $eszkoz_nev !== '' ? $eszkoz_nev : null]);

token_suti_beallitas($token, time() + TOKEN_NAPOK * 86400);

json_valasz(['ok' => true, 'felhasznalo' => ['email' => $f['email']]]);
