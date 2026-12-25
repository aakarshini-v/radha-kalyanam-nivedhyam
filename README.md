# 33rd Sri Radha Kalyanam – Thiruvanaikoil · Mahanivedhyam sign-up

Live site: https://aakarshini-v.github.io/radha-kalyanam-nivedhyam/

Devotees choose one available dish and enter their name and phone number. The response goes to the "Nivedhyam Repsonses" Google Sheet, and a dish disappears from the site once someone has taken it.

- `index.html`: the whole site in one file. The Apps Script URL goes in `var API = "..."`.
- `apps-script/Code.gs`: the backend, which is pasted into the sheet's Extensions → Apps Script.

Managing the sheet:
- To free a dish, clear its Name and Cont.No cells.
- **Category** (Ashtapathi, Poojai or Dolotsavam) decides which icon a dish is under. **Time** is when to bring it. Both may be merged down over several dishes.
- The same script runs the Radha Kalyanam app (gallery uploads, updates, programme, saman, accounts tabs).
- After changing `Code.gs`: paste it into the Apps Script project, save, run **setup** once, then **Deploy > Manage deployments > Edit > New version > Deploy**.
- Qty "Catering" is never shown.
- Each phone number can take only one dish.
