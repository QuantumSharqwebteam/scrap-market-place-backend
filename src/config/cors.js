/**
 * CORS allow-list shared by the REST API and Socket.io.
 *
 * Allowed browser origins come from the environment:
 *   CLIENT_URL / FRONTEND_URL  one origin or a comma-separated list,
 *                              e.g. https://main.d3md40xvmdl9r9.amplifyapp.com
 * Local dev origins (Vite on 5173, 3000) are only added outside production.
 * Requests without an Origin header (curl, server-to-server, mobile apps) are allowed.
 */

const DEV_ORIGINS = ['http://localhost:5173', 'http://localhost:3000'];

// Deployed frontend (public URL, not a secret). Always allowed so the live site works even if
// CLIENT_URL is not set on the host; CLIENT_URL / FRONTEND_URL can add more origins.
const DEPLOYED_ORIGINS = ['https://main.d3md40xvmdl9r9.amplifyapp.com'];

const normalise = (value) => String(value).trim().replace(/\/+$/, '');

export const getAllowedOrigins = () => {
  const fromEnv = [process.env.CLIENT_URL, process.env.FRONTEND_URL]
    .filter(Boolean)
    .flatMap((value) => String(value).split(','))
    .map(normalise)
    .filter(Boolean);
  const dev = process.env.NODE_ENV === 'production' ? [] : DEV_ORIGINS;
  return [...new Set([...DEPLOYED_ORIGINS, ...fromEnv, ...dev])];
};

export const isOriginAllowed = (origin) => !origin || getAllowedOrigins().includes(normalise(origin));

const originCheck = (origin, callback) => {
  const allowed = isOriginAllowed(origin);
  if (!allowed) console.warn(`[CORS Blocked]: Origin ${origin} is not in the allow-list`, getAllowedOrigins());
  callback(null, allowed);
};

export const corsOptions = {
  origin: originCheck,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept'],
  optionsSuccessStatus: 200,
};

export const socketCorsOptions = {
  origin: originCheck,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
};
