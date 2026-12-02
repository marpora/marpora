import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'

const source = name => fileURLToPath(new URL(`../src/${name}`, import.meta.url))
const origin = 'http://live.test'

function start() {
  return new Miniflare(convertV4MiniflareOptions({
    modulesRoot: fileURLToPath(new URL('../src/', import.meta.url)),
    modules: [{ type: 'ESModule', path: source('index.js') }, { type: 'ESModule', path: source('page.js') }],
    compatibilityDate: '2026-09-30',
    durableObjects: { SESSIONS: { className: 'LiveSession', useSQLite: true } },
  }))
}

/** Open a WebSocket and collect JSON messages; `next(predicate)` waits for one. */
async function connect(mf, path) {
  const response = await mf.dispatchFetch(`${origin}${path}`, { headers: { upgrade: 'websocket' } })
  assert.equal(response.status, 101)
  const socket = response.webSocket
  socket.accept()
  const messages = []
  const waiters = []
  let closed = null, cursor = 0
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data)
    messages.push(message)
    for (const waiter of [...waiters]) if (waiter.predicate(message)) { waiters.splice(waiters.indexOf(waiter), 1); cursor = messages.length; waiter.resolve(message) }
  })
  socket.addEventListener('close', event => { closed = { code: event.code, reason: event.reason }; for (const waiter of waiters.splice(0)) waiter.resolve(null) })
  return {
    send: message => socket.send(JSON.stringify(message)),
    close: () => socket.close(),
    get closed() { return closed },
    messages,
    next(predicate = () => true, timeout = 3000) {
      // Messages that arrived before this call still count, in order.
      const index = messages.findIndex((message, position) => position >= cursor && predicate(message))
      if (index >= 0) { cursor = index + 1; return Promise.resolve(messages[index]) }
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`timed out; last message: ${JSON.stringify(messages.at(-1))}`)), timeout)
        waiters.push({ predicate, resolve: value => { clearTimeout(timer); resolve(value) } })
      })
    },
  }
}

test('a full anonymous classroom session ends with a record keyed by slide', async () => {
  const mf = start()
  try {
    const created = await mf.dispatchFetch(`${origin}/api/sessions`, { method: 'POST', body: JSON.stringify({ title: 'Trees' }) })
    assert.equal(created.status, 201)
    assert.equal(created.headers.get('access-control-allow-origin'), '*')
    const { code, hostToken, joinUrl } = await created.json()
    assert.match(code, /^[A-Z0-9]{6}$/)
    assert.equal(joinUrl, `${origin}/j/${code}`)

    const page = await mf.dispatchFetch(`${origin}/j/${code}`)
    assert.equal(page.status, 200)
    assert.match(page.headers.get('content-security-policy'), /script-src 'self'/)
    assert.match(await page.text(), new RegExp(`data-code="${code}"`))
    assert.equal((await mf.dispatchFetch(`${origin}/j/${code.toLowerCase()}`, { redirect: 'manual' })).status, 302)

    const intruder = await connect(mf, `/api/sessions/${code}/host`)
    intruder.send({ type: 'auth', token: 'wrong' })
    await intruder.next(() => false, 2000).catch(() => {})
    assert.equal(intruder.closed?.code, 4003)

    const host = await connect(mf, `/api/sessions/${code}/host`)
    host.send({ type: 'auth', token: hostToken })
    assert.equal((await host.next(message => message.type === 'state')).participants, 0)
    host.send({ type: 'slide', index: 2, id: 's-quiz01', title: 'Which traversal?' })

    const alice = await connect(mf, `/api/sessions/${code}/join`)
    alice.send({ type: 'hello', device: 'device-alice-0001' })
    const first = await alice.next(message => message.type === 'state')
    assert.equal(first.title, 'Trees')
    assert.equal(first.slide.title, 'Which traversal?')
    assert.equal(first.poll, null)
    assert.equal((await host.next(message => message.participants === 1)).participants, 1)

    const bob = await connect(mf, `/api/sessions/${code}/join`)
    bob.send({ type: 'hello', device: 'device-bob-00002' })
    await bob.next(message => message.type === 'state')
    await host.next(message => message.participants === 2)

    host.send({ type: 'open', slide: 2, slideId: 's-quiz01', question: 'Leaves before parents?', options: [{ text: 'Pre-order' }, { text: 'In-order' }, { text: 'Post-order' }], answer: ['C'] })
    const poll = (await alice.next(message => message.poll?.open)).poll
    assert.deepEqual(poll.options.map(option => option.key), ['A', 'B', 'C'])
    assert.deepEqual(poll.answer, [], 'the answer stays hidden until revealed')
    assert.equal(poll.counts, null)

    alice.send({ type: 'vote', poll: poll.id, choice: 'B' })
    assert.equal((await alice.next(message => message.poll?.mine === 'B')).poll.mine, 'B')
    alice.send({ type: 'vote', poll: poll.id, choice: 'C' })
    await alice.next(message => message.poll?.mine === 'C')
    bob.send({ type: 'vote', poll: poll.id, choice: 'Z' })
    bob.send({ type: 'vote', poll: poll.id, choice: '?' })
    const counted = await host.next(message => message.poll?.responses === 2)
    assert.deepEqual(counted.poll.counts, { '?': 1, C: 1 }, '"I don\'t know" is a valid answer')
    bob.send({ type: 'vote', poll: poll.id, choice: 'A' })
    await host.next(message => message.poll?.counts.A === 1)

    bob.send({ type: 'signal', kind: 'lost' })
    assert.equal((await bob.next(message => message.type === 'signaled')).kind, 'lost')
    bob.send({ type: 'signal', kind: 'lost' })
    alice.send({ type: 'signal', kind: 'fast' })
    alice.send({ type: 'signal', kind: 'lost' })
    const signals = await host.next(message => message.signals?.lost === 2)
    assert.deepEqual(signals.signals, { lost: 2 }, 'only "lost here" remains; "too fast" is ignored')

    host.send({ type: 'close' })
    await bob.next(message => message.poll && !message.poll.open)
    bob.send({ type: 'vote', poll: poll.id, choice: 'C' })
    alice.send({ type: 'unclear', poll: poll.id, slide: 1 })
    host.send({ type: 'reveal', segment: [{ index: 0, id: 's-intro', title: 'Trees' }, { index: 1, id: 's-walk', title: 'Walking a tree' }, { index: 0, title: 'dup' }, { index: -1 }] })
    const revealed = (await bob.next(message => message.poll?.revealed)).poll
    assert.deepEqual(revealed.answer, ['C'])
    assert.deepEqual(revealed.counts, { A: 1, C: 1 }, 'votes after closing are ignored')
    assert.equal(revealed.mine, 'A')

    // After the reveal: which slide since the last question was least clear.
    assert.deepEqual(revealed.unclear, { slides: [{ index: 0, title: 'Trees' }, { index: 1, title: 'Walking a tree' }], chosen: null })
    bob.send({ type: 'unclear', poll: poll.id, slide: 1 })
    assert.equal((await bob.next(message => message.poll?.unclear?.chosen === 1)).poll.unclear.chosen, 1)
    alice.send({ type: 'unclear', poll: poll.id, slide: 7 })
    alice.send({ type: 'unclear', poll: poll.id, slide: null })
    assert.equal((await alice.next(message => message.poll?.unclear?.chosen === 'clear')).poll.unclear.chosen, 'clear')
    const unclear = (await host.next(message => message.poll?.unclear?.votes === 2)).poll.unclear
    assert.deepEqual(unclear.slides.map(slide => [slide.index, slide.count]), [[1, 1], [0, 0]])
    assert.equal(unclear.clear, 1)

    const denied = await mf.dispatchFetch(`${origin}/api/sessions/${code}/end`, { method: 'POST', headers: { authorization: 'Bearer nope' } })
    assert.equal(denied.status, 403)
    const ended = await mf.dispatchFetch(`${origin}/api/sessions/${code}/end`, { method: 'POST', headers: { authorization: `Bearer ${hostToken}` } })
    assert.equal(ended.status, 200)
    const record = await ended.json()
    assert.equal(record.version, 2)
    assert.equal(record.participants, 2)
    assert.equal(record.polls.length, 1)
    assert.equal(record.polls[0].slideId, 's-quiz01')
    assert.deepEqual(record.polls[0].counts, { A: 1, C: 1 })
    assert.deepEqual(record.polls[0].votes.map(vote => vote.participant).sort(), ['p1', 'p2'])
    assert.equal(record.signals.length, 2, 'the repeated signal inside the cooldown is dropped')
    assert.deepEqual(record.signals.map(signal => signal.slideId), ['s-quiz01', 's-quiz01'])
    assert.deepEqual(record.polls[0].unclear.slides.map(slide => slide.id), ['s-intro', 's-walk'])
    assert.deepEqual(record.polls[0].unclear.votes.map(vote => [vote.participant, vote.slide]).sort(), [['p1', null], ['p2', 1]])
    assert.ok(!JSON.stringify(record).includes('device-'), 'device tokens never leave the service')

    await alice.next(() => false, 1000).catch(() => {})
    assert.equal(alice.closed?.reason, 'ended')
    const again = await mf.dispatchFetch(`${origin}/api/sessions/${code}/end`, { method: 'POST', headers: { authorization: `Bearer ${hostToken}` } })
    assert.deepEqual(await again.json(), record)
    const late = await mf.dispatchFetch(`${origin}/api/sessions/${code}/join`, { headers: { upgrade: 'websocket' } })
    assert.equal(late.status, 410)
  } finally { await mf.dispose() }
})

test('unknown codes and plain requests are refused', async () => {
  const mf = start()
  try {
    assert.equal((await mf.dispatchFetch(`${origin}/api/sessions/ABCDEF/join`, { headers: { upgrade: 'websocket' } })).status, 404)
    assert.equal((await mf.dispatchFetch(`${origin}/api/sessions/ABCDEF/join`)).status, 426)
    assert.equal((await mf.dispatchFetch(`${origin}/api/sessions/abc/join`)).status, 404)
    assert.equal((await mf.dispatchFetch(`${origin}/`)).status, 200)
    assert.equal((await mf.dispatchFetch(`${origin}/api/sessions`, { method: 'OPTIONS' })).status, 204)
  } finally { await mf.dispose() }
})

test('the served student script is valid JavaScript', async () => {
  const { joinScript } = await import('../src/page.js')
  assert.doesNotThrow(() => new Function(joinScript))
})
