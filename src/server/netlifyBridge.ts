import type { Context } from '@netlify/functions';
import { handleApiRequest, HttpRequestContext } from './handlers';

export function makeNetlifyHandler(endpointName: string) {
  return async (req: Request, context: Context): Promise<Response> => {
    const headers: Record<string, string | undefined> = {};
    req.headers.forEach((value, key) => {
      headers[key] = value;
    });

    let body: unknown = undefined;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      try {
        const text = await req.text();
        if (text) {
          body = JSON.parse(text);
        }
      } catch {
        body = undefined;
      }
    }

    const urlObj = new URL(req.url);
    const isSecure = urlObj.protocol === 'https:' || headers['x-forwarded-proto'] === 'https';
    const ctx: HttpRequestContext = {
      method: req.method,
      url: req.url,
      headers,
      body,
      ip: context.ip || headers['x-nf-client-connection-ip'] || '127.0.0.1',
      isSecure,
    };

    const result = await handleApiRequest(endpointName, ctx);
    const resHeaders = new Headers(result.headers);
    if (result.setCookie) {
      resHeaders.append('Set-Cookie', result.setCookie);
    }

    return new Response(JSON.stringify(result.body), {
      status: result.status,
      headers: resHeaders,
    });
  };
}
