-- Staging-only login sessions (server-side, revocable). Safe to apply in any environment; unused unless AUTH_MODE=session.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,                              -- SHA-256 of the random cookie token (token itself is never stored)
  role       TEXT NOT NULL CHECK (role IN ('reviewer','owner')),
  key_tag    TEXT NOT NULL,                                 -- tag of the credential used; rotating the credential revokes the session
  created_at INTEGER NOT NULL,                              -- unix seconds
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_expires ON sessions (expires_at);
