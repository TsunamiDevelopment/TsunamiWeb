import nodemailer from 'nodemailer';
import { createClient } from '@supabase/supabase-js';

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

  for (const character of normalized) {
    const code = character.codePointAt(0);
    if (!code || code <= 32 || character === '<' || character === '>' || character === '"' || character === "'") {
      return false;
    }
  }

  const domainLabels = domain.split('.');
  return domainLabels.every((label) => label.length > 0 && !label.startsWith('-') && !label.endsWith('-'));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  const {
    firstName,
    lastName,
    email,
    company,
    projectType,
    budget,
    message
  } = req.body;

  if (!firstName || !lastName || !email || !message) {
    return res.status(400).json({ message: 'Missing required fields' });
  }

  if (!isValidEmail(email) || String(message).trim().length < 10) {
    return res.status(400).json({ message: 'Please provide a valid email and a little more detail.' });
  }

  const safeFirstName = escapeHtml(firstName);
  const safeLastName = escapeHtml(lastName);
  const safeEmail = escapeHtml(email);
  const safeCompany = escapeHtml(company || 'N/A');
  const safeProjectType = escapeHtml(projectType || 'N/A');
  const safeBudget = escapeHtml(budget || 'N/A');
  const safeMessage = escapeHtml(message).replace(/\n/g, '<br>');

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
  const { data: inquiry, error: inquiryError } = await supabase
    .from('inquiries')
    .insert({
      full_name: `${String(firstName).trim()} ${String(lastName).trim()}`.trim().slice(0, 160),
      email: String(email).trim().toLowerCase().slice(0, 254),
      business_name: String(company || '').trim().slice(0, 160),
      service: String(projectType || '').trim().slice(0, 160),
      description: String(message).trim().slice(0, 4000),
      budget: String(budget || '').trim().slice(0, 80),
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
      subject: `New Project Inquiry from ${firstName} ${lastName}`,
      html: `
        <h2>New Project Inquiry</h2>
        <p><strong>Name:</strong> ${safeFirstName} ${safeLastName}</p>
        <p><strong>Email:</strong> ${safeEmail}</p>
        <p><strong>Company:</strong> ${safeCompany}</p>
        <p><strong>Project Type:</strong> ${safeProjectType}</p>
        <p><strong>Budget:</strong> ${safeBudget}</p>
        <p><strong>Message:</strong><br>${safeMessage}</p>
      `,
    });

    // Confirmation email to client
    await transporter.sendMail({
      from: process.env.PROJECT_NOTIFICATION_FROM || process.env.ZOHOMAIL_USER,
      to: email,
      subject: "Thank you for contacting Tsunami Development!",
      html: `
        <p>Hi ${safeFirstName},</p>
        <p>Thanks for reaching out! We received your message and will get back to you shortly.</p>
        <p>Best,<br/>The Tsunami Development Team</p>
      `,
    });

    res.status(200).json({ success: true, inquiryId: inquiry.id, message: 'Message sent successfully' });
  } catch (error) {
    console.error('Email send error:', error);
    res.status(500).json({ message: 'Failed to send message' });
  }
}
