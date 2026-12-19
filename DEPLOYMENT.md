# Deployment lab

For a usable local app without building application images, run `npm.cmd run start:local` from the project root after configuring `.env`. It uses Docker only for PostgreSQL and serves the app at http://localhost:8080. See [README.md](README.md) for details.

## Local deployment

Run commands from the Projects project directory. Start Docker Desktop with Linux containers enabled. Copy `.env.example` to `.env` if the file does not exist, then set a unique database password and a random JWT secret of at least 32 characters. Keep `.env` out of version control.

```powershell
docker compose config --quiet
docker compose up --build --detach --wait --wait-timeout 180
docker compose ps
Invoke-RestMethod http://localhost:8080/api/health
```

Open http://localhost:8080. Change both `WEB_PORT` and `CLIENT_ORIGIN` if you use another port. The database stays on the internal Docker network and stores data in the `dbdata` volume.

## Inspect and stop

```powershell
docker compose logs --tail 100 api web
docker compose logs --follow api
docker compose down
```

`down` preserves database data. Adding `--volumes` deletes that data.

## CI and image publishing

Commit this directory as the repository root and push it to GitHub. `.github/workflows/ci.yml` runs the tests, builds both applications, validates Compose, and builds the containers. Pushes to `main` or `master` also publish images to GitHub Container Registry:

```text
ghcr.io/<owner>/<repository>-api:<commit-sha>
ghcr.io/<owner>/<repository>-web:<commit-sha>
```

Image names use lowercase letters. Pull requests build without publishing. Allow GitHub Actions to write packages in the repository settings. Remote deployment requires a chosen host, registry access, and host-specific configuration.

## Database backup and restore

Create a backup inside the database container and copy it to the host. These commands avoid redirecting binary backup data through Windows PowerShell.

```powershell
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -f /tmp/taskforge.dump'
docker compose cp db:/tmp/taskforge.dump ./taskforge.dump
```

Store backups outside the deployment host. To practice restoration, use a separate deployment with an empty database, copy the backup into its database container, and restore it there:

```powershell
docker compose cp ./taskforge.dump db:/tmp/taskforge.dump
docker compose exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --exit-on-error /tmp/taskforge.dump'
```

Verify restored records before relying on a backup.

## Remote release checklist

- Choose the deployment host and domain.
- Configure HTTPS and set `CLIENT_ORIGIN` to the public HTTPS origin.
- Deploy immutable image tags and record the previous release tag.
- Back up PostgreSQL before schema changes.
- Replace startup `prisma db push` with reviewed, versioned migrations before using valuable data.
- Monitor `/api/health`, container health, logs, host disk space, and backup success.
- Practice an application rollback using the previous image tags. Database rollback needs its own plan; older images may not support a newer schema.

The included stack is a local deployment lab. It does not configure a cloud host, HTTPS, scheduled backups, remote monitoring, or automatic remote releases.
