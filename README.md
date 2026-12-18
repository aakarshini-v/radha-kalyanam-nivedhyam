# 33rd Sri Radha Kalyanam – Thiruvanaikoil · Nivedhyam sign-up

Mobile site where devotees pick one available dish for the Nivedhyam and enter their name and phone.
Responses go to the Google Sheet "Radha Kalyanam 2027 – Nivedhyam Responses". A dish disappears from the site as soon as someone claims it.

## Connect the Google Sheet (one time)
1. Open the response sheet → **Extensions → Apps Script**.
2. Delete what's there, paste everything from `apps-script/Code.gs`, and save.
3. **Deploy → New deployment → ⚙ → Web app**. Set Execute as **Me**, Who has access **Anyone**, then click Deploy and allow access.
4. Copy the Web app URL (ends in `/exec`) and paste it into `config.js`.

## Managing
- To free a dish, clear its Name and Contact cells in the sheet.
- To add a dish, add a row with a new ID (M25, E37…). IDs starting with M go under morning Ashtapadhi, and IDs starting with E go under evening Poojai.
- To block a dish, type anything (e.g. "Catering") in its Name cell.
