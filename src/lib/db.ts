import mongoose from 'mongoose';

// 개발 서버 핫리로드 때마다 연결이 늘어나지 않도록 연결 Promise를 globalThis에 보관한다.
type Cache = { promise: Promise<typeof mongoose> | null; uri: string | null };
const g = globalThis as typeof globalThis & { __mongooseCache?: Cache };
const cache: Cache = (g.__mongooseCache ??= { promise: null, uri: null });

export class DbUnavailableError extends Error {}

export async function connectDb(uri = process.env.MONGODB_URI): Promise<typeof mongoose> {
  if (!uri) throw new DbUnavailableError('MONGODB_URI가 설정되지 않았습니다');
  if (cache.promise && cache.uri === uri) return cache.promise;
  cache.uri = uri;
  cache.promise = mongoose
    .connect(uri, { serverSelectionTimeoutMS: 3000 })
    .catch((err: unknown) => {
      cache.promise = null;
      cache.uri = null;
      throw new DbUnavailableError(err instanceof Error ? err.message : String(err));
    });
  return cache.promise;
}

export async function disconnectDb(): Promise<void> {
  cache.promise = null;
  cache.uri = null;
  await mongoose.disconnect();
}
