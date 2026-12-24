# Meta Business Integration — Testing Checklist

- [ ] Successful Meta OAuth authentication and popup callback
- [ ] Permission granted (`business_management`, `whatsapp_business_management`, `whatsapp_business_messaging`)
- [ ] Permission denied / OAuth cancelled handled gracefully with clear error banner
- [ ] Expired or revoked access token (Meta error code `190`) marks connection `EXPIRED` and logs `TOKEN_EXPIRED_OR_REVOKED`
- [ ] Zero business portfolios handled with clear empty state
- [ ] Multiple authorized business portfolios listed and selectable
- [ ] Business portfolio selection verifies ownership and triggers asset sync
- [ ] Business asset sync retrieves owned/client WABAs and phone numbers idempotently
- [ ] Meta API errors, rate limits (HTTP 429 / codes 4, 17, 32, 613), and network failures retried and sanitized
- [ ] Unauthorized CRM user (`SALES` role) blocked from `POST` admin actions (HTTP 403)
- [ ] Access tokens encrypted at rest (AES-256-GCM) and never returned in API responses
- [ ] Safe account disconnection preserves existing WhatsApp Cloud API `.env` credentials
- [ ] Existing WhatsApp messaging, webhooks, templates, and automation regression tests pass
- [ ] Responsive layout verified on desktop, tablet, and mobile viewports
