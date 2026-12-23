<?php

declare(strict_types=1);

namespace Skarvar;

/**
 * Figuren und Welten eines Kontos.
 * Eine Welt gehört dem Konto, das sie begonnen hat. Ohne Code spielt man sie allein: Der Browser rechnet und sichert sie.
 * Mit Code ist sie geteilt: Dann holt und sichert sie nur noch der Spielserver, und wer den Code kennt, kommt hinein.
 */
final class Welten
{
    public const FIGUREN = 4;
    public const WELTEN = 12;
    private const ZUEGE = ['haut', 'gesicht', 'haar', 'frisur', 'bart', 'kleid'];
    private const BUCHSTABEN = 'ABCDEFGHJKLMNPRSTUVWXYZ';

    public function __construct(private readonly Db $db, private readonly Bremse $bremse)
    {
    }

    /** Alles, was der Bildschirm mit der eigenen Figur braucht */
    public function lager(int $ich): array
    {
        return ['figuren' => $this->figuren($ich), 'welten' => $this->welten($ich)];
    }

    // ---- Figuren ----

    public function figuren(int $ich): array
    {
        return array_map(fn ($f) => ['id' => (int) $f['id'], 'name' => $f['name'], 'farbe' => (int) $f['farbe'], 'aussehen' => json_decode($f['aussehen'], true), 'ausweis' => $f['ausweis'], 'kennung' => self::kennung($f['ausweis'])], $this->db->alle('SELECT * FROM figuren WHERE konto_id = ? ORDER BY id', [$ich]));
    }

    /** So heisst eine Figur in einer Welt. Das dürfen alle sehen, den Ausweis kann man daraus nicht erraten (gleich gerechnet in server/server.mjs) */
    public static function kennung(string $ausweis): string
    {
        return 'f' . substr(hash('sha256', $ausweis), 0, 12);
    }

    /** id null: eine neue */
    public function figur(int $ich, ?int $id, array $d): array
    {
        $f = $this->gueltig($d);
        if ($id !== null) {
            if ($this->db->wert('SELECT id FROM figuren WHERE id = ? AND konto_id = ?', [$id, $ich]) === null) {
                throw new Fehler(404, 'Diese Figur gibt es nicht mehr.');
            }
            $this->db->tu('UPDATE figuren SET name = ?, farbe = ?, aussehen = ?, zuletzt = ? WHERE id = ?', [$f['name'], $f['farbe'], $f['aussehen'], Http::jetzt(), $id]);
            return $this->figuren($ich);
        }
        if ((int) $this->db->wert('SELECT COUNT(*) FROM figuren WHERE konto_id = ?', [$ich]) >= self::FIGUREN) {
            throw new Fehler(422, 'Mehr als ' . self::FIGUREN . ' Figuren gehen nicht.');
        }
        $this->db->neu('figuren', ['konto_id' => $ich, 'ausweis' => rtrim(strtr(base64_encode(random_bytes(16)), '+/', '-_'), '='), 'zuletzt' => Http::jetzt()] + $f);
        return $this->figuren($ich);
    }

    public function figurWeg(int $ich, int $id): array
    {
        $this->db->tu('DELETE FROM figuren WHERE id = ? AND konto_id = ?', [$id, $ich]);
        return $this->figuren($ich);
    }

    private function gueltig(array $d): array
    {
        $a = is_array($d['aussehen'] ?? null) ? $d['aussehen'] : [];
        $zahl = fn ($w, $bis) => is_int($w) && $w >= 0 && $w <= $bis ? $w : 0;
        return ['name' => Http::text($d, 'name', 14) ?: 'Namenlos', 'farbe' => $zahl($d['farbe'] ?? 0, 3), 'aussehen' => json_encode(array_combine(self::ZUEGE, array_map(fn ($z) => $zahl($a[$z] ?? 0, 15), self::ZUEGE)))];
    }

    // ---- Welten ----

    public function welten(int $ich): array
    {
        $w = $this->db->alle('SELECT w.id, w.konto_id, w.name, w.code, w.kurz, w.zuletzt FROM welten w WHERE w.konto_id = ? OR w.id IN (SELECT welt_id FROM gaeste WHERE konto_id = ?) ORDER BY w.zuletzt DESC, w.id DESC', [$ich, $ich]);
        return array_map(fn ($z) => ['id' => (int) $z['id'], 'name' => $z['name'], 'code' => $z['code'], 'mein' => (int) $z['konto_id'] === $ich, 'kurz' => json_decode($z['kurz'], true) ?: new \stdClass(), 'zuletzt' => strtotime($z['zuletzt'] . ' UTC')], $w);
    }

    /** Eine neue Welt */
    public function weltNeu(int $ich, array $d): array
    {
        if ((int) $this->db->wert('SELECT COUNT(*) FROM welten WHERE konto_id = ?', [$ich]) >= self::WELTEN) {
            throw new Fehler(422, 'Mehr als ' . self::WELTEN . ' Welten gehen nicht. Lösch zuerst eine, die du nicht mehr brauchst.');
        }
        $this->db->neu('welten', ['konto_id' => $ich, 'name' => Http::text($d, 'name', 40) ?: 'Namenlose Welt', 'kurz' => $this->kurz($d), 'stand' => $this->stand($d), 'zuletzt' => Http::jetzt()]);
        return $this->welten($ich);
    }

    /** Öffnet eine Welt zum Alleinspielen. Wer sie vorher anderswo offen hatte, kann dort nicht mehr sichern */
    public function oeffne(int $ich, int $id): array
    {
        $w = $this->meine($ich, $id);
        if ($w['code'] !== null) {
            return ['code' => $w['code']];
        }
        $lauf = bin2hex(random_bytes(8));
        $this->db->tu('UPDATE welten SET lauf = ?, zuletzt = ? WHERE id = ?', [$lauf, Http::jetzt(), $id]);
        return ['lauf' => $lauf, 'stand' => $w['stand']];
    }

    public function sichere(int $ich, int $id, array $d): void
    {
        $lauf = is_string($d['lauf'] ?? null) ? $d['lauf'] : '';
        if ($lauf === '' || !$this->db->tu('UPDATE welten SET stand = ?, kurz = ?, zuletzt = ? WHERE id = ? AND konto_id = ? AND lauf = ? AND code IS NULL', [$this->stand($d), $this->kurz($d), Http::jetzt(), $id, $ich, $lauf])) {
            // Dasselbe nochmals gesichert zählt bei MariaDB nicht als Änderung, darum hier genau nachsehen
            $w = $this->db->eine('SELECT lauf, code FROM welten WHERE id = ? AND konto_id = ?', [$id, $ich]);
            if (!$w || $w['code'] !== null || $lauf === '' || !hash_equals($w['lauf'], $lauf)) {
                throw new Fehler(409, 'Diese Welt ist inzwischen anderswo offen.');
            }
        }
    }

    /** Ab jetzt kann man mit einem Code dazukommen */
    public function teile(int $ich, int $id): string
    {
        for ($i = 0; $i < 9; $i++) {
            $w = $this->meine($ich, $id);
            if ($w['code'] !== null) {
                return $w['code'];
            }
            $code = '';
            for ($j = 0; $j < 6; $j++) {
                $code .= self::BUCHSTABEN[random_int(0, strlen(self::BUCHSTABEN) - 1)];
            }
            try {
                $this->db->tu("UPDATE welten SET code = ?, lauf = '' WHERE id = ? AND code IS NULL", [$code, $id]);
            } catch (\PDOException $e) {
                if ((string) $e->getCode() !== '23000') {      // 23000: Diesen Code gibt es schon
                    throw $e;
                }
            }
        }
        throw new Fehler(500, 'Gerade geht es nicht. Bitte versuch es nochmals.');
    }

    /** Mit einem Code dazu. Die Welt steht danach auch in der eigenen Liste */
    public function beitreten(int $ich, mixed $code): array
    {
        $this->bremse->pruefe('code:' . $ich, 20, 900);
        $w = is_string($code) && preg_match('/^[A-Z]{6}$/', $code) ? $this->db->eine('SELECT id, konto_id FROM welten WHERE code = ?', [$code]) : null;
        if (!$w) {
            $this->bremse->merke('code:' . $ich);
            throw new Fehler(404, 'Diesen Code gibt es nicht (mehr).');
        }
        if ((int) $w['konto_id'] !== $ich && $this->db->wert('SELECT welt_id FROM gaeste WHERE welt_id = ? AND konto_id = ?', [$w['id'], $ich]) === null) {
            $this->db->neu('gaeste', ['welt_id' => (int) $w['id'], 'konto_id' => $ich]);
        }
        return $this->welten($ich);
    }

    /** Die eigene Welt löschen (für alle), oder eine fremde aus der Liste nehmen */
    public function weg(int $ich, int $id): array
    {
        $this->db->tu('DELETE FROM welten WHERE id = ? AND konto_id = ?', [$id, $ich]) || $this->db->tu('DELETE FROM gaeste WHERE welt_id = ? AND konto_id = ?', [$id, $ich]);
        return $this->welten($ich);
    }

    // ---- Nur für den Spielserver ----

    public function hole(string $code): array
    {
        return $this->db->eine('SELECT name, stand FROM welten WHERE code = ?', [$code]) ?? throw new Fehler(404, 'Diesen Code gibt es nicht (mehr).');
    }

    public function lege(string $code, array $d): void
    {
        if ($this->db->wert('SELECT id FROM welten WHERE code = ?', [$code]) === null) {
            throw new Fehler(404, 'Diese Welt gibt es nicht mehr.');
        }
        $this->db->tu('UPDATE welten SET stand = ?, kurz = ?, zuletzt = ? WHERE code = ?', [$this->stand($d), $this->kurz($d), Http::jetzt(), $code]);
    }

    private function meine(int $ich, int $id): array
    {
        return $this->db->eine('SELECT * FROM welten WHERE id = ? AND konto_id = ?', [$id, $ich]) ?? throw new Fehler(404, 'Diese Welt gibt es nicht mehr.');
    }

    /** Der Spielstand kommt als Text und bleibt es: Lesen kann ihn nur das Spiel (src/gemeinsam/welt.js) */
    private function stand(array $d): string
    {
        $s = $d['stand'] ?? null;
        if (!is_string($s) || strlen($s) > 60_000 || !is_array(json_decode($s, true, 16))) {
            throw new Fehler(422, 'Dieser Spielstand ist unbrauchbar.');
        }
        return $s;
    }

    private function kurz(array $d): string
    {
        $k = is_array($d['kurz'] ?? null) ? $d['kurz'] : [];
        $zahl = fn ($w) => is_int($w) || is_float($w) ? (int) min(1e7, max(0, $w)) : 0;
        return json_encode(['t' => $zahl($k['t'] ?? 0), 'uhr' => $zahl($k['uhr'] ?? 0), 'leute' => is_int($k['leute'] ?? null) ? min(99, max(1, $k['leute'])) : 1, 'ende' => ($k['ende'] ?? null) === 'geschafft' ? 'geschafft' : null]);
    }
}
