<?php

declare(strict_types=1);

namespace Skarvar;

use PDO;

/**
 * Datenbank: MariaDB bei Hostpoint, SQLite beim Entwickeln und Testen. Zeiten stehen als UTC «Y-m-d H:i:s» drin.
 * Die Tabellen ändern sich nur hier, in nummerierten Schritten. Ein Schritt löscht nie Daten.
 */
final class Db
{
    private const FASSUNG = 2;

    public readonly PDO $pdo;
    public readonly bool $maria;

    public function __construct(array $c)
    {
        $this->pdo = new PDO($c['dsn'], $c['user'] ?? null, $c['password'] ?? null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        $this->maria = $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql';
        // SQLite gibt es nur beim Entwickeln und Testen. Da wartet es nicht auf die Festplatte, sonst dauert ein Sichern auf einem vollen Rechner Sekunden
        foreach ($this->maria ? ["SET NAMES utf8mb4, time_zone = '+00:00'"] : ['PRAGMA foreign_keys = ON', 'PRAGMA busy_timeout = 5000', 'PRAGMA synchronous = OFF', 'PRAGMA journal_mode = MEMORY'] as $s) {
            $this->pdo->exec($s);
        }
    }

    public function alle(string $sql, array $w = []): array
    {
        $s = $this->pdo->prepare($sql);
        $s->execute($w);
        return $s->fetchAll();
    }

    public function eine(string $sql, array $w = []): ?array
    {
        return $this->alle($sql, $w)[0] ?? null;
    }

    public function wert(string $sql, array $w = []): mixed
    {
        $z = $this->eine($sql, $w);
        return $z ? reset($z) : null;
    }

    /** Gibt zurück, wie viele Zeilen es traf */
    public function tu(string $sql, array $w = []): int
    {
        $s = $this->pdo->prepare($sql);
        $s->execute($w);
        return $s->rowCount();
    }

    public function neu(string $tabelle, array $zeile): int
    {
        $k = array_keys($zeile);
        $this->tu("INSERT INTO $tabelle (" . implode(', ', $k) . ') VALUES (' . implode(', ', array_fill(0, count($k), '?')) . ')', array_values($zeile));
        return (int) $this->pdo->lastInsertId();
    }

    /** Legt beim ersten Mal die Tabellen an und holt später fehlende Schritte nach */
    public function richteEin(): void
    {
        try {
            $da = (int) $this->wert("SELECT v FROM meta WHERE k = 'fassung'");
        } catch (\PDOException) {
            $da = 0;      // noch keine Tabellen
        }
        if ($da >= self::FASSUNG) {
            return;
        }
        if ($da < 1) {
            foreach ($this->schritt1() as $s) {
                $this->pdo->exec($s);
            }
        }
        if ($da < 2) {
            foreach ($this->schritt2() as $s) {
                $this->pdo->exec($s);
            }
        }
        // Nächster Schritt: if ($da < 3) { … }
        if (!$this->tu("UPDATE meta SET v = ? WHERE k = 'fassung'", [(string) self::FASSUNG]) && $this->wert("SELECT v FROM meta WHERE k = 'fassung'") === null) {
            $this->neu('meta', ['k' => 'fassung', 'v' => (string) self::FASSUNG]);
        }
    }

    /** Eine Spalte, die auf eine andere Tabelle zeigt. MariaDB beachtet Verweise nur als eigene Zeile */
    private function gehoert(string $spalte, string $tabelle): string
    {
        return "$spalte " . ($this->maria ? "INT UNSIGNED NOT NULL, FOREIGN KEY ($spalte)" : 'INTEGER NOT NULL') . " REFERENCES $tabelle(id) ON DELETE CASCADE";
    }

    private function ende(): string
    {
        return $this->maria ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : '';
    }

    /** Für die Admin-Seite: wer gerade spielt und wie lange an welchem Tag. @return string[] */
    private function schritt2(): array
    {
        $zahl = $this->maria ? 'INT UNSIGNED' : 'INTEGER';
        $zeit = $this->maria ? 'DATETIME' : 'TEXT';
        $konto = $this->gehoert('konto_id', 'konten');
        $ende = $this->ende();
        return [
            // Eine Zeile je Konto. figur_id und welt_id zeigen, wo jemand zuletzt war, auch wenn es das nicht mehr gibt
            "CREATE TABLE IF NOT EXISTS puls ($konto, zuletzt $zeit NOT NULL, figur_id $zahl NULL, welt_id $zahl NULL, PRIMARY KEY (konto_id))$ende",
            "CREATE TABLE IF NOT EXISTS tage ($konto, tag CHAR(10) NOT NULL, sekunden $zahl NOT NULL, besuche $zahl NOT NULL, PRIMARY KEY (konto_id, tag))$ende",
        ];
    }

    /** @return string[] */
    private function schritt1(): array
    {
        $id = $this->maria ? 'id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY' : 'id INTEGER PRIMARY KEY AUTOINCREMENT';
        $zeit = $this->maria ? 'DATETIME' : 'TEXT';
        $lang = $this->maria ? 'MEDIUMTEXT' : 'TEXT';
        $ende = $this->ende();
        $konto = $this->gehoert('konto_id', 'konten');
        $welt = $this->gehoert('welt_id', 'welten');
        return [
            "CREATE TABLE IF NOT EXISTS meta (k VARCHAR(64) NOT NULL PRIMARY KEY, v TEXT NOT NULL)$ende",
            // stand: gast (aus der Zeit vor der Login-Seite, hängt nur an einem Browser) | wartet (Adresse noch nicht bestätigt) | aktiv | gesperrt
            "CREATE TABLE IF NOT EXISTS konten ($id, mail VARCHAR(190) NULL UNIQUE, kennwort VARCHAR(255) NOT NULL DEFAULT '', stand VARCHAR(12) NOT NULL, angelegt $zeit NOT NULL, zuletzt $zeit NOT NULL)$ende",
            // Angemeldet bleiben. Vom Wert im Cookie liegt nur der Fingerabdruck hier
            "CREATE TABLE IF NOT EXISTS sitzungen ($id, $konto, marke CHAR(64) NOT NULL UNIQUE, zuletzt $zeit NOT NULL, bis $zeit NOT NULL)$ende",
            // Links aus Mails, je einmal gültig. zweck: bestaetigen | kennwort
            "CREATE TABLE IF NOT EXISTS links ($id, $konto, zweck VARCHAR(12) NOT NULL, marke CHAR(64) NOT NULL UNIQUE, bis $zeit NOT NULL)$ende",
            // Zählt Versuche (Anmelden, Mails). k ist ein Fingerabdruck, nie eine Adresse
            "CREATE TABLE IF NOT EXISTS bremse ($id, k CHAR(64) NOT NULL, wann $zeit NOT NULL)$ende",
            'CREATE INDEX IF NOT EXISTS bremse_k ON bremse (k, wann)',
            // ausweis: geheim, daran erkennt eine Welt die Figur wieder
            "CREATE TABLE IF NOT EXISTS figuren ($id, $konto, name VARCHAR(14) NOT NULL, farbe SMALLINT NOT NULL, aussehen VARCHAR(255) NOT NULL, ausweis CHAR(22) NOT NULL UNIQUE, zuletzt $zeit NOT NULL)$ende",
            // code: null, solange man allein ist. lauf: wer die Welt zuletzt geöffnet hat, nur der darf sichern. kurz: was in der Liste steht
            "CREATE TABLE IF NOT EXISTS welten ($id, $konto, name VARCHAR(40) NOT NULL, code CHAR(6) NULL UNIQUE, lauf CHAR(16) NOT NULL DEFAULT '', kurz VARCHAR(255) NOT NULL DEFAULT '{}', stand $lang NOT NULL, zuletzt $zeit NOT NULL)$ende",
            // Wer mit einem Code dazugekommen ist, findet die Welt in der eigenen Liste wieder
            "CREATE TABLE IF NOT EXISTS gaeste ($welt, $konto, PRIMARY KEY (welt_id, konto_id))$ende",
        ];
    }
}
