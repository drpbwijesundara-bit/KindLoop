import 'dotenv/config';
import { getDb } from './db';
import { ensureDemoSeeded } from './seedDemo';

async function main() {
  const db = await getDb();
  const rootId = await ensureDemoSeeded(db);
  console.log(`Demo tree ready (root user id: ${rootId}, netlifyDb: ${db.isNetlifyDatabase})`);
  process.exit(0);
}

main().catch((err) => {
  console.error('Demo seed failed:', err);
  process.exit(1);
});
