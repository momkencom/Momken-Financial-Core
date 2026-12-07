import { Controller, Get, Req, Res } from '@nestjs/common';

@Controller()
export class RootController {
  @Get()
  index(@Req() req: any, @Res() res: any) {
    const isHtml = req.headers.accept?.includes('text/html');
    if (isHtml) {
      res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Momken Financial Core API</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; background: #0f172a; color: #f8fafc; margin: 0; padding: 2rem; display: flex; justify-content: center; align-items: center; min-height: 100vh; box-sizing: border-box; }
    .card { background: #1e293b; border-radius: 12px; border: 1px solid #334155; padding: 2.5rem; max-width: 640px; width: 100%; box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.4); }
    .badge { display: inline-flex; align-items: center; gap: 0.5rem; background: #064e3b; color: #34d399; padding: 0.35rem 0.85rem; border-radius: 9999px; font-size: 0.875rem; font-weight: 600; margin-bottom: 1.25rem; }
    .badge-dot { width: 8px; height: 8px; background: #10b981; border-radius: 50%; box-shadow: 0 0 6px #10b981; }
    h1 { margin: 0 0 0.5rem; font-size: 1.6rem; color: #ffffff; font-weight: 700; }
    p { color: #94a3b8; font-size: 0.95rem; line-height: 1.6; margin: 0 0 1.75rem; }
    .section-title { font-size: 0.8rem; font-weight: 700; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 0.75rem; }
    .endpoints { display: flex; flex-direction: column; gap: 0.6rem; margin-bottom: 1.5rem; }
    .endpoint { display: flex; justify-content: space-between; align-items: center; background: #0f172a; padding: 0.75rem 1rem; border-radius: 8px; border: 1px solid #334155; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 0.85rem; text-decoration: none; color: #38bdf8; transition: border-color 0.2s, background-color 0.2s; }
    .endpoint:hover { border-color: #38bdf8; background: #132238; }
    .method { background: #0369a1; color: #e0f2fe; padding: 0.2rem 0.5rem; border-radius: 4px; font-size: 0.75rem; font-weight: 700; }
    .footer { font-size: 0.8rem; color: #64748b; border-top: 1px solid #334155; padding-top: 1rem; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge"><span class="badge-dot"></span> API Server Active</div>
    <h1>Momken Financial Core</h1>
    <p>On-premise-first financial platform backend supporting multi-company, organization, identity, and RBAC.</p>
    <div class="section-title">Verified Endpoints</div>
    <div class="endpoints">
      <a class="endpoint" href="/api/health/live" target="_blank"><span class="method">GET</span> /api/health/live</a>
      <a class="endpoint" href="/api/health/ready" target="_blank"><span class="method">GET</span> /api/health/ready</a>
      <a class="endpoint" href="/api/auth/csrf" target="_blank"><span class="method">GET</span> /api/auth/csrf</a>
    </div>
    <div class="footer">Status: Operational • Port: 3000 • Runtime: Node.js / NestJS</div>
  </div>
</body>
</html>`);
    } else {
      res.json({
        name: 'Momken Financial Core API',
        status: 'online',
        version: '0.1.0',
        endpoints: {
          live: '/api/health/live',
          ready: '/api/health/ready',
          csrf: '/api/auth/csrf',
          login: '/api/auth/login',
          me: '/api/auth/me',
          rbac: '/api/rbac',
          accounts: '/api/accounts'
        }
      });
    }
  }
}
