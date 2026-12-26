<?php
/**
 * A belépés közös részei (a belepes.php és a ketlepcsos.php használja):
 *   - próbálkozási korlát: 5 hiba / 15 perc e-mail-címenként, 20 / 15 perc IP-címenként, és a
 *     kétlépcsős kódokra külön napi korlát, hogy a jelszót ismerő támadó se próbálgathasson;
 *   - kétlépcsős belépés: a hitelesítő app 6 jegyű kódja (TOTP, RFC 6238: HMAC-SHA1, 30 mp)
 *     vagy egy egyszer használható tartalékkód.
 */
declare(strict_types=1);

const ZAR_PERC = 15;
const KORLAT_EMAIL = 5;
const KORLAT_IP = 20;
const KOD_NAPI_KORLAT = 20;
const TOTP_LEPES_MP = 30;
const TOTP_TURES = 1; // ennyi időlépésnyi (30 mp) óraeltérést fogad el mindkét irányban
const TOTP_KIADO = 'Penzugy'; // a hitelesítő appban ez a név látszik a kód fölött
const TOTP_BEALLITAS_PERC = 30; // ennyi idő van a bekapcsolás megerősítésére
const TARTALEK_DB = 10;
const TARTALEK_ABC = 'abcdefghjkmnpqrstuvwxyz23456789'; // hasonló jelek (0/o, 1/l/i) nélkül

// Próbálkozási korlát ------------------------------------------------------------------------

/**
 * Hány másodpercig zárolt az adott e-mail-cím vagy IP. A legutóbbi sikeres belépés
 * előtti hibák nem számítanak. (A sorrendet a sorszám adja, nem az idő: az csak másodpercre
 * pontos, így az ugyanabban a másodpercben történt hibák is számítanak.)
 */
function zarolas_mp(PDO $pdo, string $mezo, string $ertek, int $korlat, string $feltetel = '', int $ablak_perc = ZAR_PERC): int
{
    $st = $pdo->prepare(
        "SELECT COUNT(*) AS db, MAX(idopont) AS utolso, MIN(idopont) AS elso
           FROM belepes_probalkozas
          WHERE $mezo = ? AND sikeres = 0 $feltetel
            AND idopont > UTC_TIMESTAMP() - INTERVAL $ablak_perc MINUTE
            AND id > COALESCE(
                  (SELECT MAX(id) FROM belepes_probalkozas WHERE $mezo = ? AND sikeres = 1),
                  0)"
    );
    $st->execute([$ertek, $ertek]);
    $sor = $st->fetch();
    if ((int) $sor['db'] < $korlat) {
        return 0;
    }
    // A rövid ablaknál a legutóbbi hibától számít; a napinál akkor enged újra, amikor a
    // legrégebbi hiba kiesik az ablakból.
    $alap = $feltetel === '' ? $sor['utolso'] : $sor['elso'];
    return max(1, strtotime($alap . ' UTC') + $ablak_perc * 60 - time());
}

/** 429-es válasz, ha az e-mail-cím vagy az IP túl sok hibát gyűjtött. */
function zarolas_ellenorzes(PDO $pdo, string $email, string $ip): void
{
    $pdo->exec('DELETE FROM belepes_probalkozas WHERE idopont < UTC_TIMESTAMP() - INTERVAL 30 DAY');
    $varj = max(
        zarolas_mp($pdo, 'email', $email, KORLAT_EMAIL),
        zarolas_mp($pdo, 'ip', $ip, KORLAT_IP),
        zarolas_mp($pdo, 'email', $email, KOD_NAPI_KORLAT, 'AND kod_hiba = 1', 24 * 60)
    );
    if ($varj <= 0) {
        return;
    }
    header('Retry-After: ' . $varj);
    $mikor = $varj > 3600
        ? (int) ceil($varj / 3600) . ' óra múlva'
        : (int) ceil($varj / 60) . ' perc múlva';
    json_valasz([
        'hiba' => 'Túl sok sikertelen próbálkozás. Próbáld újra ' . $mikor . '.',
        'varj_mp' => $varj,
    ], 429);
}

function probalkozas_rogzites(PDO $pdo, string $email, string $ip, bool $sikeres, bool $kod_hiba = false): void
{
    $pdo->prepare(
        'INSERT INTO belepes_probalkozas (email, ip, idopont, sikeres, kod_hiba) VALUES (?, ?, UTC_TIMESTAMP(), ?, ?)'
    )->execute([$email, $ip, $sikeres ? 1 : 0, $kod_hiba ? 1 : 0]);
}

/** Ha az adatbázisból még hiányzik a kétlépcsős belépés (sql/004), érthető 503-as válasz; más hibát továbbad. */
function sema_hiany_kezelese(PDOException $e): never
{
    if (in_array($e->getCode(), ['42S22', '42S02'], true)) {
        hiba('A szerver adatbázisa frissítésre vár (sql/004_ketlepcsos.sql)', 503);
    }
    throw $e;
}

function felhasznalo_lekerese(PDO $pdo, string $mezo, string $ertek): ?array
{
    try {
        $st = $pdo->prepare(
            "SELECT id, email, jelszo_hash, totp_aktiv, totp_titok, totp_utolso_lepes,
                    totp_uj_titok, totp_uj_letrehozva
               FROM felhasznalo WHERE $mezo = ?"
        );
        $st->execute([$ertek]);
    } catch (PDOException $e) {
        sema_hiany_kezelese($e);
    }
    return $st->fetch() ?: null;
}

/** Nem létező fióknál is ugyanannyi ideig tart, így a válaszidőből nem derül ki, létezik-e. */
function jelszo_ellenorzes(?array $f, string $jelszo): bool
{
    if ($f === null) {
        password_verify($jelszo, password_hash('ures', PASSWORD_DEFAULT));
        return false;
    }
    return password_verify($jelszo, $f['jelszo_hash']);
}

// TOTP (a hitelesítő app kódja) --------------------------------------------------------------

function base32_kodolas(string $bajtok): string
{
    $abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $bitek = '';
    foreach (str_split($bajtok) as $b) {
        $bitek .= str_pad(decbin(ord($b)), 8, '0', STR_PAD_LEFT);
    }
    $ki = '';
    foreach (str_split($bitek, 5) as $resz) {
        $ki .= $abc[bindec(str_pad($resz, 5, '0'))];
    }
    return $ki;
}

function base32_dekodolas(string $szoveg): ?string
{
    $abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $szoveg = strtoupper(preg_replace('/[\s=]/', '', $szoveg) ?? '');
    $bitek = '';
    foreach (str_split($szoveg) as $c) {
        $i = strpos($abc, $c);
        if ($i === false) {
            return null;
        }
        $bitek .= str_pad(decbin($i), 5, '0', STR_PAD_LEFT);
    }
    $ki = '';
    foreach (str_split($bitek, 8) as $resz) {
        if (strlen($resz) === 8) {
            $ki .= chr(bindec($resz));
        }
    }
    return $ki;
}

/** Új, véletlen titok (160 bit, base32-ben 32 karakter). */
function uj_totp_titok(): string
{
    return base32_kodolas(random_bytes(20));
}

/** A 6 jegyű kód egy adott időlépésre (RFC 4226 / 6238). */
function totp_kod(string $titok_bajtok, int $lepes): string
{
    $hmac = hash_hmac('sha1', pack('J', $lepes), $titok_bajtok, true);
    $eltolas = ord($hmac[19]) & 0x0f;
    $szam = ((ord($hmac[$eltolas]) & 0x7f) << 24)
        | (ord($hmac[$eltolas + 1]) << 16)
        | (ord($hmac[$eltolas + 2]) << 8)
        | ord($hmac[$eltolas + 3]);
    return str_pad((string) ($szam % 1_000_000), 6, '0', STR_PAD_LEFT);
}

/**
 * A kódhoz tartozó időlépés, ha a kód most érvényes és későbbi a legutóbb elfogadottnál
 * (így egy már használt kód nem fogadható el újra); különben null.
 */
function totp_lepes(string $titok, string $kod, ?int $utolso, ?int $ido = null): ?int
{
    $bajtok = base32_dekodolas($titok);
    if ($bajtok === null || $bajtok === '' || !preg_match('/^\d{6}$/', $kod)) {
        return null;
    }
    $most = intdiv($ido ?? time(), TOTP_LEPES_MP);
    for ($d = -TOTP_TURES; $d <= TOTP_TURES; $d++) {
        $lepes = $most + $d;
        if ($utolso !== null && $lepes <= $utolso) {
            continue;
        }
        if (hash_equals(totp_kod($bajtok, $lepes), $kod)) {
            return $lepes;
        }
    }
    return null;
}

/** Az otpauth:// cím, amit a hitelesítő app a QR-kódból beolvas. */
function totp_uri(string $titok, string $email): string
{
    return 'otpauth://totp/' . rawurlencode(TOTP_KIADO . ':' . $email)
        . '?secret=' . $titok
        . '&issuer=' . rawurlencode(TOTP_KIADO)
        . '&algorithm=SHA1&digits=6&period=' . TOTP_LEPES_MP;
}

// Tartalékkódok ------------------------------------------------------------------------------

function tartalek_normalizalas(string $kod): string
{
    return preg_replace('/[^a-z0-9]/', '', mb_strtolower($kod)) ?? '';
}

function tartalek_hash(string $normalizalt): string
{
    return hash('sha256', 'penzugy-tartalekkod:' . $normalizalt);
}

/** Új tartalékkódok (a régiek érvénytelenek lesznek). A kódok csak most látszanak, a szerver csak a hash-üket tárolja. */
function uj_tartalekkodok(PDO $pdo, string $felhasznalo_id): array
{
    $kodok = [];
    for ($i = 0; $i < TARTALEK_DB; $i++) {
        $k = '';
        for ($j = 0; $j < 10; $j++) {
            $k .= TARTALEK_ABC[random_int(0, strlen(TARTALEK_ABC) - 1)];
        }
        $kodok[] = substr($k, 0, 5) . '-' . substr($k, 5);
    }
    $pdo->beginTransaction();
    $pdo->prepare('DELETE FROM tartalek_kod WHERE felhasznalo_id = ?')->execute([$felhasznalo_id]);
    $be = $pdo->prepare('INSERT INTO tartalek_kod (id, felhasznalo_id, kod_hash) VALUES (?, ?, ?)');
    foreach ($kodok as $k) {
        $be->execute([uuid4(), $felhasznalo_id, tartalek_hash(tartalek_normalizalas($k))]);
    }
    $pdo->commit();
    return $kodok;
}

function tartalek_maradt(PDO $pdo, string $felhasznalo_id): int
{
    $st = $pdo->prepare('SELECT COUNT(*) FROM tartalek_kod WHERE felhasznalo_id = ? AND felhasznalva IS NULL');
    $st->execute([$felhasznalo_id]);
    return (int) $st->fetchColumn();
}

/**
 * A második lépés: a hitelesítő app 6 jegyű kódja, vagy egy még fel nem használt tartalékkód.
 * Sikernél a kód elhasználódik (az app kódja is: ugyanaz a kód másodszor nem jó).
 * @return array{ok: bool, tartalek: bool}
 */
function masodik_lepes(PDO $pdo, array $f, string $kod): array
{
    $szamok = preg_replace('/\s+/', '', $kod) ?? '';
    if (preg_match('/^\d{6}$/', $szamok)) {
        $utolso = $f['totp_utolso_lepes'] === null ? null : (int) $f['totp_utolso_lepes'];
        $lepes = totp_lepes((string) $f['totp_titok'], $szamok, $utolso);
        if ($lepes === null) {
            return ['ok' => false, 'tartalek' => false];
        }
        // Egyszerre érkező két kérés közül is csak az egyik használhatja el ugyanazt a kódot.
        $st = $pdo->prepare(
            'UPDATE felhasznalo SET totp_utolso_lepes = ?
              WHERE id = ? AND (totp_utolso_lepes IS NULL OR totp_utolso_lepes < ?)'
        );
        $st->execute([$lepes, $f['id'], $lepes]);
        return ['ok' => $st->rowCount() === 1, 'tartalek' => false];
    }
    $norm = tartalek_normalizalas($kod);
    if (strlen($norm) !== 10) {
        return ['ok' => false, 'tartalek' => false];
    }
    $st = $pdo->prepare(
        'UPDATE tartalek_kod SET felhasznalva = UTC_TIMESTAMP()
          WHERE felhasznalo_id = ? AND kod_hash = ? AND felhasznalva IS NULL'
    );
    $st->execute([$f['id'], tartalek_hash($norm)]);
    $ok = $st->rowCount() === 1;
    return ['ok' => $ok, 'tartalek' => $ok];
}
