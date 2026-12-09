export type FlowBlockType =
  | "welcome"
  | "id_document"
  | "selfie_liveness"
  | "company_lookup"
  | "payment"
  | "review_submit";

export interface FlowBlock {
  id: string;
  type: FlowBlockType;
  title: string;
  subtitle: string;
  enabled: boolean;
  required: boolean;
  config: Record<string, unknown>;
}

export interface FlowTheme {
  brandName: string;
  primaryColor: string;
  backgroundColor: string;
  borderRadius: "sharp" | "rounded" | "pill";
  logoText: string;
}

export interface FlowPricing {
  currency: "USD" | "EUR" | "GBP";
  chargeEndUser: boolean;
  userFeeCents: number;
  baseKycCostCents: number;
  baseLivenessCostCents: number;
  baseKybCostCents: number;
  baseKybCacheHitCostCents: number;
  storageCostPerMbHourCents: number;
}

export interface VerificationFlow {
  id: string;
  name: string;
  slug: string;
  description: string;
  theme: FlowTheme;
  blocks: FlowBlock[];
  pricing: FlowPricing;
  retentionMinutes: number;
  kybCacheTtlHours: number;
  strictLivenessThreshold: number;
  createdAt: string;
  updatedAt: string;
}

export type VerificationStatus =
  | "created"
  | "in_progress"
  | "needs_review"
  | "approved"
  | "rejected";

export interface IdExtractionResult {
  documentType: "passport" | "drivers_license" | "national_id";
  fullName: string;
  documentNumber: string;
  nationality: string;
  dateOfBirth: string;
  expiryDate: string;
  mrzValid: boolean;
  confidence: number;
  checks: {
    tampered: boolean;
    expired: boolean;
    readable: boolean;
  };
  vaultItemId?: string;
}

export interface LivenessResult {
  passed: boolean;
  livenessScore: number;
  faceMatchScore: number;
  spoofSignals: string[];
  challengePrompt: string;
  mode: "webcam" | "upload" | "simulation";
  vaultItemId?: string;
}

export interface CompanyLookupResult {
  query: string;
  registrationNumber: string;
  jurisdiction: string;
  legalName: string;
  status: "active" | "inactive" | "dissolved" | "pending";
  entityType: string;
  incorporatedAt: string;
  registeredAddress: string;
  officers: string[];
  source: string;
  cacheHit: boolean;
  cachedAt: string;
  expiresAt: string;
  costCents: number;
  savedCents: number;
}

export interface VerificationSession {
  id: string;
  flowId: string;
  externalUserId: string;
  status: VerificationStatus;
  riskScore: number;
  amountChargedCents: number;
  wholesaleCostCents: number;
  builderMarginCents: number;
  idResult?: IdExtractionResult;
  livenessResult?: LivenessResult;
  companyResult?: CompanyLookupResult;
  paymentPaid: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface VaultItemMetadata {
  id: string;
  sessionId: string;
  kind: "id_front" | "id_back" | "selfie";
  mimeType: string;
  byteSize: number;
  sha256: string;
  algorithm: "aes-256-gcm";
  createdAt: string;
  expiresAt: string;
  purgedAt: string | null;
  estimatedStorageCostCents: number;
}

export interface WebhookEndpoint {
  id: string;
  url: string;
  /** Returned only at endpoint creation; list responses intentionally omit it. */
  secret?: string;
  events: string[];
  enabled: boolean;
  createdAt: string;
}

export interface WebhookDelivery {
  id: string;
  endpointId: string;
  sessionId: string;
  event: string;
  payload: string;
  signature: string;
  statusCode: number | null;
  responseBody: string | null;
  delivered: boolean;
  attempts: number;
  createdAt: string;
}

export interface KybCacheRecord {
  cacheKey: string;
  query: string;
  jurisdiction: string;
  registrationNumber: string;
  legalName: string;
  status: "active" | "inactive" | "dissolved" | "pending";
  entityType: string;
  incorporatedAt: string;
  registeredAddress: string;
  officers: string[];
  source: string;
  hitCount: number;
  totalSavedCents: number;
  cachedAt: string;
  expiresAt: string;
}

export interface AnalyticsSummary {
  totalSessions: number;
  approvedSessions: number;
  rejectedSessions: number;
  needsReviewSessions: number;
  totalRevenueCents: number;
  totalWholesaleCostCents: number;
  totalBuilderMarginCents: number;
  kybCacheHits: number;
  kybTotalSavedCents: number;
  activeVaultItems: number;
  purgedVaultItems: number;
  webhooksDelivered: number;
}
