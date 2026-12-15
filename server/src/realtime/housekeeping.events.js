import { getIO } from "../config/socket.js";
const emit = (room, event, payload) => {
    try {
        getIO().to(room).emit(event, payload);
        return true;
    } catch (_error) {
        return false;
    }
};
export const emitHousekeepingTaskCreated = (task) => {
    if (!task.assignedStaff) {
        return;
    }
    emit(`housekeeper:${task.assignedStaff._id}`, "housekeeping:task_created", task);
}
export const emitHousekeepingTaskStarted = (task) => {
    if (!task.assignedStaff) {
        return;
    }

    emit(`housekeeper:${task.assignedStaff._id}`, "housekeeping:task_started", task);
};
export const emitHousekeepingTaskCompleted = (task) => {
    if (!task.assignedStaff) {
        return;
    }

    emit(`housekeeper:${task.assignedStaff._id}`, "housekeeping:task_completed", task);
};

export const emitHousekeepingTaskAssigned = (task) => {
    if (!task ?.assignedStaff) {
        return;
    }
    // assigned staff may n=be a populated user document
    // or unpopulated mongoDB objected_ID
    const housekeeperId = task.assignedStaff._id ? task.assignedStaff._id.toString() : task.assignedStaff.toString();
    const payload = {
        _id: task._id,
        taskNumber: task.taskNumber,
         status: task.status,
        reason: task.reason,
        room: task.room,
        assignedStaff: housekeeperId,
        createdAt: task.createdAt,
        updatedAt: task.updatedAt
    };

    emit(`housekeeper:${housekeeperId}`, "housekeeping:task_assigned", payload);
    
}
