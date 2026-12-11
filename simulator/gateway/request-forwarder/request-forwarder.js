export async function forwardRequest(server, work, { timeoutMs = 12_000 } = {}) {
  if (server.host !== '127.0.0.1') {
    const error = new Error(`Refusing non-local worker target ${server.host}`);
    error.code = 'NON_LOCAL_WORKER';
    throw error;
  }
  const startedAt = Date.now();
  const response = await fetch(`http://${server.host}:${server.port}/work`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(work),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error?.code ?? `Worker ${server.id} returned ${response.status}`);
    error.code = body.error?.code ?? 'WORKER_REQUEST_FAILED';
    error.status = response.status;
    throw error;
  }
  return { ...body, gatewayElapsedMs: Date.now() - startedAt };
}

export async function forwardHttpRequest(server, request, { timeoutMs = 12_000 } = {}) {
  if (server.host !== '127.0.0.1') {
    const error = new Error(`Refusing non-local worker target ${server.host}`);
    error.code = 'NON_LOCAL_WORKER';
    throw error;
  }

  const headers = { ...request.headers };

  // Remove headers managed by the HTTP client or connection.
  for (const name of [
    'host',
    'connection',
    'content-length',
    'transfer-encoding',
    'keep-alive',
    'upgrade',
    'proxy-authorization',
    'proxy-authenticate',
    'accept-encoding',
  ]) {
    delete headers[name];
  }

  const method = request.method.toUpperCase();
  const hasBody = !['GET', 'HEAD'].includes(method);

  const body = hasBody && request.body !== undefined
    ? JSON.stringify(request.body)
    : undefined;

  const startedAt = Date.now();

  const upstream = await fetch(
    `http://${server.host}:${server.port}${request.path}`,
    {
      method,
      headers,
      body,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    },
  );

  const responseBody = Buffer.from(await upstream.arrayBuffer());

  return {
    status: upstream.status,
    headers: Object.fromEntries(
      [...upstream.headers].filter(([name]) =>
        ![
          'connection',
          'keep-alive',
          'transfer-encoding',
          'content-encoding',
          'content-length',
        ].includes(name.toLowerCase())
      )
    ),
    body: responseBody,
    elapsedMs: Date.now() - startedAt,
  };
}