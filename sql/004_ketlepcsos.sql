-- Pénzügyi kezelő – kétlépcsős belépés (4. verzió)
-- Helyben: php bin/migral.php
-- Tárhelyen: phpMyAdminban az SQL fülön egyben lefuttatható, a 003_adatbazis_azonosito.sql után.
--
-- Bekapcsolva a jelszó mellé a hitelesítő app (pl. Google Authenticator) 6 jegyű kódja is kell,
-- vagy egy egyszer használható tartalékkód. A titok csak a bekapcsolás megerősítése után él.

ALTER TABLE felhasznalo
  ADD COLUMN totp_titok VARCHAR(64) NULL,
  ADD COLUMN totp_aktiv TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN totp_utolso_lepes BIGINT NULL,
  ADD COLUMN totp_uj_titok VARCHAR(64) NULL,
  ADD COLUMN totp_uj_letrehozva DATETIME NULL;

CREATE TABLE tartalek_kod (
  id CHAR(36) PRIMARY KEY,
  felhasznalo_id CHAR(36) NOT NULL,
  kod_hash CHAR(64) NOT NULL,
  felhasznalva DATETIME NULL,
  INDEX (felhasznalo_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A hibás kódok külön is számítanak (napi korlát), hogy a jelszót ismerő támadó se próbálgathasson.
ALTER TABLE belepes_probalkozas ADD COLUMN kod_hiba TINYINT(1) NOT NULL DEFAULT 0;

INSERT INTO sema_verzio (verzio, alkalmazva) VALUES (4, UTC_TIMESTAMP());
