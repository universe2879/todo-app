// E2E 전용 서버: 메모리 MongoDB(고정 포트)를 띄우고 그 DB로 next start를 실행한다.
// 개발용 DB는 건드리지 않는다. Playwright webServer가 이 스크립트를 실행한다.
import { spawn } from 'node:child_process';
import { MongoMemoryServer } from 'mongodb-memory-server';

async function main() {
  const MONGO_PORT = Number(process.env.E2E_MONGO_PORT ?? 27999);
  const APP_PORT = process.env.E2E_APP_PORT ?? '3100';

  const mongo = await MongoMemoryServer.create({ instance: { port: MONGO_PORT } });
  const uri = `mongodb://127.0.0.1:${MONGO_PORT}/todo_e2e`;
  console.log(`[e2e] MongoDB: ${uri}`);

  const app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', APP_PORT], {
    stdio: 'inherit',
    env: { ...process.env, MONGODB_URI: uri },
  });

  async function shutdown(code = 0) {
    app.kill();
    await mongo.stop();
    process.exit(code);
  }
  app.on('exit', (code) => void shutdown(code ?? 0));
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
