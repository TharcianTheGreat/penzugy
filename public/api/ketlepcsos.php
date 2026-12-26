<?php
/**
 * A kétlépcsős belépés kezelése a Beállításokból (csak belépett eszközről).
 *   GET                                        → {aktiv, tartalek_maradt}
 *   POST {muvelet: 'inditas', jelszo}          → {titok, uri}: új titok a QR-kódhoz (még nem él)
 *   POST {muvelet: 'megerosites', kod}         → {tartalekkodok}: az app első kódjával bekapcsol
 *   POST {muvelet: 'uj_tartalek', jelszo}      → {tartalekkodok}: új tartalékkódok, a régiek érvénytelenek
 *   POST {muvelet: 'kikapcsolas', jelszo, kod} → kikapcsolás (az app kódjával vagy tartalékkóddal)
 *
 * A hibás jelszó és a hibás kód ugyanúgy beleszámít a próbálkozási korlátba, mint a belépésnél.
 * Hibánál 403 (nem 401), mert a 401-re az app kiléptetné az eszközt.
 */
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';
require __DIR__ . '/_hitelesites.php';

$metodus = metodus('GET', 'POST');
$belepett = belepes_kotelezo();
$pdo = db();
$f = felhasznalo_lekerese($pdo, 'id', $belepett['id']);
if ($f === null) {
    hiba('Belépés szükséges', 401);
}
$aktiv = (int) $f['totp_aktiv'] === 1;

if ($metodus === 'GET') {
    json_valasz(['aktiv' => $aktiv, 'tartalek_maradt' => $aktiv ? tartalek_maradt($pdo, $f['id']) : 0]);
}

$be = json_bemenet(2000);
$muvelet = (string) ($be['muvelet'] ?? '');
$jelszo = (string) ($be['jelszo'] ?? '');
$kod = trim((string) ($be['kod'] ?? ''));
$ip = kliens_ip();
$email = $f['email'];

if (!in_array($muvelet, ['inditas', 'megerosites', 'uj_tartalek', 'kikapcsolas'], true)) {
    hiba('Ismeretlen művelet', 400);
}
if (strlen($jelszo) > 1000 || strlen($kod) > 40) {
    hiba('Túl hosszú adat', 400);
}

zarolas_ellenorzes($pdo, $email, $ip);

if ($muvelet !== 'megerosites') {
    if ($jelszo === '' || !password_verify($jelszo, $f['jelszo_hash'])) {
        probalkozas_rogzites($pdo, $email, $ip, false);
        hiba('Hibás jelszó.', 403);
    }
}

switch ($muvelet) {
    case 'inditas':
        if ($aktiv) {
            hiba('A kétlépcsős belépés már be van kapcsolva.', 409);
        }
        $titok = uj_totp_titok();
        $pdo->prepare('UPDATE felhasznalo SET totp_uj_titok = ?, totp_uj_letrehozva = UTC_TIMESTAMP() WHERE id = ?')
            ->execute([$titok, $f['id']]);
        json_valasz(['titok' => $titok, 'uri' => totp_uri($titok, $email)]);

    case 'megerosites':
        if ($aktiv) {
            hiba('A kétlépcsős belépés már be van kapcsolva.', 409);
        }
        $friss = $f['totp_uj_titok'] !== null && $f['totp_uj_letrehozva'] !== null
            && strtotime($f['totp_uj_letrehozva'] . ' UTC') > time() - TOTP_BEALLITAS_PERC * 60;
        if (!$friss) {
            hiba('A beállítás ideje lejárt. Kezdd újra a bekapcsolást.', 409);
        }
        $lepes = totp_lepes((string) $f['totp_uj_titok'], preg_replace('/\s+/', '', $kod) ?? '', null);
        if ($lepes === null) {
            probalkozas_rogzites($pdo, $email, $ip, false, true);
            hiba('Hibás kód. Írd be az appban éppen látható kódot, és ellenőrizd, hogy a telefon órája pontos-e.', 403);
        }
        $pdo->prepare(
            'UPDATE felhasznalo
                SET totp_titok = totp_uj_titok, totp_aktiv = 1, totp_utolso_lepes = ?,
                    totp_uj_titok = NULL, totp_uj_letrehozva = NULL
              WHERE id = ?'
        )->execute([$lepes, $f['id']]);
        json_valasz(['ok' => true, 'tartalekkodok' => uj_tartalekkodok($pdo, $f['id'])]);

    case 'uj_tartalek':
        if (!$aktiv) {
            hiba('A kétlépcsős belépés nincs bekapcsolva.', 409);
        }
        json_valasz(['ok' => true, 'tartalekkodok' => uj_tartalekkodok($pdo, $f['id'])]);

    case 'kikapcsolas':
        if (!$aktiv) {
            hiba('A kétlépcsős belépés nincs bekapcsolva.', 409);
        }
        if (!masodik_lepes($pdo, $f, $kod)['ok']) {
            probalkozas_rogzites($pdo, $email, $ip, false, true);
            hiba('Hibás vagy már felhasznált kód.', 403);
        }
        $pdo->beginTransaction();
        $pdo->prepare(
            'UPDATE felhasznalo
                SET totp_aktiv = 0, totp_titok = NULL, totp_utolso_lepes = NULL,
                    totp_uj_titok = NULL, totp_uj_letrehozva = NULL
              WHERE id = ?'
        )->execute([$f['id']]);
        $pdo->prepare('DELETE FROM tartalek_kod WHERE felhasznalo_id = ?')->execute([$f['id']]);
        $pdo->commit();
        json_valasz(['ok' => true]);
}
