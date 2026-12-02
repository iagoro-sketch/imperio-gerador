export class KpiStore {
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  json(data, status = 200) {
    return new Response(JSON.stringify(data), {
      status,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store'
      }
    });
  }

  async fetch(request) {
    try {
      if (request.method === 'GET') {
        const records = (await this.state.storage.get('records')) || [];
        return this.json({ ok: true, records });
      }

      if (request.method === 'POST' || request.method === 'PUT') {
        const body = await request.json().catch(() => ({}));
        const changes = Array.isArray(body?.changes) ? body.changes : [];
        if (changes.length > 1000) return this.json({ ok: false, error: 'Muitos registros em uma única gravação.' }, 400);

        const current = (await this.state.storage.get('records')) || [];
        const byDate = new Map(current.filter(Boolean).map(r => [String(r.date || ''), r]));

        for (const raw of changes) {
          if (!raw || typeof raw !== 'object') continue;
          const date = String(raw.date || '');
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
          byDate.set(date, { ...raw, date, serverUpdatedAt: Date.now() });
        }

        const records = [...byDate.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)));
        await this.state.storage.put('records', records);
        return this.json({ ok: true, records });
      }

      return this.json({ ok: false, error: 'Método não permitido.' }, 405);
    } catch (e) {
      return this.json({ ok: false, error: String(e?.message || e) }, 500);
    }
  }
}


export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/kpi' || url.pathname === '/api/kpi/') {
      const id = env.KPI_STORE.idFromName('imperio-kpi-global');
      return env.KPI_STORE.get(id).fetch(request);
    }

    if (url.pathname === '/api/kpi/health') {
      return new Response(JSON.stringify({ ok: true, service: 'kpi-shared', version: '35.10.47' }), {
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
      });
    }

    if (url.pathname === '/pedido-minimo.js') {
      const upstream = await fetch('https://raw.githubusercontent.com/iagoro-sketch/imperio-gerador/main/pedido-minimo-v1.js');
      if (!upstream.ok) {
        return new Response('Módulo Pedido Mínimo indisponível.', {
          status: 502,
          headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }
        });
      }
      return new Response(upstream.body, {
        headers: {
          'content-type': 'application/javascript; charset=utf-8',
          'cache-control': 'no-store'
        }
      });
    }

    const asset = await env.ASSETS.fetch(request);
    if (url.pathname === '/' || url.pathname === '/index.html') {
      const headers = new Headers(asset.headers);
      headers.set('cache-control', 'no-store, no-cache, must-revalidate');
      headers.set('pragma', 'no-cache');
      headers.set('expires', '0');

      const shell = await asset.text();
      const bootstrap = '<script>(function(){var write=document.write.bind(document);document.write=function(markup){var html=String(markup);if(html.indexOf("/pedido-minimo.js")<0){var tag="<"+"script src=\\"/pedido-minimo.js?v=1\\">"+"<"+"/script>";html=html.replace(/<\\/body\\s*>/i,tag+"</body>");}return write(html);};})();</script>';
      const marker = '<script>\n(async()=>{';
      const html = shell.includes(marker)
        ? shell.replace(marker, bootstrap + marker)
        : shell.replace('</body>', bootstrap + '</body>');

      return new Response(html, {
        status: asset.status,
        statusText: asset.statusText,
        headers
      });
    }
    return asset;
  }
};
