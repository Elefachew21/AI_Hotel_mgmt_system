import {
  startHousekeepingTask
} from "../services/housekeeping.service.js";
import { completeHousekeepingTask, listHousekeepingTasks, getHousekeepingTask, assignHousekeepingTask } from "../services/housekeeping.service.js";
import { executeIdempotently, toPlain } from "../services/idempotency.service.js";
export const listTasks = async (req, res, next) => { try { const data = await listHousekeepingTasks({ actor: req.user, ...req.query }); res.json({ success: true, data }); } catch (error) { next(error); } };
export const getTask = async (req, res, next) => { try { const task = await getHousekeepingTask(req.params.id, req.user); res.json({ success: true, data: { task } }); } catch (error) { next(error); } };
export const assignTask = async (req, res, next) => { try { const task = await assignHousekeepingTask(req.params.id, req.body.housekeeperId, req.user); res.json({ success: true, message: "Housekeeping task assignment updated successfully", data: { task: toPlain(task) } }); } catch (error) { next(error); } };
export const startTask = async (req, res, next) => {
  try {
    const result = await executeIdempotently({
      req,
      operation: "housekeeping.task.start",
      payload: { taskId: req.params.id },
      execute: async () => {
        const task = await startHousekeepingTask(req.params.id, req.user);
        return {
          statusCode: 200,
          resourceId: task._id,
          body: {
            success: true,
            message: "Housekeeping task started successfully",
            data: { task: toPlain(task) },
          },
        };
      },
    });
    res.status(result.statusCode).json(result.body);
  } catch (error) {
    next(error);
  }
};
export const completeTask = async (req, res, next) => {
  try {
    const result = await executeIdempotently({
      req,
      operation: "housekeeping.task.complete",
      payload: { taskId: req.params.id },
      execute: async () => {
        const task = await completeHousekeepingTask(req.params.id, req.user);
        return {
          statusCode: 200,
          resourceId: task._id,
          body: {
            success: true,
            message: "Housekeeping tak completed Successfully",
            data: { task: toPlain(task) },
          },
        };
      },
    });
    res.status(result.statusCode).json(result.body);
  } catch (error) {
    next(error);
  }
}
