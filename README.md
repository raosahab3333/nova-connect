# NOVA CONNECT

Web Bluetooth companion web app for the **beatXP Unbound Nova** smartwatch (SMA BLE v3 protocol).

## Features
- Real Web Bluetooth connection & disconnect
- Read-only GATT service/characteristic inspector
- Passive BLE notification monitor (`0xAE02` and `6e400003`)
- SMA BLE v3 protocol module (`sma_protocol.js`) with verified CRC-16/IBM
- Authenticated `SESSION (0x0302)` → IST `TIME_ZONE (0x0202)` → `TIME (0x0201)` watch time sync
- Responsive dark glass UI (mobile bottom nav + desktop sidebar)

## Deploy on GitHub Pages (for Android Chrome)
1. Create a new empty repository on GitHub (e.g. `nova-connect`).
2. Push this project to `main`:
   ```bash
   git remote add origin https://github.com/<your-username>/nova-connect.git
   git push -u origin main
   ```
3. In your GitHub repo: **Settings → Pages → Build and deployment → Source → GitHub Actions**.
4. After the workflow finishes, open `https://<your-username>.github.io/nova-connect/` in **Android Chrome**.

## Local Development
```bash
npm install
npm run dev
```
Runs at `http://localhost:8080/`.
