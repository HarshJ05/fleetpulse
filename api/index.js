// Vercel entry point: the same Express app runs as a serverless function
import { createApp } from '../server/app.js';
import { createClickHouse, createPostgres } from '../server/db.js';

const app = createApp({ ch: createClickHouse(), pg: createPostgres() });

export default app;
