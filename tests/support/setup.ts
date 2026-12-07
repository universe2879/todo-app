import { randomUUID } from 'node:crypto';
import { inject } from 'vitest';

// 테스트 파일마다 별도 DB를 쓴다. 실제 개발용 DB(MONGODB_URI)는 절대 건드리지 않는다.
const base = inject('mongoUri').replace(/\/?$/, '/');
process.env.MONGODB_URI = `${base}vitest_${randomUUID().slice(0, 8)}`;
