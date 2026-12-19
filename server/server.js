import "dotenv/config";
import http from "http";

import app from "./src/app.js";
import connectDatabase from "./src/config/database.js";
import { initializeSocket } from "./src/config/socket.js";
import { expireDuePendingReservations } from "./src/services/reservation.service.js";
import { processSmsOutbox } from "./src/services/sms.service.js";
import { monitorKitchenCollections, monitorKitchenDelays } from "./src/services/kitchenMonitoring.service.js";
import { isReviewSentimentWorkerEnabled, runReviewSentimentWorker } from "./src/services/reviewSentimentWorker.service.js";
import logger from "./src/config/logger.js";

const PORT = process.env.PORT || 3132;
let httpServer;
let shuttingDown = false;

const logFatal = (label, error) => logger.fatal({ error }, label);

const terminateAfterFatal = () => {
  if (!httpServer) {
    process.exit(1);
    return;
  }
  httpServer.close(() => process.exit(1));
  setTimeout(() => process.exit(1), 1000).unref?.();
};

process.on("uncaughtException", (error) => {
  logFatal("Uncaught exception; terminating server", error);
  process.exitCode = 1;
  terminateAfterFatal();
});

process.on("unhandledRejection", (reason) => {
  logFatal("Unhandled promise rejection; terminating server", reason instanceof Error ? reason : new Error(String(reason)));
  process.exitCode = 1;
  terminateAfterFatal();
});

const startServer = async () => {
  await connectDatabase();

  httpServer = http.createServer(app);

  initializeSocket(httpServer);

  // Keep pending payment holds from blocking future bookings after the guest
  // closes the browser. Availability also applies the same expiry predicate,
  // so a delayed tick cannot make an expired hold bookable longer than intended.
  let expirationRunning = false;
  const expirationTimer = setInterval(async () => {
    if (expirationRunning) return;
    expirationRunning = true;
    try {
      await expireDuePendingReservations();
    } catch (error) {
      console.error("Reservation expiration cycle failed:", error.message);
    } finally {
      expirationRunning = false;
    }
  }, 60 * 1000);
  expirationTimer.unref?.();

  let smsRunning = false;
  const smsTimer = setInterval(async () => {
    if (smsRunning) return;
    smsRunning = true;
    try {
      await processSmsOutbox({ limit: 10 });
    } catch (error) {
      console.error("SMS notification cycle failed:", error.message);
    } finally {
      smsRunning = false;
    }
  }, 15 * 1000);
  smsTimer.unref?.();
  processSmsOutbox({ limit: 10 }).catch((error) => {
    console.error("Initial SMS notification cycle failed:", error.message);
  });

  let kitchenMonitoringRunning = false;
  const kitchenMonitoringTimer = setInterval(async () => {
    if (kitchenMonitoringRunning) return;
    kitchenMonitoringRunning = true;
    try {
      await monitorKitchenDelays({ limit: 100 });
      await monitorKitchenCollections({ limit: 100 });
    } catch (error) {
      logger.error({ err: error }, "Kitchen delay monitoring cycle failed");
    } finally {
      kitchenMonitoringRunning = false;
    }
  }, Math.max(5000, Number(process.env.KITCHEN_MONITOR_INTERVAL_MS || 15000)));
  kitchenMonitoringTimer.unref?.();
  monitorKitchenDelays({ limit: 100 }).catch((error) => {
    logger.error({ err: error }, "Initial kitchen delay monitoring cycle failed");
  });
  monitorKitchenCollections({ limit: 100 }).catch((error) => {
    logger.error({ err: error }, "Initial kitchen collection monitoring failed");
  });

  let sentimentWorkerTimer = null;
  if (isReviewSentimentWorkerEnabled()) {
    sentimentWorkerTimer = setInterval(() => {
      runReviewSentimentWorker().catch((error) => {
        logger.error({ err: error }, "Review sentiment worker cycle failed");
      });
    }, Math.max(5000, Number(process.env.SENTIMENT_WORKER_INTERVAL_MS || 15000)));
    sentimentWorkerTimer.unref?.();
    runReviewSentimentWorker().catch((error) => {
      logger.error({ err: error }, "Initial review sentiment worker cycle failed");
    });
  }

  httpServer.listen(PORT, () => {
    console.log(`Gethéva Hotel server running on port ${PORT}`);
  });

  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "Shutting down server");
    clearInterval(expirationTimer);
    clearInterval(smsTimer);
    clearInterval(kitchenMonitoringTimer);
    if (sentimentWorkerTimer) clearInterval(sentimentWorkerTimer);
    httpServer.close(() => process.exit(process.exitCode || 0));
  };
  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
};

startServer().catch((error) => {
  logFatal("Server startup failed", error);
  process.exitCode = 1;
});
