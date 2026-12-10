import { createApp } from "./app.js";
import { config } from "./config.js";
import { ensureDirs } from "./storage/filesystem.js";

async function main() {
  await ensureDirs();
  const app = createApp();
  app.listen(config.port, config.host, () => {
    console.log(`VoxWeaver Studio server running on http://${config.host}:${config.port}`);
  });
}

main();