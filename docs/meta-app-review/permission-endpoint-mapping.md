# Permission-to-Endpoint Mapping

All calls use the centralized `MetaGraphClient` (`backend/src/modules/meta/meta-graph.client.ts`) against `https://graph.facebook.com/{META_GRAPH_API_VERSION}`.

| Permission | Graph API Endpoint | Purpose in CRM |
|---|---|---|
| `business_management` | `GET /me/businesses?fields=id,name,verification_status,vertical` | List authorized Meta Business Portfolios in the **Business Portfolios** tab. |
| `business_management` | `GET /{business-id}?fields=id,name` | Verify and bind the selected Business Portfolio to the CRM workspace. |
| `business_management` | `GET /{business-id}/owned_whatsapp_business_accounts` | Discover owned WABAs under the selected portfolio. |
| `business_management` | `GET /{business-id}/client_whatsapp_business_accounts` | Discover client WABAs shared with the selected portfolio. |
| `whatsapp_business_management` | `GET /{waba-id}/phone_numbers` | Retrieve registered phone numbers, display names, quality ratings, and status for the **WhatsApp Accounts** tab. |
| `whatsapp_business_messaging` | `POST /{phone-number-id}/messages` | Send WhatsApp Cloud API messages, interactive lists, and approved templates. |
| *(Token inspection)* | `GET /me?fields=id,name` & `GET /me/permissions` | Display connected Meta user identity and live granted/declined token scopes. |
