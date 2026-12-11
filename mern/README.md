# MERN prototype
Preserves the original static app. Requires Node.js 20.19+ or 22.12+ and a running MongoDB instance (local or Atlas).

From the repository root:

```sh
cd mern
cp .env.example .env
npm install
npm run seed
npm run dev
```
Open http://localhost:5173. Configure MONGODB_URI in .env before seeding. Never commit credentials. The seed imports existing compressed season files and bio JSON into MongoDB with unique NBA IDs and player-season-team keys. It preserves team splits and does not independently verify statistics or roster status. No prediction model, RAPM import or full feature parity yet. The original app remains unchanged.
