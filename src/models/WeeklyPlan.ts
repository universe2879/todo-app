import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';
import { ownedByUser } from './ownedByUser';
import { toJsonOptions } from './toJson';

const weeklyPlanSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    weekStart: { type: String, required: true, index: true }, // YYYY-MM-DD, 항상 월요일
    weekEnd: { type: String, required: true }, // weekStart + 6일, 서버가 계산
    yearGoalId: { type: Schema.Types.ObjectId, ref: 'YearGoal', default: null, index: true },
    user_id: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true }, // 소유자 (ownedByUser)
  },
  { toJSON: toJsonOptions },
);

weeklyPlanSchema.plugin(ownedByUser);

export type WeeklyPlanDoc = InferSchemaType<typeof weeklyPlanSchema>;

export const WeeklyPlan: Model<WeeklyPlanDoc> =
  (models.WeeklyPlan as Model<WeeklyPlanDoc>) ?? model('WeeklyPlan', weeklyPlanSchema);
