# Monetization staging

Scope: Rights-cleared photo/video licensing; original presets and LUTs; no copying originals, uploading media or publishing new works.

This isolated increment is not wired into the website. Catalog is intentionally empty. No network calls, real payments, provider credentials, deployments or new dependencies. All entries remain unpublished even after eligibility review.

Run: `node --test monetization/readiness.test.mjs`.

Next gates: audit repository and deployment workflows; verify licenses and provider contracts; implement approved feed adapters and private administration; validate fiscal obligations; run full CI and browser checks; obtain separate production authorization.
