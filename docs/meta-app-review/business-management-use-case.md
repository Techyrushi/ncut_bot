# `business_management` Permission — Business Use Case

## Application Overview

This CRM manages customer inquiries, product catalogue sharing, automated replies, and sales handovers over WhatsApp Business Cloud API.

## Why `business_management` Is Required

CRM administrators manage one or more Meta Business Portfolios that own or administer WhatsApp Business Accounts (WABAs) and registered WhatsApp phone numbers. Without `business_management`, the CRM cannot:

1. Retrieve the list of authorized Meta Business Portfolios (`GET /me/businesses`) belonging to the authenticated administrator.
2. Allow the administrator to explicitly select which Business Portfolio to associate with their CRM workspace (`GET /{business-id}?fields=id,name`).
3. Discover the owned and client WhatsApp Business Accounts (`GET /{business-id}/owned_whatsapp_business_accounts` and `GET /{business-id}/client_whatsapp_business_accounts`) under that portfolio so they can be verified against the active CRM WhatsApp messaging configuration.

## Permissions NOT Requested

- `leads_retrieval` is **not** requested because leads in this CRM are generated internally from WhatsApp conversations, not Facebook Lead Ads.
