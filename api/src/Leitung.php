<?php

declare(strict_types=1);

namespace Skarvar;

/**
 * Zählt, wie lange jemand spielt, und macht daraus die Übersicht für die Admin-Seite (skarvar.com/admin).
 * Wer hinein darf, steht als Adresse in config.php und nirgends sonst. Kennwörter, Ausweise und Codes von Welten kommen hier nie vor.
 */
final class Leitung
{
    /** Der Browser meldet sich beim Spielen jede Minute. Bleibt er länger weg (Sekunden), war es ein neuer Besuch */
    private const PAUSE = 150;

    public function __construct(private readonly Db $db)
    {
    }

    /** Jemand spielt gerade. Gezählt wird die Zeit seit dem letzten Mal, so ist sie nie länger als in Wirklichkeit, auch mit zwei Fenstern */
    public function puls(int $ich, array $d): void
    {
        $nr = fn (string $k, string $sql) => is_int($d[$k] ?? null) && $this->db->wert($sql, [$d[$k], ...array_fill(0, substr_count($sql, '?') - 1, $ich)]) !== null ? $d[$k] : null;
        $ort = [
            'zuletzt' => Http::jetzt(),
            'figur_id' => $nr('figur', 'SELECT id FROM figuren WHERE id = ? AND konto_id = ?'),
            'welt_id' => $nr('welt', 'SELECT id FROM welten WHERE id = ? AND (konto_id = ? OR id IN (SELECT welt_id FROM gaeste WHERE konto_id = ?))'),
        ];
        $vorher = $this->db->wert('SELECT zuletzt FROM puls WHERE konto_id = ?', [$ich]);
        $weg = $vorher === null ? PHP_INT_MAX : max(0, time() - strtotime($vorher . ' UTC'));
        try {
            $vorher === null ? $this->db->neu('puls', ['konto_id' => $ich] + $ort) : $this->db->tu('UPDATE puls SET zuletzt = ?, figur_id = ?, welt_id = ? WHERE konto_id = ?', [...array_values($ort), $ich]);
            $this->zaehle($ich, $weg > self::PAUSE ? 0 : $weg, $weg > self::PAUSE ? 1 : 0);
        } catch (\PDOException $e) {
            if ((string) $e->getCode() !== '23000') {      // 23000: Ein zweites Fenster war im selben Augenblick schneller
                throw $e;
            }
        }
    }

    private function zaehle(int $ich, int $sekunden, int $besuche): void
    {
        $tag = (new \DateTimeImmutable('now', new \DateTimeZone('Europe/Zurich')))->format('Y-m-d');
        if ($this->db->wert('SELECT konto_id FROM tage WHERE konto_id = ? AND tag = ?', [$ich, $tag]) === null) {
            $this->db->neu('tage', ['konto_id' => $ich, 'tag' => $tag, 'sekunden' => $sekunden, 'besuche' => $besuche]);
            return;
        }
        $this->db->tu('UPDATE tage SET sekunden = sekunden + ?, besuche = besuche + ? WHERE konto_id = ? AND tag = ?', [$sekunden, $besuche, $ich, $tag]);
    }

    /** Alles für die Admin-Seite */
    public function bericht(): array
    {
        $spieler = $this->spieler();
        $aktiv = array_filter($spieler, fn ($s) => $s['stand'] === 'aktiv');
        $seit = fn (int $tage) => count(array_filter($aktiv, fn ($s) => $s['zuletzt'] > time() - $tage * 86400));
        $summe = fn (string $k) => array_sum(array_column($spieler, $k));
        return [
            'jetzt' => time(),
            'online' => $this->online(),
            'gesamt' => [
                'konten' => count($aktiv), 'heute' => $seit(1), 'woche' => $seit(7), 'neu' => count(array_filter($aktiv, fn ($s) => $s['angelegt'] > time() - 7 * 86400)),
                'warten' => count(array_filter($spieler, fn ($s) => $s['stand'] === 'wartet')), 'sekunden' => $summe('sekunden'), 'besuche' => $summe('besuche'),
                'figuren' => $summe('figurenzahl'), 'welten' => $summe('welten'), 'geteilt' => $summe('geteilt'), 'geschafft' => $summe('geschafft'),
            ],
            'spieler' => $spieler,
            'tage' => $this->zahlen($this->db->alle('SELECT tag, COUNT(*) AS spieler, SUM(besuche) AS besuche, SUM(sekunden) AS sekunden FROM tage GROUP BY tag ORDER BY tag DESC LIMIT 30'), ['spieler', 'besuche', 'sekunden']),
            'welten' => $this->welten(),
        ];
    }

    private function online(): array
    {
        return array_map(
            fn ($z) => ['mail' => $z['mail'], 'figur' => $z['figur'], 'welt' => $z['welt'], 'geteilt' => $z['code'] !== null],
            $this->db->alle('SELECT k.mail, f.name AS figur, w.name AS welt, w.code FROM puls p JOIN konten k ON k.id = p.konto_id LEFT JOIN figuren f ON f.id = p.figur_id LEFT JOIN welten w ON w.id = p.welt_id WHERE p.zuletzt > ? ORDER BY p.zuletzt DESC', [Http::jetzt(-self::PAUSE)])
        );
    }

    private function spieler(): array
    {
        $figuren = $welten = [];
        foreach ($this->db->alle('SELECT konto_id, name, farbe FROM figuren ORDER BY id') as $f) {
            $figuren[$f['konto_id']][] = ['name' => $f['name'], 'farbe' => (int) $f['farbe']];
        }
        foreach ($this->db->alle('SELECT konto_id, code, kurz FROM welten') as $w) {
            $n = &$welten[$w['konto_id']];
            $n ??= ['welten' => 0, 'geteilt' => 0, 'geschafft' => 0];
            $n['welten']++;
            $n['geteilt'] += $w['code'] !== null ? 1 : 0;
            $n['geschafft'] += (json_decode($w['kurz'], true)['ende'] ?? null) === 'geschafft' ? 1 : 0;
            unset($n);
        }
        $zeit = fn (?string $t) => $t === null ? 0 : (int) strtotime($t . ' UTC');
        // Gastkonten gibt es seit der Login-Seite keine neuen mehr. Die alten zählen hier nicht mit und verschwinden von selbst
        $konten = $this->db->alle("SELECT k.id, k.mail, k.stand, k.angelegt, k.zuletzt, p.zuletzt AS puls, t.sekunden, t.besuche FROM konten k LEFT JOIN puls p ON p.konto_id = k.id LEFT JOIN (SELECT konto_id, SUM(sekunden) AS sekunden, SUM(besuche) AS besuche FROM tage GROUP BY konto_id) t ON t.konto_id = k.id WHERE k.stand <> 'gast' ORDER BY k.id");
        return array_map(fn ($k) => [
            'mail' => $k['mail'], 'stand' => $k['stand'], 'angelegt' => $zeit($k['angelegt']), 'zuletzt' => max($zeit($k['zuletzt']), $zeit($k['puls'])),
            'sekunden' => (int) $k['sekunden'], 'besuche' => (int) $k['besuche'], 'figuren' => $figuren[$k['id']] ?? [], 'figurenzahl' => count($figuren[$k['id']] ?? []),
        ] + ($welten[$k['id']] ?? ['welten' => 0, 'geteilt' => 0, 'geschafft' => 0]), $konten);
    }

    /** Die fünfzig zuletzt gespielten. Den Code sieht man nicht: Damit käme man hinein */
    private function welten(): array
    {
        return array_map(
            fn ($w) => ['name' => $w['name'], 'mail' => $w['mail'], 'geteilt' => $w['code'] !== null, 'gaeste' => (int) $w['gaeste'], 'kurz' => json_decode($w['kurz'], true) ?: new \stdClass(), 'zuletzt' => (int) strtotime($w['zuletzt'] . ' UTC')],
            $this->db->alle("SELECT w.name, w.code, w.kurz, w.zuletzt, k.mail, (SELECT COUNT(*) FROM gaeste g WHERE g.welt_id = w.id) AS gaeste FROM welten w JOIN konten k ON k.id = w.konto_id WHERE k.stand <> 'gast' ORDER BY w.zuletzt DESC, w.id DESC LIMIT 50")
        );
    }

    /** MariaDB gibt Summen als Text */
    private function zahlen(array $zeilen, array $felder): array
    {
        return array_map(fn ($z) => array_replace($z, array_map('intval', array_intersect_key($z, array_flip($felder)))), $zeilen);
    }
}
