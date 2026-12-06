import { createOrteyoApp } from "./app.js";

const PORT = Number(process.env.PORT || 4100);
const { app } = createOrteyoApp();

app.listen(PORT, () => {
  console.log(`Orteyo API & MCP server listening on http://localhost:${PORT}`);
});
