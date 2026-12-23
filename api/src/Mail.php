<?php

declare(strict_types=1);

namespace Skarvar;

/** Schickt reinen Text über das eigene Postfach (SMTP). Beim Entwickeln landen die Mails in einer Datei: art 'datei' */
final class Mail
{
    /** @var resource|null */
    private $draht = null;

    public function __construct(private readonly array $c)
    {
    }

    public function schicke(string $an, string $betreff, string $text): void
    {
        $von = (string) $this->c['von'];
        if (($this->c['art'] ?? 'smtp') === 'datei') {
            file_put_contents($this->c['datei'], json_encode(['an' => $an, 'betreff' => $betreff, 'text' => $text], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n", FILE_APPEND);
            return;
        }
        $kopf = [
            'Date' => date(DATE_RFC2822), 'From' => 'Skarvar <' . $von . '>', 'To' => $an, 'Subject' => mb_encode_mimeheader($betreff, 'UTF-8', 'B', "\r\n"),
            'Message-ID' => '<' . bin2hex(random_bytes(12)) . strrchr($von, '@') . '>', 'Auto-Submitted' => 'auto-generated', 'MIME-Version' => '1.0', 'Content-Type' => 'text/plain; charset=UTF-8', 'Content-Transfer-Encoding' => 'base64',
        ];
        $this->smtp($von, $an, implode('', array_map(fn ($k, $w) => "$k: $w\r\n", array_keys($kopf), $kopf)) . "\r\n" . chunk_split(base64_encode($text)));
    }

    private function smtp(string $von, string $an, string $brief): void
    {
        $ziel = 'ssl://' . $this->c['server'] . ':' . ($this->c['port'] ?? 465);
        $this->draht = @stream_socket_client($ziel, $nr, $warum, 15, STREAM_CLIENT_CONNECT, stream_context_create(['ssl' => ['peer_name' => $this->c['server'], 'verify_peer' => true, 'verify_peer_name' => true]])) ?: null;
        if (!$this->draht) {
            throw new \RuntimeException("Keine Verbindung zum Mailserver: $warum ($nr)");
        }
        stream_set_timeout($this->draht, 15);
        try {
            $this->sage(null, 220);
            $this->sage('EHLO ' . (gethostname() ?: 'localhost'), 250);
            $this->sage('AUTH LOGIN', 334);
            $this->sage(base64_encode((string) $this->c['benutzer']), 334, 'Benutzer');
            $this->sage(base64_encode((string) $this->c['kennwort']), 235, 'Kennwort');
            $this->sage("MAIL FROM:<$von>", 250);
            $this->sage("RCPT TO:<$an>", 250);
            $this->sage('DATA', 354);
            $this->sage($brief . '.', 250, 'Brief');      // Im Brief steht nur Base64, darum beginnt keine Zeile mit einem Punkt
            $this->sage('QUIT', 221);
        } finally {
            fclose($this->draht);
            $this->draht = null;
        }
    }

    /** Schickt eine Zeile und wartet auf die Antwort. $name statt der Zeile in Fehlermeldungen, damit nie ein Kennwort im Protokoll steht */
    private function sage(?string $zeile, int $soll, ?string $name = null): void
    {
        if ($zeile !== null) {
            fwrite($this->draht, $zeile . "\r\n");
        }
        $antwort = '';
        while (($z = fgets($this->draht, 1024)) !== false) {
            $antwort .= $z;
            if (strlen($z) < 4 || $z[3] === ' ') {
                break;
            }
        }
        if ((int) $antwort !== $soll) {
            throw new \RuntimeException('Mailserver bei ' . ($name ?? strtok($zeile ?? 'Begrüssung', ' ')) . ': ' . trim($antwort));
        }
    }
}
