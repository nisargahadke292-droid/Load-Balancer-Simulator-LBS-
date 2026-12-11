
async function request(path, options = {}) {
  const response = await fetch(`/v2${path}`, {
    ...options,
    headers: {
      'content-type': 'application/json',
      ...(options.headers ?? {}),
    },
  });

  const contentType = response.headers.get('content-type') ?? '';
  const body = contentType.includes('json')
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    throw new Error(
      body?.error?.message ?? `Version 2 request failed: ${response.status}`,
    );
  }

  return body;
}

export const applicationGatewayApi = Object.freeze({
  health: () => request('/health'),
  servers: () => request('/servers'),
  demo: () => request('/app/api/demo'),
  sendDemo: (data) =>
    request('/app/api/demo', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
});
