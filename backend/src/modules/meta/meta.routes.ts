import { Router } from 'express';
import { env } from '../../config/env';
import { authenticate, requireRoles, type AuthenticatedRequest } from '../../middleware/auth';
import { asyncHandler } from '../../utils/async-handler';
import { metaBusinessService } from './meta-business.service';

export const metaRouter = Router();

metaRouter.get(
  '/overview',
  authenticate,
  requireRoles('ADMIN', 'SALES'),
  asyncHandler(async (_req, res) => {
    const data = await metaBusinessService.getOverview();
    res.json({ success: true, data });
  }),
);

metaRouter.get(
  '/auth/url',
  authenticate,
  requireRoles('ADMIN'),
  asyncHandler(async (req, res) => {
    const user = (req as AuthenticatedRequest).user!;
    const data = metaBusinessService.getAuthUrl(user.id);
    res.json({ success: true, data });
  }),
);

metaRouter.get(
  '/auth/callback',
  asyncHandler(async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const errorReason = typeof req.query.error_description === 'string'
      ? req.query.error_description
      : typeof req.query.error === 'string'
        ? req.query.error
        : '';

    const frontendOrigin = new URL(env.FRONTEND_URL).origin;
    const targetUrl = new URL('/settings/integrations/meta-business', env.FRONTEND_URL);

    if (errorReason || !code || !state) {
      const msg = errorReason || 'Authorization was cancelled or missing required parameters.';
      targetUrl.searchParams.set('meta_status', 'error');
      targetUrl.searchParams.set('meta_message', msg.slice(0, 200));
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(renderOAuthPopupHtml(frontendOrigin, { status: 'error', message: msg }, targetUrl.toString()));
      return;
    }

    try {
      const result = await metaBusinessService.handleOAuthCallback(code, state);
      targetUrl.searchParams.set('meta_status', 'connected');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(
        renderOAuthPopupHtml(
          frontendOrigin,
          { status: 'connected', metaUserName: result.metaUserName, portfolioCount: result.portfolioCount },
          targetUrl.toString(),
        ),
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Meta authentication failed.';
      targetUrl.searchParams.set('meta_status', 'error');
      targetUrl.searchParams.set('meta_message', msg.slice(0, 200));
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(renderOAuthPopupHtml(frontendOrigin, { status: 'error', message: msg }, targetUrl.toString()));
    }
  }),
);

metaRouter.post(
  '/auth/connect-system-token',
  authenticate,
  requireRoles('ADMIN'),
  asyncHandler(async (req, res) => {
    const user = (req as AuthenticatedRequest).user!;
    const data = await metaBusinessService.connectSystemUserToken(user.id);
    res.json({ success: true, data });
  }),
);

metaRouter.get(
  '/portfolios',
  authenticate,
  requireRoles('ADMIN', 'SALES'),
  asyncHandler(async (_req, res) => {
    const items = await metaBusinessService.getPortfolios();
    res.json({ success: true, data: { items } });
  }),
);

metaRouter.post(
  '/portfolios/sync',
  authenticate,
  requireRoles('ADMIN'),
  asyncHandler(async (req, res) => {
    const user = (req as AuthenticatedRequest).user!;
    const items = await metaBusinessService.syncBusinessPortfolios(user.id);
    res.json({ success: true, data: { items } });
  }),
);

metaRouter.post(
  '/portfolios/:businessId/select',
  authenticate,
  requireRoles('ADMIN'),
  asyncHandler(async (req, res) => {
    const user = (req as AuthenticatedRequest).user!;
    const data = await metaBusinessService.selectBusinessPortfolio(String(req.params.businessId), user.id);
    res.json({ success: true, data });
  }),
);

metaRouter.get(
  '/assets',
  authenticate,
  requireRoles('ADMIN', 'SALES'),
  asyncHandler(async (req, res) => {
    const businessId = typeof req.query.businessId === 'string' ? req.query.businessId : undefined;
    const items = await metaBusinessService.getAssets(businessId);
    res.json({ success: true, data: { items } });
  }),
);

metaRouter.post(
  '/assets/sync',
  authenticate,
  requireRoles('ADMIN'),
  asyncHandler(async (req, res) => {
    const user = (req as AuthenticatedRequest).user!;
    const businessId = typeof req.body?.businessId === 'string' ? req.body.businessId : undefined;
    const items = await metaBusinessService.syncBusinessAssets(user.id, businessId);
    res.json({ success: true, data: { items } });
  }),
);

metaRouter.get(
  '/whatsapp-accounts',
  authenticate,
  requireRoles('ADMIN', 'SALES'),
  asyncHandler(async (_req, res) => {
    const data = await metaBusinessService.getWhatsAppAccounts();
    res.json({ success: true, data });
  }),
);

metaRouter.get(
  '/permissions',
  authenticate,
  requireRoles('ADMIN', 'SALES'),
  asyncHandler(async (_req, res) => {
    const data = await metaBusinessService.getPermissionsMatrix();
    res.json({ success: true, data });
  }),
);

metaRouter.post(
  '/permissions/validate',
  authenticate,
  requireRoles('ADMIN'),
  asyncHandler(async (req, res) => {
    const user = (req as AuthenticatedRequest).user!;
    const data = await metaBusinessService.validatePermissions(user.id);
    res.json({ success: true, data });
  }),
);

metaRouter.get(
  '/logs',
  authenticate,
  requireRoles('ADMIN', 'SALES'),
  asyncHandler(async (req, res) => {
    const items = await metaBusinessService.getLogs({
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      eventType: typeof req.query.eventType === 'string' ? req.query.eventType : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      limit: typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined,
    });
    res.json({ success: true, data: { items } });
  }),
);

metaRouter.post(
  '/disconnect',
  authenticate,
  requireRoles('ADMIN'),
  asyncHandler(async (req, res) => {
    const user = (req as AuthenticatedRequest).user!;
    const data = await metaBusinessService.disconnect(user.id);
    res.json({ success: true, data });
  }),
);

function renderOAuthPopupHtml(origin: string, payload: Record<string, unknown>, fallbackUrl: string): string {
  const safePayload = JSON.stringify({ type: 'META_OAUTH_RESULT', ...payload }).replace(/</g, '\\u003c');
  const safeOrigin = JSON.stringify(origin);
  const safeFallback = JSON.stringify(fallbackUrl);
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Meta Business Connection</title></head>
<body style="font-family:system-ui,sans-serif;padding:24px;color:#18233b;">
  <p>Completing Meta Business connection...</p>
  <script>
    (function () {
      var payload = ${safePayload};
      var origin = ${safeOrigin};
      if (window.opener && !window.opener.closed) {
        window.opener.postMessage(payload, origin);
        window.close();
      } else {
        window.location.replace(${safeFallback});
      }
    })();
  </script>
</body>
</html>`;
}
