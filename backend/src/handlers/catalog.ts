import { GetObjectCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import { ApiEvent, ApiResponse, response } from '../http.js';

const client = new S3Client({});

function bucket(): string {
  const value = process.env.CATALOG_BUCKET;
  if (!value) throw new Error('CATALOG_BUCKET is not configured');
  return value;
}

export async function list(event: ApiEvent): Promise<ApiResponse> {
  try {
    const result = await client.send(new ListObjectsV2Command({ Bucket: bucket(), Prefix: 'catalog/' }));
    return response(200, { items: (result.Contents ?? []).filter((item) => item.Key?.endsWith('.json')).map((item) => ({ key: item.Key, updatedAt: item.LastModified?.toISOString() })) });
  } catch (error) {
    console.error(JSON.stringify({ requestId: event.requestContext.requestId, error }));
    return response(500, { code: 'CATALOG_UNAVAILABLE' });
  }
}

export async function item(event: ApiEvent & { readonly pathParameters?: { readonly key?: string } }): Promise<ApiResponse> {
  const key = event.pathParameters?.key;
  if (!key || !/^[a-z0-9/_-]+\.json$/i.test(key)) return response(400, { code: 'INVALID_CATALOG_KEY' });
  try {
    const object = await client.send(new GetObjectCommand({ Bucket: bucket(), Key: `catalog/${key}` }));
    return response(200, JSON.parse(await object.Body?.transformToString() ?? '{}') as unknown);
  } catch (error) {
    console.error(JSON.stringify({ requestId: event.requestContext.requestId, error }));
    return response(404, { code: 'CATALOG_ITEM_NOT_FOUND' });
  }
}
