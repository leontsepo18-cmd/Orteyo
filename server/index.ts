import fs from "node:fs";
import path from "node:path";

for (const envFile of [".env.local", ".env"]) {
  const fullPath = path.resolve(process.cwd(), envFile);
  if (fs.existsSync(fullPath)) {
    process.loadEnvFile(fullPath);
  }
}

const { createOrteyoApp } = await import("./app.js");

const PORT = Number(process.env.PORT || 4100);
const { app } = await createOrteyoApp();

app.listen(PORT, () => {
  console.log(`Orteyo API & MCP server listening on http://localhost:${PORT}`);
});
