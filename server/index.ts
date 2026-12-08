/** Server entrypoint: binds the Express API + SPA bundle on 0.0.0.0:PORT. */
import path from 'node:path';
import { createApp } from './app';
import { JsonStore } from './store';

const port = Number(process.env.PORT ?? 3001);
const dataPath = process.env.DATA_PATH
  ? path.resolve(process.env.DATA_PATH)
  : path.resolve(process.cwd(), 'server/data/store.json');
const staticDir = path.resolve(process.cwd(), 'dist');

const store = new JsonStore(dataPath);
const app = createApp(store, { staticDir });

app.listen(port, '0.0.0.0', () => {
  console.log(`FSE Pass Tracker API listening on http://0.0.0.0:${port}`);
});
