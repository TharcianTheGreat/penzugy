<?php
/**
 * Blokkfotók.
 *   POST (multipart): id, tranzakcio_id, letrehozva, fajl → a fotó mentése a webgyökéren kívülre.
 *        Ugyanazzal az azonosítóval ismételt feltöltés nem hiba (a kliens újrapróbálhat).
 *        A tárhely átmeneti gondjainál (pl. betelt lemez) 503 a válasz: a kliens később újrapróbálja.
 *        409-nél a „kod” mondja meg, miért: torolt_tranzakcio (a fotó eldobható) vagy
 *        ismeretlen_tranzakcio (a tétel még nincs a szerveren).
 *   GET ?id=<uuid> → a fotó, csak belépve.
 */
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';
require __DIR__ . '/_szinkron.php';

const MAX_MERET = 5 * 1024 * 1024;
const TIPUSOK = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];

$metodus = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($metodus !== 'GET' && $metodus !== 'POST') {
    header('Allow: GET, POST');
    hiba('Nem engedélyezett metódus', 405);
}
if ($metodus === 'POST') {
    csrf_ellenorzes('multipart');
}
belepes_kotelezo();
$pdo = db();

function csatolmany_mappa(): string
{
    $mappa = adat_mappa() . '/csatolmanyok';
    if (!is_dir($mappa) && !mkdir($mappa, 0750, true) && !is_dir($mappa)) {
        throw new RuntimeException('A csatolmánymappa nem hozható létre');
    }
    return $mappa;
}

function csatolmany_sor(PDO $pdo, string $id): ?array
{
    $st = $pdo->prepare('SELECT * FROM csatolmany WHERE id = ?');
    $st->execute([$id]);
    return $st->fetch() ?: null;
}

// Letöltés ------------------------------------------------------------------------------

if ($metodus === 'GET') {
    try {
        $id = mezo('uuid', $_GET['id'] ?? null, 'id');
    } catch (AdatHiba $e) {
        hiba($e->getMessage(), 400);
    }
    $sor = csatolmany_sor($pdo, $id);
    $fajl = $sor ? csatolmany_mappa() . '/' . basename($sor['fajlnev']) : null;
    if (!$sor || $sor['torolve'] || !is_file($fajl)) {
        hiba('Nincs ilyen fotó', 404);
    }
    // Egy azonosítóhoz tartozó fájl soha nem változik, így a böngésző sokáig tárolhatja (csak magának).
    header('Content-Type: ' . $sor['mime']);
    header('Content-Length: ' . filesize($fajl));
    header('Content-Disposition: inline; filename="' . $sor['fajlnev'] . '"');
    header('Cache-Control: private, max-age=31536000, immutable');
    readfile($fajl);
    exit;
}

// Feltöltés ------------------------------------------------------------------------------

try {
    $id = mezo('uuid', $_POST['id'] ?? null, 'id');
    $tranzakcio_id = mezo('uuid', $_POST['tranzakcio_id'] ?? null, 'tranzakcio_id');
    $letrehozva = mezo('ido', $_POST['letrehozva'] ?? null, 'letrehozva');
} catch (AdatHiba $e) {
    hiba($e->getMessage(), 400);
}

$meglevo = csatolmany_sor($pdo, $id);
if ($meglevo) {
    json_valasz(['ok' => true, 'csatolmany' => sor_kimenet('csatolmany', $meglevo)]);
}

$fajl = $_FILES['fajl'] ?? null;
if (!is_array($fajl) || !isset($fajl['error']) || is_array($fajl['error'])) {
    hiba('Hiányzó fájl', 400);
}
if ($fajl['error'] === UPLOAD_ERR_INI_SIZE || $fajl['error'] === UPLOAD_ERR_FORM_SIZE || $fajl['size'] > MAX_MERET) {
    hiba('A fotó túl nagy (legfeljebb 5 MB, illetve amennyit a tárhely enged)', 413);
}
if ($fajl['error'] === UPLOAD_ERR_NO_FILE) {
    hiba('Hiányzó fájl', 400);
}
if ($fajl['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($fajl['tmp_name'])) {
    // Félbeszakadt feltöltés, hiányzó vagy betelt ideiglenes mappa: a tárhely gondja, nem a fotóé.
    error_log('[penzugy] fotófeltöltés: PHP hibakód ' . $fajl['error']);
    hiba('A feltöltés most nem sikerült, később újrapróbálja', 503);
}
$mime = (new finfo(FILEINFO_MIME_TYPE))->file($fajl['tmp_name']);
if (!isset(TIPUSOK[$mime])) {
    hiba('Csak JPEG, PNG vagy WebP kép tölthető fel', 415);
}

$tranzakcio = rekord($pdo, 'tranzakcio', $tranzakcio_id, 'id, torolve');
if (!$tranzakcio) {
    json_valasz(['hiba' => 'Ismeretlen tranzakció (még nincs a szerveren)', 'kod' => 'ismeretlen_tranzakcio'], 409);
}
if ($tranzakcio['torolve']) {
    json_valasz(['hiba' => 'A tranzakciót törölték', 'kod' => 'torolt_tranzakcio'], 409);
}

// Előbb ideiglenes néven: egy párhuzamos, ugyanilyen feltöltés így nem írhatja felül (és nem
// törölheti) a már elmentett fájlt. A végleges nevet csak a sikeres adatbázis-írás után kapja.
$fajlnev = $id . '.' . TIPUSOK[$mime];
$cel = csatolmany_mappa() . '/' . $fajlnev;
$atmeneti = $cel . '.' . bin2hex(random_bytes(6)) . '.tmp';
if (!move_uploaded_file($fajl['tmp_name'], $atmeneti)) {
    @unlink($atmeneti);
    error_log('[penzugy] fotófeltöltés: a fájl nem helyezhető át');
    hiba('A fotó most nem menthető, később újrapróbálja', 503);
}

$pdo->beginTransaction();
try {
    $pdo->exec('UPDATE szinkron_szamlalo SET ertek = LAST_INSERT_ID(ertek + 1)');
    $verzio = (int) $pdo->query('SELECT LAST_INSERT_ID()')->fetchColumn();
    $most = (new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d H:i:s.v');
    $pdo->prepare(
        'INSERT INTO csatolmany (id, tranzakcio_id, fajlnev, mime, meret, letrehozva, modositva, szerver_verzio, torolve)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)'
    )->execute([$id, $tranzakcio_id, $fajlnev, $mime, (int) filesize($atmeneti), $letrehozva, $most, $verzio]);
    if (!rename($atmeneti, $cel)) {
        throw new RuntimeException('A fotó nem nevezhető át');
    }
    $pdo->commit();
} catch (Throwable $e) {
    $pdo->rollBack();
    @unlink($atmeneti);
    // Közben egy másik kérés már elmentette ugyanezt a fotót: az nem hiba.
    $meglevo = csatolmany_sor($pdo, $id);
    if ($meglevo) {
        json_valasz(['ok' => true, 'csatolmany' => sor_kimenet('csatolmany', $meglevo)]);
    }
    throw $e;
}

json_valasz(['ok' => true, 'csatolmany' => sor_kimenet('csatolmany', csatolmany_sor($pdo, $id))]);
