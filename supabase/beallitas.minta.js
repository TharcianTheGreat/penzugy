// A Supabase-projekt elérése. Ennek a fájlnak a másolata a public/assets/js/supabase-beallitas.js (az nem kerül fel a
// GitHubra): helyben kézzel töltöd ki, a közzétételkor a GitHub titkaiból (SUPABASE_URL,
// SUPABASE_ANON_KEY) készül.
//
// Hol találod: a Supabase-ben a projekt fölött a „Connect” gomb, vagy Project Settings → API Keys.
//   SUPABASE_URL:  a projekt címe, pl. https://abcdefghijklmnop.supabase.co
//   SUPABASE_KULCS: az „anon public” kulcs (Legacy API Keys fül, eyJ… kezdetű), vagy ha az nincs,
//                   a „publishable” kulcs (sb_publishable_… kezdetű).
// Ez a kulcs nem titkos: minden látogató böngészője megkapja. Az adatokat a belépés és az
// adatbázis szabályai védik. A „service_role” vagy „secret” kulcsot SOHA ne írd ide.
export const SUPABASE_URL = 'IDE_A_PROJEKT_CIME';
export const SUPABASE_KULCS = 'IDE_A_KULCS';
