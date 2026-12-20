import { betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { staffLoginEmail } from "./payroll-access";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db, dbPath } from "../db/index.js"; // Note: explicitly use relative path correctly
import * as schema from "../db/schema.js";

import fs from 'node:fs';
import { createHmac, randomBytes } from 'node:crypto';

const productionUrl = "https://hris.baitulquranalikhwan.cloud";

/**
 * Sanitize URL: strip markdown link format like "[url](url)" and extra whitespace.
 * This prevents BetterAuthError if env var is accidentally set with markdown formatting.
 */
function sanitizeUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  // Strip markdown link format: [text](url) -> url
  const markdownMatch = raw.match(/\[.*?\]\((https?:\/\/[^\)]+)\)/);
  if (markdownMatch) return markdownMatch[1].trim();
  // Strip surrounding brackets or whitespace
  return raw.replace(/^\[|\]$/g, '').trim();
}

const baseUrl = sanitizeUrl(process.env.BETTER_AUTH_URL)
  || sanitizeUrl(process.env.APP_URL)
  || (process.env.NODE_ENV === "production" ? productionUrl : "http://localhost:3000");

function authSecret() {
    const configured = process.env.BETTER_AUTH_SECRET?.trim();
    if (configured && configured.length >= 32) return configured;
    if (configured) console.warn('BETTER_AUTH_SECRET terlalu pendek. Menggunakan rahasia yang dibuat server.');
    const file = dbPath + '.auth-secret-v2';
    if (!fs.existsSync(file)) {
        const temporary = file + '.' + randomBytes(12).toString('hex');
        fs.writeFileSync(temporary, randomBytes(48).toString('hex'), { mode: 0o600, flag: 'wx' });
        try {
            fs.linkSync(temporary, file);
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
        } finally {
            fs.unlinkSync(temporary);
        }
    }
    return fs.readFileSync(file, 'utf8').trim();
}

const staffSecret = authSecret();

export const auth = betterAuth({
    secret: staffSecret,
    baseURL: baseUrl,
    database: drizzleAdapter(db, {
        provider: "sqlite",
        schema: {
            ...schema
        }
    }),
    emailAndPassword: {
        enabled: true,
        minPasswordLength: 6,
    },
    hooks: {
        before: createAuthMiddleware(async (ctx) => {
            if (ctx.path !== '/sign-in/email' || !ctx.body || typeof ctx.body !== 'object' || Array.isArray(ctx.body)) return;
            const body = ctx.body as Record<string, unknown>;
            const input = body.email;
            if (typeof input !== 'string' || !input.toLowerCase().trim().endsWith('@bqa.local')) return;
            const candidates = await db.query.teachers.findMany({
                columns: { id: true, nip: true, username: true, role: true, isActive: true },
            });
            const email = staffLoginEmail(input, candidates);
            return { context: { ...ctx, body: { ...body, email } } };
        }),
    },
    socialProviders: {
        google: {
            clientId: process.env.GOOGLE_CLIENT_ID || "",
            clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
        }
    },
    user: {
        additionalFields: {
            teacherId: {
                type: "string",
                required: false,
                input: false,
            }
        }
    },
    account: {
        accountLinking: {
            enabled: true,
            trustedProviders: ["google"],
            // @ts-ignore
            requireLocalEmailVerified: false,
            // @ts-ignore
            updateUserInfoOnLink: true
        }
    },
    trustedOrigins: [
        "http://localhost:5173",
        "http://localhost:5174",
        "http://localhost:5175",
        "http://localhost:5500",
        "http://127.0.0.1:5500",
        sanitizeUrl(process.env.APP_URL) || productionUrl,
        productionUrl,
        "https://portal.baitulquranalikhwan.cloud",
        "https://keuangan.baitulquranalikhwan.cloud"
    ].filter((v, i, arr): v is string => typeof v === 'string' && v.length > 0 && arr.indexOf(v) === i),
    advanced: {
        crossSubDomainCookies: {
            enabled: true
        }
    }
});

const defaultPortalOrigin = 'https://portal.baitulquranalikhwan.cloud';
const configuredPortalOrigin = sanitizeUrl(process.env.PORTAL_PUBLIC_URL);
const portalOrigins = new Set([defaultPortalOrigin]);
if (configuredPortalOrigin) {
  try {
    const url = new URL(configuredPortalOrigin);
    if (url.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(url.hostname)) {
      portalOrigins.add(url.origin);
    }
  } catch { /* Invalid configuration never relaxes Portal origin checks. */ }
}

export function isPortalOrigin(origin: string | undefined) {
  return Boolean(origin && portalOrigins.has(origin));
}

export const portalGoogleEnabled = process.env.PORTAL_GOOGLE_LOGIN_ENABLED === 'true' &&
  Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

export const portalAuth = betterAuth({
  appName: 'Portal Wali BQA',
  baseURL: new URL(baseUrl).origin,
  basePath: '/api/portal-auth',
  // Derive a stable independent signing key without copying or rotating the staff key.
  secret: createHmac('sha256', staffSecret).update('bqa/guardian-browser-session/v1').digest('hex'),
  database: drizzleAdapter(db, { provider: 'sqlite', schema }),
  session: { modelName: 'portalSession' },
  emailAndPassword: { enabled: true, minPasswordLength: 6 },
  ...(portalGoogleEnabled ? {
    socialProviders: {
      google: { clientId: process.env.GOOGLE_CLIENT_ID!, clientSecret: process.env.GOOGLE_CLIENT_SECRET! },
    },
  } : {}),
  trustedOrigins: [...portalOrigins],
  advanced: { cookiePrefix: 'bqa-wali', crossSubDomainCookies: { enabled: false } },
});
