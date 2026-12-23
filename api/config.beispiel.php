<?php

// Vorlage. Die echte config.php liegt nur auf dem Webserver neben index.php und kommt nie ins Repo.
return [
    'seite' => 'https://skarvar.com',
    'db' => ['dsn' => 'mysql:host=…;dbname=…;charset=utf8mb4', 'user' => '…', 'password' => '…'],
    'mail' => ['server' => '…', 'port' => 465, 'benutzer' => '…', 'kennwort' => '…', 'von' => '…'],
    // Kann man ein Konto anlegen? Ohne Konto kommt man nicht ins Spiel
    'offen' => true,
    // Wer auf skarvar.com/admin alles sieht: Adressen von ganz normalen, bestätigten Konten
    'admins' => ['…'],
    // Dasselbe Geheimnis kennt der Spielserver (SKARVAR_GEHEIM), mindestens 32 Zeichen
    'geheim' => '…',
];
