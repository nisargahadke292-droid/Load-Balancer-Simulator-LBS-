
import { applicationGatewayApi } from '../../api/application-gateway-client/application-gateway-client.js';

export async function renderApplicationGateway(outlet) {
  outlet.innerHTML = `
    <section class="page-head">
      <div>
        <span class="eyebrow">Version 2 · Application gateway</span>
        <h1>Application Gateway</h1>
        <p>Monitor independent application workers, request distribution and backend health.</p>
      </div>
      <div class="connection-state" id="v2-connection">
        <span></span> Connecting...
      </div>
    </section>

    <section class="v2-dashboard">
      <div class="metric-strip">
        <div class="metric-tile">
          <span>Total servers</span>
          <strong id="v2-total">0</strong>
          <small>Application workers</small>
        </div>
        <div class="metric-tile">
          <span>Healthy servers</span>
          <strong id="v2-healthy">0</strong>
          <small>Available workers</small>
        </div>
        <div class="metric-tile">
          <span>Completed requests</span>
          <strong id="v2-completed">0</strong>
          <small>Application requests</small>
        </div>
        <div class="metric-tile">
          <span>Failed attempts</span>
          <strong id="v2-failed">0</strong>
          <small>Recorded failures</small>
        </div>
      </div>

      <section class="server-section">
        <div class="section-bar">
          <div>
            <span class="section-label">01 · Worker monitoring</span>
            <h2>Application servers</h2>
          </div>
          <span class="source-label">Auto-refresh every 3 seconds</span>
        </div>
        <div id="v2-server-list" class="v2-server-grid">
          Loading servers...
        </div>
      </section>

      <section class="server-section">
        <div class="section-bar">
          <div>
            <span class="section-label">02 · Request testing</span>
            <h2>Application request</h2>
          </div>
        </div>
        <button class="button-primary" id="v2-send-request">
          Send test request
        </button>
        <p id="v2-request-result" class="v2-result">
          Send a request to test the application gateway.
        </p>
      </section>
    </section>
  `;

  let refreshing = false;
  let active = true;

  const connection = outlet.querySelector('#v2-connection');
  const serverList = outlet.querySelector('#v2-server-list');
  const requestResult = outlet.querySelector('#v2-request-result');
  const sendButton = outlet.querySelector('#v2-send-request');

  function renderServers(servers) {
    const healthy = servers.filter(
      (server) => server.health === 'healthy',
    ).length;

    const completed = servers.reduce(
      (sum, server) => sum + Number(server.completedCount ?? 0),
      0,
    );

    const failed = servers.reduce(
      (sum, server) => sum + Number(server.failedAttempts ?? 0),
      0,
    );

    outlet.querySelector('#v2-total').textContent = servers.length;
    outlet.querySelector('#v2-healthy').textContent = healthy;
    outlet.querySelector('#v2-completed').textContent = completed;
    outlet.querySelector('#v2-failed').textContent = failed;

    serverList.innerHTML = servers.map((server) => `
      <article class="v2-server-card">
        <div class="v2-server-heading">
          <strong>${server.name}</strong>
          <span class="v2-health ${server.health === 'healthy' ? 'is-healthy' : 'is-unhealthy'}">
            ${server.health}
          </span>
        </div>
        <p>127.0.0.1:${server.port}</p>
        <dl>
          <div><dt>Weight</dt><dd>${server.weight}</dd></div>
          <div><dt>Completed</dt><dd>${server.completedCount ?? 0}</dd></div>
          <div><dt>Active</dt><dd>${server.activeConnections ?? 0}</dd></div>
          <div><dt>Avg response</dt><dd>${server.averageResponseMs ?? 0} ms</dd></div>
        </dl>
      </article>
    `).join('');
  }

  async function refresh() {
    if (refreshing || !active) return;

    refreshing = true;

    try {
      const response = await applicationGatewayApi.servers();

      if (!active) return;

      renderServers(response.servers ?? []);
      connection.classList.remove('disconnected');
      connection.innerHTML = '<span></span> Gateway connected';
    } catch (error) {
      if (!active) return;

      connection.classList.add('disconnected');
      connection.innerHTML = '<span></span> Gateway unavailable';
      serverList.textContent = error.message;
    } finally {
      refreshing = false;
    }
  }

  async function sendRequest() {
    sendButton.disabled = true;
    requestResult.textContent = 'Sending request...';

    try {
      const response = await applicationGatewayApi.demo();

      if (!active) return;

      requestResult.textContent =
        `${response.message} · Handled by ${response.workerId}`;

      await refresh();
    } catch (error) {
      if (active) {
        requestResult.textContent = error.message;
      }
    } finally {
      if (active) sendButton.disabled = false;
    }
  }

  sendButton.addEventListener('click', sendRequest);

  await refresh();

  const refreshInterval = window.setInterval(refresh, 3000);

  return () => {
    active = false;
    window.clearInterval(refreshInterval);
    sendButton.removeEventListener('click', sendRequest);
  };
}
