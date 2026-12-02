// The student page: one HTML document, one script, one stylesheet, no
// third-party resources. Served by the Worker with a strict CSP.

export function joinPage(code) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<meta name="robots" content="noindex">
<title>Marpora Live</title>
<link rel="stylesheet" href="/join.css">
<script src="/join.js" defer></script>
</head>
<body data-code="${code}">
<main>
  <header><strong>Marpora Live</strong><span id="status" role="status"></span></header>
  <form id="join" hidden>
    <label for="code" data-t="enterCode">Enter the code on the screen</label>
    <input id="code" name="code" inputmode="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="6" pattern="[A-Za-z0-9]{6}" required>
    <button type="submit" data-t="join">Join</button>
  </form>
  <section id="session" hidden>
    <h1 id="title"></h1>
    <p id="slide" class="muted"></p>
    <div id="poll" hidden>
      <h2 id="question"></h2>
      <div id="options" role="group"></div>
      <p id="pollStatus" class="muted" role="status"></p>
      <div id="unclear" hidden>
        <h3 data-t="unclearAsk">Before this question, which part was least clear?</h3>
        <div id="unclearSlides" role="group"></div>
        <p id="unclearThanks" class="muted" role="status"></p>
      </div>
    </div>
    <p id="waiting" class="muted" data-t="waiting">Waiting for the next question.</p>
  </section>
  <p id="ended" hidden data-t="ended">This session has ended. Thank you!</p>
  <footer id="signals" hidden>
    <button type="button" data-signal="lost" data-t="lost">Lost here</button>
  </footer>
  <p class="privacy muted" data-t="privacy">Anonymous: no name or account. Your answers are shared only with the presenter.</p>
</main>
</body>
</html>`
}

export const joinScript = `(() => {
  const zh = /^zh/i.test(navigator.language || '')
  const text = zh ? {
    enterCode: '输入屏幕上的加入码', join: '加入', waiting: '等待下一道题。', ended: '本节互动已结束，谢谢参与！', lost: '这里没听懂',
    dontKnow: '我不会', unclearAsk: '这道题之前，哪部分最没听懂？', allClear: '都听懂了', unclearThanks: '谢谢！只有讲者能看到，可以随时改。', unclearSlide: '第 {n} 页',
    privacy: '匿名参与：不需要姓名或账号，回答只有讲者能看到。', connecting: '正在连接…', offline: '连接中断，正在重连…', notFound: '找不到这个加入码，请检查后重试。',
    open: '请选择一个答案，答题结束前可以修改。', closed: '答题已结束。', chosen: '已提交：{c}', correct: '正确答案：{c}', sent: '已发送 ✓', full: '本节人数已满。', slide: '第 {n} 页 · {t}',
  } : {
    enterCode: 'Enter the code on the screen', join: 'Join', waiting: 'Waiting for the next question.', ended: 'This session has ended. Thank you!', lost: 'Lost here',
    dontKnow: "I don't know", unclearAsk: 'Before this question, which part was least clear?', allClear: 'All clear', unclearThanks: 'Thanks. Only the presenter sees this; you can change it.', unclearSlide: 'Slide {n}',
    privacy: 'Anonymous: no name or account. Your answers are shared only with the presenter.', connecting: 'Connecting…', offline: 'Connection lost. Reconnecting…', notFound: 'That code was not found. Check it and try again.',
    open: 'Choose one answer. You can change it until the question closes.', closed: 'The question is closed.', chosen: 'Your answer: {c}', correct: 'Correct answer: {c}', sent: 'Sent ✓', full: 'This session is full.', slide: 'Slide {n} · {t}',
  }
  const t = (key, values = {}) => text[key].replace(/\\{(\\w)\\}/g, (_, name) => values[name] ?? '')
  const $ = id => document.getElementById(id)
  if (zh) document.documentElement.lang = 'zh-CN'
  document.querySelectorAll('[data-t]').forEach(element => { element.textContent = t(element.dataset.t) })

  const code = document.body.dataset.code
  if (!code) {
    $('join').hidden = false
    $('join').addEventListener('submit', event => {
      event.preventDefault()
      const value = $('code').value.trim().toUpperCase()
      if (/^[A-Z0-9]{6}$/.test(value)) location.href = '/j/' + value
    })
    return
  }

  let device = ''
  try { device = localStorage.getItem('marpora.live.device') || '' } catch {}
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(device)) {
    device = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')
    try { localStorage.setItem('marpora.live.device', device) } catch {}
  }

  let socket = null, state = null, attempts = 0, finished = false, opened = false
  const status = message => { $('status').textContent = message || '' }
  function send(message) { if (socket && socket.readyState === 1) socket.send(JSON.stringify(message)) }

  function render() {
    if (!state) return
    if (state.ended) return finish()
    $('session').hidden = false; $('signals').hidden = false
    $('title').textContent = state.title || 'Marpora'
    $('slide').textContent = state.slide && state.slide.title ? t('slide', { n: state.slide.index + 1, t: state.slide.title }) : ''
    const poll = state.poll
    $('poll').hidden = !poll; $('waiting').hidden = !!(poll && (poll.open || poll.revealed))
    if (!poll) return
    $('question').textContent = poll.question
    const total = poll.counts ? Object.values(poll.counts).reduce((a, b) => a + b, 0) : 0
    // Every question can be answered with "I don't know" instead of a guess.
    const choices = poll.options.concat([{ key: '?', text: t('dontKnow') }])
    $('options').replaceChildren(...choices.map(option => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = option.key === '?' ? 'option dont-know' : 'option'
      button.disabled = !poll.open
      button.setAttribute('aria-pressed', String(poll.mine === option.key))
      if (poll.revealed && poll.answer.includes(option.key)) button.classList.add('correct')
      const key = document.createElement('b'); key.textContent = option.key
      const label = document.createElement('span'); label.textContent = option.text
      button.append(key, label)
      if (poll.counts) {
        const share = total ? Math.round((poll.counts[option.key] || 0) / total * 100) : 0
        const bar = document.createElement('i'); bar.style.setProperty('--share', share + '%')
        const value = document.createElement('small'); value.textContent = share + '%'
        button.append(bar, value)
      }
      button.addEventListener('click', () => { send({ type: 'vote', poll: poll.id, choice: option.key }) })
      return button
    }))
    const lines = []
    lines.push(poll.open ? t('open') : t('closed'))
    if (poll.mine) lines.push(t('chosen', { c: poll.mine === '?' ? t('dontKnow') : poll.mine }))
    if (poll.revealed && poll.answer.length) lines.push(t('correct', { c: poll.answer.join(', ') }))
    $('pollStatus').textContent = lines.join('\\n')
    renderUnclear(poll)
  }

  // After the reveal: which slide since the previous question was least clear.
  function renderUnclear(poll) {
    const ask = poll.unclear
    $('unclear').hidden = !ask
    if (!ask) return
    const pick = (value, label, detail) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'unclear-choice' + (value === null ? ' all-clear' : '')
      button.setAttribute('aria-pressed', String(ask.chosen === (value === null ? 'clear' : value)))
      const name = document.createElement('span'); name.textContent = label
      button.append(name)
      if (detail) { const small = document.createElement('small'); small.textContent = detail; button.append(small) }
      button.addEventListener('click', () => { send({ type: 'unclear', poll: poll.id, slide: value }) })
      return button
    }
    $('unclearSlides').replaceChildren(
      ...ask.slides.map(slide => pick(slide.index, slide.title || t('unclearSlide', { n: slide.index + 1 }), slide.title ? t('unclearSlide', { n: slide.index + 1 }) : '')),
      pick(null, t('allClear'), ''),
    )
    $('unclearThanks').textContent = ask.chosen === null ? '' : t('unclearThanks')
  }

  function finish() {
    finished = true
    $('session').hidden = true; $('signals').hidden = true; $('ended').hidden = false; status('')
    if (socket) socket.close()
  }

  function connect() {
    if (finished) return
    status(attempts ? t('offline') : t('connecting'))
    const url = new URL('/api/sessions/' + code + '/join', location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const current = new WebSocket(url)
    socket = current
    current.onopen = () => { attempts = 0; opened = true; status(''); send({ type: 'hello', device }) }
    current.onmessage = event => {
      let message
      try { message = JSON.parse(event.data) } catch { return }
      if (message.type === 'state') { state = message; render() }
      if (message.type === 'signaled') {
        const button = document.querySelector('[data-signal="' + message.kind + '"]')
        if (button) { button.textContent = t('sent'); button.disabled = true; setTimeout(() => { button.textContent = t(message.kind); button.disabled = false }, 15000) }
      }
    }
    current.onclose = event => {
      if (socket !== current || finished) return
      if (event.code === 1000 && event.reason === 'ended') return finish()
      if (event.code === 4029) { status(t('full')); finished = true; return }
      if (!opened && attempts >= 2) { status(t('notFound')); $('join').hidden = false; $('code').value = code; return }
      setTimeout(connect, Math.min(10000, 500 * 2 ** attempts++))
    }
  }

  document.querySelectorAll('[data-signal]').forEach(button => button.addEventListener('click', () => send({ type: 'signal', kind: button.dataset.signal })))
  $('join').addEventListener('submit', event => {
    event.preventDefault()
    const value = $('code').value.trim().toUpperCase()
    if (/^[A-Z0-9]{6}$/.test(value)) location.href = '/j/' + value
  })
  document.addEventListener('visibilitychange', () => { if (!document.hidden && (!socket || socket.readyState > 1) && !finished) { attempts = 0; connect() } })
  connect()
})()
`

export const joinStyle = `:root{--bg:#f6f7f9;--card:#fff;--ink:#1d232d;--muted:#5d6675;--line:#d9dde4;--accent:#2855c5;--accent-soft:#e6ecfa;--ok:#1f7a4d;--ok-soft:#e3f3ea;color-scheme:light dark}
@media(prefers-color-scheme:dark){:root{--bg:#12161d;--card:#1b212b;--ink:#eef1f5;--muted:#a3acb9;--line:#2d3542;--accent:#7ea2ff;--accent-soft:#25314b;--ok:#6fd39f;--ok-soft:#1d3a2c}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
main{max-width:560px;margin:0 auto;padding:16px 16px calc(24px + env(safe-area-inset-bottom));min-height:100vh;display:flex;flex-direction:column;gap:16px}
header{display:flex;justify-content:space-between;align-items:center;gap:12px;font-size:14px}header span{color:var(--muted)}
h1{font-size:20px;line-height:1.3;margin:0}h2{font-size:22px;line-height:1.35;margin:8px 0 14px}.muted{color:var(--muted);font-size:14px;margin:4px 0}#pollStatus{white-space:pre-line;margin-top:12px}
form{display:flex;flex-direction:column;gap:12px;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:20px}
input{font:600 28px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.2em;text-transform:uppercase;text-align:center;padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink);width:100%}
button{font:inherit;color:inherit;cursor:pointer;border-radius:10px;border:1px solid var(--line);background:var(--card);min-height:48px;padding:10px 14px}
button:focus-visible,input:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
form button{background:var(--accent);border-color:var(--accent);color:#fff;font-weight:600}
#session{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px}
#options{display:flex;flex-direction:column;gap:10px}
.option{position:relative;display:grid;grid-template-columns:32px 1fr auto;align-items:center;gap:10px;text-align:left;overflow:hidden}
.option b{position:relative;z-index:1;display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:var(--accent-soft);color:var(--accent)}
.option span{position:relative;z-index:1}.option small{position:relative;z-index:1;color:var(--muted);font-variant-numeric:tabular-nums}
.option i{position:absolute;inset:0 auto 0 0;width:var(--share);background:var(--accent-soft);opacity:.7}
.option[aria-pressed=true]{border-color:var(--accent);box-shadow:inset 0 0 0 2px var(--accent)}
.option[aria-pressed=true] b{background:var(--accent);color:#fff}
.option.correct{border-color:var(--ok);box-shadow:inset 0 0 0 2px var(--ok)}.option.correct b{background:var(--ok);color:#fff}
.option:disabled{cursor:default;opacity:1}
.option.dont-know{border-style:dashed}.option.dont-know b{background:transparent;color:var(--muted)}
#unclear{margin-top:18px;padding-top:16px;border-top:1px solid var(--line)}
#unclear h3{font-size:17px;line-height:1.4;margin:0 0 12px}
#unclearSlides{display:flex;flex-direction:column;gap:8px}
.unclear-choice{display:flex;justify-content:space-between;align-items:center;gap:12px;text-align:left;min-height:44px}
.unclear-choice small{color:var(--muted);flex:none}
.unclear-choice.all-clear{border-style:dashed}
.unclear-choice[aria-pressed=true]{border-color:var(--accent);box-shadow:inset 0 0 0 2px var(--accent)}
#ended{font-size:18px;text-align:center;padding:32px 0}
footer{display:grid;gap:12px;margin-top:auto}
footer button{font-weight:600;min-height:56px}footer button:disabled{color:var(--muted)}
.privacy{text-align:center;font-size:12px}
[hidden]{display:none!important}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
`
