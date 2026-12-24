# Meta App Review Screencast Recording Script

Record a continuous, unedited screen capture showing live browser interactions (no static screenshots, no hardcoded data, and no visible secrets).

1. **Login:** Open the CRM login page and sign in with the reviewer administrator test account.
2. **Navigate:** Click **Meta Business** in the left sidebar (`/settings/integrations/meta-business`).
3. **Connect:** Click **Connect Meta Business** to open the official Meta OAuth consent popup.
4. **Authenticate & Grant:** Sign in with the Meta test account, review the requested permissions (`business_management`, `whatsapp_business_management`, `whatsapp_business_messaging`), and approve access.
5. **Connected Overview:** Return to the CRM Overview tab showing the live connected status, Meta user name, and token validity.
6. **Business Portfolios:** Open the **Business Portfolios** tab, click **Sync Business Portfolios**, and show the real business portfolios returned from `GET /me/businesses`.
7. **Select Portfolio:** Click **Select Portfolio** on an authorized business portfolio to associate it with the CRM workspace.
8. **Business Assets:** Open the **Business Assets** tab and click **Sync Business Assets** to retrieve live WABAs and phone numbers from Meta Graph API.
9. **WhatsApp Accounts:** Open the **WhatsApp Accounts** tab to show the synchronized WABAs, phone numbers, quality ratings, and active CRM messaging/Coexistence status.
10. **Permissions & Access:** Open the **Permissions & Access** tab and click **Validate Permissions** to show real granted token scopes.
11. **Activity Logs:** Open the **Activity Logs** tab to show the timestamped audit entries (`ACCOUNT_CONNECTED`, `BUSINESS_INFO_RETRIEVED`, `PORTFOLIO_SELECTED`, `ASSETS_SYNCHRONIZED`, `PERMISSIONS_VALIDATED`).
