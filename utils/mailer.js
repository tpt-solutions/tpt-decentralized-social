const nodemailer = require('nodemailer');

/**
 * Outgoing email.
 *
 * Tries SMTP first (SMTP_* variables from .env.example). If SMTP is not
 * configured or the send fails, falls back to Mailgun (MAILGUN_API_KEY and
 * MAILGUN_DOMAIN). If neither succeeds, the message is not sent.
 */

let smtpTransporter = null;
let mailgunClient = null;

function getSmtpTransporter() {
  if (!process.env.SMTP_HOST) return null;
  if (!smtpTransporter) {
    smtpTransporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
        : undefined
    });
  }
  return smtpTransporter;
}

function getMailgunClient() {
  if (!process.env.MAILGUN_API_KEY || !process.env.MAILGUN_DOMAIN) return null;
  if (!mailgunClient) {
    // Required lazily so the dependency is only loaded when Mailgun is configured
    const Mailgun = require('mailgun-js');
    mailgunClient = Mailgun({
      apiKey: process.env.MAILGUN_API_KEY,
      domain: process.env.MAILGUN_DOMAIN
    });
  }
  return mailgunClient;
}

function notConfigured(name) {
  const err = new Error(`${name} is not configured`);
  err.code = 'NOT_CONFIGURED';
  return err;
}

function senderAddress() {
  return process.env.SMTP_USER || `no-reply@${process.env.MAILGUN_DOMAIN || 'localhost'}`;
}

async function sendViaSmtp(message) {
  const transporter = getSmtpTransporter();
  if (!transporter) throw notConfigured('SMTP');
  await transporter.sendMail({ from: senderAddress(), ...message });
}

async function sendViaMailgun(message) {
  const client = getMailgunClient();
  if (!client) throw notConfigured('Mailgun');
  await client.messages().send({ from: senderAddress(), ...message });
}

/**
 * Send an email, trying SMTP and then Mailgun.
 * @param {{to: string, subject: string, text: string}} message
 * @returns {Promise<'smtp'|'mailgun'|false>} The provider that sent it, or false if none did
 */
async function sendMail(message) {
  const providers = [
    ['smtp', sendViaSmtp],
    ['mailgun', sendViaMailgun]
  ];

  for (const [name, send] of providers) {
    try {
      await send(message);
      return name;
    } catch (err) {
      // Not configured, or the send failed: try the next provider
      if (err.code !== 'NOT_CONFIGURED') {
        console.error(`Email via ${name} failed:`, err.message);
      }
    }
  }

  console.warn(`No email provider available; "${message.subject}" to ${message.to} was not sent`);
  return false;
}

/** Send a password reset link. The reset page itself is part of the frontend. */
function sendPasswordResetEmail(to, token) {
  const base = process.env.FRONTEND_URL || 'http://localhost:3000';
  const link = `${base}/reset-password?token=${encodeURIComponent(token)}`;
  return sendMail({
    to,
    subject: 'Reset your password',
    text: `We received a request to reset your password. Open this link within one hour to choose a new one:\n\n${link}\n\nIf you did not ask for this, you can ignore this email.`
  });
}

/** Send an email verification link. The verify page itself is part of the frontend. */
function sendEmailVerificationEmail(to, token) {
  const base = process.env.FRONTEND_URL || 'http://localhost:3000';
  const link = `${base}/verify-email?token=${encodeURIComponent(token)}`;
  return sendMail({
    to,
    subject: 'Verify your email address',
    text: `Welcome! Confirm your email address to finish creating your account:\n\n${link}\n\nThe link expires in 24 hours. If you did not sign up, you can ignore this email.`
  });
}

/** Reset cached clients (used by tests when configuration changes). */
function _resetClients() {
  smtpTransporter = null;
  mailgunClient = null;
}

module.exports = { sendMail, sendPasswordResetEmail, sendEmailVerificationEmail, _resetClients };
