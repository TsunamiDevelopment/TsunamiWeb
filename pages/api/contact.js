import nodemailer from 'nodemailer';
import { createClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';

const ALLOWED_PROJECT_TYPES = new Set([
  'New website',
  'Website redesign',
  'Hosting',
  'Maintenance or support',
  'Something else',
]);
const MIN_MESSAGE_LENGTH = 10;
const MAX_MESSAGE_LENGTH = 4000;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// Keep validation linear-time and bounded. This intentionally avoids a
// backtracking-style email regex on request-controlled input.
function isValidEmail(value) {
  const normalized = String(value ?? '').trim();
  if (normalized.length === 0 || normalized.length > 254) return false;

  const atIndex = normalized.indexOf('@');
  if (atIndex <= 0 || atIndex !== normalized.lastIndexOf('@') || atIndex === normalized.length - 1) {
    return false;
  }

  const localPart = normalized.slice(0, atIndex);
  const domain = normalized.slice(atIndex + 1);
  if (localPart.length > 64 || domain.length < 3 || domain.length > 253) return false;
  if (localPart.startsWith('.') || localPart.endsWith('.') || localPart.includes('..')) return false;
  if (domain.startsWith('.') || domain.endsWith('.') || domain.includes('..') || !domain.includes('.')) return false;
  if (!/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(localPart)) return false;

  for (const character of normalized) {
    const code = character.codePointAt(0);
    if (!code || code <= 32 || character === '<' || character === '>' || character === '"' || character === "'") {
      return false;
    }
  }

  const domainLabels = domain.split('.');
  return domainLabels.every((label) => label.length > 0 && label.length <= 63 && /^[A-Za-z0-9-]+$/.test(label) && !label.startsWith('-') && !label.endsWith('-'));
}

function asTrimmedString(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function hash(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function getClientIp(req) {
  const forwarded = String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || String(req.socket?.remoteAddress || 'unknown');
}

async function verifyTurnstile(token, req) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return { ok: true, configured: false };
  if (!token || typeof token !== 'string') return { ok: false, configured: true };

  const body = new URLSearchParams({ secret, response: token });
  const ip = getClientIp(req);
  if (ip !== 'unknown') body.set('remoteip', ip);
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!response.ok) return { ok: false, configured: true };
  const result = await response.json();
  return { ok: result.success === true, configured: true };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const firstName = asTrimmedString(body.firstName, 80);
  const lastName = asTrimmedString(body.lastName, 80);
  const email = asTrimmedString(body.email, 254).toLowerCase();
  const company = asTrimmedString(body.company, 160);
  const message = asTrimmedString(body.message, MAX_MESSAGE_LENGTH);
  const budget = asTrimmedString(body.budget, 80);
  const honeypot = typeof body.website === 'string' ? body.website.trim() : '';
  const projectTypes = Array.isArray(body.projectType)
    ? body.projectType.filter((value) => typeof value === 'string').map((value) => value.trim())
    : (typeof body.projectType === 'string' ? body.projectType.split(',').map((value) => value.trim()) : []);
  const selectedProjectTypes = [...new Set(projectTypes)].filter((value) => ALLOWED_PROJECT_TYPES.has(value));

  if (!firstName || !lastName || !email || !message) {
    return res.status(400).json({ message: 'Missing required fields' });
  }

  if (!isValidEmail(email) || message.length < MIN_MESSAGE_LENGTH || message.length > MAX_MESSAGE_LENGTH || selectedProjectTypes.length === 0) {
    return res.status(400).json({ message: 'Please provide a valid email, choose a project type, and include a little more detail.' });
  }

  const captcha = await verifyTurnstile(body.turnstileToken, req).catch(() => ({ ok: false, configured: Boolean(process.env.TURNSTILE_SECRET_KEY) }));
  if (!captcha.ok) {
    return res.status(400).json({ message: 'Please complete the verification and try again.' });
  }
  if (honeypot) {
    return res.status(400).json({ message: 'Unable to submit inquiry.' });
  }

  const ipHash = hash(getClientIp(req));
  const normalizedMessage = message.toLowerCase().replace(/\s+/g, ' ');
  const duplicateHash = hash(`${email}|${normalizedMessage}`);
  const spamSignals = [];
  let spamScore = 0;
  const linkCount = (message.match(/https?:\/\/|www\./gi) || []).length;
  if (linkCount > 1) { spamSignals.push('multiple_links'); spamScore += 2; }
  if (/(.)\1{7,}/.test(message.replace(/\s/g, ''))) { spamSignals.push('repeated_characters'); spamScore += 2; }
  if (/^[^a-z]*$/i.test(message)) { spamSignals.push('no_letters_in_message'); spamScore += 3; }
  if (captcha.configured) spamSignals.push('turnstile_verified');

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
  const rateKeys = [`ip:${ipHash}`, `email:${hash(email)}`];
  const rateResults = await Promise.all(rateKeys.map((rateKey) => supabase.rpc('consume_inquiry_rate_limit', {
    p_rate_key: rateKey,
    p_window_seconds: 60 * 60,
    p_max_attempts: 3,
  })));
  if (rateResults.some(({ data, error }) => error || data !== true)) {
    return res.status(429).json({ message: 'Please wait before sending another inquiry.' });
  }

  const { data: duplicate } = await supabase.from('inquiries').select('id').eq('duplicate_hash', duplicateHash).gte('submitted_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()).limit(1).maybeSingle();
  if (duplicate) {
    return res.status(409).json({ message: 'We already received this inquiry. We will be in touch soon.' });
  }

  const isSuspicious = spamScore >= 3;
  if (isSuspicious) spamSignals.push('manual_review_required');

  const safeFirstName = escapeHtml(firstName);
  const safeLastName = escapeHtml(lastName);
  const safeEmail = escapeHtml(email);
  const safeCompany = escapeHtml(company || 'N/A');
  const safeProjectType = escapeHtml(selectedProjectTypes.join(', '));
  const safeBudget = escapeHtml(budget || 'N/A');
  const safeMessage = escapeHtml(message).replace(/\n/g, '<br>');

  const { data: inquiry, error: inquiryError } = await supabase
    .from('inquiries')
    .insert({
      full_name: `${String(firstName).trim()} ${String(lastName).trim()}`.trim().slice(0, 160),
      email: String(email).trim().toLowerCase().slice(0, 254),
      business_name: String(company || '').trim().slice(0, 160),
      service: selectedProjectTypes.join(', ').slice(0, 160),
      description: message,
      budget,
      submitted_at: new Date().toISOString(),
      source_ip_hash: ipHash,
      duplicate_hash: duplicateHash,
      is_suspicious: isSuspicious,
      spam_score: spamScore,
      spam_signals: spamSignals,
    })
    .select('id')
    .single();
  if (inquiryError || !inquiry) {
    console.error('Inquiry storage error:', inquiryError);
    return res.status(503).json({ message: 'Failed to save your inquiry' });
  }

  const transporter = nodemailer.createTransport({
    host: 'smtp.zoho.com',
    port: 465,
    secure: true,
    auth: {
      user: process.env.ZOHOMAIL_USER,
      pass: process.env.ZOHOMAIL_PASS,
    },
  });

  try {
    // Email to owner
    await transporter.sendMail({
      from: process.env.PROJECT_NOTIFICATION_FROM || process.env.ZOHOMAIL_USER,
      replyTo: `"${firstName} ${lastName}" <${email}>`,
      to: process.env.ZOHOMAIL_USER,
        subject: `${isSuspicious ? '[REVIEW] ' : ''}New Project Inquiry from ${firstName} ${lastName}`,
      html: `
        <h2>New Project Inquiry</h2>
        <p><strong>Name:</strong> ${safeFirstName} ${safeLastName}</p>
        <p><strong>Email:</strong> ${safeEmail}</p>
        <p><strong>Company:</strong> ${safeCompany}</p>
        <p><strong>Project Type:</strong> ${safeProjectType}</p>
        <p><strong>Budget:</strong> ${safeBudget}</p>
        <p><strong>Message:</strong><br>${safeMessage}</p>
        <p><strong>Spam review:</strong> ${isSuspicious ? `Review required (score ${spamScore}; ${escapeHtml(spamSignals.join(', '))})` : 'No elevated signals detected'}</p>
      `,
    });

    // Confirmation email to client
    if (!isSuspicious) await transporter.sendMail({
      from: process.env.PROJECT_NOTIFICATION_FROM || process.env.ZOHOMAIL_USER,
      to: email,
      subject: "Thank you for contacting Tsunami Development!",
      html: `
        <p>Hi ${safeFirstName},</p>
        <p>Thanks for reaching out! We received your message and will get back to you shortly.</p>
        <p>Best,<br/>The Tsunami Development Team</p>
      `,
    });

    res.status(200).json({ success: true, inquiryId: inquiry.id, message: isSuspicious ? 'Thanks. Your inquiry was received and will be reviewed.' : 'Message sent successfully' });
  } catch (error) {
    console.error('Email send error:', error);
    res.status(500).json({ message: 'Failed to send message' });
  }
}
