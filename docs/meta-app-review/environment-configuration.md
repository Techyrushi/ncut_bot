# Environment & Meta Developer Dashboard Configuration

## Backend Environment Variables (`.env`)

```env
META_APP_ID=<your-meta-app-id>
META_APP_SECRET=<your-meta-app-secret>
META_CONFIG_ID=<optional-facebook-login-for-business-config-id>
META_REDIRECT_URI=https://your-api-domain.com/api/v1/meta/auth/callback
META_TOKEN_ENCRYPTION_KEY=<optional-32+-char-random-secret>
META_GRAPH_API_VERSION=v27.0
```

> **Note:** Existing WhatsApp Cloud API variables (`WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`) remain unchanged and are preserved.

## Meta Developer Dashboard Setup

1. Open your app in **Meta for Developers**.
2. Under **Facebook Login for Business → Settings**, add your exact `META_REDIRECT_URI` to **Valid OAuth Redirect URIs** (e.g., `https://your-api-domain.com/api/v1/meta/auth/callback`).
3. Ensure **App Domains** includes your backend and frontend domains.
4. Under **App Review → Permissions and Features**, request `business_management`, `whatsapp_business_management`, and `whatsapp_business_messaging` (do not request `leads_retrieval`).
