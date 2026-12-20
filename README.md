# CyberStrike — browser multiplayer arena

A browser-based, stylized team arena prototype. No game client installation is required.

## Run locally
1. Install Node.js 18+ (only needed by the host/developer, not players).
2. In this folder run `npm install`
3. Run `npm start`
4. Open http://localhost:3000 in two browser windows to test multiplayer.

## Deploy
### Render
1. Push this folder to a GitHub repository.
2. In Render choose **New → Web Service** and connect the repository.
3. Render detects `render.yaml`; alternatively use:
   - Build command: `npm install`
   - Start command: `npm start`
4. Deploy. Share the resulting `https://....onrender.com` address.

### GitHub
GitHub Pages cannot run the multiplayer Node.js server. Use GitHub to store the code and Render to host the live server.

## Controls
WASD move · Mouse look · Left mouse / Space fire · Shift sprint · R respawn (when eliminated) · Esc release mouse.

## Current prototype features
- One shared real-time room.
- 7 CT and 7 T slots.
- Bot slots are replaced by human players; when a player leaves, a bot returns.
- Bots navigate toward opponents and fire stylized energy bolts.
- Server-managed team roster, bot AI, round timer, score, health and hit validation.
- Three.js scene loaded from a CDN; Socket.IO is served by this app.

This is a playable foundation, not a production anti-cheat or finished commercial game. For a public competitive release, add persistent accounts, matchmaking, rate limiting, stronger server-side movement simulation, moderation, telemetry and dedicated game servers.
