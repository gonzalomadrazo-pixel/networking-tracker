#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# One-shot deploy: GitHub repo + two Vercel projects + production env vars.
# Prerequisites (one time):  gh auth login   &&   vercel login
# Usage:                     ./deploy.sh
# Reads secrets from backend/.env and frontend/.env — nothing is hardcoded.
# ---------------------------------------------------------------------------
set -euo pipefail
cd "$(dirname "$0")"
REPO_NAME="networking-tracker"

need() { command -v "$1" >/dev/null || { echo "missing: $1"; exit 1; }; }
need gh; need vercel; need git

gh auth status >/dev/null 2>&1 || { echo "Run: gh auth login"; exit 1; }
vercel whoami >/dev/null 2>&1 || { echo "Run: vercel login"; exit 1; }

get() { grep -E "^$1=" "$2" | cut -d= -f2- | tr -d '\r'; }

NEON_DATA_API_URL=$(get NEON_DATA_API_URL backend/.env)
NEON_AUTH_BASE_URL=$(get NEON_AUTH_BASE_URL backend/.env)
PUB_AUTH=$(get NEXT_PUBLIC_NEON_AUTH_URL frontend/.env)
PUB_DATA=$(get NEXT_PUBLIC_NEON_DATA_API_URL frontend/.env)

echo "==> 1/5  GitHub repository"
if ! git remote get-url origin >/dev/null 2>&1; then
  gh repo create "$REPO_NAME" --public --source=. --remote=origin \
    --description "Secure networking tracker — Neon Postgres + RLS, Managed Better Auth, Vercel"
fi
git push -u origin main

echo "==> 2/5  Deploy backend"
BACKEND_URL=$(cd backend && vercel deploy --prod --yes --name "${REPO_NAME}-api" 2>/dev/null | tail -1)
echo "    backend: $BACKEND_URL"

echo "==> 3/5  Backend production env vars"
cd backend
for pair in "NEON_DATA_API_URL=$NEON_DATA_API_URL" "NEON_AUTH_BASE_URL=$NEON_AUTH_BASE_URL"; do
  printf '%s' "${pair#*=}" | vercel env add "${pair%%=*}" production --force >/dev/null 2>&1 || true
done
cd ..

echo "==> 4/5  Deploy frontend"
cd frontend
printf '%s' "$PUB_AUTH" | vercel env add NEXT_PUBLIC_NEON_AUTH_URL production --force >/dev/null 2>&1 || true
printf '%s' "$PUB_DATA" | vercel env add NEXT_PUBLIC_NEON_DATA_API_URL production --force >/dev/null 2>&1 || true
printf '%s' "$BACKEND_URL" | vercel env add VITE_API_BASE_URL production --force >/dev/null 2>&1 || true
FRONTEND_URL=$(vercel deploy --prod --yes --name "$REPO_NAME" 2>/dev/null | tail -1)
cd ..
echo "    frontend: $FRONTEND_URL"

echo "==> 5/5  Redeploy backend with CORS pointed at the frontend"
cd backend
printf '%s' "$FRONTEND_URL" | vercel env add CORS_ORIGIN production --force >/dev/null 2>&1 || true
vercel deploy --prod --yes >/dev/null
cd ..

cat <<EOF

Done.
  Frontend : $FRONTEND_URL
  Backend  : $BACKEND_URL
  Repo     : $(gh repo view --json url -q .url)

Remaining manual step:
  Add $FRONTEND_URL to Neon Auth trusted domains, then tell Claude the URLs
  so the README can be finished and production verified.
EOF
