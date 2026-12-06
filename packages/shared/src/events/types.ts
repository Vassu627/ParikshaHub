export const EVENT_VERSION = 1 as const;

export type Envelope<T extends string, P> = {
  eventId: string;
  type: T;
  version: typeof EVENT_VERSION;
  occurredAt: string;
  correlationId: string;
  payload: P;
};

export type PaymentSucceededPayload = {
  applicantId: string;
  gatewayPaymentId: string;
  amountPaise: number;
  idempotencyKey: string;
};

export type PaymentSucceeded = Envelope<"payment.succeeded", PaymentSucceededPayload>;

export type AllocationRequestedPayload = {
  runId: string;
  examId: string;
};

export type AllocationCompletedPayload = {
  runId: string;
  examId: string;
  allocatedCount: number;
  checksum: string;
};

export type SheetUploadedPayload = {
  uploadId: string;
  batchId: string;
  sheetId: string;
  objectKey: string;
  contentHash: string;
  districtHub: string;
};

export type AnswerKeyRevisedPayload = {
  examId: string;
  keyVersion: number;
  shiftId: string;
  reason: string;
};

export type RescoreRequestedPayload = {
  examId: string;
  keyVersion: number;
  revisionId: string;
};

export type AdmitCardJobPayload = {
  jobId: string;
  candidateId: string;
  priority: "bulk" | "urgent";
};