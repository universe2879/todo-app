// 로컬 개발용 MongoDB (Docker나 MongoDB 설치 없이 실행).
// 데이터는 .mongo-data/ 폴더에 저장되어 다시 실행해도 남는다.
//   npm run db:memory   → mongodb://127.0.0.1:27017/todo 에서 대기
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { MongoMemoryServer } from 'mongodb-memory-server';

async function main() {
  const port = Number(process.env.MONGO_PORT ?? 27017);
  const dbPath = resolve(process.cwd(), '.mongo-data');
  mkdirSync(dbPath, { recursive: true });

  const server = await MongoMemoryServer.create({
    instance: { port, dbPath, storageEngine: 'wiredTiger' },
  });

  console.log(`MongoDB 실행 중: ${server.getUri()}todo  (데이터 폴더: ${dbPath})`);
  console.log('.env.local에 MONGODB_URI=mongodb://127.0.0.1:%d/todo 를 넣고 npm run dev를 실행하세요. 종료: Ctrl+C', port);

  async function shutdown() {
    await server.stop({ doCleanup: false });
    process.exit(0);
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
