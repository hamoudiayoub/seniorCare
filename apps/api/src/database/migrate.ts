/** CLI: `npm run db:migrate` — applies pending SQL migrations (run as a Kubernetes Job before rollout). */
import { loadEnv } from '../config/env';
import { createDatabase, runMigrations } from './database';

async function main() {
  const handle = await createDatabase(loadEnv());
  await runMigrations(handle);
  console.log('Migrations applied');
  await handle.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
