# Security policy

Bayline is pre-1.0 and not yet hardened for production use (see "Known limitations" in the README). Security reports are still very welcome.

## Reporting a vulnerability

Please do **not** open a public issue for a security problem.

Use GitHub's private reporting: open the repository's **Security** tab and choose **Report a vulnerability**. Include what you found, how to reproduce it, and what you think the impact is.

We will acknowledge your report as soon as we can, work with you on a fix, and credit you in the release notes if you wish.

## Scope notes

- The demo accounts (`admin@demo.test`, `viewer@demo.test`) and the default `SEED_ADMIN_PASSWORD` exist for local development only. They are not vulnerabilities, but never use them in a real deployment.
- Only the latest commit on `main` is supported while the project is pre-1.0.
