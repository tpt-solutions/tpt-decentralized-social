/**
 * Mailer Unit Tests
 * SMTP and Mailgun are mocked; no mail is sent.
 */

jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));
jest.mock('mailgun-js', () => jest.fn());

const nodemailer = require('nodemailer');
const Mailgun = require('mailgun-js');
const mailer = require('../../../utils/mailer');

const MESSAGE = { to: 'reader@example.com', subject: 'Hello', text: 'Body' };
const ENV_KEYS = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD',
  'MAILGUN_API_KEY', 'MAILGUN_DOMAIN', 'FRONTEND_URL'];

describe('mailer', () => {
  let smtpSend;
  let mailgunSend;

  beforeEach(() => {
    for (const key of ENV_KEYS) delete process.env[key];
    mailer._resetClients();

    smtpSend = jest.fn().mockResolvedValue({});
    mailgunSend = jest.fn().mockResolvedValue({});
    nodemailer.createTransport.mockReturnValue({ sendMail: smtpSend });
    Mailgun.mockReturnValue({ messages: () => ({ send: mailgunSend }) });
  });

  test('returns false when no provider is configured', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(mailer.sendMail(MESSAGE)).resolves.toBe(false);
    expect(smtpSend).not.toHaveBeenCalled();
    expect(mailgunSend).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
  });

  test('sends through SMTP when it is configured and works', async () => {
    process.env.SMTP_HOST = 'smtp.example.com';
    process.env.SMTP_USER = 'sender@example.com';
    process.env.MAILGUN_API_KEY = 'key';
    process.env.MAILGUN_DOMAIN = 'mg.example.com';

    await expect(mailer.sendMail(MESSAGE)).resolves.toBe('smtp');
    expect(smtpSend).toHaveBeenCalledWith(expect.objectContaining({
      from: 'sender@example.com',
      to: MESSAGE.to,
      subject: MESSAGE.subject
    }));
    expect(mailgunSend).not.toHaveBeenCalled();
  });

  test('falls back to Mailgun when SMTP fails', async () => {
    process.env.SMTP_HOST = 'smtp.example.com';
    process.env.MAILGUN_API_KEY = 'key';
    process.env.MAILGUN_DOMAIN = 'mg.example.com';
    smtpSend.mockRejectedValue(new Error('connection refused'));
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});

    await expect(mailer.sendMail(MESSAGE)).resolves.toBe('mailgun');
    expect(mailgunSend).toHaveBeenCalledWith(expect.objectContaining({ to: MESSAGE.to }));
    expect(error).toHaveBeenCalledWith(expect.stringContaining('smtp'), 'connection refused');
  });

  test('uses Mailgun directly when SMTP is not configured', async () => {
    process.env.MAILGUN_API_KEY = 'key';
    process.env.MAILGUN_DOMAIN = 'mg.example.com';

    await expect(mailer.sendMail(MESSAGE)).resolves.toBe('mailgun');
    expect(nodemailer.createTransport).not.toHaveBeenCalled();
    expect(Mailgun).toHaveBeenCalledWith({ apiKey: 'key', domain: 'mg.example.com' });
  });

  test('returns false when every configured provider fails', async () => {
    process.env.SMTP_HOST = 'smtp.example.com';
    process.env.MAILGUN_API_KEY = 'key';
    process.env.MAILGUN_DOMAIN = 'mg.example.com';
    smtpSend.mockRejectedValue(new Error('smtp down'));
    mailgunSend.mockRejectedValue(new Error('mailgun down'));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(mailer.sendMail(MESSAGE)).resolves.toBe(false);
  });

  test('password reset email contains a link with the token', async () => {
    process.env.SMTP_HOST = 'smtp.example.com';
    process.env.FRONTEND_URL = 'https://app.example.com';

    await mailer.sendPasswordResetEmail('reader@example.com', 'abc123');

    const sent = smtpSend.mock.calls[0][0];
    expect(sent.to).toBe('reader@example.com');
    expect(sent.text).toContain('https://app.example.com/reset-password?token=abc123');
  });
});
