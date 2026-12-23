<?php

declare(strict_types=1);

namespace Skarvar;

/** Zählt Versuche und sagt irgendwann Nein: gegen Raten von Kennwörtern und Codes und gegen Mailfluten */
final class Bremse
{
    public function __construct(private readonly Db $db)
    {
    }

    public function pruefe(string $was, int $hoechstens, int $sekunden, string $text = 'Das waren viele Versuche. Bitte warte ein paar Minuten.'): void
    {
        if ((int) $this->db->wert('SELECT COUNT(*) FROM bremse WHERE k = ? AND wann > ?', [hash('sha256', $was), Http::jetzt(-$sekunden)]) >= $hoechstens) {
            throw new Fehler(429, $text);
        }
    }

    public function merke(string $was): void
    {
        $this->db->neu('bremse', ['k' => hash('sha256', $was), 'wann' => Http::jetzt()]);
        $this->db->tu('DELETE FROM bremse WHERE wann < ?', [Http::jetzt(-86400)]);
    }

    public function zaehle(string $was, int $hoechstens, int $sekunden, string $text = 'Das waren viele Versuche. Bitte warte ein paar Minuten.'): void
    {
        $this->pruefe($was, $hoechstens, $sekunden, $text);
        $this->merke($was);
    }

    public function loese(string $was): void
    {
        $this->db->tu('DELETE FROM bremse WHERE k = ?', [hash('sha256', $was)]);
    }
}
