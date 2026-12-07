import mongoose from 'mongoose';
import { afterAll, describe, expect, it } from 'vitest';
import { connectDb, disconnectDb } from '@/lib/db';

describe('db 연결', () => {
  afterAll(() => disconnectDb());

  it('메모리 MongoDB에 연결되고, 같은 URI면 연결을 재사용한다', async () => {
    const a = await connectDb();
    const b = await connectDb();
    expect(a).toBe(b);
    expect(mongoose.connection.readyState).toBe(1);
    const pong = await mongoose.connection.db!.admin().ping();
    expect(pong.ok).toBe(1);
  });
});
