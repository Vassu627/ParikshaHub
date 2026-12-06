import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { PutObjectCommand, type S3Client } from "@aws-sdk/client-s3";
import { ensureBucket } from "./s3.js";

export async function prepareObjectStore(s3: S3Client): Promise<void> {
  const root = process.env.STORAGE_DIR;
  if (root) {
    await mkdir(join(root, "answer-sheets"), { recursive: true });
    await mkdir(join(root, "admit-cards"), { recursive: true });
    return;
  }
  await ensureBucket(s3, process.env.S3_BUCKET ?? "answer-sheets");
  await ensureBucket(s3, "admit-cards");
}

export async function putObject(
  s3: S3Client,
  opts: { bucket: string; key: string; body: Buffer; contentType?: string }
): Promise<void> {
  const root = process.env.STORAGE_DIR;
  if (root) {
    const path = join(root, opts.bucket, opts.key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, opts.body);
    return;
  }
  await s3.send(
    new PutObjectCommand({
      Bucket: opts.bucket,
      Key: opts.key,
      Body: opts.body,
      ContentType: opts.contentType,
    })
  );
}