import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';
import { TASK_PRIORITIES, TASK_STATUSES } from '../lib/schemas';
import { ownedByUser } from './ownedByUser';
import { toJsonOptions } from './toJson';

const taskSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    priority: { type: String, enum: TASK_PRIORITIES, default: 'medium', required: true },
    date: { type: String, required: true, index: true }, // YYYY-MM-DD
    status: { type: String, enum: TASK_STATUSES, default: 'todo', required: true },
    weeklyPlanId: { type: Schema.Types.ObjectId, ref: 'WeeklyPlan', default: null, index: true },
    user_id: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true }, // 소유자 (ownedByUser)
  },
  { timestamps: true, toJSON: toJsonOptions },
);

taskSchema.plugin(ownedByUser);

export type TaskDoc = InferSchemaType<typeof taskSchema>;

export const Task: Model<TaskDoc> = (models.Task as Model<TaskDoc>) ?? model('Task', taskSchema);
