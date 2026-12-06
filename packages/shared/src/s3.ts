import { CreateBucketCommand, HeadBucketCommand, type S3Client } from "@aws-sdk/client-s3";

/** Idempotent — safe when several services start together. */
export async function ensureBucket(s3: S3Client, bucket: string): Promise<void> {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucket }));
    return;
  } catch {
    // create below
  }
  try {
    await s3.send(new CreateBucketCommand({ Bucket: bucket }));
  } catch {
    // Another service may have created it first.
  }
}