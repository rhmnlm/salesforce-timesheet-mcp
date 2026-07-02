import { runServer } from "./server.js";
import { logError } from "./logger.js";

runServer().catch((err) => {
  logError("fatal", err);
  process.exit(1);
});
