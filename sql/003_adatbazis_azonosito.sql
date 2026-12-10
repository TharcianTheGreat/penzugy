-- Pénzügyi kezelő – az adatbázis azonosítója (3. verzió)
-- Helyben: php bin/migral.php
-- Tárhelyen: phpMyAdminban az SQL fülön egyben lefuttatható, a 002_alapadatok.sql után.
--
-- Minden adatbázis saját, véletlen azonosítót kap. Ha az eszköz egy másik azonosítót ismer (új
-- adatbázis, vagy a szerver egy régebbi állapotra ugrott vissza), teljes újraszinkront végez, és
-- közben a saját adatait is visszaküldi, így ami a szerverről elveszett, visszakerül.

ALTER TABLE szinkron_szamlalo ADD COLUMN azonosito CHAR(36) NOT NULL DEFAULT '';
UPDATE szinkron_szamlalo SET azonosito = UUID();

INSERT INTO sema_verzio (verzio, alkalmazva) VALUES (3, UTC_TIMESTAMP());
