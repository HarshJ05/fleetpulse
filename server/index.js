// Local development server: `npm run dev` (API on :3001, website on :5173)
import 'dotenv/config';
import { createApp } from './app.js';
import { createClickHouse, createPostgres } from './db.js';

const port = Number(process.env.PORT) || 3001;
const app = createApp({ ch: createClickHouse(), pg: createPostgres() });
app.listen(port, () => console.log(`FleetPulse API on http://localhost:${port}`));
