# Privacy Policy for JotLine

**Last updated:** December 19, 2026  
**Web version:** [https://jotline-app.netlify.app/privacy.html](https://jotline-app.netlify.app/privacy.html)

JotLine is a local-first web highlighting and note-taking extension with optional cloud sync. This policy explains what data JotLine handles and how it is used.

## 1. Local-First Usage (No Account Required)
By default, JotLine operates entirely on your device using your browser's local storage (`chrome.storage.local` / `browser.storage.local`). When you use JotLine without signing in:
- Your highlights, notes, tags, colour preferences, and saved page metadata stay strictly on your device.
- No personal data or browsing data is sent to any external server.

## 2. Optional Cloud Sync
If you choose to create an account and sign in to sync your highlights across devices, JotLine collects and stores only the data required to provide the service:
- **Account Information:** Your email address and a securely hashed password (plus a JWT session token for authentication).
- **Password Reset Codes:** If you request a password reset, JotLine generates a temporary 6-digit verification code stored only in hashed form. The code expires after 15 minutes and is deleted automatically once used, expired, or after 5 failed attempts.
- **Saved Content:** The text you explicitly highlight or underline, your notes, tags, colour/style choices, and the URL, title, and favicon of the webpages where you save highlights.

## 3. How Data Is Stored & Used
- Synced data is transmitted over HTTPS to the JotLine backend (`jotline-backend.onrender.com`) and stored in a cloud MySQL database (TiDB Cloud).
- When you request a password reset, your email address is sent to **Brevo** (our transactional email provider) strictly to deliver your 6-digit reset code.
- Your data is used solely to display, search, sync, and export your own highlights across the JotLine extension and web dashboard (`jotline-app.netlify.app`).
- **No tracking or ads:** JotLine does not track your general browsing history, does not run analytics or ad trackers, and never sells, rents, or shares your data with third parties beyond the core infrastructure providers listed above.

## 4. Data Control & Deletion
- You can export your highlights anytime as Markdown or JSON.
- You can delete individual highlights or entire pages directly from the extension or web dashboard, which removes them from the cloud database.
- To request complete deletion of your account and all synced data—or for general support—email **boopuapps+jotline-support@gmail.com** from your registered email address.

## 5. Changes to This Policy
If this policy is updated, the revised version will be posted in this file with an updated date.
