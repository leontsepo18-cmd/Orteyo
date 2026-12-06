const COLOR_MAP = {
    indigo: "#4f46e5",
    blue: "#2563eb",
    emerald: "#10b981",
    green: "#16a34a",
    violet: "#7c3aed",
    purple: "#9333ea",
    rose: "#e11d48",
    red: "#dc2626",
    amber: "#d97706",
    orange: "#ea580c",
    teal: "#0d9488",
    cyan: "#0891b2",
    slate: "#334155",
    black: "#111827",
};
export function runCharlotteAssistant(flow, prompt) {
    const lower = prompt.toLowerCase();
    const next = structuredClone(flow);
    const actions = [];
    // 1. Price / end-user fee updates: e.g. "$7.50", "$12", "free", "no fee", "remove payment"
    const priceMatch = /\$\s*(\d+(?:\.\d{1,2})?)/.exec(prompt) ?? /(\d+(?:\.\d{1,2})?)\s*(?:usd|dollars?|eur|gbp)/i.exec(prompt);
    if (priceMatch) {
        const cents = Math.round(parseFloat(priceMatch[1]) * 100);
        next.pricing.chargeEndUser = cents > 0;
        next.pricing.userFeeCents = cents;
        const payBlk = next.blocks.find((b) => b.type === "payment");
        if (payBlk)
            payBlk.enabled = cents > 0;
        actions.push(`Set end-user verification fee to $${(cents / 100).toFixed(2)}`);
    }
    else if (/(?:no fee|free for users|disable payment|remove payment|don't charge|do not charge)/i.test(lower)) {
        next.pricing.chargeEndUser = false;
        next.pricing.userFeeCents = 0;
        const payBlk = next.blocks.find((b) => b.type === "payment");
        if (payBlk)
            payBlk.enabled = false;
        actions.push("Disabled end-user payment step (app absorbs wholesale cost)");
    }
    else if (/(?:enable payment|charge users|add payment)/i.test(lower)) {
        next.pricing.chargeEndUser = true;
        if (next.pricing.userFeeCents === 0)
            next.pricing.userFeeCents = 499;
        const payBlk = next.blocks.find((b) => b.type === "payment");
        if (payBlk)
            payBlk.enabled = true;
        actions.push(`Enabled payment step at $${(next.pricing.userFeeCents / 100).toFixed(2)}`);
    }
    // 2. Currency
    if (/\beur\b|euro/i.test(lower)) {
        next.pricing.currency = "EUR";
        actions.push("Switched currency to EUR");
    }
    else if (/\bgbp\b|pound/i.test(lower)) {
        next.pricing.currency = "GBP";
        actions.push("Switched currency to GBP");
    }
    else if (/\busd\b|dollar/i.test(lower)) {
        next.pricing.currency = "USD";
    }
    // 3. Ephemeral retention window
    const minMatch = /(\d+)\s*(?:min|minute|minutes)\b/i.exec(lower);
    const hourMatch = /(\d+)\s*(?:hr|hrs|hour|hours)\b/i.exec(lower);
    if (minMatch && /(?:store|storage|retain|retention|delete|purge|expire|window|ttl|id)/i.test(lower)) {
        const mins = Math.max(5, Math.min(10080, Number(minMatch[1])));
        next.retentionMinutes = mins;
        actions.push(`Set ephemeral ID storage TTL to ${mins} minutes`);
    }
    else if (hourMatch && /(?:store|storage|retain|retention|delete|purge|expire|window|ttl|id)/i.test(lower)) {
        const mins = Math.max(15, Math.min(10080, Number(hourMatch[1]) * 60));
        next.retentionMinutes = mins;
        actions.push(`Set ephemeral ID storage TTL to ${hourMatch[1]} hour(s) (${mins} min)`);
    }
    // 4. KYB cache TTL
    const dayMatch = /(\d+)\s*(?:day|days)\b/i.exec(lower);
    if (dayMatch && /(?:cache|company|kyb|record|lookup)/i.test(lower)) {
        const hours = Math.max(1, Number(dayMatch[1]) * 24);
        next.kybCacheTtlHours = hours;
        actions.push(`Set KYB company cache window to ${dayMatch[1]} day(s) (${hours}h)`);
    }
    // 5. Liveness strictness
    const strictMatch = /(\d{2,3})\s*%/.exec(lower);
    if (strictMatch && /(?:liveness|selfie|spoof|strict|threshold)/i.test(lower)) {
        const pct = Math.max(50, Math.min(99, Number(strictMatch[1])));
        next.strictLivenessThreshold = pct;
        actions.push(`Updated anti-spoof liveness threshold to ${pct}%`);
    }
    else if (/(?:strict liveness|tighten liveness|high security|anti-spoof|anti spoof)/i.test(lower)) {
        next.strictLivenessThreshold = 90;
        actions.push("Raised anti-spoof liveness threshold to 90%");
    }
    // 6. Toggle/require blocks: company/KYB, selfie, ID
    const companyBlk = next.blocks.find((b) => b.type === "company_lookup");
    if (companyBlk) {
        if (/(?:disable|remove|hide|skip)\s+(?:company|kyb|business)/i.test(lower)) {
            companyBlk.enabled = false;
            companyBlk.required = false;
            actions.push("Disabled company KYB lookup step");
        }
        else if (/(?:require|mandatory)\s+(?:company|kyb|business)/i.test(lower) || /(?:company|kyb|business)\s+(?:required|mandatory)/i.test(lower)) {
            companyBlk.enabled = true;
            companyBlk.required = true;
            actions.push("Made company KYB lookup enabled and required");
        }
        else if (/(?:enable|add|include)\s+(?:company|kyb|business)/i.test(lower)) {
            companyBlk.enabled = true;
            actions.push("Enabled company KYB lookup step");
        }
    }
    const selfieBlk = next.blocks.find((b) => b.type === "selfie_liveness");
    if (selfieBlk) {
        if (/(?:disable|remove|skip)\s+(?:selfie|liveness)/i.test(lower)) {
            selfieBlk.enabled = false;
            actions.push("Disabled live selfie check");
        }
        else if (/(?:enable|add|require)\s+(?:selfie|liveness)/i.test(lower)) {
            selfieBlk.enabled = true;
            selfieBlk.required = true;
            actions.push("Enabled required live selfie liveness check");
        }
    }
    // 7. Put company before ID or payment before company ordering tweaks
    if (/company\s+first|kyb\s+first|business\s+before\s+id/i.test(lower)) {
        const compIdx = next.blocks.findIndex((b) => b.type === "company_lookup");
        const idIdx = next.blocks.findIndex((b) => b.type === "id_document");
        if (compIdx > -1 && idIdx > -1 && compIdx > idIdx) {
            const [comp] = next.blocks.splice(compIdx, 1);
            next.blocks.splice(idIdx, 0, comp);
            actions.push("Moved Company KYB step before ID Document step");
        }
    }
    // 8. Brand name & theme styling
    const brandMatch = /(?:brand(?:\s+name)?(?:\s+(?:to|as|is))?|rename\s+(?:brand|app)\s+to)\s+["']?([A-Za-z0-9][A-Za-z0-9 &.-]{1,30}?)["']?(?=\s+(?:and|with|,)|$)/i.exec(prompt) ??
        /\bfor\s+(?:brand\s+)?([A-Z][A-Za-z0-9&.-]{1,24}(?:\s+[A-Z][A-Za-z0-9&.-]{1,24})?)/.exec(prompt);
    if (brandMatch) {
        const brand = brandMatch[1].trim();
        next.theme.brandName = brand;
        next.theme.logoText = brand
            .split(/\s+/)
            .slice(0, 2)
            .map((w) => w[0]?.toUpperCase() || "")
            .join("");
        actions.push(`Updated brand name to "${brand}"`);
    }
    const hexMatch = /#[0-9a-fA-F]{6}\b/.exec(prompt);
    if (hexMatch) {
        next.theme.primaryColor = hexMatch[0];
        actions.push(`Set primary theme color to ${hexMatch[0]}`);
    }
    else {
        for (const [name, hex] of Object.entries(COLOR_MAP)) {
            if (new RegExp(`\\b${name}\\b`, "i").test(lower)) {
                next.theme.primaryColor = hex;
                actions.push(`Set primary theme color to ${name} (${hex})`);
                break;
            }
        }
    }
    if (/\blight\b/i.test(lower)) {
        next.theme.backgroundColor = "#f8fafc";
        actions.push("Switched preview canvas to light surface (#f8fafc)");
    }
    else if (/\bdark\b/i.test(lower)) {
        next.theme.backgroundColor = "#0b1020";
        actions.push("Switched preview canvas to dark surface (#0b1020)");
    }
    if (/\bpill\b/i.test(lower)) {
        next.theme.borderRadius = "pill";
        actions.push("Updated UI corner radius to pill");
    }
    else if (/\bsharp\b|\bsquare\b/i.test(lower)) {
        next.theme.borderRadius = "sharp";
        actions.push("Updated UI corner radius to sharp");
    }
    // 9. Preset onboarding templates
    if (/\bcrypto\b|\bweb3\b|\bexchange\b/i.test(lower) && actions.length === 0) {
        next.strictLivenessThreshold = 92;
        next.retentionMinutes = 30;
        next.pricing.chargeEndUser = true;
        next.pricing.userFeeCents = 250;
        const welcome = next.blocks.find((b) => b.type === "welcome");
        if (welcome) {
            welcome.title = "Verify wallet & identity";
            welcome.subtitle = "Fast AML/KYC check with 30-minute auto-purge ID storage.";
        }
        actions.push("Applied Crypto/Fintech preset: 92% liveness, 30m ID retention, $2.50 pass-through fee");
    }
    else if (/\bb2b\b|\bmarketplace\b|\bvendor\b/i.test(lower) && actions.length === 0) {
        if (companyBlk) {
            companyBlk.enabled = true;
            companyBlk.required = true;
        }
        next.kybCacheTtlHours = 720;
        next.pricing.userFeeCents = 1500;
        actions.push("Applied B2B Marketplace preset: required KYB lookup, 30-day cache, $15.00 merchant fee");
    }
    next.updatedAt = new Date().toISOString();
    const reply = actions.length > 0
        ? `Charlotte AI updated your verification screen:\n• ${actions.join("\n• ")}`
        : `I didn't match a specific change in "${prompt}". Try asking me to:\n• "Set user fee to $7.99 and require company lookup"\n• "Use emerald green theme for brand NovaPay"\n• "Keep ID images for 15 minutes and tighten liveness to 90%"\n• "Apply B2B marketplace preset"`;
    return {
        reply,
        actionsApplied: actions,
        updatedFlow: next,
    };
}
