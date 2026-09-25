# Marketplace Project — Agent Guidelines

## Security Rules — Credential Handling (STRICT — always follow)

1. NEVER hardcode any credential, API key, secret, password, token, or connection string directly in source code — not even temporarily, not even in a comment, not even in a script meant to be deleted later. Always read these from process.env (backend). Never put them in frontend code or frontend .env.

2. NEVER write a fallback value for a secret (e.g. `process.env.JWT_SECRET || "default"`). If a required secret is missing, the application must fail loudly at startup with a clear error message — no silent fallbacks.

3. NEVER put cloud provider credentials (AWS, GCP, Azure, Firebase, etc.) in frontend code or frontend .env. Any feature needing cloud credentials must go through a backend-issued short-lived token or presigned URL, with the secret staying server-side only.

4. NEVER embed a real credential in a test script, seed script, or debug script "to make testing easier." Test scripts must read from .env or use clearly-fake mock values.

5. Before integrating any new third-party service, add its required credentials to .env.example with placeholder values (never real ones), and confirm .env is covered by .gitignore first.

6. If unsure whether something is sensitive enough to require this treatment, default to treating it as sensitive and ask, rather than assuming it's fine to hardcode.

7. If you ever notice existing code that violates these rules, flag it clearly rather than fixing it silently without mentioning it.
