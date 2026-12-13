// Next-Step · collegamento della Chat live a Supabase.
// Queste due righe sono pubbliche per natura (le vede chiunque apra il sito):
// la sicurezza è nelle regole del database (supabase/chat.sql), non qui.
window.NS_CHAT = {
  url: "",  // es. https://abcdefgh.supabase.co
  key: ""   // chiave "publishable" (sb_publishable_...) o "anon"
};
