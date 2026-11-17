import {
  startHousekeepingTask
} from "../services/housekeeping.service.js";
import { completeHousekeepingTask } from "../services/housekeeping.service.js";
import { executeIdempotently, toPlain } from "../services/idempotency.service.js";
export const startTask = async (req, res, next) => {
  try {
    const result = await executeIdempotently({
      req,
      operation: "housekeeping.task.start",
      payload: { taskId: req.params.id },
      execute: async () => {
        const task = await startHousekeepingTask(req.params.id, req.user.id);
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
        const task = await completeHousekeepingTask(req.params.id, req.user.id);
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
