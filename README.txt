BHAKTI - accounts version
Anyone can VIEW the app (website or installed PWA) without logging in. Only admins can edit.

RUN ON WINDOWS
1. Install Node.js (LTS) from https://nodejs.org (once).
2. Double-click start.bat. First run asks for the admin password (account name: admin).
3. Open http://localhost:3000, log in as admin, menu (three dots) > Manage admins > + to add another admin.

UPGRADING FROM THE PREVIOUS VERSION
Copy your old data\gods.json into the new data folder before first start. The old admin password is
migrated automatically to the user "admin".

SHARING
- Same Wi-Fi: use the "Same Wi-Fi/LAN" address shown in the window.
- Internet / phone install (needs https): cloudflared tunnel --url http://localhost:3000
- Cloud hosting: see environment variables below.

ENVIRONMENT VARIABLES
  PORT            port to listen on (hosts usually set this)
  ADMIN_PASSWORD  sets/resets the password of the "admin" account at startup (min 8 chars)
  DATA_DIR        where gods.json and users.json are stored (point at a persistent disk/volume)
  TRUST_PROXY=1   set when behind a host's proxy so login throttling sees real client IPs

BACKUP: copy the data folder (gods.json + users.json) or use menu > Export backup (content only).
Passwords are stored hashed (scrypt), never in plain text.
