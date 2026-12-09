import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createOrteyoApp } from "./app.js";
import { handleMcpJsonRpc } from "./mcp/protocol.js";
import { runCharlotteAssistant } from "./services/charlotte.js";
import { analyzeIdDocument, analyzeSelfieLiveness } from "./services/kyc.js";
import { signWebhookPayload, verifyWebhookSignature } from "./services/webhooks.js";

describe("Orteyo Core Platform", () => {
  it("serves modern stateless MCP discovery and tool calls without trusting client metadata", async () => {
    const { app } = await createOrteyoApp({ dbPath: ":memory:" });
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const endpoint = `http://127.0.0.1:${address.port}/api/mcp`;
    const modern = async (method: string, params: Record<string, unknown> = {}, name?: string) => {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "MCP-Protocol-Version": "2026-07-28",
        "Mcp-Method": method,
      };
      if (name) headers["Mcp-Name"] = name;
      return fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          jsonrpc: "2.0", id: 1, method,
          params: { ...params, _meta: {
            "io.modelcontextprotocol/protocolVersion": "2026-07-28",
            "io.modelcontextprotocol/clientCapabilities": {},
            "com.example/tenant": "untrusted-tenant-value",
          } },
        }),
      });
    };
    try {
      const discover = await modern("server/discover");
      const discovered = await discover.json() as { result: { supportedVersions: string[]; resultType: string } };
      assert.equal(discover.status, 200);
      assert.deepEqual(discovered.result.supportedVersions, ["2026-07-28"]);
      assert.equal(discovered.result.resultType, "complete");
      assert.equal(discover.headers.get("mcp-session-id"), null);
      assert.equal(discover.headers.get("x-powered-by"), null);

      const list = await modern("tools/list");
      const listed = await list.json() as { result: { tools: Array<{ name: string }>; _meta: Record<string, unknown> } };
      assert.equal(list.status, 200);
      assert.ok(listed.result.tools.length > 0);
      assert.equal(listed.result._meta["io.modelcontextprotocol/serverInfo"] !== undefined, true);
      assert.equal(JSON.stringify(listed).includes("untrusted-tenant-value"), false);

      const read = await modern("resources/read", { uri: "orteyo://flows/default" }, "orteyo://flows/default");
      assert.equal(read.status, 200);
      assert.equal((await read.json() as { result: { resultType: string } }).result.resultType, "complete");

      const call = await modern("tools/call", {
        name: "orteyo_lookup_company", arguments: { query: "STRIPE PAYMENTS COMPANY" },
      }, "orteyo_lookup_company");
      assert.equal(call.status, 200);
      assert.equal(call.headers.get("mcp-session-id"), null);

      const mismatch = await modern("tools/call", { name: "orteyo_lookup_company", arguments: { query: "Stripe" } }, "some-other-tool");
      assert.equal(mismatch.status, 400);
      assert.equal((await mismatch.json() as { error: { code: number } }).error.code, -32020);

      const legacy = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "legacy", version: "1" } } }),
      });
      assert.equal(legacy.status, 200);
      assert.equal((await legacy.json() as { result: { protocolVersion: string } }).result.protocolVersion, "2025-11-25");

      const invalidOrigin = await fetch(endpoint, {
        method: "POST", headers: { Origin: "http://localhost:3000", "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 9, method: "tools/list", params: {} }),
      });
      assert.equal(invalidOrigin.status, 403);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
    }
  });

  it("encrypts ID images with AES-256-GCM, decrypts while valid, and purges on expiry", async () => {
    const { service, db } = await createOrteyoApp({ dbPath: ":memory:" });
    const stored = await service.vault.storeImage({
      sessionId: "ver_test_1",
      kind: "id_front",
      dataUrlOrBase64: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      retentionMinutes: 10,
    });

    assert.equal(stored.algorithm, "aes-256-gcm");
    assert.ok(stored.byteSize > 0);
    const decrypted = await service.vault.decryptItem(stored.id);
    assert.ok(decrypted);
    assert.equal(decrypted.mimeType, "image/png");

    // Simulate clock passing beyond retention window
    const purgedCount = await service.vault.purgeExpired(new Date(Date.now() + 20 * 60_000));
    assert.equal(purgedCount, 1);
    assert.equal(await service.vault.decryptItem(stored.id), null);
    const purgedRow = await db.get<{ ciphertext: Uint8Array | null; purged_at: string | null }>(
      "SELECT ciphertext, purged_at FROM vault_items WHERE id = ?",
      [stored.id]
    );
    assert.equal(purgedRow?.ciphertext, null);
    assert.ok(purgedRow?.purged_at);
  });

  it("caches KYB company registry lookups and saves repeat-check costs", async () => {
    const { service } = await createOrteyoApp({ dbPath: ":memory:" });
    const first = await service.kyb.lookupCompany({
      query: "STRIPE PAYMENTS COMPANY",
      jurisdiction: "US-DE",
      cacheTtlHours: 24,
      freshCostCents: 120,
      cacheHitCostCents: 10,
    });
    assert.equal(first.cacheHit, false);
    assert.equal(first.costCents, 120);
    assert.equal(first.savedCents, 0);
    assert.equal(first.status, "active");

    const second = await service.kyb.lookupCompany({
      query: "STRIPE PAYMENTS COMPANY",
      jurisdiction: "US-DE",
      cacheTtlHours: 24,
      freshCostCents: 120,
      cacheHitCostCents: 10,
    });
    assert.equal(second.cacheHit, true);
    assert.equal(second.costCents, 10);
    assert.equal(second.savedCents, 110);
  });

  it("parses TD3 MRZ and detects selfie spoofing attacks", () => {
    const mrz = [
      "P<USAMORGAN<<ALEXANDER<<<<<<<<<<<<<<<<<<<<<<",
      "P884920141USA9205141M3108228<<<<<<<<<<<<<<00",
    ].join("\n");

    const idRes = analyzeIdDocument({
      documentType: "passport",
      mrzText: mrz,
    });
    assert.equal(idRes.fullName, "ALEXANDER MORGAN");
    assert.equal(idRes.documentNumber, "P88492014");
    assert.equal(idRes.nationality, "USA");
    assert.equal(idRes.mrzValid, true);

    const spoof = analyzeSelfieLiveness({
      mode: "simulation",
      challengePrompt: "Blink once",
      spoofScenario: "video_replay",
      strictThreshold: 80,
    });
    assert.equal(spoof.passed, false);
    assert.ok(spoof.spoofSignals.length > 0);
  });

  it("updates flow pricing, steps, retention, and theme via Charlotte AI", async () => {
    const { service } = await createOrteyoApp({ dbPath: ":memory:" });
    const flow = (await service.getFlow("flow_default"))!;
    const res = runCharlotteAssistant(
      flow,
      "Charge users $8.50, require company lookup, store IDs for 15 minutes, and use emerald theme for NovaPay"
    );

    assert.equal(res.updatedFlow.pricing.chargeEndUser, true);
    assert.equal(res.updatedFlow.pricing.userFeeCents, 850);
    assert.equal(res.updatedFlow.retentionMinutes, 15);
    assert.equal(res.updatedFlow.theme.brandName, "NovaPay");
    assert.equal(res.updatedFlow.theme.primaryColor, "#10b981");
    const companyBlock = res.updatedFlow.blocks.find((b) => b.type === "company_lookup");
    assert.equal(companyBlock?.enabled, true);
    assert.equal(companyBlock?.required, true);
  });

  it("runs a full verification session, fires signed webhooks, and serves MCP tool calls", async () => {
    const { service } = await createOrteyoApp({ dbPath: ":memory:" });

    const session = await service.createSession({ externalUserId: "builder_user_99" });
    await service.submitIdStep(session.id, {
      documentType: "passport",
      claimedFullName: "Maya Lin",
      claimedDocumentNumber: "P12345678",
      imageBase64: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    });
    await service.submitLivenessStep(session.id, {
      mode: "webcam",
      challengePrompt: "Blink once",
      frameCount: 4,
      motionVariance: 16,
      spoofScenario: "none",
    });
    await service.submitCompanyStep(session.id, {
      query: "ORTEYO LABS INC.",
      jurisdiction: "US-DE",
    });
    const completed = await service.completeSession(session.id, { markPaid: true });

    assert.equal(completed.status, "approved");
    assert.equal(completed.amountChargedCents, 499);
    assert.ok(completed.builderMarginCents > 0);

    // Verify signed webhook delivery
    const endpoints = await service.webhooks.listEndpoints();
    const deliveries = await service.webhooks.listDeliveries();
    assert.ok(deliveries.length >= 4);
    const latest = deliveries[0];
    assert.equal(latest.delivered, true);
    assert.equal(
      verifyWebhookSignature(endpoints[0].secret!, latest.signature, latest.payload),
      true
    );
    const staleSignature = signWebhookPayload(
      endpoints[0].secret!,
      Math.floor(Date.now() / 1000) - 301,
      latest.payload
    );
    assert.equal(verifyWebhookSignature(endpoints[0].secret!, staleSignature, latest.payload), false);

    // Verify MCP JSON-RPC tools/list and tools/call
    const mcpList = await handleMcpJsonRpc(
      { jsonrpc: "2.0", id: 1, method: "tools/list" },
      service
    );
    assert.ok(mcpList && "result" in mcpList);

    const mcpLookup = await handleMcpJsonRpc(
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "orteyo_lookup_company",
          arguments: { query: "ORTEYO LABS INC.", jurisdiction: "US-DE" },
        },
      },
      service
    );
    const text = (mcpLookup?.result as { content: Array<{ text: string }> }).content[0].text;
    const parsedLookup = JSON.parse(text);
    assert.equal(parsedLookup.cacheHit, true);
    assert.equal(parsedLookup.savedCents, 110);
  });
});
