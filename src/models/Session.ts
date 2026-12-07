import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

// 로그인 세션. 쿠키의 토큰 원문은 저장하지 않고 SHA-256 해시만 저장한다 (DB가 유출돼도 세션을 쓸 수 없다).
// expires_at이 지나면 MongoDB TTL 인덱스가 문서를 지운다. 지워지기 전까지는 조회할 때 만료를 확인한다.
const sessionSchema = new Schema({
  token_hash: { type: String, required: true, unique: true },
  user_id: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  expires_at: { type: Date, required: true, expires: 0 },
});

export type SessionDoc = InferSchemaType<typeof sessionSchema>;

export const Session: Model<SessionDoc> =
  (models.Session as Model<SessionDoc>) ?? model('Session', sessionSchema);
