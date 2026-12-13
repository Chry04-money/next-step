# Next-Step

Sito di Next-Step, pubblicato gratis con GitHub Pages.

- **Crypto in diretta** dal browser (Binance, dati pubblici, senza chiavi).
- **Azioni, indici, metalli e valute** da Yahoo Finance e **notizie** dai feed RSS ANSA: li aggiorna ogni 30 minuti
  l'azione `.github/workflows/aggiorna.yml`, che esegue `scripts/update.mjs` e ripubblica la cartella `site/`.

Per forzare un aggiornamento: tab **Actions** → "Aggiorna e pubblica" → **Run workflow**.

Dati informativi, non costituiscono consulenza finanziaria. Titoli e foto delle notizie appartengono alle testate indicate.

## Chat live

La Chat live usa **Supabase** (piano gratuito) per messaggi in tempo reale e accesso con nickname (accesso anonimo, senza email).

- `supabase/chat.sql`: tabelle, regole di sicurezza (RLS), anti-spam (6 messaggi/minuto, niente doppioni), filtro link e parolacce, 3 segnalazioni = messaggio tolto, blocco utenti per l'amministratore. Da eseguire una volta nel SQL Editor di Supabase.
- `site/chat-config.js`: indirizzo del progetto e chiave pubblica (publishable). Non sono segreti: la sicurezza sta nelle regole del database.
- Per diventare amministratore: `insert into public.admins values ('<id utente>');` nel SQL Editor.
- Il workflow ogni 30 minuti fa anche una piccola lettura, così il progetto gratuito non va in pausa.
