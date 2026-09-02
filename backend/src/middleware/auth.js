/**
 * Require a Bearer token on the request.
 *
 * This middleware deliberately does NOT verify the signature. Verification is
 * the Data API's job: it validates the JWT against Neon Auth's keys before
 * running any SQL. Re-implementing that here would mean a second, weaker copy
 * of the same check, and a forged token still fails at the database.
 *
 * What this does is fail fast and clearly when no token was sent at all, so
 * unauthenticated calls get a 401 instead of a confusing database error.
 */
export function requireAuth(req, res, next) {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');

  if (!token || scheme.toLowerCase() !== 'bearer') {
    return res.status(401).json({ error: 'You must be signed in to do that.' });
  }

  req.token = token;
  next();
}
