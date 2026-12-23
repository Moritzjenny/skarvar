<?php

// Vorlage. Die echte config.php liegt nur auf dem Webserver neben index.php und kommt nie ins Repo.
return [
    'seite' => 'https://skarvar.com',
    'db' => ['dsn' => 'mysql:host=…;dbname=…;charset=utf8mb4', 'user' => '…', 'password' => '…'],
    'mail' => ['server' => '…', 'port' => 465, 'benutzer' => '…', 'kennwort' => '…', 'von' => '…'],
    // Kann man ein Konto anlegen? Als Gast spielen geht immer
    'offen' => true,
    // Dasselbe Geheimnis kennt der Spielserver (SKARVAR_GEHEIM), mindestens 32 Zeichen
    'geheim' => '…',
];
