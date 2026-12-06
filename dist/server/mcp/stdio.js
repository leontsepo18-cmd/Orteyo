import readline from "node:readline";
import { createDatabase } from "../db.js";
import { OrteyoService } from "../services/sessions.js";
import { handleMcpJsonRpc } from "./protocol.js";
const db = createDatabase();
const service = new OrteyoService(db);
const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
});
rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed)
        return;
    try {
        const req = JSON.parse(trimmed);
        const response = await handleMcpJsonRpc(req, service);
        if (response) {
            process.stdout.write(`${JSON.stringify(response)}\n`);
        }
    }
    catch (err) {
        process.stdout.write(`${JSON.stringify({
            jsonrpc: "2.0",
            id: null,
            error: {
                code: -32700,
                message: err instanceof Error ? err.message : "Parse error",
            },
        })}\n`);
    }
});
