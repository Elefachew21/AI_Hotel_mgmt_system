import "dotenv/config";
import http from "http";

import app from "./src/app.js";
import connectDatabase from "./src/config/database.js";
import { initializeSocket } from "./src/config/socket.js";
import { expireDuePendingReservations } from "./src/services/reservation.service.js";
import { processSmsOutbox } from "./src/services/sms.service.js";

const PORT = process.env.PORT || 3132;

const startServer = async () => {
  await connectDatabase();

  const server = http.createServer(app);

  initializeSocket(server);

  // Keep pending payment holds from blocking future bookings after the guest
  // closes the browser. Availability also applies the same expiry predicate,
  // so a delayed tick cannot make an expired hold bookable longer than intended.
  const expirationTimer = setInterval(async () => {
    try {
      await expireDuePendingReservations();
    } catch (error) {
      console.error("Reservation expiration cycle failed:", error.message);
    }
  }, 60 * 1000);
  expirationTimer.unref?.();

  const smsTimer = setInterval(async () => {
    try {
      await processSmsOutbox({ limit: 10 });
    } catch (error) {
      console.error("SMS notification cycle failed:", error.message);
    }
  }, 15 * 1000);
  smsTimer.unref?.();
  processSmsOutbox({ limit: 10 }).catch((error) => {
    console.error("Initial SMS notification cycle failed:", error.message);
  });

  server.listen(PORT, () => {
    console.log(`Gethéva Hotel server running on port ${PORT}`);
  });
};

startServer();
