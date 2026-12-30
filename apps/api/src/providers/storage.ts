import { DeleteObjectCommand, GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  EgressClient,
  EncodedFileType,
  FileOutput,
  Output,
  S3Upload,
  StartEgressRequest,
  StorageConfig,
  TemplateSource,
} from "livekit-server-sdk";
import { env, STORAGE } from "../env.ts";

const URL_LASTS_SECONDS = 60 * 60;

export const storageConfigured = STORAGE.every((key) => Boolean(env[key]));

/** The one value behind both egress and the disclosure. Never read `recordCalls`
 *  directly, or the two can disagree. */
export function recordingEnabled(business: { recordCalls: boolean }): boolean {
  return business.recordCalls && storageConfigured;
}

function storage() {
  if (!storageConfigured) {
    throw new Error("recording storage is not configured, set the S3_* variables");
  }
  return {
    endpoint: env.S3_ENDPOINT!,
    region: env.S3_REGION!,
    bucket: env.S3_BUCKET!,
    accessKeyId: env.S3_ACCESS_KEY_ID!,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY!,
  };
}

// Built on first use, so an install without storage can still import this module.
let client: S3Client | null = null;

function s3(): S3Client {
  const { endpoint, region, accessKeyId, secretAccessKey } = storage();
  client ??= new S3Client({
    endpoint,
    region,
    credentials: { accessKeyId, secretAccessKey },
    // Works everywhere, where a bucket of its own subdomain does not.
    forcePathStyle: true,
  });
  return client;
}

/** Answers with the key the audio is written to. LiveKit stops recording once everyone has left. */
export async function startCallRecording(
  roomName: string,
  callId: string,
): Promise<string> {
  const { bucket, endpoint, region, accessKeyId, secretAccessKey } = storage();
  const key = `recordings/${callId}.ogg`;
  const request = new StartEgressRequest({
    roomName,
    // One mixed audio file. A layout or an address of its own would start a browser to film the room.
    source: { case: "template", value: new TemplateSource({ audioOnly: true }) },
    outputs: [
      new Output({
        config: {
          case: "file",
          value: new FileOutput({
            fileType: EncodedFileType.OGG,
            filepath: key,
            // A second file about the call, which would outlive it in the storage.
            disableManifest: true,
          }),
        },
      }),
    ],
    storage: new StorageConfig({
      provider: {
        case: "s3",
        value: new S3Upload({
          accessKey: accessKeyId,
          secret: secretAccessKey,
          bucket,
          endpoint,
          forcePathStyle: true,
          region,
        }),
      },
    }),
  });

  const egress = new EgressClient(
    env.LIVEKIT_URL,
    env.LIVEKIT_API_KEY,
    env.LIVEKIT_API_SECRET,
  );
  await egress.startEgress(request);
  return key;
}

export async function getPresignedRecordingUrl(key: string): Promise<string> {
  return getSignedUrl(
    s3(),
    new GetObjectCommand({ Bucket: storage().bucket, Key: key }),
    { expiresIn: URL_LASTS_SECONDS },
  );
}

/** S3 answers the same for a file that is already gone. */
export async function deleteRecording(key: string): Promise<void> {
  await s3().send(new DeleteObjectCommand({ Bucket: storage().bucket, Key: key }));
}
