# Meta App Review Documentation

This directory contains the complete Meta App Review compliance package for the **Meta Business Integration** (`business_management`, `whatsapp_business_management`, and `whatsapp_business_messaging`) in this CRM.

## Contents

- [business-management-use-case.md](./business-management-use-case.md) — Business justification for `business_management`.
- [permission-endpoint-mapping.md](./permission-endpoint-mapping.md) — Exact Meta Graph API endpoints and permission dependencies.
- [screencast-script.md](./screencast-script.md) — Step-by-step live screencast recording sequence.
- [reviewer-instructions.md](./reviewer-instructions.md) — Reviewer login and end-to-end verification steps.
- [resubmission-notes.md](./resubmission-notes.md) — Explanation addressing the prior rejection.
- [testing-checklist.md](./testing-checklist.md) — QA and edge-case verification checklist.
- [environment-configuration.md](./environment-configuration.md) — Required environment variables and Meta Developer Dashboard setup.

## Authentication Architecture

- **Primary Interactive Flow:** Official Facebook Login for Business (OAuth 2.0) via `/api/v1/meta/auth/url` and `/api/v1/meta/auth/callback` with HMAC-SHA256 signed `state` CSRF validation and AES-256-GCM token encryption at rest.
- **Preserved Existing Flow:** Server-to-server WhatsApp Cloud API System User Token (`WHATSAPP_ACCESS_TOKEN`) remains intact for uninterrupted production messaging and WhatsApp Business App Coexistence.
