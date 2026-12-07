import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

// GitHub 계정으로 로그인한 사용자. github_id(숫자, 바뀌지 않음)로 찾고, username·avatar_url은 로그인할 때마다 갱신한다.
const userSchema = new Schema(
  {
    github_id: { type: Number, required: true, unique: true },
    username: { type: String, required: true },
    avatar_url: { type: String, default: '' },
  },
  { timestamps: true },
);

export type UserDoc = InferSchemaType<typeof userSchema>;

export const User: Model<UserDoc> = (models.User as Model<UserDoc>) ?? model('User', userSchema);
