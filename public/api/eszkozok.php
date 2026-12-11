<?php
/**
 * A fiókba belépett eszközök (D1: elveszett vagy ellopott tablet kiléptetése).
 *   GET                    → {eszkozok: [{id, nev, letrehozva, utolso_hasznalat, ez}]}
 *   POST {id}              → az adott eszköz kiléptetése
 *   POST {mindenMas: true} → minden más eszköz kiléptetése (ez marad belépve)
 */
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

$metodus = metodus('GET', 'POST');
$f = belepes_kotelezo();
$pdo = db();

if ($metodus === 'POST') {
    $be = json_bemenet(1000);
    if (($be['mindenMas'] ?? false) === true) {
        $st = $pdo->prepare('UPDATE eszkoz_token SET visszavonva = 1 WHERE felhasznalo_id = ? AND id <> ? AND visszavonva = 0');
        $st->execute([$f['id'], $f['token_id']]);
        json_valasz(['ok' => true, 'kileptetve' => $st->rowCount()]);
    }
    $id = $be['id'] ?? null;
    if (!is_string($id) || !preg_match('/^[0-9a-f-]{36}$/', $id)) {
        hiba('Hiányzó eszközazonosító', 400);
    }
    if ($id === $f['token_id']) {
        hiba('Ezt az eszközt a Kilépés gombbal léptetheted ki.', 400);
    }
    // Csak a saját fiók eszközét lehet kiléptetni.
    $st = $pdo->prepare('UPDATE eszkoz_token SET visszavonva = 1 WHERE id = ? AND felhasznalo_id = ?');
    $st->execute([$id, $f['id']]);
    json_valasz(['ok' => true, 'kileptetve' => $st->rowCount()]);
}

$st = $pdo->prepare(
    'SELECT id, eszkoz_nev, letrehozva, utolso_hasznalat
       FROM eszkoz_token
      WHERE felhasznalo_id = ? AND visszavonva = 0 AND lejar > UTC_TIMESTAMP()
      ORDER BY utolso_hasznalat DESC, letrehozva DESC'
);
$st->execute([$f['id']]);
$iso = fn (string $d): string => str_replace(' ', 'T', $d) . 'Z';
$eszkozok = [];
foreach ($st as $sor) {
    $eszkozok[] = [
        'id' => $sor['id'],
        'nev' => $sor['eszkoz_nev'] ?? 'Névtelen eszköz',
        'letrehozva' => $iso($sor['letrehozva']),
        'utolso_hasznalat' => $iso($sor['utolso_hasznalat']),
        'ez' => $sor['id'] === $f['token_id'],
    ];
}
json_valasz(['eszkozok' => $eszkozok]);
