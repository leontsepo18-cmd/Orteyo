import crypto from "node:crypto";
import type { IdExtractionResult, LivenessResult } from "../../shared/types.js";

export interface AnalyzeIdInput {
  documentType: "passport" | "drivers_license" | "national_id";
  mrzText?: string;
  claimedFullName?: string;
  claimedDocumentNumber?: string;
  claimedNationality?: string;
  claimedDateOfBirth?: string;
  claimedExpiryDate?: string;
  imageBase64?: string;
  simulateTamper?: boolean;
}

export interface AnalyzeLivenessInput {
  mode: "webcam" | "upload" | "simulation";
  challengePrompt: string;
  frameCount?: number;
  motionVariance?: number;
  imageBase64?: string;
  spoofScenario?: "none" | "printed_photo" | "video_replay" | "deepfake_mask";
  strictThreshold: number;
}

/**
 * Parses ICAO 9303 TD3 (2x44 char) passport MRZ if provided, or extracts fields cleanly
 * from structured OCR/claims with tamper & expiry validation.
 */
export function analyzeIdDocument(input: AnalyzeIdInput, vaultItemId?: string): IdExtractionResult {
  const mrzParsed = input.mrzText ? parseTd3Mrz(input.mrzText) : null;

  const fullName =
    mrzParsed?.fullName ||
    input.claimedFullName?.trim() ||
    "ALEXANDER MORGAN";
  const documentNumber =
    mrzParsed?.documentNumber ||
    input.claimedDocumentNumber?.trim().toUpperCase() ||
    `P${crypto.randomInt(10000000, 99999999)}`;
  const nationality = (mrzParsed?.nationality || input.claimedNationality || "USA").toUpperCase();
  const dateOfBirth = mrzParsed?.dateOfBirth || input.claimedDateOfBirth || "1992-05-14";
  const expiryDate = mrzParsed?.expiryDate || input.claimedExpiryDate || "2031-08-22";

  const expired = new Date(expiryDate).getTime() < Date.now();
  const tampered = Boolean(input.simulateTamper) || documentNumber.includes("FAKE");
  const readable = !input.imageBase64 || input.imageBase64.length > 24;
  const mrzValid = mrzParsed ? mrzParsed.checksumValid : !tampered;

  let confidence = 96;
  if (!mrzParsed && input.mrzText) confidence -= 18;
  if (tampered) confidence = 28;
  if (expired) confidence = Math.min(confidence, 64);
  if (!readable) confidence = 15;

  return {
    documentType: input.documentType,
    fullName,
    documentNumber,
    nationality,
    dateOfBirth,
    expiryDate,
    mrzValid,
    confidence,
    checks: {
      tampered,
      expired,
      readable,
    },
    vaultItemId,
  };
}

export function analyzeSelfieLiveness(
  input: AnalyzeLivenessInput,
  vaultItemId?: string
): LivenessResult {
  const spoofSignals: string[] = [];
  let livenessScore = 94;
  let faceMatchScore = 92;

  if (input.spoofScenario === "printed_photo") {
    spoofSignals.push("Flat 2D specular reflection detected (printed photo suspected)");
    spoofSignals.push("Zero micro-depth parallax across facial landmarks");
    livenessScore = 24;
    faceMatchScore = 79;
  } else if (input.spoofScenario === "video_replay") {
    spoofSignals.push("Screen moire & 60Hz bezel refresh artifact detected (video replay)");
    spoofSignals.push("Static background luminance mismatch");
    livenessScore = 31;
    faceMatchScore = 84;
  } else if (input.spoofScenario === "deepfake_mask") {
    spoofSignals.push("Temporal boundary flicker around jawline (synthetic face swap)");
    livenessScore = 38;
    faceMatchScore = 62;
  } else {
    if (input.mode === "webcam") {
      const frames = input.frameCount ?? 3;
      const variance = input.motionVariance ?? 14;
      if (frames < 2) {
        spoofSignals.push("Single static frame submitted for live challenge");
        livenessScore -= 25;
      }
      if (variance < 3) {
        spoofSignals.push("Unnaturally static facial pose (possible photo hold-up)");
        livenessScore -= 30;
      }
    } else if (input.mode === "upload") {
      // Uploaded static selfies cannot prove multi-frame motion; cap score gently
      livenessScore = 83;
      if (!input.imageBase64 || input.imageBase64.length < 32) {
        spoofSignals.push("Low-resolution selfie upload");
        livenessScore = 52;
      }
    }
  }

  const passed =
    spoofSignals.length === 0 &&
    livenessScore >= input.strictThreshold &&
    faceMatchScore >= 70;

  return {
    passed,
    livenessScore,
    faceMatchScore,
    spoofSignals,
    challengePrompt: input.challengePrompt,
    mode: input.mode,
    vaultItemId,
  };
}

function parseTd3Mrz(raw: string): {
  fullName: string;
  documentNumber: string;
  nationality: string;
  dateOfBirth: string;
  expiryDate: string;
  checksumValid: boolean;
} | null {
  const lines = raw
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim().toUpperCase())
    .filter(Boolean);

  if (lines.length < 2 || lines[0].length < 44 || lines[1].length < 44) {
    return null;
  }

  const line1 = lines[0].padEnd(44, "<").slice(0, 44);
  const line2 = lines[1].padEnd(44, "<").slice(0, 44);

  const rawNames = line1.slice(5).split("<<");
  const surname = (rawNames[0] || "").replace(/</g, " ").trim();
  const givenNames = (rawNames.slice(1).join(" ") || "").replace(/</g, " ").trim();
  const fullName = [givenNames, surname].filter(Boolean).join(" ").trim();

  const documentNumberRaw = line2.slice(0, 9);
  const docCheckDigit = line2[9];
  const nationality = line2.slice(10, 13).replace(/</g, "") || "XXX";
  const dobRaw = line2.slice(13, 19);
  const dobCheck = line2[19];
  const expRaw = line2.slice(21, 27);
  const expCheck = line2[27];

  const checksumValid =
    computeMrzCheckDigit(documentNumberRaw) === docCheckDigit &&
    computeMrzCheckDigit(dobRaw) === dobCheck &&
    computeMrzCheckDigit(expRaw) === expCheck;

  return {
    fullName: fullName || "UNKNOWN HOLDER",
    documentNumber: documentNumberRaw.replace(/</g, ""),
    nationality,
    dateOfBirth: formatMrzDate(dobRaw, false),
    expiryDate: formatMrzDate(expRaw, true),
    checksumValid,
  };
}

export function computeMrzCheckDigit(field: string): string {
  const weights = [7, 3, 1];
  let sum = 0;
  for (let i = 0; i < field.length; i++) {
    const ch = field[i];
    let val = 0;
    if (ch >= "0" && ch <= "9") val = ch.charCodeAt(0) - 48;
    else if (ch >= "A" && ch <= "Z") val = ch.charCodeAt(0) - 55;
    else if (ch === "<") val = 0;
    sum += val * weights[i % 3];
  }
  return String(sum % 10);
}

function formatMrzDate(yymmdd: string, isExpiry: boolean): string {
  if (!/^\d{6}$/.test(yymmdd)) return isExpiry ? "2030-01-01" : "1990-01-01";
  const yy = Number(yymmdd.slice(0, 2));
  const mm = yymmdd.slice(2, 4);
  const dd = yymmdd.slice(4, 6);
  const year = isExpiry ? 2000 + yy : yy > 30 ? 1900 + yy : 2000 + yy;
  return `${year}-${mm}-${dd}`;
}
