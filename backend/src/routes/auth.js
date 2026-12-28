import express from 'express';
import { loginRoutes, passwordRoutes } from '../lib/auth.js';

// The login (lib/auth.js). index.js lets page / status / login / logout through without a sign-in; the rest needs one.
export const mount = '/api/auth';
export default function auth() { const r = express.Router(); r.use(loginRoutes()); r.use(passwordRoutes()); return r; }
