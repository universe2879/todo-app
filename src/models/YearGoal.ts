import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';
import { ownedByUser } from './ownedByUser';
import { toJsonOptions } from './toJson';

const yearGoalSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    year: { type: Number, required: true },
    user_id: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true }, // 소유자 (ownedByUser)
  },
  { toJSON: toJsonOptions },
);

yearGoalSchema.plugin(ownedByUser);

export type YearGoalDoc = InferSchemaType<typeof yearGoalSchema>;

export const YearGoal: Model<YearGoalDoc> =
  (models.YearGoal as Model<YearGoalDoc>) ?? model('YearGoal', yearGoalSchema);
