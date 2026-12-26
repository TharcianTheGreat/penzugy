<?php
/**
 * Közös indító minden API-végponthoz: konfiguráció, adatbázis-kapcsolat, JSON-válasz,
 * kérésellenőrzés (CSRF) és belépés (eszköztoken).
 */
declare(strict_types=1);

// A PHP figyelmeztetése (pl. open_basedir-korlátozás) ne kerüljön a JSON-válasz elé: a naplóba megy.
ini_set('display_errors', '0');

header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

const TOKEN_SUTI = 'penzugy_token';
const TOKEN_NAPOK = 90;

// Konfiguráció és adatbázis ------------------------------------------------

/**
 * A config.php helye: helyi fejlesztés, tárhely a webgyökéren kívül, tárhely a webgyökéren belül.
 * A PENZUGY_CONFIG környezeti változó (csak a tesztek állítják) mindent felülír.
 */
function config_utvonal(): ?string
{
    $kornyezet = getenv('PENZUGY_CONFIG');
    if (is_string($kornyezet) && $kornyezet !== '') {
        return is_file($kornyezet) ? (realpath($kornyezet) ?: $kornyezet) : null;
    }
    $jeloltek = [
        __DIR__ . '/../../adat/config.php',
        __DIR__ . '/../../../penzugy_adat/config.php',
        __DIR__ . '/../penzugy_adat/config.php',
    ];
    foreach ($jeloltek as $fajl) {
        // A @ azért kell, mert open_basedir-korlátozásnál a webgyökéren kívüli útvonal figyelmeztetést adna.
        if (@is_file($fajl)) {
            return realpath($fajl) ?: $fajl;
        }
    }
    return null;
}

function config(): array
{
    static $cfg = null;
    if ($cfg === null) {
        $utvonal = config_utvonal();
        if ($utvonal === null) {
            throw new RuntimeException('Hiányzik a config.php');
        }
        $cfg = require $utvonal;
    }
    return $cfg;
}

/** A webgyökéren kívüli adatmappa (config.php, csatolmanyok/, mentesek/). */
function adat_mappa(): string
{
    static $mappa = null;
    if ($mappa !== null) {
        return $mappa;
    }
    $utvonal = config_utvonal();
    if ($utvonal === null) {
        throw new RuntimeException('Hiányzik a config.php');
    }
    $mappa = dirname($utvonal);
    if (adat_mappa_webgyokerben($mappa)) {
        mappa_vedelme($mappa);
    }
    return $mappa;
}

/** Igaz, ha az adatmappa a webgyökéren belül van (ott csak a .htaccess védi). */
function adat_mappa_webgyokerben(?string $mappa = null): bool
{
    // Parancssorból futtatva nincs webgyökér. (Üres útvonalra a realpath() az aktuális mappát adná
    // vissza, és a program feleslegesen védőfájlokat írna az adatmappába.)
    $nyers = (string) ($_SERVER['DOCUMENT_ROOT'] ?? '');
    if ($nyers === '') {
        return false;
    }
    $gyoker = realpath($nyers);
    $mappa = realpath($mappa ?? adat_mappa());
    if ($gyoker === false || $mappa === false) {
        return false;
    }
    return $mappa === $gyoker || str_starts_with($mappa . DIRECTORY_SEPARATOR, rtrim($gyoker, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR);
}

/**
 * Webgyökéren belüli adatmappánál minden hozzáférést tiltó .htaccess és egy üres index.html,
 * akkor is, ha a feltöltésből kimaradt (pl. az FTP-program nem viszi a ponttal kezdődő fájlokat).
 */
function mappa_vedelme(string $mappa): void
{
    $htaccess = $mappa . '/.htaccess';
    if (!is_file($htaccess)) {
        @file_put_contents(
            $htaccess,
            "# A program hozta létre: az adatmappából semmi nem tölthető le.\n"
            . "<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n"
            . "<IfModule !mod_authz_core.c>\n  Deny from all\n</IfModule>\n"
        );
    }
    if (!is_file($mappa . '/index.html')) {
        @file_put_contents($mappa . '/index.html', '');
    }
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo === null) {
        $c = config()['db'];
        $dsn = sprintf(
            'mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
            $c['host'],
            $c['port'] ?? 3306,
            $c['nev']
        );
        $pdo = new PDO($dsn, $c['felhasznalo'], $c['jelszo'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        // Minden időbélyeg UTC-ben tárolódik.
        $pdo->exec("SET time_zone = '+00:00'");
    }
    return $pdo;
}

function debug_mod(): bool
{
    try {
        return (bool) (config()['debug'] ?? false);
    } catch (Throwable) {
        return false;
    }
}

// Válaszok -------------------------------------------------------------------

function json_valasz(array $adat, int $kod = 200): never
{
    http_response_code($kod);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($adat, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function hiba(string $uzenet, int $kod = 400): never
{
    json_valasz(['hiba' => $uzenet], $kod);
}

set_exception_handler(function (Throwable $e): void {
    error_log('[penzugy] ' . $e);
    $adat = ['hiba' => 'Szerverhiba'];
    if (debug_mod()) {
        $adat['reszletek'] = $e->getMessage();
    }
    json_valasz($adat, 500);
});

// Kérések --------------------------------------------------------------------

/**
 * Ellenőrzi a HTTP-metódust. Módosító kérésnél (nem GET) a CSRF-ellenőrzés is lefut.
 */
function metodus(string ...$engedett): string
{
    $m = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if (!in_array($m, $engedett, true)) {
        header('Allow: ' . implode(', ', $engedett));
        hiba('Nem engedélyezett metódus', 405);
    }
    if ($m !== 'GET' && $m !== 'HEAD') {
        csrf_ellenorzes();
    } elseif (($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'penzugy') {
        // A böngésző címsorába beírt API-cím (pl. a PIN-nel zárt tableten) ne adjon ki adatot:
        // ezt a fejlécet csak az app küldi.
        hiba('Ez az adat csak az appból kérhető le.', 403);
    }
    return $m;
}

/**
 * A SameSite=Strict süti mellett: saját fejléc, JSON tartalomtípus és azonos eredet.
 * Egy idegen oldal ilyen kérést nem tud a böngészővel elküldetni.
 */
function csrf_ellenorzes(string $tartalom = 'json'): void
{
    if (($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'penzugy') {
        hiba('Érvénytelen kérés', 403);
    }
    $vart = $tartalom === 'multipart' ? 'multipart/form-data' : 'application/json';
    if (stripos($_SERVER['CONTENT_TYPE'] ?? '', $vart) !== 0) {
        hiba($tartalom === 'multipart' ? 'Fájlfeltöltés szükséges' : 'JSON kérés szükséges', 415);
    }
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '') {
        $host = (string) parse_url($origin, PHP_URL_HOST);
        $port = parse_url($origin, PHP_URL_PORT);
        if ($port !== null && $port !== false) {
            $host .= ':' . $port;
        }
        if (strcasecmp($host, $_SERVER['HTTP_HOST'] ?? '') !== 0) {
            hiba('Érvénytelen kérés', 403);
        }
    }
}

function json_bemenet(int $max_bajt = 1_000_000): array
{
    $nyers = file_get_contents('php://input', false, null, 0, $max_bajt + 1);
    if ($nyers === false || strlen($nyers) > $max_bajt) {
        hiba('Túl nagy kérés', 413);
    }
    return json_szovegbol($nyers);
}

function json_szovegbol(string $nyers): array
{
    if (trim($nyers) === '') {
        return [];
    }
    $adat = json_decode($nyers, true);
    if (!is_array($adat)) {
        hiba('Hibás JSON', 400);
    }
    return $adat;
}

/**
 * A JSON-válasz elküldése és a kapcsolat lezárása úgy, hogy a PHP utána még dolgozhasson
 * (pl. napi mentés), és a tablet közben ne várjon rá (E1). Utána a hívó feladata az exit.
 */
function json_valasz_es_folytatas(array $adat): void
{
    $json = json_encode($adat, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    http_response_code(200);
    header('Content-Type: application/json; charset=utf-8');
    ignore_user_abort(true); // ha a tablet közben bontja a kapcsolatot, a háttérmunka akkor is lefut
    if (function_exists('fastcgi_finish_request')) {
        echo $json;
        fastcgi_finish_request();
        return;
    }
    if (function_exists('litespeed_finish_request')) {
        echo $json;
        litespeed_finish_request();
        return;
    }
    // Más szervereken: a pontos hossz és a „Connection: close” után a böngésző nem vár tovább.
    // Szerveroldali tömörítésnél a hossz nem ismert; ott a válasz a háttérmunka végén ér célba.
    if (!filter_var(ini_get('zlib.output_compression'), FILTER_VALIDATE_BOOLEAN)) {
        header('Content-Length: ' . strlen($json));
        header('Connection: close');
    }
    while (ob_get_level() > 0) {
        ob_end_flush();
    }
    echo $json;
    flush();
}

/** A memóriakorlát emelése legalább ennyire, ha a tárhely engedi (ha nem, marad a régi). */
function memoria_legalabb(string $korlat): void
{
    $bajt = fn (string $k): int => (int) $k * match (strtoupper(substr(trim($k), -1))) {
        'G' => 1024 ** 3, 'M' => 1024 ** 2, 'K' => 1024, default => 1,
    };
    $most = (string) ini_get('memory_limit');
    if ($most !== '-1' && $bajt($most) < $bajt($korlat)) {
        @ini_set('memory_limit', $korlat);
    }
}

function kliens_ip(): string
{
    // Szándékosan nem az X-Forwarded-For: azt a kliens tetszőlegesen beállíthatja.
    return substr((string) ($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45);
}

function uuid4(): string
{
    $b = random_bytes(16);
    $b[6] = chr((ord($b[6]) & 0x0f) | 0x40);
    $b[8] = chr((ord($b[8]) & 0x3f) | 0x80);
    $h = bin2hex($b);
    return sprintf(
        '%s-%s-%s-%s-%s',
        substr($h, 0, 8),
        substr($h, 8, 4),
        substr($h, 12, 4),
        substr($h, 16, 4),
        substr($h, 20, 12)
    );
}

// Belépés ----------------------------------------------------------------------

/** Az app útvonala a domainen belül (pl. /penzugy/), a süti ehhez kötődik. */
function app_utvonal(): string
{
    $api = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/api/x.php'));
    return rtrim(dirname($api), '/') . '/';
}

function token_suti_beallitas(string $ertek, int $lejar): void
{
    setcookie(TOKEN_SUTI, $ertek, [
        'expires' => $lejar,
        'path' => app_utvonal(),
        'secure' => true,
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
}

/**
 * A sütiben kapott eszköztokenhez tartozó felhasználó, vagy null.
 * A lejárat gördülő: használatkor (naponta legfeljebb egyszer) újra 90 napra tolódik,
 * így csak a 90 napig nem használt eszköz lép ki magától.
 */
function aktualis_felhasznalo(): ?array
{
    static $eredmeny = false;
    if ($eredmeny !== false) {
        return $eredmeny;
    }
    $token = $_COOKIE[TOKEN_SUTI] ?? '';
    if (!is_string($token) || !preg_match('/^[0-9a-f]{64}$/', $token)) {
        return $eredmeny = null;
    }
    $st = db()->prepare(
        'SELECT t.id AS token_id, t.utolso_hasznalat, f.id, f.email
           FROM eszkoz_token t
           JOIN felhasznalo f ON f.id = t.felhasznalo_id
          WHERE t.token_hash = ? AND t.visszavonva = 0 AND t.lejar > UTC_TIMESTAMP()'
    );
    $st->execute([hash('sha256', $token)]);
    $sor = $st->fetch();
    if (!$sor) {
        return $eredmeny = null;
    }
    if (strtotime($sor['utolso_hasznalat'] . ' UTC') < time() - 86400) {
        db()->prepare(
            'UPDATE eszkoz_token
                SET utolso_hasznalat = UTC_TIMESTAMP(),
                    lejar = UTC_TIMESTAMP() + INTERVAL ' . TOKEN_NAPOK . ' DAY
              WHERE id = ?'
        )->execute([$sor['token_id']]);
        token_suti_beallitas($token, time() + TOKEN_NAPOK * 86400);
    }
    return $eredmeny = [
        'id' => $sor['id'],
        'email' => $sor['email'],
        'token_id' => $sor['token_id'],
    ];
}

function belepes_kotelezo(): array
{
    $f = aktualis_felhasznalo();
    if ($f === null) {
        hiba('Belépés szükséges', 401);
    }
    return $f;
}
