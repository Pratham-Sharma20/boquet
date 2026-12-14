// Vercel serverless function: emails the confirmed date to the site owner via Resend.
// Needs two environment variables (Vercel > Settings > Environment Variables):
//   RESEND_API_KEY  - from https://resend.com (free plan is plenty)
//   NOTIFY_EMAIL    - the address that should receive the confirmation
// Optional: FROM_EMAIL (defaults to Resend's shared test sender).

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Use POST.' });
  }

  const date = String((req.body && req.body.date) || '');
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const parsed = match && new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]));
  if (!parsed || parsed.toISOString().slice(0, 10) !== date) {
    return res.status(400).json({ error: 'Invalid date.' });
  }

  const { RESEND_API_KEY, NOTIFY_EMAIL, FROM_EMAIL } = process.env;
  if (!RESEND_API_KEY || !NOTIFY_EMAIL) {
    console.error('Missing RESEND_API_KEY or NOTIFY_EMAIL.');
    return res.status(500).json({ error: 'Email is not configured.' });
  }

  const pretty = parsed.toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: FROM_EMAIL || 'Our Date <onboarding@resend.dev>',
      to: [NOTIFY_EMAIL],
      subject: `She said yes! ${pretty} 💛`,
      html: `<div style="font-family:system-ui,sans-serif;font-size:18px;line-height:1.5">
        <p style="font-size:32px;margin:0">🎉💛</p>
        <p>She picked a date to go out:</p>
        <p style="font-size:24px;font-weight:700;color:#547fd0">${pretty}</p>
        <p>Time to plan something lovely.</p></div>`,
    }),
  });

  if (!response.ok) {
    console.error('Resend error', response.status, await response.text());
    return res.status(502).json({ error: 'Could not send the email.' });
  }
  return res.status(200).json({ ok: true });
};
