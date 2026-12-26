<?php
/**
 * POST {email, jelszo, kod?, eszkoz_nev?} → tartós eszköztoken HttpOnly sütiben.
 *
 * Ha a fiókban be van kapcsolva a kétlépcsős belépés, a jelszó mellé a hitelesítő app 6 jegyű
 * kódja (vagy egy tartalékkód) is kell. Kód nélkül, helyes jelszónál a válasz 401 és
 * {kell_kod: true}: az app ekkor bekéri a kódot, és a jelszóval együtt újra elküldi.
 *
 * Korlátok: 5 hibás próbálkozás után (e-mail-címenként) 15 perc szünet, IP-címenként 20 után;
 * hibás kódból fiókonként legfeljebb 20 naponta.
 */
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';
require __DIR__ . '/_hitelesites.php';

metodus('POST');
$be = json_bemenet(10_000);

$email = mb_strtolower(trim((string) ($be['email'] ?? '')));
$jelszo = (string) ($be['jelszo'] ?? '');
$kod = trim((string) ($be['kod'] ?? ''));
$eszkoz_nev = mb_substr(trim((string) ($be['eszkoz_nev'] ?? '')), 0, 60);

if ($email === '' || $jelszo === '') {
    hiba('Add meg az e-mail-címet és a jelszót.', 400);
}
if (strlen($email) > 190 || strlen($jelszo) > 1000 || strlen($kod) > 40) {
    hiba('Hibás e-mail-cím vagy jelszó.', 401);
}

$pdo = db();
$ip = kliens_ip();

zarolas_ellenorzes($pdo, $email, $ip);

$f = felhasznalo_lekerese($pdo, 'email', $email);
if (!jelszo_ellenorzes($f, $jelszo)) {
    probalkozas_rogzites($pdo, $email, $ip, false);
    hiba('Hibás e-mail-cím vagy jelszó.', 401);
}

$tartalekkal = false;
if ((int) $f['totp_aktiv'] === 1) {
    if ($kod === '') {
        json_valasz(['hiba' => 'Add meg a hitelesítő app 6 jegyű kódját.', 'kell_kod' => true], 401);
    }
    $eredmeny = masodik_lepes($pdo, $f, $kod);
    if (!$eredmeny['ok']) {
        probalkozas_rogzites($pdo, $email, $ip, false, true);
        json_valasz([
            'hiba' => 'Hibás vagy már felhasznált kód. Várd meg a következő kódot, és ellenőrizd, hogy a telefon órája pontos-e.',
            'kell_kod' => true,
        ], 401);
    }
    $tartalekkal = $eredmeny['tartalek'];
}

probalkozas_rogzites($pdo, $email, $ip, true);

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

$valasz = ['ok' => true, 'felhasznalo' => ['email' => $f['email']]];
if ($tartalekkal) {
    $valasz['tartalek_maradt'] = tartalek_maradt($pdo, $f['id']);
}
json_valasz($valasz);
