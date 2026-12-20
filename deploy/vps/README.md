# VPS deploy (Hostinger KVM 1, Ubuntu 24.04)

Copies of the files installed on the server. No secrets are kept here.

| File | On the server |
|---|---|
| `tuutoo.service` | `/etc/systemd/system/tuutoo.service`. Runs `node server.js` as the `tuutoo` user. |
| `tuutoo.nginx` | `/etc/nginx/sites-available/tuutoo`. Reverse proxy to port 3000. |
| `post-receive` | `/srv/tuutoo/repo.git/hooks/post-receive`. Deploys when `main` is pushed. |
| `tuutoo-deploy` | `/usr/local/bin/`. Checks out, runs `npm ci`, seeds the first time, backs up, restarts, and health-checks. |
| `tuutoo-backup` | `/usr/local/bin/`. Copies the SQLite DB and uploads to `/srv/tuutoo/backups`. Runs daily at 02:15 from `/etc/cron.d/tuutoo-backup` and keeps 14 days. |
| `tuutoo-admin` | `/usr/local/bin/`. Creates the admin or resets its password, and asks for the password. |

## Layout
- `/srv/tuutoo/app`: checked-out code (`store/` is the app, `dist/` is the studio).
- `/srv/tuutoo/data`: database, uploads and invoices. It is kept across deploys.
- `/srv/tuutoo/env.public`: settings that are not secret (NODE_ENV, PORT, DATA_DIR, BASE_URL…).
- `/etc/tuutoo/secrets.env`: secrets, root-only (mode 600). Holds the PayHere, SMTP and Dressora values. After editing it, run `systemctl restart tuutoo`.

## Deploy
```sh
git push vps feature/tuutoo-store:main     # remote: tuutoo-vps:/srv/tuutoo/repo.git
```

## Security
- SSH accepts keys only: password login is off and root can only use a key.
- The ufw firewall allows only 22, 80 and 443.
- fail2ban guards SSH.
- unattended-upgrades installs security updates.
