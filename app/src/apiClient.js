export function getApiBaseUrl(env = process.env) {
  return env.API_BASE_URL || 'http://django-api:8000';
}

/**
 * Server-side call from the Node Pod to the Django Service (pod-to-pod DNS).
 * @param {string} baseUrl
 * @returns {Promise<{ data?: Record<string, unknown>, error?: string }>}
 */
export async function fetchBackendInfo(baseUrl) {
  const normalized = baseUrl.replace(/\/$/, '');
  const url = `${normalized}/api/info`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) {
      const body = await res.text();
      return { error: `Django API returned ${res.status}: ${body.trim() || res.statusText}` };
    }
    const data = await res.json();
    return { data };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

export function formatBackendForHtml(result, apiBaseUrl) {
  if (result.error) {
    return {
      summary: 'Backend unreachable',
      detail: result.error,
      podName: '—',
      requestCount: '—',
      message: '—',
      apiBaseUrl,
    };
  }
  const d = result.data;
  return {
    summary: 'OK — answered by Django Pod',
    detail: '',
    podName: String(d.pod_name ?? '—'),
    requestCount: String(d.request_count ?? '—'),
    message: String(d.message ?? '—'),
    apiBaseUrl,
  };
}