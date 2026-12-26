/**
 * Renewal reminders for crypto subscriptions. Crypto periods do not renew by themselves, so
 * the customer is emailed REMINDER_DAYS before the period ends: once per user per period end.
 */

const mailer = require('./mailer');

const REMINDER_DAYS = 3;

/**
 * Sends the reminders that are due. A failed send removes its marker so the next run retries.
 * @returns {Promise<{sent: number, failed: number}>}
 */
async function sendRenewalReminders(db, { sendMail = mailer.sendMail, days = REMINDER_DAYS } = {}) {
  // The latest end of each user's crypto period, if it ends within the reminder window
  const due = await db.query(
    `SELECT u.id, u.email, MAX(s.period_end) AS period_end
     FROM subscriptions s
     JOIN users u ON u.id = s.user_id
     WHERE s.stripe_subscription_id IS NULL
     GROUP BY u.id, u.email
     HAVING MAX(s.period_end) > NOW()
        AND MAX(s.period_end) <= NOW() + ($1 || ' days')::interval`,
    [String(days)]
  );

  let sent = 0;
  let failed = 0;
  for (const row of due.rows) {
    const claimed = await db.query(
      `INSERT INTO renewal_reminders (user_id, period_end) VALUES ($1, $2)
       ON CONFLICT DO NOTHING RETURNING user_id`,
      [row.id, row.period_end]
    );
    if (claimed.rows.length === 0) continue; // already reminded for this period

    const plan = await db.query(
      `SELECT plan FROM subscriptions
       WHERE user_id = $1 AND stripe_subscription_id IS NULL AND period_end = $2
       LIMIT 1`,
      [row.id, row.period_end]
    );
    const planName = plan.rows.length ? plan.rows[0].plan : 'your';
    const endsOn = new Date(row.period_end).toISOString().slice(0, 10);
    try {
      await sendMail({
        to: row.email,
        subject: 'Your subscription ends soon',
        text: `Your ${planName} plan ends on ${endsOn}. To keep it, buy another period from the payments page. Without it, your account moves to the Free plan after that date.`
      });
      sent++;
    } catch (err) {
      failed++;
      await db.query('DELETE FROM renewal_reminders WHERE user_id = $1 AND period_end = $2', [row.id, row.period_end]);
    }
  }
  return { sent, failed };
}

/** Runs the reminder check on an interval inside the server process. */
function startRenewalWorker({ db, intervalMs = 60 * 60 * 1000, logger = console }) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const result = await sendRenewalReminders(db);
      if (result.sent || result.failed) {
        logger.log(`Renewal reminders: ${result.sent} sent, ${result.failed} failed`);
      }
    } catch (err) {
      logger.error('Renewal reminder run failed:', err.message);
    } finally {
      running = false;
    }
  }, intervalMs);
  return { stop: () => clearInterval(timer) };
}

module.exports = { REMINDER_DAYS, sendRenewalReminders, startRenewalWorker };
