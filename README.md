# 33rd Sri Radha Kalyanam – Thiruvanaikoil · Mahanivedhyam sign-up

Live site: https://aakarshini-v.github.io/radha-kalyanam-nivedhyam/

Devotees choose one available dish and enter their name and phone number. The response goes to the "Nivedhyam Repsonses" Google Sheet, and a dish disappears from the site once someone has taken it.

- `index.html`: the whole site in one file. The Apps Script URL goes in `var API = "..."`.
- `apps-script/Code.gs`: the backend, which is pasted into the sheet's Extensions → Apps Script.

Managing the sheet:
- To free a dish, clear its Name and Cont.No cells.
- To show when a dish should be brought, add a **Time** column.
- Qty "Catering" is never shown.
- Each phone number can take only one dish.
