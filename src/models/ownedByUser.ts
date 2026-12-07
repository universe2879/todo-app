import type { Schema, Aggregate, MongooseQueryMiddleware, Query } from 'mongoose';
import { currentScope, type RequestUser } from '../lib/requestUser';

const QUERY_OPS: MongooseQueryMiddleware[] = [
  'countDocuments',
  'deleteMany',
  'deleteOne',
  'distinct',
  'find',
  'findOne',
  'findOneAndDelete',
  'findOneAndReplace',
  'findOneAndUpdate',
  'replaceOne',
  'updateMany',
  'updateOne',
];

/** 컨텍스트 밖에서 사용자 데이터에 접근하면 던진다 (조용히 모든 사용자의 데이터를 보는 대신). */
export class NoUserScopeError extends Error {}

/** 사용자 컨텍스트면 그 사용자, 시스템 컨텍스트면 null. 어떤 컨텍스트도 없으면 던진다. */
function scopedUser(): RequestUser | null {
  const scope = currentScope();
  if (scope.kind === 'none') {
    throw new NoUserScopeError(
      '사용자 데이터는 handle()(runAsUser) 또는 runAsSystem() 안에서만 다룰 수 있습니다',
    );
  }
  return scope.kind === 'user' ? scope.user : null;
}

/**
 * 사용자별 데이터 격리. 스키마에 user_id(ObjectId, ref User)가 있어야 한다.
 * - 로그인 사용자 컨텍스트(runAsUser, handle()이 정한다): 조회·수정·삭제·집계에 `user_id = 현재 사용자` 조건을
 *   자동으로 붙이고, 새로 저장하는 문서에 user_id를 채운다. 그래서 src/server의 CRUD 로직은 사용자를 몰라도 된다.
 * - 시스템 컨텍스트(runAsSystem: 마이그레이션·시드·테스트 준비): 조건을 붙이지 않는다.
 * - 컨텍스트가 없으면 NoUserScopeError (fail closed). 새 코드가 handle()을 거치지 않고 모델을 써도 데이터가 새지 않는다.
 * populate, $lookup, bulkWrite, Model.collection 직접 접근은 이 플러그인을 거치지 않으므로 사용자 데이터에 쓰지 않는다.
 */
export function ownedByUser(schema: Schema) {
  if (!schema.path('user_id')) throw new Error('ownedByUser: 스키마에 user_id 필드가 없습니다');

  schema.pre(QUERY_OPS, function (this: Query<unknown, unknown>) {
    const user = scopedUser();
    if (user) this.where({ user_id: user.id });
  });

  schema.pre('aggregate', function (this: Aggregate<unknown>) {
    const user = scopedUser();
    if (user) this.pipeline().unshift({ $match: { user_id: user.id } });
  });

  schema.pre('save', function () {
    const user = scopedUser();
    if (user && this.isNew) this.set('user_id', user.id);
  });

  schema.pre('insertMany', function (this: unknown, ...args: unknown[]) {
    const user = scopedUser();
    const docs = args.find(Array.isArray) as Record<string, unknown>[] | undefined;
    if (user && docs) for (const d of docs) d.user_id = user.id;
  });
}
