import { describe, expect, it } from 'vitest';
import * as tasks from '@/app/api/tasks/route';
import { disconnectDb } from '@/lib/db';

describe('DB 연결 실패', () => {
  it('MongoDB에 접속할 수 없으면 503 JSON', async () => {
    await disconnectDb();
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:1/unreachable';
    const res = await tasks.GET(new Request('http://test.local/api/tasks'));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toMatch(/MongoDB/);
  });

  it('MONGODB_URI가 없으면 503', async () => {
    delete process.env.MONGODB_URI;
    const res = await tasks.GET(new Request('http://test.local/api/tasks'));
    expect(res.status).toBe(503);
  });
});
