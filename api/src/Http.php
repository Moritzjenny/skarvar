<?php

declare(strict_types=1);

namespace Skarvar;

/** Ein Fehler, der als JSON mit diesem Status an den Browser geht */
final class Fehler extends \RuntimeException
{
    public function __construct(public readonly int $status, string $text)
    {
        parent::__construct($text);
    }
}

final class Http
{
    public static function json(mixed $daten, int $status = 200): never
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        header('X-Content-Type-Options: nosniff');
        echo json_encode($daten, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    public static function art(): string
    {
        return strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    }

    /** Der Weg ohne /api und ohne Frage, zerlegt: ['welten', '12', 'teilen'] */
    public static function weg(): array
    {
        $weg = rawurldecode(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/');
        return array_values(array_filter(explode('/', preg_replace('#^/api(?=/|$)#', '', $weg)), fn ($t) => $t !== ''));
    }

    /** Was der Browser geschickt hat, immer ein Feld */
    public static function daten(): array
    {
        static $daten = null;
        if ($daten !== null) {
            return $daten;
        }
        $roh = file_get_contents('php://input', false, null, 0, 100_000) ?: '';
        $daten = $roh === '' ? [] : json_decode($roh, true, 32);
        if (!is_array($daten)) {
            $daten = null;
            throw new Fehler(400, 'Ungültige Anfrage.');
        }
        return $daten;
    }

    public static function text(array $daten, string $k, int $laenge): string
    {
        $t = $daten[$k] ?? '';
        return is_string($t) ? mb_substr(trim(preg_replace('/[\p{C}\s]+/u', ' ', $t) ?? ''), 0, $laenge) : '';
    }

    public static function mail(mixed $wert): string
    {
        $mail = is_string($wert) ? mb_strtolower(trim($wert)) : '';
        if ($mail === '' || strlen($mail) > 190 || !filter_var($mail, FILTER_VALIDATE_EMAIL)) {
            throw new Fehler(422, 'Bitte gib eine gültige E-Mail-Adresse ein.');
        }
        return $mail;
    }

    public static function woher(): string
    {
        return $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
    }

    public static function sicher(): bool
    {
        return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https' || ($_SERVER['SERVER_PORT'] ?? '') === '443';
    }

    /**
     * Was etwas ändert, muss von unserer eigenen Seite kommen: Den Kopf X-Skarvar kann eine fremde Seite nicht setzen,
     * ohne dass wir es ihr erlauben (CORS), und das tun wir nie. Dazu zählt eine fremde Herkunft nicht.
     */
    public static function nurVonUns(): void
    {
        if (($_SERVER['HTTP_X_SKARVAR'] ?? '') !== '1') {
            throw new Fehler(403, 'Anfrage abgelehnt.');
        }
        $von = $_SERVER['HTTP_ORIGIN'] ?? '';
        if ($von === '') {
            return;
        }
        $port = parse_url($von, PHP_URL_PORT);
        if (strcasecmp(parse_url($von, PHP_URL_HOST) . ($port ? ':' . $port : ''), $_SERVER['HTTP_HOST'] ?? '') !== 0) {
            throw new Fehler(403, 'Anfrage von fremder Herkunft abgelehnt.');
        }
    }

    /** Jetzt, als UTC für die Datenbank. $dazu in Sekunden */
    public static function jetzt(int $dazu = 0): string
    {
        return gmdate('Y-m-d H:i:s', time() + $dazu);
    }
}
