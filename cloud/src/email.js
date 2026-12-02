// Sign-in code email, sent through Resend's REST API. Everything about the
// email provider lives here so it can be replaced in one place.

const RESEND_URL = 'https://api.resend.com/emails'
const FROM = 'Marpora <login@marpora.com>'

const escape = text => String(text).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])

/** Subject, plain text and HTML for a sign-in code, in Chinese or English. */
export function loginCodeMessage(code, language = 'en') {
  const zh = /^zh/i.test(language)
  const subject = zh ? `Marpora 登录验证码：${code}` : `Your Marpora sign-in code: ${code}`
  const lines = zh
    ? [`你的 Marpora 登录验证码是：${code}`, '10 分钟内有效，只能使用一次。', '如果不是你本人在登录，忽略这封邮件即可，你的账号不会有任何变化。']
    : [`Your Marpora sign-in code is: ${code}`, 'It expires in 10 minutes and works once.', 'If you did not try to sign in, ignore this email; nothing changes on your account.']
  const text = `${lines.join('\n\n')}\n\nMarpora\n`
  const html = `<!doctype html><html lang="${zh ? 'zh-CN' : 'en'}"><body style="margin:0;padding:24px;font:16px/1.5 system-ui,-apple-system,'Segoe UI','PingFang SC',sans-serif;color:#1d232d">
<p>${escape(lines[0].replace(code, '').trim())}</p>
<p style="font:700 32px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.2em;margin:16px 0">${escape(code)}</p>
<p>${escape(lines[1])}</p>
<p style="color:#5d6675;font-size:14px">${escape(lines[2])}</p>
<p style="color:#5d6675;font-size:14px">Marpora</p>
</body></html>`
  return { subject, text, html }
}

/**
 * Send a sign-in code. Without RESEND_API_KEY the code is only logged, and only
 * when DEV_LOG_CODES is "1" (local development); otherwise this throws.
 */
export async function sendLoginCode(env, email, code, language) {
  const message = loginCodeMessage(code, language)
  if (!env.RESEND_API_KEY) {
    if (env.DEV_LOG_CODES === '1') { console.log(`[dev] sign-in code for ${email}: ${code}`); return }
    throw new Error('RESEND_API_KEY is not configured')
  }
  const key = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${email}:${code}`))
  const response = await fetch(RESEND_URL, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.RESEND_API_KEY}`,
      'content-type': 'application/json',
      // A retried request for the same code must not send a second email.
      'idempotency-key': Array.from(new Uint8Array(key).slice(0, 16), byte => byte.toString(16).padStart(2, '0')).join(''),
    },
    body: JSON.stringify({ from: FROM, to: [email], subject: message.subject, text: message.text, html: message.html }),
  })
  // Never log the address or the code in production.
  if (!response.ok) throw new Error(`Resend responded ${response.status}`)
}
