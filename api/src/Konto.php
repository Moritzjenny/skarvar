<?php

declare(strict_types=1);

namespace Skarvar;

/**
 * Konten: anlegen, Adresse bestätigen, anmelden, neues Kennwort. Ohne Konto kommt man nicht ins Spiel.
 * Bis zum 23.12.2026 gab es Gastkonten, die nur an einem Browser hingen. Wer noch eines hat, nimmt Figuren und Welten beim Anmelden mit.
 * Im Cookie steht nur ein Zufallswert, in der Datenbank nur dessen Fingerabdruck. Gegen Raten und Mailfluten gibt es Bremsen.
 */
final class Konto
{
    private const COOKIE = 'skarvar_konto';
    private const TAGE = 90;
    private const KURZ = 10;

    private ?array $wer = null;
    private bool $gefragt = false;

    /** admins: Adressen, die auf die Admin-Seite dürfen. kosten: wie viel Arbeit im Fingerabdruck eines Kennworts steckt. Weniger nur zum Testen */
    public function __construct(private readonly Db $db, private readonly Mail $mail, private readonly Bremse $bremse, private readonly string $seite, private readonly array $admins = [], private readonly int $kosten = 12)
    {
    }

    /** Wer ist angemeldet? Kann auch noch ein altes Gastkonto sein */
    public function wer(): ?array
    {
        if ($this->gefragt) {
            return $this->wer;
        }
        $this->gefragt = true;
        $m = $_COOKIE[self::COOKIE] ?? '';
        if (!is_string($m) || !preg_match('/^[a-f0-9]{64}$/', $m)) {
            return null;
        }
        $k = $this->db->eine("SELECT s.id AS sitzung, s.zuletzt AS gesehen, k.* FROM sitzungen s JOIN konten k ON k.id = s.konto_id WHERE s.marke = ? AND s.bis > ? AND k.stand IN ('aktiv', 'gast')", [hash('sha256', $m), Http::jetzt()]);
        if (!$k) {
            return null;
        }
        if ($k['gesehen'] < Http::jetzt(-86400)) {      // einmal am Tag verlängern
            $this->db->tu('UPDATE sitzungen SET zuletzt = ?, bis = ? WHERE id = ?', [Http::jetzt(), Http::jetzt(self::TAGE * 86400), $k['sitzung']]);
            $this->db->tu('UPDATE konten SET zuletzt = ? WHERE id = ?', [Http::jetzt(), $k['id']]);
            $this->cookie($m, self::TAGE * 86400);
        }
        return $this->wer = $k;
    }

    /** Für alles Eigene: gibt die Nummer des Kontos */
    public function ich(): int
    {
        if (Http::art() !== 'GET') {
            Http::nurVonUns();
        }
        $k = $this->wer();
        if (!$k || $k['stand'] !== 'aktiv') {
            throw new Fehler(401, 'Bitte melde dich an.');
        }
        return (int) $k['id'];
    }

    /** Darf dieses Konto auf die Admin-Seite? Die Adresse ist bestätigt, sonst wäre das Konto nicht aktiv */
    public function istAdmin(): bool
    {
        $k = $this->wer();
        return $k !== null && $k['stand'] === 'aktiv' && in_array($k['mail'], array_map(fn ($m) => mb_strtolower(trim((string) $m)), $this->admins), true);
    }

    public function nurAdmin(): void
    {
        $this->ich();
        if (!$this->istAdmin()) {
            throw new Fehler(403, 'Dieses Konto darf hier nicht hinein.');
        }
    }

    public function anlegen(array $d): void
    {
        Http::nurVonUns();
        $mail = Http::mail($d['mail'] ?? '');
        $hash = $this->neuesKennwort($d);
        if (!empty($d['webseite'])) {
            return;      // Dieses Feld sieht nur ein Bot
        }
        $this->bremse->zaehle('anlegen:' . Http::woher(), 10, 3600);
        $this->bremse->zaehle('mail:' . $mail, 3, 3600, 'Wir haben dir schon geschrieben. Schau bitte auch bei den unerwünschten Mails nach.');
        $this->bremse->zaehle('mails', 60, 3600);
        $da = $this->db->eine('SELECT * FROM konten WHERE mail = ?', [$mail]);
        if ($da && $da['stand'] !== 'wartet') {      // Auf der Seite verraten wir nicht, wer ein Konto hat. Nur wem die Adresse gehört, erfährt es
            $this->mail->schicke($mail, 'Du hast schon ein Konto', "Hallo\n\nJemand (wahrscheinlich du) wollte mit dieser Adresse ein Konto bei Skarvar anlegen. Du hast aber schon eines.\n\nHier meldest du dich an:\n{$this->seite}/login/\n\nKennwort vergessen? Dort gibt es auch ein neues.\n\nWarst du das nicht, kannst du diese Mail vergessen.\n");
            return;
        }
        $id = $da['id'] ?? $this->db->neu('konten', ['mail' => $mail, 'kennwort' => $hash, 'stand' => 'wartet', 'angelegt' => Http::jetzt(), 'zuletzt' => Http::jetzt()]);
        $this->db->tu('UPDATE konten SET kennwort = ? WHERE id = ?', [$hash, $id]);
        $this->mail->schicke($mail, 'Willkommen bei Skarvar', "Hallo\n\nSchön, bist du dabei. Mit diesem Link bestätigst du deine Adresse, danach geht es gleich weiter:\n\n" . $this->link((int) $id, 'bestaetigen', 48 * 3600) . "\n\nEr gilt 48 Stunden.\n\nHast du dich nicht angemeldet? Dann kannst du diese Mail vergessen, das Konto wird nie aktiv.\n");
    }

    public function bestaetigen(array $d): void
    {
        Http::nurVonUns();
        $id = $this->einloesen($d['marke'] ?? '', 'bestaetigen') ?? throw new Fehler(400, 'Der Link ist abgelaufen oder wurde schon gebraucht. Melde dich an, oder leg das Konto nochmals an.');
        $this->db->tu("UPDATE konten SET stand = 'aktiv' WHERE id = ? AND stand = 'wartet'", [$id]);
        $this->beginne($id);
    }

    public function anmelden(array $d): void
    {
        Http::nurVonUns();
        $mail = is_string($d['mail'] ?? null) ? mb_strtolower(trim($d['mail'])) : '';
        $wort = is_string($d['kennwort'] ?? null) ? $d['kennwort'] : '';
        $this->bremse->pruefe('falsch:' . Http::woher(), 30, 900);
        $this->bremse->pruefe('falsch:' . $mail, 8, 900);
        $k = $this->db->eine('SELECT * FROM konten WHERE mail = ?', [$mail]);
        // Auch ohne Konto wird gerechnet. Sonst verriete die Dauer, ob es die Adresse gibt
        $stimmt = $k ? password_verify($wort, $k['kennwort']) : $this->abdruck('gibt es nicht') === '';
        if (!$stimmt) {
            $this->bremse->merke('falsch:' . Http::woher());
            $this->bremse->merke('falsch:' . $mail);
            throw new Fehler(401, 'Adresse oder Kennwort stimmt nicht.');
        }
        if ($k['stand'] === 'wartet') {
            throw new Fehler(403, 'Bitte bestätige zuerst deine Adresse. Den Link dazu haben wir dir gemailt.');
        }
        if ($k['stand'] !== 'aktiv') {
            throw new Fehler(403, 'Dieses Konto ist gesperrt.');
        }
        if (password_needs_rehash($k['kennwort'], PASSWORD_BCRYPT, ['cost' => $this->kosten])) {
            $this->db->tu('UPDATE konten SET kennwort = ? WHERE id = ?', [$this->abdruck($wort), $k['id']]);
        }
        $this->bremse->loese('falsch:' . $mail);
        $this->beginne((int) $k['id']);
    }

    public function abmelden(): void
    {
        Http::nurVonUns();
        $m = $_COOKIE[self::COOKIE] ?? '';
        if (is_string($m) && $m !== '') {
            $this->db->tu('DELETE FROM sitzungen WHERE marke = ?', [hash('sha256', $m)]);
        }
        $this->cookie('', -3600);
        $this->wer = null;
        $this->gefragt = true;
    }

    public function vergessen(array $d): void
    {
        Http::nurVonUns();
        $mail = Http::mail($d['mail'] ?? '');
        $this->bremse->zaehle('vergessen:' . Http::woher(), 10, 3600);
        $id = $this->db->wert("SELECT id FROM konten WHERE mail = ? AND stand = 'aktiv'", [$mail]);
        if (!$id) {
            return;      // dieselbe Antwort, ob es das Konto gibt oder nicht
        }
        $this->bremse->zaehle('mail:' . $mail, 3, 3600, 'Wir haben dir schon geschrieben. Schau bitte auch bei den unerwünschten Mails nach.');
        $this->bremse->zaehle('mails', 60, 3600);
        $this->mail->schicke($mail, 'Neues Kennwort für Skarvar', "Hallo\n\nMit diesem Link wählst du ein neues Kennwort:\n\n" . $this->link((int) $id, 'kennwort', 3600) . "\n\nEr gilt eine Stunde.\n\nHast du das nicht verlangt? Dann kannst du diese Mail vergessen, dein Kennwort bleibt gleich.\n");
    }

    public function kennwort(array $d): void
    {
        Http::nurVonUns();
        $hash = $this->neuesKennwort($d);
        $id = $this->einloesen($d['marke'] ?? '', 'kennwort') ?? throw new Fehler(400, 'Der Link ist abgelaufen oder wurde schon gebraucht. Verlang bitte einen neuen.');
        $this->db->tu('UPDATE konten SET kennwort = ? WHERE id = ?', [$hash, $id]);
        $this->db->tu('DELETE FROM sitzungen WHERE konto_id = ?', [$id]);      // überall sonst abmelden
        $this->beginne($id);
    }

    /** Löscht das Konto mit allen Figuren und Welten. Das Kennwort wird nochmals verlangt */
    public function loeschen(array $d): void
    {
        $id = $this->ich();
        $this->bremse->pruefe('sicher:' . $id, 8, 900);
        if (!password_verify(is_string($d['kennwort'] ?? null) ? $d['kennwort'] : '', $this->wer['kennwort'])) {
            $this->bremse->merke('sicher:' . $id);
            throw new Fehler(422, 'Das Kennwort stimmt nicht.');
        }
        $this->db->tu('DELETE FROM konten WHERE id = ?', [$id]);
        $this->abmelden();
    }

    private function neuesKennwort(array $d): string
    {
        $wort = is_string($d['kennwort'] ?? null) ? $d['kennwort'] : '';
        if (mb_strlen($wort) < self::KURZ) {
            throw new Fehler(422, 'Das Kennwort braucht mindestens ' . self::KURZ . ' Zeichen.');
        }
        if (strlen($wort) > 72 || str_contains($wort, "\0")) {      // mehr beachtet bcrypt nicht
            throw new Fehler(422, 'Das Kennwort ist zu lang.');
        }
        return $this->abdruck($wort);
    }

    private function abdruck(string $wort): string
    {
        return password_hash($wort, PASSWORD_BCRYPT, ['cost' => $this->kosten]);
    }

    /** Meldet diesen Browser an. War er vorher ein Gast, kommt alles mit, was dort begonnen wurde */
    private function beginne(int $id): void
    {
        $vorher = $this->wer();
        if ($vorher && $vorher['stand'] === 'gast' && (int) $vorher['id'] !== $id) {
            $this->uebernimm((int) $vorher['id'], $id);
        }
        $m = bin2hex(random_bytes(32));
        $this->db->neu('sitzungen', ['konto_id' => $id, 'marke' => hash('sha256', $m), 'zuletzt' => Http::jetzt(), 'bis' => Http::jetzt(self::TAGE * 86400)]);
        $this->db->tu('UPDATE konten SET zuletzt = ? WHERE id = ?', [Http::jetzt(), $id]);
        foreach (['sitzungen' => 'bis', 'links' => 'bis'] as $t => $s) {      // aufräumen, was abgelaufen ist
            $this->db->tu("DELETE FROM $t WHERE $s < ?", [Http::jetzt()]);
        }
        $this->db->tu("DELETE FROM konten WHERE stand = 'wartet' AND angelegt < ?", [Http::jetzt(-14 * 86400)]);
        // Gäste, die lange nicht mehr hier waren und in deren Welten auch sonst niemand spielt
        $this->db->tu("DELETE FROM konten WHERE stand = 'gast' AND zuletzt < ? AND id NOT IN (SELECT konto_id FROM welten WHERE zuletzt > ?)", [Http::jetzt(-self::TAGE * 86400), Http::jetzt(-self::TAGE * 86400)]);
        $this->cookie($m, self::TAGE * 86400);
        $_COOKIE[self::COOKIE] = $m;
        $this->gefragt = false;
    }

    private function uebernimm(int $gast, int $konto): void
    {
        $this->db->pdo->beginTransaction();
        foreach (['figuren', 'welten'] as $t) {
            $this->db->tu("UPDATE $t SET konto_id = ? WHERE konto_id = ?", [$konto, $gast]);
        }
        foreach ($this->db->alle('SELECT g.welt_id FROM gaeste g JOIN welten w ON w.id = g.welt_id WHERE g.konto_id = ? AND w.konto_id <> ?', [$gast, $konto]) as $g) {
            if ($this->db->wert('SELECT welt_id FROM gaeste WHERE welt_id = ? AND konto_id = ?', [$g['welt_id'], $konto]) === null) {
                $this->db->neu('gaeste', ['welt_id' => $g['welt_id'], 'konto_id' => $konto]);
            }
        }
        $this->db->tu('DELETE FROM gaeste WHERE konto_id = ? AND welt_id IN (SELECT id FROM welten WHERE konto_id = ?)', [$konto, $konto]);
        $this->db->tu('DELETE FROM konten WHERE id = ?', [$gast]);
        $this->db->pdo->commit();
    }

    private function cookie(string $wert, int $dauer): void
    {
        setcookie(self::COOKIE, $wert, ['expires' => time() + $dauer, 'path' => '/api', 'secure' => Http::sicher(), 'httponly' => true, 'samesite' => 'Lax']);
    }

    private function link(int $konto, string $zweck, int $dauer): string
    {
        $this->db->tu('DELETE FROM links WHERE konto_id = ? AND zweck = ?', [$konto, $zweck]);      // nur der neuste gilt
        $m = bin2hex(random_bytes(32));
        $this->db->neu('links', ['konto_id' => $konto, 'zweck' => $zweck, 'marke' => hash('sha256', $m), 'bis' => Http::jetzt($dauer)]);
        return "{$this->seite}/login/#$zweck=$m";      // hinter dem #, so steht er in keinem Protokoll
    }

    private function einloesen(mixed $m, string $zweck): ?int
    {
        if (!is_string($m) || !preg_match('/^[a-f0-9]{64}$/', $m)) {
            return null;
        }
        $z = $this->db->eine("SELECT l.id, l.konto_id FROM links l JOIN konten k ON k.id = l.konto_id WHERE l.marke = ? AND l.zweck = ? AND l.bis > ? AND k.stand <> 'gesperrt'", [hash('sha256', $m), $zweck, Http::jetzt()]);
        return $z && $this->db->tu('DELETE FROM links WHERE id = ?', [$z['id']]) ? (int) $z['konto_id'] : null;
    }
}
