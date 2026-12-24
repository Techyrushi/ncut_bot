# Reviewer Testing Instructions

## Prerequisites
- Reviewer CRM test account (role: `ADMIN`) — provide credentials securely in the Meta App Review submission form (never commit real passwords to the repository).
- Meta test user with access to at least one Business Portfolio and WhatsApp Business Account.

## Step-by-Step Verification

1. Log in to the CRM at `<FRONTEND_URL>/login`.
2. In the sidebar, open **Meta Business** (`/settings/integrations/meta-business`).
3. Click **Connect Meta Business** and complete the Meta OAuth dialog.
4. Confirm the **Overview** tab updates to `CONNECTED` / `HEALTHY`.
5. Open **Business Portfolios**, click **Sync Business Portfolios**, and select a portfolio.
6. Open **Business Assets**, click **Sync Business Assets**, and verify WABAs and phone numbers appear.
7. Open **WhatsApp Accounts** to verify WABA details, phone numbers, and active CRM integration status.
8. Open **Permissions & Access** and click **Validate Permissions**.
9. Open **Activity Logs** to verify all operations were recorded with timestamps and status.
10. Optionally click **Disconnect Account** in **Overview** or **Connection Settings** to verify safe disconnection without disrupting existing WhatsApp messaging.
