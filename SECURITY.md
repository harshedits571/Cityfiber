# CityFiber ISP — 27-Point Security Standard & Audit Policy

**Mandatory Rule for All Future Features & Prompts:**  
Every new route, form, database query, upload, payment flow, or integration added to this codebase **must** satisfy all 27 security checks below before being considered complete.

---

## Full 27-Point Security Checklist

1. **Hide API Keys and Secrets**
   - Never hardcode private secrets, SMTP passwords, Razorpay secrets, or `AUTH_SECRET` in client bundles or source code.
   - Firebase Web SDK client config (`src/firebase.js`) is intentionally public; protect Firestore access with Firebase Security Rules.
   - `server/auth.js` reads `AUTH_SECRET` from environment variables or generates a per-install random secret in `data/.auth_secret` (gitignored).

2. **Check Environment Variables**
   - Store `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `AUTH_SECRET`, `CORS_ORIGIN`, and `NODE_ENV` in `.env` (never committed).
   - Reference `.env.example` for required deployment variables.

3. **Check Git History for Leaks**
   - `.gitignore` excludes `.env`, `.env.*`, `data/`, `*.db`, `*firebase-service-account*.json`, and `node_modules/`.
   - Never commit credentials, database files, or private keys to Git.

4. **Protect Admin Pages**
   - Every `/api/admin/*` endpoint must use `requireAdmin` middleware (`role === 'admin'`).
   - Frontend `/admin` view must require valid admin authentication before loading sensitive data.

5. **Add Secure Authentication**
   - Customer and admin logins validate credentials with timing-safe comparison (`crypto.timingSafeEqual`).
   - Signups and password resets require valid, unexpired, single-use OTP codes.

6. **Check User Permissions (Authorization / IDOR Prevention)**
   - Every `/api/customer/*` endpoint must scope queries to `req.customerUser.accountId` / linked `customer_id`.
   - Public ticket submission (`POST /api/public/tickets`) and tracking (`GET /api/public/tickets/track`) require matching registered subscriber details (`phone` + `customer_code` / `ticket_no`).

7. **Secure Login Sessions and Tokens**
   - HMAC-SHA256 signed tokens include `exp` (7-day expiry) and are verified with `crypto.timingSafeEqual`.
   - Logout clears stored tokens on the client.

8. **Validate All Form Inputs**
   - Validate all required fields, types, numeric ranges, URLs, and allowed enum values on the server (`server/index.js`) regardless of browser validation.

9. **Protect Against XSS Attacks**
   - React auto-escapes rendered text; never use `dangerouslySetInnerHTML` with untrusted input.
   - Reject `javascript:`, `data:text/html`, and `vbscript:` URLs via `isSafePublicUrl`.

10. **Prevent SQL Injection**
    - Always use parameterized SQLite queries (`db.prepare(...).get/all/run(...)`).
    - Never concatenate or interpolate untrusted user input into SQL strings.

11. **Add CSRF Protection**
    - Authentication uses `Authorization: Bearer <token>` headers (not ambient session cookies), preventing cross-site cookie-based CSRF attacks.

12. **Add Rate Limiting**
    - Apply sliding-window rate limiters (`authLimiter`, `otpLimiter`, `publicLimiter`) on login, OTP, lead submission, and ticket endpoints.

13. **Secure All API Endpoints**
    - Audit every new route for auth middleware (`requireAdmin` / `requireCustomer`), input validation, and minimal response fields.

14. **Check CORS Settings**
    - Restrict CORS origins via `CORS_ORIGIN` in production (never leave wildcard `*` open for private APIs).

15. **Add Security Headers**
    - Disable `x-powered-by` and set `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `Cross-Origin-Opener-Policy: same-origin`.

16. **Enforce HTTPS**
    - Enable `Strict-Transport-Security` (`HSTS`) when served over HTTPS (`req.secure` or `x-forwarded-proto: https`) behind a TLS reverse proxy in production.

17. **Disable Debug Mode**
    - Set `NODE_ENV=production` in production.
    - Suppress `dev_otp` and detailed internal error messages/stack traces when `NODE_ENV=production`.

18. **Update Dependencies**
    - Run `npm audit` after adding/updating packages and resolve vulnerabilities promptly.

19. **Remove Unnecessary Code**
    - Remove unused routes, dead handlers, and test endpoints before shipping.

20. **Check for Exposed Files**
    - Serve static uploads from `data/uploads` with `dotfiles: 'ignore'`; never serve `data/isp.db`, `.env`, or `.auth_secret` publicly.

21. **Secure the Database**
    - Keep `data/isp.db` outside `dist/` and `public/`.
    - Configure strict Firebase Firestore security rules in project `fiber-df6b4` before going live.

22. **Hash Passwords Properly**
    - Customer passwords are hashed using `crypto.scryptSync` with per-user 16-byte random salt and verified with `crypto.timingSafeEqual`.

23. **Secure File Uploads**
    - Validate image uploads (`saveBase64Image`) by checking both decoded byte size (<= 5 MB) and actual binary magic bytes (`PNG`, `JPEG`, `WebP`, `GIF`).

24. **Secure Payments and Webhooks**
    - Verify Razorpay HMAC-SHA256 signatures with `crypto.timingSafeEqual`.
    - Verify order status (`paid`), currency (`INR`), `customer_id`, and `amount_paid` server-side via Razorpay Orders API.
    - Enforce idempotency on `razorpay_payment_id` so duplicate/replayed verifications cannot double-credit.

25. **Prevent Unsafe Server Requests (SSRF)**
    - Validate user-supplied URLs with `isSafePublicUrl` to block `localhost`, `127.0.0.1`, `::1`, `10.*`, `192.168.*`, `169.254.*`, and `172.16-31.*` private/metadata ranges.

26. **Add Security Monitoring and Backups**
    - Log failed admin logins (`[SECURITY][FAILED_ADMIN_LOGIN]`), rate-limit blocks (`[SECURITY][RATE_LIMIT]`), and server errors.
    - Automatic Cloud Firestore backup sync (`server/firebaseSync.js` -> `fiber-df6b4`) runs on mutations + startup.

27. **Run a Full Security Audit**
    - Re-run `node -c` syntax checks, `npm audit`, and `npm run build` after every security or feature change.
