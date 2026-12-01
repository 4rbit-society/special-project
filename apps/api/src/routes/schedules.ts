import { Router, type Request } from 'express';
import type { UserRepository } from '../users/userRepository.js';
import type { AuthSessionRepository } from '../auth/sessionRepository.js';
import { asyncHandler, HttpError } from '../lib/errors.js';
import { parse } from '../lib/validate.js';
import { currentUser, requireAuth } from '../middleware/requireAuth.js';
import {
  createSchedule,
  deleteSchedule,
  findChildForUser,
  findScheduleByChildAndDate,
  findScheduleForUser,
  setScheduleDate,
  tasksForSchedule,
  type Schedule,
  saveScheduleForUser,
  scheduleRevision,
} from '../db/feature-data.js';
import {
  createScheduleSchema,
  idParamSchema,
  scheduleQuerySchema,
  updateScheduleSchema,
  saveScheduleSchema,
} from '@starter/shared';

export function schedulesRouter(users: UserRepository, sessions: AuthSessionRepository): Router {
  const router = Router();
  router.use(requireAuth(users, sessions));

  async function serializeSchedule(schedule: Schedule) {
    const tasks = await tasksForSchedule(schedule.id);
    return { ...schedule, tasks, revision: scheduleRevision(schedule, tasks) };
  }

  async function ownedSchedule(req: Request, id: number): Promise<Schedule> {
    const schedule = await findScheduleForUser(id, currentUser(req).id);
    if (!schedule) {
      throw new HttpError(404, 'Schedule not found');
    }
    return schedule;
  }

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const { childId, date, allowMissing } = parse(scheduleQuerySchema, req.query);
      if (!(await findChildForUser(childId, currentUser(req).id))) {
        throw new HttpError(404, 'Child not found');
      }
      const schedule = await findScheduleByChildAndDate(childId, date);
      if (!schedule) {
        if (allowMissing) { res.json(null); return; }
        throw new HttpError(404, 'Schedule not found');
      }
      res.json(await serializeSchedule(schedule));
    }),
  );

  router.post(
    '/',
    asyncHandler(async (req, res) => {
      const { childId, date, copyFrom } = parse(createScheduleSchema, req.body);
      if (!(await findChildForUser(childId, currentUser(req).id))) {
        throw new HttpError(404, 'Child not found');
      }
      if (await findScheduleByChildAndDate(childId, date)) {
        throw new HttpError(409, 'A schedule already exists for this child and date');
      }
      let source: Schedule | undefined;
      if (copyFrom !== undefined) {
        source = await findScheduleByChildAndDate(childId, copyFrom);
        if (!source) {
          throw new HttpError(404, 'No schedule found to copy from');
        }
      }
      const schedule = await createSchedule(childId, date, source?.id);
      res.status(201).json(await serializeSchedule(schedule));
    }),
  );

  router.put(
    '/',
    asyncHandler(async (req, res) => {
      const draft = parse(saveScheduleSchema, req.body);
      res.json(await saveScheduleForUser(currentUser(req).id, draft));
    }),
  );

  router.put(
    '/:id',
    asyncHandler(async (req, res) => {
      const { id } = parse(idParamSchema, req.params);
      const { date } = parse(updateScheduleSchema, req.body);
      const schedule = await ownedSchedule(req, id);
      if (
        date !== schedule.schedule_date &&
        (await findScheduleByChildAndDate(schedule.child_id, date))
      ) {
        throw new HttpError(409, 'A schedule already exists for this child and date');
      }
      await setScheduleDate(schedule, date);
      res.json(await serializeSchedule(schedule));
    }),
  );

  router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
      const { id } = parse(idParamSchema, req.params);
      const schedule = await ownedSchedule(req, id);
      await deleteSchedule(schedule.id);
      res.json({ success: true });
    }),
  );

  return router;
}
