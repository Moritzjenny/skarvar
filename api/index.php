<?php

declare(strict_types=1);

/**
 * Schnittstelle für Konten, Figuren und Welten. Alles unter /api/ landet hier (siehe .htaccess).
 * Zugangsdaten stehen in config.php, die nur auf dem Webserver liegt (Vorlage: config.beispiel.php).
 * Regel: Wer etwas Eigenes liest oder ändert, geht über $konto->ich(), und jede Abfrage prüft die Nummer des Kontos.
 */

use Skarvar\Bremse;
use Skarvar\Db;
use Skarvar\Fehler;
use Skarvar\Http;
use Skarvar\Konto;
use Skarvar\Leitung;
use Skarvar\Mail;
use Skarvar\Welten;

foreach (['Http', 'Db', 'Bremse', 'Mail', 'Konto', 'Welten', 'Leitung'] as $k) {
    require __DIR__ . "/src/$k.php";
}
date_default_timezone_set('UTC');
mb_internal_encoding('UTF-8');
ini_set('display_errors', '0');
set_exception_handler(function (\Throwable $e): void {
    if ($e instanceof Fehler) {
        Http::json(['fehler' => $e->getMessage()], $e->status);
    }
    error_log('[skarvar] ' . $e::class . ': ' . $e->getMessage() . ' in ' . basename($e->getFile()) . ':' . $e->getLine());
    Http::json(['fehler' => 'Da ist etwas schiefgegangen. Bitte versuch es später nochmals.'], 500);
});

$datei = getenv('SKARVAR_CONFIG') ?: __DIR__ . '/config.php';
if (!is_file($datei)) {
    throw new Fehler(503, 'Konten sind noch nicht eingerichtet.');
}
$c = require $datei;
$db = new Db($c['db']);
$db->richteEin();
$bremse = new Bremse($db);
$konto = new Konto($db, new Mail($c['mail']), $bremse, $c['seite'], $c['admins'] ?? [], $c['kosten'] ?? 12);
$welten = new Welten($db, $bremse);
$leitung = new Leitung($db);
$weg = Http::weg();
$wohin = Http::art() . ' ' . implode('/', array_map(fn ($t) => ctype_digit($t) ? '#' : $t, $weg));
$nr = (int) ($weg[1] ?? 0);
/** Kann man sich registrieren? Der Schalter steht hier und gilt mit dem nächsten Push. In config.php kommt er nur beim Testen vor */
$offen = ($c['offen'] ?? true) === true;
/** Was der Browser am Anfang sehen will: das Konto mit Figuren und Welten */
$lager = fn () => ['offen' => $offen] + (($k = $konto->wer()) ? ['konto' => ['mail' => $k['mail'], 'gast' => $k['stand'] === 'gast', 'admin' => $konto->istAdmin()]] + $welten->lager((int) $k['id']) : ['konto' => null]);

if ($weg && $weg[0] === 'spiel') {      // Nur der Spielserver, mit dem gemeinsamen Geheimnis
    if (strlen($c['geheim'] ?? '') < 32 || !hash_equals($c['geheim'], (string) ($_SERVER['HTTP_X_SKARVAR_SPIEL'] ?? ''))) {
        throw new Fehler(403, 'Nur für den Spielserver.');
    }
    $code = (string) ($weg[1] ?? '');
    if (Http::art() === 'GET') {
        Http::json($welten->hole($code));
    }
    $welten->lege($code, Http::daten());
    Http::json(['ok' => true]);
}

switch ($wohin) {
    case 'GET gesund':
        Http::json(['ok' => true, 'fassung' => (int) $db->wert("SELECT v FROM meta WHERE k = 'fassung'")]);
    case 'GET ich':
        Http::json($lager());
    case 'POST anlegen':
        $offen || throw new Fehler(403, 'Konten kann man hier noch nicht anlegen.');
        $konto->anlegen(Http::daten());
        Http::json(['ok' => true]);
    case 'POST vergessen':
        $konto->vergessen(Http::daten());
        Http::json(['ok' => true]);
    case 'POST anmelden':
        $konto->anmelden(Http::daten());
        Http::json($lager());
    case 'POST bestaetigen':
        $konto->bestaetigen(Http::daten());
        Http::json($lager());
    case 'POST kennwort':
        $konto->kennwort(Http::daten());
        Http::json($lager());
    case 'POST abmelden':
        $konto->abmelden();
        Http::json(['konto' => null]);
    case 'POST loeschen':
        $konto->loeschen(Http::daten());
        Http::json(['konto' => null]);

    case 'POST puls':
        $leitung->puls($konto->ich(), Http::daten());
        Http::json(['ok' => true]);
    case 'GET admin':
        $konto->nurAdmin();
        Http::json($leitung->bericht());

    case 'POST figuren':
        Http::json(['figuren' => $welten->figur($konto->ich(), null, Http::daten())]);
    case 'PUT figuren/#':
        Http::json(['figuren' => $welten->figur($konto->ich(), $nr, Http::daten())]);
    case 'DELETE figuren/#':
        Http::json(['figuren' => $welten->figurWeg($konto->ich(), $nr)]);

    case 'POST welten':
        Http::json(['welten' => $welten->weltNeu($konto->ich(), Http::daten())]);
    case 'POST welten/#/oeffnen':
        Http::json($welten->oeffne($konto->ich(), $nr));
    case 'PUT welten/#':
        $welten->sichere($konto->ich(), $nr, Http::daten());
        Http::json(['ok' => true]);
    case 'POST welten/#/teilen':
        Http::json(['code' => $welten->teile($konto->ich(), $nr)]);
    case 'DELETE welten/#':
        Http::json(['welten' => $welten->weg($konto->ich(), $nr)]);
    case 'POST beitreten':
        Http::json(['welten' => $welten->beitreten($konto->ich(), Http::daten()['code'] ?? null)]);
}
throw new Fehler(404, 'Das gibt es hier nicht.');
