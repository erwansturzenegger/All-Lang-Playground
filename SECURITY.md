**English** | [Français](SECURITY.fr.md)

# Security policy

## Threat model

allLang Playground is a **personal, single-user IDE**. By design:

- the core container mounts the host's **Docker socket**, which is equivalent to root access on the machine;
- any authenticated user can run arbitrary code.

It is **not** a multi-tenant sandbox. Only grant access to people you would trust with root access to the host.

## Deployment recommendations

- A strong password in `PG_PASSWORD`: the core refuses to start with fewer than 8 characters or with `change-me`.
- A fixed, random `PG_SECRET` (`openssl rand -hex 32`).
- Always behind an HTTPS reverse proxy (`deploy/`).
- Port 7000 bound to `127.0.0.1` only (this is the default).
- Ideally a dedicated machine or VM.

## Reporting a vulnerability

Do **not** open a public issue. Use the **"Report a vulnerability"** feature (GitHub Security Advisories) in the repository's *Security* tab. Include the version or commit, reproduction steps and the impact.

In scope: authentication bypass, workspace escape (path traversal), unauthenticated access to the port proxy, CSRF/XSS in the UI, session fixation or forgery.

Out of scope: an **authenticated** user running code or controlling Docker. That is the very purpose of the tool.
