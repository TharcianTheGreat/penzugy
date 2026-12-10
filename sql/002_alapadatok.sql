-- Pénzügyi kezelő – alapkategóriák (2. verzió)
-- Helyben: php bin/migral.php
-- Tárhelyen: phpMyAdminban az SQL fülön egyben lefuttatható, az 001_alap.sql után.
--
-- A módosítás ideje szándékosan 2000-01-01: így bármelyik eszközön végzett szerkesztés
-- (átnevezés, archiválás) erősebb az alapértéknél. Mind egyetlen szinkronverziót kap.

SET NAMES utf8mb4;

UPDATE szinkron_szamlalo SET ertek = ertek + 1;
SET @verzio = (SELECT ertek FROM szinkron_szamlalo);

INSERT INTO kategoria (id, nev, szulo_id, tipus, ikon, szin, sorrend, archivalt, modositva, szerver_verzio, torolve) VALUES
  ('1a1174bf-4d17-4290-9759-b8b126084f5a', 'Élelmiszer', NULL, 'kiadas', '🛒', '#16a34a', 10, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('d098136e-3093-4040-bc13-68be0ca34923', 'Háztartás', NULL, 'kiadas', '🧽', '#0891b2', 20, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('7c0ba16d-28a1-4455-93e6-41b472e3f989', 'Tisztítószer', 'd098136e-3093-4040-bc13-68be0ca34923', 'kiadas', NULL, NULL, 1, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('f26b3ecc-0504-4632-be9b-5781ba27c060', 'Háztartási eszköz', 'd098136e-3093-4040-bc13-68be0ca34923', 'kiadas', NULL, NULL, 2, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('c09437a0-4b09-4469-9af5-250f92faa8f9', 'Drogéria', NULL, 'kiadas', '🧴', '#db2777', 30, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('9bbbea6d-7e19-4d5d-b28d-0a2d53ee45bb', 'Tisztálkodás', 'c09437a0-4b09-4469-9af5-250f92faa8f9', 'kiadas', NULL, NULL, 1, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('2f1926fe-60e3-4145-8993-358836a6dbab', 'Kozmetikum', 'c09437a0-4b09-4469-9af5-250f92faa8f9', 'kiadas', NULL, NULL, 2, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('e9247916-ba94-47a5-8111-137f1afe6f63', 'Lakhatás', NULL, 'kiadas', '🏠', '#7c3aed', 40, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('3b5968da-319c-46a2-a19c-9cb98d2398b6', 'Lakbér, hiteltörlesztés', 'e9247916-ba94-47a5-8111-137f1afe6f63', 'kiadas', NULL, NULL, 1, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('b6d0cba9-f876-4f6b-8cd2-fbd422b4aaa9', 'Közös költség', 'e9247916-ba94-47a5-8111-137f1afe6f63', 'kiadas', NULL, NULL, 2, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('654d9e4d-c3c8-4e71-a8f3-4d1698d2cac6', 'Karbantartás', 'e9247916-ba94-47a5-8111-137f1afe6f63', 'kiadas', NULL, NULL, 3, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('af6394e8-8d52-4a29-940b-b68bce3279aa', 'Rezsi', NULL, 'kiadas', '💡', '#ca8a04', 50, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('59464b8e-cbad-40b3-a453-75c0e6bdfd94', 'Áram', 'af6394e8-8d52-4a29-940b-b68bce3279aa', 'kiadas', NULL, NULL, 1, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('a6601f21-3345-46d6-8a2c-e83f36ebec5a', 'Gáz', 'af6394e8-8d52-4a29-940b-b68bce3279aa', 'kiadas', NULL, NULL, 2, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('106eb5a9-52e9-4979-9c8a-71c0f52ee0b7', 'Víz', 'af6394e8-8d52-4a29-940b-b68bce3279aa', 'kiadas', NULL, NULL, 3, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('383d58f0-fdab-4433-a3a2-dbbc03a6adcf', 'Internet, TV', 'af6394e8-8d52-4a29-940b-b68bce3279aa', 'kiadas', NULL, NULL, 4, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('1d4134ae-9d93-47ca-a5ce-33d6c2fe29c7', 'Telefon', 'af6394e8-8d52-4a29-940b-b68bce3279aa', 'kiadas', NULL, NULL, 5, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('850d6511-46ab-491a-bb38-ceb0c056b4a2', 'Közlekedés', NULL, 'kiadas', '🚗', '#2563eb', 60, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('24a63669-f3eb-4f43-bca7-9c976c002de6', 'Üzemanyag', '850d6511-46ab-491a-bb38-ceb0c056b4a2', 'kiadas', NULL, NULL, 1, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('0b129c47-804a-408f-96ab-c950a2aaa5cc', 'Tömegközlekedés', '850d6511-46ab-491a-bb38-ceb0c056b4a2', 'kiadas', NULL, NULL, 2, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('dd9a00bc-bf98-4f94-aa3b-5519d886dc79', 'Parkolás, útdíj', '850d6511-46ab-491a-bb38-ceb0c056b4a2', 'kiadas', NULL, NULL, 3, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('871ac22c-090a-4774-a788-5d2405e47b25', 'Szerviz', '850d6511-46ab-491a-bb38-ceb0c056b4a2', 'kiadas', NULL, NULL, 4, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('a235d5fb-7702-4f02-8c4d-438c326515dc', 'Étterem, kávé', NULL, 'kiadas', '🍽️', '#ea580c', 70, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('e90c18a4-1b8e-4a09-b7c5-caa797296340', 'Egészség', NULL, 'kiadas', '💊', '#dc2626', 80, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('d9cd29ce-1b7c-4e18-91b6-48412729f6aa', 'Gyógyszer', 'e90c18a4-1b8e-4a09-b7c5-caa797296340', 'kiadas', NULL, NULL, 1, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('6d76a04f-3a00-4a34-a3e3-1602666140a4', 'Orvos', 'e90c18a4-1b8e-4a09-b7c5-caa797296340', 'kiadas', NULL, NULL, 2, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('5beab09f-e336-4c99-b283-ee885780ae2a', 'Ruházat', NULL, 'kiadas', '👕', '#9333ea', 90, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('88c584ab-bdf6-4712-8faa-0afef3f510a5', 'Gyerek', NULL, 'kiadas', '🧸', '#d97706', 100, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('605b9a57-7a7c-485e-af18-7c4010c9cd39', 'Iskola, óvoda', '88c584ab-bdf6-4712-8faa-0afef3f510a5', 'kiadas', NULL, NULL, 1, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('8154c8f9-382d-4757-8913-44122b4a17ef', 'Játék', '88c584ab-bdf6-4712-8faa-0afef3f510a5', 'kiadas', NULL, NULL, 2, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('1b4267f8-5a3e-4bd3-8ade-34415c6d4d34', 'Különóra', '88c584ab-bdf6-4712-8faa-0afef3f510a5', 'kiadas', NULL, NULL, 3, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('cab64a4d-a4d6-4414-b198-66f4f6f9c995', 'Szórakozás', NULL, 'kiadas', '🎬', '#e11d48', 110, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('e5ac11fc-f33a-44c2-a3e5-52ad55b51df5', 'Előfizetések', 'cab64a4d-a4d6-4414-b198-66f4f6f9c995', 'kiadas', NULL, NULL, 1, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('cba01ff7-4d1c-4b27-b0e4-73d7351f1777', 'Hobbi', 'cab64a4d-a4d6-4414-b198-66f4f6f9c995', 'kiadas', NULL, NULL, 2, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('95a97f91-b9e6-41fc-a99d-63bc907983d4', 'Kultúra', 'cab64a4d-a4d6-4414-b198-66f4f6f9c995', 'kiadas', NULL, NULL, 3, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('2aa2d79e-1974-4a23-aba3-10c038209df5', 'Utazás', NULL, 'kiadas', '✈️', '#0d9488', 120, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('ef05471c-e496-4875-8583-062eb1785031', 'Ajándék', NULL, 'kiadas', '🎁', '#be185d', 130, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('6ec99974-aa4b-4423-9f5f-6a4ae3d4fee4', 'Biztosítás', NULL, 'kiadas', '🛡️', '#475569', 140, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('918dc610-f13a-43e2-9720-55cc00df91ca', 'Háziállat', NULL, 'kiadas', '🐾', '#a16207', 150, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('11f29597-013f-4358-a3f7-fde8074b0652', 'Egyéb kiadás', NULL, 'kiadas', '📦', '#64748b', 160, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('b66cc4ef-185a-44dc-90f1-f505c386c8ea', 'Fizetés', NULL, 'bevetel', '💼', '#15803d', 10, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('591594fe-8b29-4594-bd56-b1f716a8fb76', 'Mellékes jövedelem', NULL, 'bevetel', '🧾', '#0f766e', 20, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('e9ad8011-d29d-463e-88ef-99c287bbef33', 'Támogatás', NULL, 'bevetel', '👪', '#0369a1', 30, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('5305b763-ad50-4e38-983d-0ace418dfff1', 'Kamat, hozam', NULL, 'bevetel', '📈', '#4d7c0f', 40, 0, '2000-01-01 00:00:00.000', @verzio, 0),
  ('1a9b18b4-7508-4907-94ce-b49c911ae3da', 'Egyéb bevétel', NULL, 'bevetel', '💰', '#65a30d', 50, 0, '2000-01-01 00:00:00.000', @verzio, 0)
;

INSERT INTO sema_verzio (verzio, alkalmazva) VALUES (2, UTC_TIMESTAMP());
