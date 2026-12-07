import { Types } from 'mongoose';
import { ZodError, type ZodType } from 'zod';
import { userFromRequest } from './auth';
import { connectDb, DbUnavailableError } from './db';
import { runAsUser } from './requestUser';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export const badRequest = (message: string, extra?: Record<string, unknown>) =>
  new HttpError(400, message, extra);
export const unauthorized = () => new HttpError(401, '로그인이 필요합니다');
export const notFound = (what = '항목') => new HttpError(404, `${what}을(를) 찾을 수 없습니다`);

export function parseId(id: string): Types.ObjectId {
  if (!Types.ObjectId.isValid(id) || !/^[a-f\d]{24}$/i.test(id)) {
    throw badRequest('잘못된 id 형식입니다');
  }
  return new Types.ObjectId(id);
}

export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw badRequest('요청 본문이 올바른 JSON이 아닙니다');
  }
  return schema.parse(raw);
}

/**
 * 모든 API 핸들러를 감싼다: DB 연결 → 세션으로 로그인 사용자 확인(없으면 401) → 그 사용자 컨텍스트에서 실행.
 * 컨텍스트 안의 DB 작업은 그 사용자의 데이터로 한정된다 (models/ownedByUser.ts). 오류는 일관된 JSON 응답으로 바꾼다.
 */
export async function handle(req: Request, fn: () => Promise<unknown>, successStatus = 200): Promise<Response> {
  try {
    await connectDb();
    const user = await userFromRequest(req);
    if (!user) throw unauthorized();
    const data = await runAsUser(user, fn);
    if (successStatus === 204) return new Response(null, { status: 204 });
    return Response.json(data, { status: successStatus });
  } catch (err) {
    return errorResponse(err);
  }
}

export function errorResponse(err: unknown): Response {
  if (err instanceof HttpError) {
    return Response.json({ error: err.message, ...err.extra }, { status: err.status });
  }
  if (err instanceof ZodError) {
    const message = err.issues.map((i) => `${i.path.join('.') || '요청'}: ${i.message}`).join(', ');
    return Response.json({ error: message }, { status: 400 });
  }
  // 처음 연결 실패(DbUnavailableError)뿐 아니라, 연결된 뒤 DB가 끊겨 서버 선택·버퍼링이 시간 초과된 경우도 503
  const lostConnection =
    err instanceof Error &&
    (/ServerSelectionError$/.test(err.name) || /buffering timed out/i.test(err.message));
  if (err instanceof DbUnavailableError || lostConnection) {
    return Response.json(
      { error: '데이터베이스에 연결할 수 없습니다. MongoDB가 실행 중인지, MONGODB_URI가 맞는지 확인하세요.' },
      { status: 503 },
    );
  }
  console.error(err);
  return Response.json({ error: '서버 오류가 발생했습니다' }, { status: 500 });
}
