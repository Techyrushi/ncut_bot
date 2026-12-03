import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { env } from '../../config/env';

const MAX_MEDIA_BYTES: Record<IncomingMediaType, number> = {
  image: 5 * 1024 * 1024,
  video: 16 * 1024 * 1024,
  document: 100 * 1024 * 1024,
};

const extensionByMimeType: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/3gpp': '3gp',
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'text/plain': 'txt',
  'application/octet-stream': 'bin',
};

type IncomingMediaType = 'image' | 'video' | 'document';

type MetaMediaMetadata = {
  url?: unknown;
  mime_type?: unknown;
  file_size?: unknown;
};

function isAllowedMediaUrl(value: string): URL | undefined {
  try {
    const url = new URL(value);
    const allowedHost =
      url.hostname === 'lookaside.fbsbx.com' ||
      url.hostname === 'graph.facebook.com' ||
      url.hostname.endsWith('.fbcdn.net');
    return url.protocol === 'https:' && allowedHost ? url : undefined;
  } catch {
    return undefined;
  }
}

function isExpectedMimeType(type: IncomingMediaType, mimeType: string): boolean {
  if (!extensionByMimeType[mimeType]) return false;
  if (type === 'image') return mimeType.startsWith('image/');
  if (type === 'video') return mimeType.startsWith('video/');
  return true;
}

async function* readChunks(body: ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array> {
  const reader = body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return;
      yield value;
    }
  } finally {
    reader.releaseLock();
  }
}

export async function downloadWhatsAppMedia(
  mediaId: string,
  type: IncomingMediaType,
): Promise<{ url: string; mime_type: string }> {
  if (!/^\d+$/.test(mediaId)) throw new Error('WhatsApp media has an invalid ID');
  if (!env.WHATSAPP_ACCESS_TOKEN) throw new Error('WhatsApp media download requires an access token');

  const metadataUrl = new URL(
    `https://graph.facebook.com/${env.META_GRAPH_API_VERSION}/${encodeURIComponent(mediaId)}`,
  );
  metadataUrl.searchParams.set('fields', 'url,mime_type,file_size');
  const authorization = { authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}` };
  const metadataResponse = await fetch(metadataUrl, { headers: authorization });
  if (!metadataResponse.ok) throw new Error(`WhatsApp media metadata request failed (${metadataResponse.status})`);
  const metadata = (await metadataResponse.json()) as MetaMediaMetadata;
  if (
    typeof metadata.url !== 'string' ||
    typeof metadata.mime_type !== 'string' ||
    !isExpectedMimeType(type, metadata.mime_type)
  ) {
    throw new Error('WhatsApp returned invalid media metadata');
  }
  const downloadUrl = isAllowedMediaUrl(metadata.url);
  if (!downloadUrl) throw new Error('WhatsApp returned an untrusted media URL');
  if (
    typeof metadata.file_size === 'number' &&
    metadata.file_size > MAX_MEDIA_BYTES[type]
  ) {
    throw new Error(`WhatsApp ${type} exceeds the supported download size`);
  }

  const mediaResponse = await fetch(downloadUrl, { headers: authorization, redirect: 'manual' });
  if (!mediaResponse.ok) throw new Error(`WhatsApp media download failed (${mediaResponse.status})`);
  if (!mediaResponse.body) throw new Error('WhatsApp returned an empty media download');
  const contentLength = Number(mediaResponse.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_MEDIA_BYTES[type]) {
    throw new Error(`WhatsApp ${type} exceeds the supported download size`);
  }

  const filename = `${randomUUID()}.${extensionByMimeType[metadata.mime_type]}`;
  const directory = resolve(process.cwd(), 'uploads', 'whatsapp');
  const filepath = resolve(directory, filename);
  await mkdir(directory, { recursive: true });

  let downloadedBytes = 0;
  const sizeLimit = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      downloadedBytes += chunk.length;
      if (downloadedBytes > MAX_MEDIA_BYTES[type]) {
        callback(new Error(`WhatsApp ${type} exceeds the supported download size`));
      } else {
        callback(null, chunk);
      }
    },
  });
  try {
    await pipeline(Readable.from(readChunks(mediaResponse.body)), sizeLimit, createWriteStream(filepath, { flags: 'wx' }));
    if (downloadedBytes === 0) throw new Error('WhatsApp returned an empty media download');
  } catch (error) {
    await rm(filepath, { force: true });
    throw error;
  }

  return {
    url: new URL(`/uploads/whatsapp/${filename}`, env.APP_URL).toString(),
    mime_type: metadata.mime_type,
  };
}
