<?php
/**
 * CSV-export (Excelhez): soronként egy bontássor, az átvezetések külön sorban.
 *   GET ?tol=ÉÉÉÉ-HH-NN&ig=ÉÉÉÉ-HH-NN  (mindkettő elhagyható)
 * Pontosvesszővel tagolt, UTF-8 BOM-mal, ahogy a magyar Excel várja.
 */
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';

metodus('GET');
belepes_kotelezo();
$pdo = db();

function datum_param(string $nev): ?string
{
    $ertek = $_GET[$nev] ?? '';
    if ($ertek === '') {
        return null;
    }
    $d = DateTimeImmutable::createFromFormat('!Y-m-d', $ertek);
    if (!$d || $d->format('Y-m-d') !== $ertek) {
        hiba("Hibás dátum: $nev", 400);
    }
    return $ertek;
}

/** Szöveges cella: a képletként értelmezhető kezdőkaraktert az Excel ne futtassa le. */
function szoveg(?string $s): string
{
    $s = (string) $s;
    return preg_match('/^[=+\-@\t\r]/', $s) ? "'" . $s : $s;
}

$tol = datum_param('tol') ?? '0001-01-01';
$ig = datum_param('ig') ?? '9999-12-31';

// Névtárak a hivatkozásokhoz (a törölt törzsadatok neve is kell a régi tételekhez).
$nevek = [];
foreach (['tarca', 'bolt'] as $t) {
    $nevek[$t] = $pdo->query("SELECT id, nev FROM `$t`")->fetchAll(PDO::FETCH_KEY_PAIR);
}
// A törölt címke a tételekről is lekerült, ezért a CSV-ben sem szerepel.
$nevek['cimke'] = $pdo->query('SELECT id, nev FROM cimke WHERE torolve = 0')->fetchAll(PDO::FETCH_KEY_PAIR);
$kategoriak = [];
foreach ($pdo->query('SELECT id, nev, szulo_id FROM kategoria') as $k) {
    $kategoriak[$k['id']] = $k;
}

$st = $pdo->prepare(
    'SELECT * FROM tranzakcio WHERE torolve = 0 AND datum BETWEEN ? AND ? ORDER BY datum, letrehozva'
);
$st->execute([$tol, $ig]);
$tranzakciok = $st->fetchAll();

$tetelek = $fizetesek = $cimkek = [];
foreach (array_chunk(array_column($tranzakciok, 'id'), 500) as $idk) {
    $hely = implode(',', array_fill(0, count($idk), '?'));
    $q = $pdo->prepare("SELECT * FROM tranzakcio_tetel WHERE tranzakcio_id IN ($hely) ORDER BY sorrend, id");
    $q->execute($idk);
    foreach ($q as $t) {
        $tetelek[$t['tranzakcio_id']][] = $t;
    }
    $q = $pdo->prepare("SELECT * FROM tranzakcio_fizetes WHERE tranzakcio_id IN ($hely) ORDER BY osszeg DESC, id");
    $q->execute($idk);
    foreach ($q as $f) {
        $fizetesek[$f['tranzakcio_id']][] = $f;
    }
    $q = $pdo->prepare(
        "SELECT c.tetel_id, c.cimke_id FROM tetel_cimke c JOIN tranzakcio_tetel t ON t.id = c.tetel_id
          WHERE t.tranzakcio_id IN ($hely)"
    );
    $q->execute($idk);
    foreach ($q as $c) {
        if (isset($nevek['cimke'][$c['cimke_id']])) {
            $cimkek[$c['tetel_id']][] = $nevek['cimke'][$c['cimke_id']];
        }
    }
}

$sorok = [];
foreach ($tranzakciok as $tr) {
    $fizetes = implode(', ', array_map(
        fn ($f) => ($nevek['tarca'][$f['tarca_id']] ?? '?') . ': ' . $f['osszeg'],
        $fizetesek[$tr['id']] ?? []
    ));
    foreach ($tetelek[$tr['id']] ?? [] as $t) {
        $kat = $kategoriak[$t['kategoria_id']] ?? null;
        $fo = $kat && $kat['szulo_id'] ? ($kategoriak[$kat['szulo_id']]['nev'] ?? '?') : ($kat['nev'] ?? '?');
        $al = $kat && $kat['szulo_id'] ? $kat['nev'] : '';
        $sorok[] = [$tr['datum'], $tr['letrehozva'], [
            $tr['datum'],
            $tr['tipus'] === 'kiadas' ? 'kiadás' : 'bevétel',
            szoveg($tr['bolt_id'] ? ($nevek['bolt'][$tr['bolt_id']] ?? '?') : ''),
            $tr['vegosszeg'],
            szoveg($fo),
            szoveg($al),
            $t['osszeg'],
            szoveg($t['megjegyzes']),
            szoveg(implode(', ', $cimkek[$t['id']] ?? [])),
            szoveg($fizetes),
            szoveg($tr['megjegyzes']),
        ]];
    }
}

$st = $pdo->prepare('SELECT * FROM atvezetes WHERE torolve = 0 AND datum BETWEEN ? AND ? ORDER BY datum, modositva');
$st->execute([$tol, $ig]);
foreach ($st as $a) {
    $sorok[] = [$a['datum'], $a['modositva'], [
        $a['datum'],
        'átvezetés',
        '',
        $a['osszeg'],
        '',
        '',
        $a['osszeg'],
        '',
        '',
        szoveg(($nevek['tarca'][$a['honnan_tarca_id']] ?? '?') . ' → ' . ($nevek['tarca'][$a['hova_tarca_id']] ?? '?')),
        szoveg($a['megjegyzes']),
    ]];
}
usort($sorok, fn ($x, $y) => [$x[0], $x[1]] <=> [$y[0], $y[1]]);

$nev = 'penzugy-export' . ($tol !== '0001-01-01' ? "-$tol" : '') . ($ig !== '9999-12-31' ? "-$ig" : '') . '.csv';
header('Content-Type: text/csv; charset=utf-8');
header('Content-Disposition: attachment; filename="' . $nev . '"');

$ki = fopen('php://output', 'w');
fwrite($ki, "\xEF\xBB\xBF");
fputcsv($ki, [
    'Dátum', 'Típus', 'Bolt', 'Végösszeg', 'Kategória', 'Alkategória',
    'Bontás összege', 'Bontás megjegyzése', 'Címkék', 'Fizetés', 'Megjegyzés',
], ';', '"', '');
foreach ($sorok as [, , $sor]) {
    fputcsv($ki, $sor, ';', '"', '');
}
fclose($ki);
