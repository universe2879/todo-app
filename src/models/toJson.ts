import { Types, type ToObjectOptions } from 'mongoose';

// API 응답에서 _id를 id 문자열로, ObjectId 참조를 문자열로 바꾼다.
export const toJsonOptions: ToObjectOptions = {
  versionKey: false,
  transform(_doc, ret: Record<string, unknown>) {
    ret.id = String(ret._id);
    delete ret._id;
    delete ret.user_id; // 소유자는 API 응답에 내보내지 않는다
    for (const key of ['weeklyPlanId', 'yearGoalId']) {
      if (ret[key] instanceof Types.ObjectId) ret[key] = String(ret[key]);
    }
    return ret;
  },
};
