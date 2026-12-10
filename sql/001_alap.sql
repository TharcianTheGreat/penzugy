-- Pénzügyi kezelő – alapséma (1. verzió)
-- Helyben: php bin/migral.php
-- Tárhelyen: phpMyAdminban az SQL fülön egyben lefuttatható.

SET NAMES utf8mb4;

-- Segédtáblák ---------------------------------------------------------

CREATE TABLE sema_verzio (
  verzio INT NOT NULL PRIMARY KEY,
  alkalmazva DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE szinkron_szamlalo (
  ertek BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Belépés ---------------------------------------------------------------

CREATE TABLE felhasznalo (
  id CHAR(36) PRIMARY KEY,
  email VARCHAR(190) NOT NULL UNIQUE,
  jelszo_hash VARCHAR(255) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE eszkoz_token (
  id CHAR(36) PRIMARY KEY,
  felhasznalo_id CHAR(36) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  eszkoz_nev VARCHAR(60),
  letrehozva DATETIME NOT NULL,
  utolso_hasznalat DATETIME NOT NULL,
  lejar DATETIME NOT NULL,
  visszavonva TINYINT(1) NOT NULL DEFAULT 0,
  UNIQUE KEY (token_hash),
  INDEX (felhasznalo_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE belepes_probalkozas (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(190) NOT NULL,
  ip VARCHAR(45) NOT NULL,
  idopont DATETIME NOT NULL,
  sikeres TINYINT(1) NOT NULL,
  INDEX (email, idopont),
  INDEX (ip, idopont)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Törzsadatok -----------------------------------------------------------

CREATE TABLE tarca (
  id CHAR(36) PRIMARY KEY,
  nev VARCHAR(60) NOT NULL,
  tipus ENUM('keszpenz','bankszamla','hitelkartya','megtakaritas','szep','egyeb') NOT NULL,
  penznem CHAR(3) NOT NULL DEFAULT 'HUF',
  nyito_egyenleg BIGINT NOT NULL DEFAULT 0,
  sorrend INT NOT NULL DEFAULT 0,
  archivalt TINYINT(1) NOT NULL DEFAULT 0,
  modositva DATETIME(3) NOT NULL,
  szerver_verzio BIGINT NOT NULL,
  torolve TINYINT(1) NOT NULL DEFAULT 0,
  INDEX (szerver_verzio)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE tarca_csoport (
  id CHAR(36) PRIMARY KEY,
  nev VARCHAR(60) NOT NULL,
  modositva DATETIME(3) NOT NULL,
  szerver_verzio BIGINT NOT NULL,
  torolve TINYINT(1) NOT NULL DEFAULT 0,
  INDEX (szerver_verzio)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE tarca_csoport_tag (
  csoport_id CHAR(36) NOT NULL,
  tarca_id CHAR(36) NOT NULL,
  PRIMARY KEY (csoport_id, tarca_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE kategoria (
  id CHAR(36) PRIMARY KEY,
  nev VARCHAR(60) NOT NULL,
  szulo_id CHAR(36) NULL,
  tipus ENUM('kiadas','bevetel') NOT NULL,
  ikon VARCHAR(40),
  szin CHAR(7),
  sorrend INT NOT NULL DEFAULT 0,
  archivalt TINYINT(1) NOT NULL DEFAULT 0,
  modositva DATETIME(3) NOT NULL,
  szerver_verzio BIGINT NOT NULL,
  torolve TINYINT(1) NOT NULL DEFAULT 0,
  INDEX (szerver_verzio)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE bolt (
  id CHAR(36) PRIMARY KEY,
  nev VARCHAR(100) NOT NULL,
  alap_kategoria_id CHAR(36) NULL,
  alap_tarca_id CHAR(36) NULL,
  archivalt TINYINT(1) NOT NULL DEFAULT 0,
  modositva DATETIME(3) NOT NULL,
  szerver_verzio BIGINT NOT NULL,
  torolve TINYINT(1) NOT NULL DEFAULT 0,
  INDEX (szerver_verzio)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE cimke (
  id CHAR(36) PRIMARY KEY,
  nev VARCHAR(40) NOT NULL,
  szin CHAR(7),
  modositva DATETIME(3) NOT NULL,
  szerver_verzio BIGINT NOT NULL,
  torolve TINYINT(1) NOT NULL DEFAULT 0,
  INDEX (szerver_verzio)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tranzakciók -----------------------------------------------------------

CREATE TABLE tranzakcio (
  id CHAR(36) PRIMARY KEY,
  tipus ENUM('kiadas','bevetel') NOT NULL,
  datum DATE NOT NULL,
  bolt_id CHAR(36) NULL,
  vegosszeg BIGINT NOT NULL,
  megjegyzes TEXT,
  letrehozva DATETIME(3) NOT NULL,
  modositva DATETIME(3) NOT NULL,
  szerver_verzio BIGINT NOT NULL,
  torolve TINYINT(1) NOT NULL DEFAULT 0,
  INDEX (datum),
  INDEX (szerver_verzio)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE tranzakcio_tetel (
  id CHAR(36) PRIMARY KEY,
  tranzakcio_id CHAR(36) NOT NULL,
  kategoria_id CHAR(36) NOT NULL,
  osszeg BIGINT NOT NULL,
  megjegyzes VARCHAR(255),
  sorrend INT NOT NULL DEFAULT 0,
  INDEX (tranzakcio_id),
  INDEX (kategoria_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE tetel_cimke (
  tetel_id CHAR(36) NOT NULL,
  cimke_id CHAR(36) NOT NULL,
  PRIMARY KEY (tetel_id, cimke_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE tranzakcio_fizetes (
  id CHAR(36) PRIMARY KEY,
  tranzakcio_id CHAR(36) NOT NULL,
  tarca_id CHAR(36) NOT NULL,
  osszeg BIGINT NOT NULL,
  INDEX (tranzakcio_id),
  INDEX (tarca_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE atvezetes (
  id CHAR(36) PRIMARY KEY,
  datum DATE NOT NULL,
  honnan_tarca_id CHAR(36) NOT NULL,
  hova_tarca_id CHAR(36) NOT NULL,
  osszeg BIGINT NOT NULL,
  megjegyzes VARCHAR(255),
  modositva DATETIME(3) NOT NULL,
  szerver_verzio BIGINT NOT NULL,
  torolve TINYINT(1) NOT NULL DEFAULT 0,
  INDEX (szerver_verzio)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE csatolmany (
  id CHAR(36) PRIMARY KEY,
  tranzakcio_id CHAR(36) NOT NULL,
  fajlnev VARCHAR(100) NOT NULL,
  mime VARCHAR(40) NOT NULL,
  meret INT NOT NULL,
  letrehozva DATETIME(3) NOT NULL,
  modositva DATETIME(3) NOT NULL,
  szerver_verzio BIGINT NOT NULL,
  torolve TINYINT(1) NOT NULL DEFAULT 0,
  INDEX (tranzakcio_id),
  INDEX (szerver_verzio)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Kezdőértékek ----------------------------------------------------------

INSERT INTO szinkron_szamlalo (ertek) VALUES (0);
INSERT INTO sema_verzio (verzio, alkalmazva) VALUES (1, UTC_TIMESTAMP());
