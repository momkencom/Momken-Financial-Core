import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HOP_BY_HOP_REQUEST_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'content-length',
  'accept-encoding',
]);

const HOP_BY_HOP_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'content-length',
  'content-encoding',
  'set-cookie',
]);

const BODY_LESS_STATUSES = new Set([101, 204, 205, 304]);

function resolveApiBaseUrl(): URL {
  const rawPort = process.env.API_PORT?.trim() || '3001';
  if (!/^\d{1,5}$/.test(rawPort)) {
    throw new Error('Invalid API_PORT configuration.');
  }
  const port = Number(rawPort);
  if (port < 1 || port > 65535) {
    throw new Error('API_PORT out of valid TCP port range.');
  }
  return new URL(`http://127.0.0.1:${port}`);
}

function parseForwardedHostHeader(forwarded: string | null): string | null {
  if (!forwarded) return null;
  const firstHop = forwarded.split(',')[0];
  if (!firstHop) return null;
  for (const part of firstHop.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex).trim().toLowerCase();
    if (key !== 'host') continue;
    const rawValue = part.slice(eqIndex + 1).trim();
    const unquoted = rawValue.startsWith('"') && rawValue.endsWith('"')
      ? rawValue.slice(1, -1).trim()
      : rawValue;
    return unquoted || null;
  }
  return null;
}

function resolvePublicHost(request: NextRequest): string | null {
  const rfcForwardedHost = parseForwardedHostHeader(request.headers.get('forwarded'));
  if (rfcForwardedHost) return rfcForwardedHost;
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  if (forwardedHost) return forwardedHost;
  const host = request.headers.get('host')?.trim();
  return host || null;
}

async function proxyToApi(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
): Promise<NextResponse> {
  const { path } = await context.params;
  const baseUrl = resolveApiBaseUrl();
  const encodedPath = path.map((segment) => encodeURIComponent(segment)).join('/');
  const targetUrl = new URL(`/api/${encodedPath}${request.nextUrl.search}`, baseUrl);
  if (targetUrl.origin !== baseUrl.origin || !targetUrl.pathname.startsWith('/api/')) {
    return NextResponse.json({ message: 'Invalid API proxy path.' }, { status: 400 });
  }

  const upstreamHeaders = new Headers();
  request.headers.forEach((value, key) => {
    if (!HOP_BY_HOP_REQUEST_HEADERS.has(key.toLowerCase())) {
      upstreamHeaders.set(key, value);
    }
  });

  // Preserve the browser-facing host and protocol instead of letting Next.js rewrites
  // overwrite x-forwarded-host with the internal upstream Host header.
  const publicHost = resolvePublicHost(request);
  if (publicHost) {
    upstreamHeaders.set('x-forwarded-host', publicHost);
  }
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  upstreamHeaders.set(
    'x-forwarded-proto',
    forwardedProto || request.nextUrl.protocol.replace(/:$/, '') || 'http',
  );

  const method = request.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const body = hasBody ? await request.arrayBuffer() : undefined;

  let upstreamResponse: Response;
  try {
    upstreamResponse = await fetch(targetUrl, {
      method,
      headers: upstreamHeaders,
      body: hasBody && body && body.byteLength > 0 ? body : undefined,
      redirect: 'manual',
      cache: 'no-store',
    });
  } catch {
    return NextResponse.json(
      { message: 'Financial Core API is temporarily unavailable.' },
      { status: 502 },
    );
  }

  const responseHeaders = new Headers();
  upstreamResponse.headers.forEach((value, key) => {
    if (!HOP_BY_HOP_RESPONSE_HEADERS.has(key.toLowerCase())) {
      responseHeaders.set(key, value);
    }
  });

  const setCookies = typeof upstreamResponse.headers.getSetCookie === 'function'
    ? upstreamResponse.headers.getSetCookie()
    : [];
  for (const cookie of setCookies) {
    responseHeaders.append('set-cookie', cookie);
  }

  const status = upstreamResponse.status;
  const responseBody = BODY_LESS_STATUSES.has(status) || method === 'HEAD'
    ? null
    : upstreamResponse.body;

  return new NextResponse(responseBody, {
    status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders,
  });
}

export const GET = proxyToApi;
export const POST = proxyToApi;
export const PUT = proxyToApi;
export const PATCH = proxyToApi;
export const DELETE = proxyToApi;
export const OPTIONS = proxyToApi;
export const HEAD = proxyToApi;
