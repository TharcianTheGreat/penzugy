<?php
/**
 * A szinkron szerveroldali logikája: mezőellenőrzés, üzleti szabályok, mentés verziószámmal,
 * és a változások lekérdezése egy adott verzió óta.
 *
 * Szinkronegységek: a tranzakció a bontásaival (tetelek, bennük cimkek) és fizetéseivel együtt,
 * a tárcacsoport a tagjaival együtt utazik; minden más egy rekord.
 */
declare(strict_types=1);

final class AdatHiba extends RuntimeException
{
}

const LAPMERET = 500;
const MAX_EGESZ = 9007199254740991; // JavaScriptben ennél nagyobb egész nem pontos

/** Egységenként a mezők és a szabályuk. „?” = lehet null. */
function entitasok(): array
{
    return [
        'tarca' => [
            'nev' => 'szoveg:1:60',
            'tipus' => 'enum:keszpenz,bankszamla,hitelkartya,megtakaritas,szep,egyeb',
            'penznem' => 'penznem',
            'nyito_egyenleg' => 'egesz',
            'sorrend' => 'egesz',
            'archivalt' => 'logikai',
        ],
        'tarca_csoport' => [
            'nev' => 'szoveg:1:60',
        ],
        'kategoria' => [
            'nev' => 'szoveg:1:60',
            'szulo_id' => 'uuid?',
            'tipus' => 'enum:kiadas,bevetel',
            'ikon' => 'szoveg?:0:40',
            'szin' => 'szin?',
            'sorrend' => 'egesz',
            'archivalt' => 'logikai',
        ],
        'bolt' => [
            'nev' => 'szoveg:1:100',
            'alap_kategoria_id' => 'uuid?',
            'alap_tarca_id' => 'uuid?',
            'archivalt' => 'logikai',
        ],
        'cimke' => [
            'nev' => 'szoveg:1:40',
            'szin' => 'szin?',
        ],
        'tranzakcio' => [
            'tipus' => 'enum:kiadas,bevetel',
            'datum' => 'datum',
            'bolt_id' => 'uuid?',
            'vegosszeg' => 'pozitiv',
            'megjegyzes' => 'szoveg?:0:2000',
            'letrehozva' => 'ido',
        ],
        'atvezetes' => [
            'datum' => 'datum',
            'honnan_tarca_id' => 'uuid',
            'hova_tarca_id' => 'uuid',
            'osszeg' => 'pozitiv',
            'megjegyzes' => 'szoveg?:0:255',
        ],
        // Csak letöltésre: a csatolmány a feltöltő végponton jön létre (5. lépés).
        'csatolmany' => [
            'tranzakcio_id' => 'uuid',
            'fajlnev' => 'szoveg:1:100',
            'mime' => 'szoveg:1:40',
            'meret' => 'egesz',
            'letrehozva' => 'ido',
        ],
    ];
}

const CSAK_LETOLTHETO = ['csatolmany'];

// Mezőellenőrzés -------------------------------------------------------------

/** Egy mező ellenőrzése és normalizálása az adatbázis formátumára. Hibánál AdatHiba. */
function mezo(string $szabaly, mixed $ertek, string $nev): mixed
{
    $reszek = explode(':', $szabaly);
    $tipus = array_shift($reszek);
    $lehet_null = str_ends_with($tipus, '?');
    $tipus = rtrim($tipus, '?');

    if ($ertek === null || ($lehet_null && $ertek === '')) {
        if ($lehet_null) {
            return null;
        }
        // Alapértékek a hiányzó, nem kötelező jellegű mezőkhöz.
        switch ($tipus) {
            case 'egesz':
                return 0;
            case 'logikai':
                return 0;
            case 'penznem':
                return 'HUF';
        }
        throw new AdatHiba("Hiányzó mező: $nev");
    }

    switch ($tipus) {
        case 'szoveg':
            if (!is_string($ertek)) {
                throw new AdatHiba("Szöveg kell: $nev");
            }
            $ertek = trim($ertek);
            $hossz = mb_strlen($ertek);
            if ($hossz < (int) $reszek[0] || $hossz > (int) $reszek[1]) {
                throw new AdatHiba("Hibás hossz: $nev ({$reszek[0]}–{$reszek[1]} karakter)");
            }
            return ($lehet_null && $ertek === '') ? null : $ertek;

        case 'enum':
            if (!is_string($ertek) || !in_array($ertek, explode(',', $reszek[0]), true)) {
                throw new AdatHiba("Ismeretlen érték: $nev");
            }
            return $ertek;

        case 'egesz':
        case 'pozitiv':
            if (!is_int($ertek) || abs($ertek) > MAX_EGESZ) {
                throw new AdatHiba("Egész szám kell: $nev");
            }
            if ($tipus === 'pozitiv' && $ertek <= 0) {
                throw new AdatHiba("Pozitív szám kell: $nev");
            }
            return $ertek;

        case 'logikai':
            if ($ertek === true || $ertek === 1) {
                return 1;
            }
            if ($ertek === false || $ertek === 0) {
                return 0;
            }
            throw new AdatHiba("Igen/nem érték kell: $nev");

        case 'uuid':
            if (!is_string($ertek) || !preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $ertek)) {
                throw new AdatHiba("Hibás azonosító: $nev");
            }
            return strtolower($ertek);

        case 'szin':
            if (!is_string($ertek) || !preg_match('/^#[0-9a-f]{6}$/i', $ertek)) {
                throw new AdatHiba("Hibás szín: $nev");
            }
            return strtolower($ertek);

        case 'penznem':
            if (!is_string($ertek) || !preg_match('/^[A-Z]{3}$/', $ertek)) {
                throw new AdatHiba("Hibás pénznem: $nev");
            }
            return $ertek;

        case 'datum':
            if (!is_string($ertek) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $ertek, $m)
                || !checkdate((int) $m[2], (int) $m[3], (int) $m[1])
                || (int) $m[1] < 1900 || (int) $m[1] > 2200) {
                throw new AdatHiba("Hibás dátum: $nev");
            }
            return $ertek;

        case 'ido':
            return ido_be($ertek, $nev);
    }
    throw new LogicException("Ismeretlen szabály: $szabaly");
}

/** ISO 8601 UTC időbélyeg (2026-11-27T10:15:00.123Z) → MySQL DATETIME(3) ('2026-11-27 10:15:00.123'). */
function ido_be(mixed $ertek, string $nev): string
{
    if (!is_string($ertek)
        || !preg_match('/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,3})?Z$/', $ertek, $m)
        || (int) $m[2] > 23 || (int) $m[3] > 59 || (int) $m[4] > 59) {
        throw new AdatHiba("Hibás időbélyeg: $nev");
    }
    $ido = new DateTimeImmutable($ertek);
    // A DateTime a nem létező napot (pl. február 30.) csendben továbbgörgetné; ezt kiszűrjük.
    if ($ido->format('Y-m-d') !== $m[1]) {
        throw new AdatHiba("Hibás időbélyeg: $nev");
    }
    return $ido->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s.v');
}

/** MySQL DATETIME(3) → ISO 8601 UTC. */
function ido_ki(?string $ertek): ?string
{
    if ($ertek === null) {
        return null;
    }
    $ido = new DateTimeImmutable($ertek, new DateTimeZone('UTC'));
    return $ido->format('Y-m-d\TH:i:s.v\Z');
}

// Hivatkozások ------------------------------------------------------------------

/** Egy rekord adott oszlopai, vagy null, ha nincs ilyen. A törölt rekordra is lehet hivatkozni. */
function rekord(PDO $pdo, string $tabla, string $id, string $oszlopok = 'id'): ?array
{
    $st = $pdo->prepare("SELECT $oszlopok FROM `$tabla` WHERE id = ?");
    $st->execute([$id]);
    return $st->fetch() ?: null;
}

function kotelezo_rekord(PDO $pdo, string $tabla, ?string $id, string $leiras, string $oszlopok = 'id'): ?array
{
    if ($id === null) {
        return null;
    }
    $sor = rekord($pdo, $tabla, $id, $oszlopok);
    if ($sor === null) {
        throw new AdatHiba("Ismeretlen $leiras");
    }
    return $sor;
}

// Egységek normalizálása és üzleti szabályai -----------------------------------------

/** Az egység gyerekelemei (tranzakció: tetelek, fizetesek; tárcacsoport: tagok). */
function gyerekek_normalizalasa(string $tipus, array $adat): array
{
    if ($tipus === 'tarca_csoport') {
        $tagok = $adat['tagok'] ?? [];
        if (!is_array($tagok) || count($tagok) > 200) {
            throw new AdatHiba('Hibás taglista');
        }
        $tagok = array_values(array_unique(array_map(fn ($t) => mezo('uuid', $t, 'tagok'), $tagok)));
        return ['tagok' => $tagok];
    }

    if ($tipus === 'tranzakcio') {
        $tetelek = $adat['tetelek'] ?? null;
        $fizetesek = $adat['fizetesek'] ?? null;
        if (!is_array($tetelek) || count($tetelek) < 1 || count($tetelek) > 200) {
            throw new AdatHiba('Legalább egy bontássor kell (legfeljebb 200)');
        }
        if (!is_array($fizetesek) || count($fizetesek) < 1 || count($fizetesek) > 20) {
            throw new AdatHiba('Legalább egy fizetési sor kell (legfeljebb 20)');
        }
        $norm_tetelek = [];
        foreach (array_values($tetelek) as $i => $t) {
            if (!is_array($t)) {
                throw new AdatHiba('Hibás bontássor');
            }
            $cimkek = $t['cimkek'] ?? [];
            if (!is_array($cimkek) || count($cimkek) > 20) {
                throw new AdatHiba('Hibás címkelista');
            }
            $norm_tetelek[] = [
                'id' => mezo('uuid', $t['id'] ?? null, 'tetel.id'),
                'kategoria_id' => mezo('uuid', $t['kategoria_id'] ?? null, 'tetel.kategoria_id'),
                'osszeg' => mezo('pozitiv', $t['osszeg'] ?? null, 'tetel.osszeg'),
                'megjegyzes' => mezo('szoveg?:0:255', $t['megjegyzes'] ?? null, 'tetel.megjegyzes'),
                'sorrend' => array_key_exists('sorrend', $t) ? mezo('egesz', $t['sorrend'], 'tetel.sorrend') : $i,
                'cimkek' => array_values(array_unique(array_map(fn ($c) => mezo('uuid', $c, 'tetel.cimkek'), $cimkek))),
            ];
        }
        $norm_fizetesek = [];
        foreach (array_values($fizetesek) as $f) {
            if (!is_array($f)) {
                throw new AdatHiba('Hibás fizetési sor');
            }
            $norm_fizetesek[] = [
                'id' => mezo('uuid', $f['id'] ?? null, 'fizetes.id'),
                'tarca_id' => mezo('uuid', $f['tarca_id'] ?? null, 'fizetes.tarca_id'),
                'osszeg' => mezo('pozitiv', $f['osszeg'] ?? null, 'fizetes.osszeg'),
            ];
        }
        $idk = array_merge(array_column($norm_tetelek, 'id'), array_column($norm_fizetesek, 'id'));
        if (count($idk) !== count(array_unique($idk))) {
            throw new AdatHiba('Ismétlődő sorazonosító');
        }
        return ['tetelek' => $norm_tetelek, 'fizetesek' => $norm_fizetesek];
    }

    return [];
}

/** Hivatkozások és üzleti szabályok ellenőrzése (az adatbázis-tranzakción belül). */
function szabalyok_ellenorzese(PDO $pdo, string $tipus, array $sor, array $gyerekek): void
{
    switch ($tipus) {
        case 'kategoria':
            if ($sor['szulo_id'] !== null) {
                if ($sor['szulo_id'] === $sor['id']) {
                    throw new AdatHiba('A kategória nem lehet saját maga szülője');
                }
                $szulo = kotelezo_rekord($pdo, 'kategoria', $sor['szulo_id'], 'szülőkategória', 'szulo_id, tipus');
                if ($szulo['szulo_id'] !== null) {
                    throw new AdatHiba('Alkategória alá nem tehető újabb alkategória');
                }
                if ($szulo['tipus'] !== $sor['tipus']) {
                    throw new AdatHiba('Az alkategória típusa egyezzen a főkategóriáéval');
                }
            }
            break;

        case 'bolt':
            kotelezo_rekord($pdo, 'kategoria', $sor['alap_kategoria_id'], 'alapkategória');
            kotelezo_rekord($pdo, 'tarca', $sor['alap_tarca_id'], 'alap tárca');
            break;

        case 'tarca_csoport':
            foreach ($gyerekek['tagok'] as $tarca_id) {
                kotelezo_rekord($pdo, 'tarca', $tarca_id, 'tárca a csoportban');
            }
            break;

        case 'atvezetes':
            if ($sor['honnan_tarca_id'] === $sor['hova_tarca_id']) {
                throw new AdatHiba('Az átvezetés forrása és célja nem lehet ugyanaz a tárca');
            }
            kotelezo_rekord($pdo, 'tarca', $sor['honnan_tarca_id'], 'forrástárca');
            kotelezo_rekord($pdo, 'tarca', $sor['hova_tarca_id'], 'céltárca');
            break;

        case 'tranzakcio':
            kotelezo_rekord($pdo, 'bolt', $sor['bolt_id'], 'bolt');
            $osszeg_tetel = 0;
            foreach ($gyerekek['tetelek'] as $t) {
                $kat = kotelezo_rekord($pdo, 'kategoria', $t['kategoria_id'], 'kategória', 'tipus');
                if ($kat['tipus'] !== $sor['tipus']) {
                    throw new AdatHiba('A bontássor kategóriájának típusa nem egyezik a tranzakcióéval');
                }
                foreach ($t['cimkek'] as $cimke_id) {
                    kotelezo_rekord($pdo, 'cimke', $cimke_id, 'címke');
                }
                $osszeg_tetel += $t['osszeg'];
            }
            $osszeg_fizetes = 0;
            foreach ($gyerekek['fizetesek'] as $f) {
                kotelezo_rekord($pdo, 'tarca', $f['tarca_id'], 'tárca');
                $osszeg_fizetes += $f['osszeg'];
            }
            if ($osszeg_tetel !== $sor['vegosszeg']) {
                throw new AdatHiba('A bontások összege nem egyezik a végösszeggel');
            }
            if ($osszeg_fizetes !== $sor['vegosszeg']) {
                throw new AdatHiba('A fizetések összege nem egyezik a végösszeggel');
            }
            // A sorazonosítók nem ütközhetnek más tranzakció soraival.
            foreach (['tranzakcio_tetel' => 'tetelek', 'tranzakcio_fizetes' => 'fizetesek'] as $tabla => $kulcs) {
                $idk = array_column($gyerekek[$kulcs], 'id');
                $hely = implode(',', array_fill(0, count($idk), '?'));
                $st = $pdo->prepare("SELECT COUNT(*) FROM `$tabla` WHERE id IN ($hely) AND tranzakcio_id <> ?");
                $st->execute([...$idk, $sor['id']]);
                if ((int) $st->fetchColumn() > 0) {
                    throw new AdatHiba('Ütköző sorazonosító');
                }
            }
            break;
    }
}

// Mentés ---------------------------------------------------------------------------

function upsert(PDO $pdo, string $tabla, array $sor): void
{
    $oszlopok = array_keys($sor);
    $frissites = array_map(fn ($o) => "`$o` = VALUES(`$o`)", array_diff($oszlopok, ['id']));
    $sql = sprintf(
        'INSERT INTO `%s` (`%s`) VALUES (%s) ON DUPLICATE KEY UPDATE %s',
        $tabla,
        implode('`, `', $oszlopok),
        implode(', ', array_fill(0, count($oszlopok), '?')),
        implode(', ', $frissites)
    );
    $pdo->prepare($sql)->execute(array_values($sor));
}

function gyerekek_mentese(PDO $pdo, string $tipus, string $id, array $gyerekek): void
{
    if ($tipus === 'tarca_csoport') {
        $pdo->prepare('DELETE FROM tarca_csoport_tag WHERE csoport_id = ?')->execute([$id]);
        $st = $pdo->prepare('INSERT INTO tarca_csoport_tag (csoport_id, tarca_id) VALUES (?, ?)');
        foreach ($gyerekek['tagok'] as $tarca_id) {
            $st->execute([$id, $tarca_id]);
        }
    } elseif ($tipus === 'tranzakcio') {
        $pdo->prepare('DELETE c FROM tetel_cimke c JOIN tranzakcio_tetel t ON t.id = c.tetel_id WHERE t.tranzakcio_id = ?')
            ->execute([$id]);
        $pdo->prepare('DELETE FROM tranzakcio_tetel WHERE tranzakcio_id = ?')->execute([$id]);
        $pdo->prepare('DELETE FROM tranzakcio_fizetes WHERE tranzakcio_id = ?')->execute([$id]);

        $tetel_st = $pdo->prepare(
            'INSERT INTO tranzakcio_tetel (id, tranzakcio_id, kategoria_id, osszeg, megjegyzes, sorrend) VALUES (?, ?, ?, ?, ?, ?)'
        );
        $cimke_st = $pdo->prepare('INSERT INTO tetel_cimke (tetel_id, cimke_id) VALUES (?, ?)');
        foreach ($gyerekek['tetelek'] as $t) {
            $tetel_st->execute([$t['id'], $id, $t['kategoria_id'], $t['osszeg'], $t['megjegyzes'], $t['sorrend']]);
            foreach ($t['cimkek'] as $cimke_id) {
                $cimke_st->execute([$t['id'], $cimke_id]);
            }
        }
        $fiz_st = $pdo->prepare('INSERT INTO tranzakcio_fizetes (id, tranzakcio_id, tarca_id, osszeg) VALUES (?, ?, ?, ?)');
        foreach ($gyerekek['fizetesek'] as $f) {
            $fiz_st->execute([$f['id'], $id, $f['tarca_id'], $f['osszeg']]);
        }
    }
}

/**
 * Egy egység mezőinek ellenőrzése és normalizálása (a szinkron és a mentés visszatöltése is ezt használja).
 *
 * @return array{0: array, 1: array} [a fő sor az adatbázis formátumában, a gyerekelemek]
 */
function egyseg_beolvasasa(string $tipus, mixed $adat): array
{
    if (!is_array($adat)) {
        throw new AdatHiba('Hiányzó adat');
    }
    $sor = ['id' => mezo('uuid', $adat['id'] ?? null, 'id')];
    foreach (entitasok()[$tipus] as $nev => $szabaly) {
        $sor[$nev] = mezo($szabaly, $adat[$nev] ?? null, $nev);
    }
    $sor['modositva'] = mezo('ido', $adat['modositva'] ?? null, 'modositva');
    $sor['torolve'] = mezo('logikai', $adat['torolve'] ?? false, 'torolve');
    return [$sor, gyerekek_normalizalasa($tipus, $adat)];
}

/**
 * Egy beérkező változás alkalmazása. Eredmény: elfogadva | regebbi (a szerveren újabb vagy
 * ugyanaz van, nem hiba) | hibas (a változás érvénytelen, újraküldve sem lesz jó).
 */
function valtozas_alkalmazasa(PDO $pdo, mixed $valtozas): array
{
    $tipus = is_array($valtozas) ? ($valtozas['tipus'] ?? null) : null;
    $adat = is_array($valtozas) ? ($valtozas['adat'] ?? null) : null;
    $id = is_array($adat) && is_string($adat['id'] ?? null) ? $adat['id'] : null;
    $eredmeny = ['tipus' => $tipus, 'id' => $id];

    try {
        if (!is_string($tipus) || !isset(entitasok()[$tipus]) || in_array($tipus, CSAK_LETOLTHETO, true)) {
            throw new AdatHiba('Ismeretlen vagy nem feltölthető típus');
        }
        [$sor, $gyerekek] = egyseg_beolvasasa($tipus, $adat);
        $eredmeny['id'] = $sor['id'];
    } catch (AdatHiba $e) {
        return $eredmeny + ['eredmeny' => 'hibas', 'hiba' => $e->getMessage()];
    }

    $pdo->beginTransaction();
    try {
        // A számláló zárolása sorba állítja az egyidejű mentéseket: a verziószámok a véglegesítés
        // sorrendjében nőnek, így a letöltés nem ugorhat át később véglegesített változást.
        $pdo->exec('UPDATE szinkron_szamlalo SET ertek = LAST_INSERT_ID(ertek + 1)');
        $verzio = (int) $pdo->query('SELECT LAST_INSERT_ID()')->fetchColumn();

        $st = $pdo->prepare("SELECT modositva FROM `$tipus` WHERE id = ? FOR UPDATE");
        $st->execute([$sor['id']]);
        $meglevo = $st->fetchColumn();
        if ($meglevo !== false && $meglevo >= $sor['modositva']) {
            $pdo->rollBack();
            // A szerver aktuális változata is visszamegy: lehet, hogy a kliens már túl van azon a
            // verzión, így a letöltésben nem kapná meg, és nála maradna az elutasított szerkesztés.
            return $eredmeny + ['eredmeny' => 'regebbi', 'aktualis' => aktualis_egyseg($pdo, $tipus, $sor['id'])];
        }

        szabalyok_ellenorzese($pdo, $tipus, $sor, $gyerekek);
        upsert($pdo, $tipus, $sor + ['szerver_verzio' => $verzio]);
        gyerekek_mentese($pdo, $tipus, $sor['id'], $gyerekek);
        $pdo->commit();
        return $eredmeny + ['eredmeny' => 'elfogadva', 'verzio' => $verzio];
    } catch (AdatHiba $e) {
        $pdo->rollBack();
        return $eredmeny + ['eredmeny' => 'hibas', 'hiba' => $e->getMessage()];
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        error_log('[penzugy] szinkron mentés: ' . $e);
        return $eredmeny + ['eredmeny' => 'hibas', 'hiba' => 'Mentési hiba a szerveren'];
    }
}

// Letöltés -----------------------------------------------------------------------------

function sor_kimenet(string $tipus, array $sor): array
{
    unset($sor['szerver_verzio']);
    foreach (['modositva', 'letrehozva'] as $m) {
        if (array_key_exists($m, $sor)) {
            $sor[$m] = ido_ki($sor[$m]);
        }
    }
    foreach (['torolve', 'archivalt'] as $m) {
        if (array_key_exists($m, $sor)) {
            $sor[$m] = (bool) $sor[$m];
        }
    }
    return $sor;
}

function gyerekek_betoltese(PDO $pdo, string $tipus, array $sorok): array
{
    if (!$sorok || !in_array($tipus, ['tranzakcio', 'tarca_csoport'], true)) {
        return $sorok;
    }
    $idk = array_column($sorok, 'id');
    $hely = implode(',', array_fill(0, count($idk), '?'));

    if ($tipus === 'tarca_csoport') {
        $tagok = [];
        $st = $pdo->prepare("SELECT csoport_id, tarca_id FROM tarca_csoport_tag WHERE csoport_id IN ($hely) ORDER BY tarca_id");
        $st->execute($idk);
        foreach ($st as $t) {
            $tagok[$t['csoport_id']][] = $t['tarca_id'];
        }
        foreach ($sorok as &$s) {
            $s['tagok'] = $tagok[$s['id']] ?? [];
        }
        return $sorok;
    }

    $tetelek = [];
    $st = $pdo->prepare(
        "SELECT id, tranzakcio_id, kategoria_id, osszeg, megjegyzes, sorrend
           FROM tranzakcio_tetel WHERE tranzakcio_id IN ($hely) ORDER BY sorrend, id"
    );
    $st->execute($idk);
    $tetel_idk = [];
    foreach ($st as $t) {
        $tetel_idk[] = $t['id'];
        $tetelek[$t['tranzakcio_id']][] = $t;
    }
    $cimkek = [];
    if ($tetel_idk) {
        $h2 = implode(',', array_fill(0, count($tetel_idk), '?'));
        $st = $pdo->prepare("SELECT tetel_id, cimke_id FROM tetel_cimke WHERE tetel_id IN ($h2) ORDER BY cimke_id");
        $st->execute($tetel_idk);
        foreach ($st as $c) {
            $cimkek[$c['tetel_id']][] = $c['cimke_id'];
        }
    }
    $fizetesek = [];
    $st = $pdo->prepare("SELECT id, tranzakcio_id, tarca_id, osszeg FROM tranzakcio_fizetes WHERE tranzakcio_id IN ($hely) ORDER BY id");
    $st->execute($idk);
    foreach ($st as $f) {
        $fizetesek[$f['tranzakcio_id']][] = $f;
    }

    foreach ($sorok as &$s) {
        $s['tetelek'] = array_map(function ($t) use ($cimkek) {
            $t['cimkek'] = $cimkek[$t['id']] ?? [];
            unset($t['tranzakcio_id']);
            return $t;
        }, $tetelek[$s['id']] ?? []);
        $s['fizetesek'] = array_map(function ($f) {
            unset($f['tranzakcio_id']);
            return $f;
        }, $fizetesek[$s['id']] ?? []);
    }
    return $sorok;
}

/** Egy egység a szerveren tárolt formájában (gyerekekkel), vagy null. */
function aktualis_egyseg(PDO $pdo, string $tipus, string $id): ?array
{
    $st = $pdo->prepare("SELECT * FROM `$tipus` WHERE id = ?");
    $st->execute([$id]);
    $sor = $st->fetch();
    if (!$sor) {
        return null;
    }
    return sor_kimenet($tipus, gyerekek_betoltese($pdo, $tipus, [$sor])[0]);
}

/**
 * Változások az $ota verzió után, legfeljebb $felso verzióig. Ha valamelyik táblából egy lapnyinál
 * több jönne, a válasz csak egy közös határverzióig tart, és tobb = true.
 *
 * @return array{0: array, 1: int, 2: bool} [valtozasok típusonként, új verzió, van-e még]
 */
function valtozasok_lekerdezese(PDO $pdo, int $ota, int $felso): array
{
    $nyers = [];
    $hatar = $felso;
    $tobb = false;
    foreach (array_keys(entitasok()) as $tipus) {
        $st = $pdo->prepare(
            "SELECT * FROM `$tipus` WHERE szerver_verzio > ? AND szerver_verzio <= ? ORDER BY szerver_verzio LIMIT " . LAPMERET
        );
        $st->execute([$ota, $felso]);
        $sorok = $st->fetchAll();
        if (count($sorok) === LAPMERET) {
            $tobb = true;
            $hatar = min($hatar, (int) end($sorok)['szerver_verzio']);
        }
        $nyers[$tipus] = $sorok;
    }

    $valtozasok = [];
    foreach ($nyers as $tipus => $sorok) {
        $sorok = array_values(array_filter($sorok, fn ($s) => (int) $s['szerver_verzio'] <= $hatar));
        $sorok = gyerekek_betoltese($pdo, $tipus, $sorok);
        if ($sorok) {
            $valtozasok[$tipus] = array_map(fn ($s) => sor_kimenet($tipus, $s), $sorok);
        }
    }
    return [$valtozasok, max($ota, $hatar), $tobb];
}

/** A letöltés egy konzisztens pillanatképből: a számláló és a sorok ugyanabból az állapotból jönnek. */
function letoltes(PDO $pdo, int $ota): array
{
    $pdo->exec('START TRANSACTION WITH CONSISTENT SNAPSHOT');
    try {
        $jelenlegi = (int) $pdo->query('SELECT ertek FROM szinkron_szamlalo')->fetchColumn();
        if ($ota > $jelenlegi) {
            // A szerver adatbázisa régebbi a tabletnél (pl. mentésből visszaállítva): teljes újraépítés kell.
            $pdo->exec('COMMIT');
            return ['ujraepites' => true, 'valtozasok' => new stdClass(), 'verzio' => 0, 'tobb' => true];
        }
        [$valtozasok, $verzio, $tobb] = valtozasok_lekerdezese($pdo, $ota, $jelenlegi);
        $pdo->exec('COMMIT');
    } catch (Throwable $e) {
        $pdo->exec('ROLLBACK');
        throw $e;
    }
    return [
        'ujraepites' => false,
        'valtozasok' => $valtozasok ?: new stdClass(),
        'verzio' => $verzio,
        'tobb' => $tobb,
    ];
}
