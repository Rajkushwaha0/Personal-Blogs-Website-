import type { Post } from '../../types/post'

const img = 'blog/streaming-llm-tokens-without-melting-your-servers'

export const llmStreamingBackpressurePost: Post = {
  slug: 'streaming-llm-tokens-without-melting-your-servers',
  title: 'The 500-User Launch That Melted Our Servers: The Truth Behind LLM Streaming',
  date: '2026-08-29',
  excerpt:
    'On localhost, our AI chat felt instant. On launch day with 500 users, our server ran out of memory and crashed. A post-mortem of how token streaming works, where it broke, and how we fixed it.',
  status: 'published',
  tags: ['ai', 'llm', 'streaming', 'nodejs', 'system-design', 'architecture'],
  content: [
    {
      type: 'paragraph',
      text: 'Have you ever noticed what happens when you ask ChatGPT a long question?',
    },
    {
      type: 'paragraph',
      text: 'It does not make you stare at a blank screen for 30 seconds while it writes an entire essay. Instead, words appear one by one, like someone is typing directly onto your screen in real time.',
    },
    {
      type: 'paragraph',
      text: 'In software engineering, that is called "token streaming." It is the difference between an app that feels fast and alive, versus an app that feels broken and frozen.',
    },
    {
      type: 'paragraph',
      text: 'A few months ago, we decided to add that exact feature to our AI platform. On localhost, it felt like pure magic. Ten lines of code, instant typewriter effect, zero lag.',
    },
    {
      type: 'paragraph',
      text: 'Then we launched to 500 users. Within two minutes, our server memory spiked to 3.8 GB, connections stalled, and our entire backend collapsed.',
    },
    {
      type: 'callout',
      title: 'How to read this',
      text: 'This is not an introductory tutorial on how to call an AI SDK. It is an investigation into what happens to HTTP connections, TCP sockets, and memory buffers when 500 users stream tokens concurrently.',
    },
    {
      type: 'diagram',
      id: 'llm-localhost-vs-production',
      caption:
        'Localhost hides concurrency. In production, 500 open sockets hold memory and file descriptors hostage for 45 seconds at a time.',
    },

    {
      type: 'heading',
      text: 'Why everyone wants streaming',
    },
    {
      type: 'paragraph',
      text: 'To understand why our server crashed, you first need to see how standard web applications work versus how AI applications work.',
    },
    {
      type: 'paragraph',
      text: 'In a standard web app (like fetching a profile or saving a cart), your browser asks for data, the server answers in 50 milliseconds, and the connection immediately closes. It is like ordering a coffee: you pay, you grab your cup, and you walk away. The server is instantly free to help the next customer.',
    },
    {
      type: 'paragraph',
      text: 'AI models do not work like that. If you ask an LLM to explain a complex topic, it takes 30 to 45 seconds to generate the full answer. If you use the standard approach, your user stares at a spinning loading wheel for 45 seconds wondering if their Wi-Fi died.',
    },
    {
      type: 'paragraph',
      text: 'So instead of waiting for the full answer, we stream: as soon as the AI generates word #1, we push it to the browser. Then word #2. Then word #3.',
    },
    {
      type: 'list',
      items: [
        'Standard request: Takes 50ms. Connection closes immediately.',
        'Streaming AI request: Takes 45,000ms (45s). The phone and server stay connected the entire time.',
      ],
    },
    {
      type: 'paragraph',
      text: 'That single difference is where all the danger hides.',
    },

    {
      type: 'heading',
      text: 'The 25-second freeze in staging',
    },
    {
      type: 'paragraph',
      text: 'We wrote our streaming code using Server-Sent Events (SSE). On our laptops, it was flawless. We pushed the code to our staging server to test it in a real cloud environment.',
    },
    {
      type: 'paragraph',
      text: 'We opened our phones, typed a prompt, and hit enter.',
    },
    {
      type: 'paragraph',
      text: 'Nothing happened. No typewriter effect. The screen sat completely blank for 25 seconds. Then suddenly — BAM! The entire 500-word answer dumped onto the screen all at once.',
    },
    {
      type: 'paragraph',
      text: 'Why was it streaming on localhost, but buffering in the cloud?',
    },
    {
      type: 'callout',
      title: 'The Middleman Problem (NGINX / Reverse Proxies)',
      text: 'In production, your backend server does not talk directly to the internet. A reverse proxy router (like NGINX, Cloudflare, or an AWS ALB) sits in front to shield your app and distribute incoming traffic.',
    },
    {
      type: 'paragraph',
      text: 'By default, this middleman is programmed to optimize network bandwidth. It assumes: "Why waste network overhead sending tiny 3-letter words one by one? Let me wait until I have a big 4KB buffer of text, and then I will send it all together."',
    },
    {
      type: 'paragraph',
      text: 'Without knowing it, our proxy middleman was catching every streamed word, holding it in a bucket, and destroying the live streaming experience.',
    },
    {
      type: 'diagram',
      id: 'llm-proxy-buffering',
      caption:
        'The Middleman Problem. Proxies buffer small chunks to optimize bandwidth, turning your real-time stream into a delayed batch dump.',
    },
    {
      type: 'interactive',
      id: 'proxy-buffer',
      caption:
        'Watch LLM → Proxy → Browser. With buffering on, the browser stays empty until the proxy dumps everything.',
    },
    {
      type: 'paragraph',
      text: 'To fix this, we had to explicitly instruct the reverse proxy: "Do not hold these words. Let them pass through immediately."',
    },
    {
      type: 'callout',
      tone: 'warning',
      title: 'X-Accel-Buffering is an NGINX header',
      text: 'It only tells NGINX to stop buffering that response. Other layers have their own switches: Cloudflare and some CDNs buffer unless the response is a proper `text/event-stream` and compression is off, and an AWS ALB has an idle timeout (60 seconds by default) that will cut a quiet stream. Every hop between the app and the browser needs to be checked, not just the first one.',
    },
    {
      type: 'code',
      language: 'typescript',
      caption: 'Express / Fastify streaming handler with anti-buffering header',
      code: `app.post('/api/chat', async (req, res) => {
  // 1. Tell the browser we are streaming text events
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')

  // 2. Tell the NGINX / Cloudflare middleman NOT to buffer chunks!
  res.setHeader('X-Accel-Buffering', 'no')

  // Flush headers immediately so the stream starts flowing
  res.flushHeaders()
  // ...
})`,
    },

    {
      type: 'heading',
      text: 'Launch day: when 500 users showed up',
    },
    {
      type: 'paragraph',
      text: 'The proxy fix worked! We tested with 10 people in the office. Smooth typewriter text. Instant response. We were thrilled.',
    },
    {
      type: 'paragraph',
      text: 'At 11:00 AM, our launch went live. Traffic climbed quickly: 50 users, 150 users, then 500 simultaneous users all asking questions at the same time.',
    },
    {
      type: 'paragraph',
      text: 'At 11:04 AM, our monitoring dashboard turned blood red.',
    },
    {
      type: 'paragraph',
      text: 'Our server memory was normally around 200 megabytes. Suddenly, it was at 1.5 gigabytes. Thirty seconds later, 2.8 gigabytes. At 3.8 gigabytes, our server ran out of memory and the operating system violently terminated the container: Exit Code 137 (OOM Killed).',
    },
    {
      type: 'paragraph',
      text: 'The entire site went dark.',
    },
    {
      type: 'diagram',
      id: 'llm-backpressure-flow',
      caption:
        'The firehose vs the straw. When the AI produces faster than a slow phone can consume, the unsent chunks queue up in your Node.js process, not in the network.',
    },

    {
      type: 'heading',
      text: 'The firehose and the straw: understanding backpressure',
    },
    {
      type: 'paragraph',
      text: 'Here is what nobody tells you about streaming: not all internet connections are equal.',
    },
    {
      type: 'paragraph',
      text: 'The AI model (like OpenAI or an internal cluster) is a firehose. It generates tokens at 80 words per second. But some of your users are on a subway train with weak 3G cellular data. Their phone can only receive 10 words per second.',
    },
    {
      type: 'paragraph',
      text: 'Ask yourself: Where do the other 70 words per second go while the user is slowly catching up?',
    },
    {
      type: 'paragraph',
      text: 'If your backend code blindly reads from the AI and writes to the user, the server has to hold those unsent words somewhere. The operating system only buffers a small, fixed amount per socket, so the rest queues inside your Node.js process, in user-space memory. One queue per slow connection, and nothing limits how long it can grow.',
    },
    {
      type: 'paragraph',
      text: 'Be careful with the arithmetic here. The raw words are tiny: a few hundred kilobytes of text per slow connection at most. What hurts is everything attached to them. Every queued write carries its SSE framing, a JSON wrapper, a callback and request bookkeeping, and every slow request also keeps whatever else you hold per connection: SDK stream buffers, accumulated response strings, log objects. Multiply that by hundreds of sockets that never catch up, with nothing bounding any of them, and the heap only goes one way. Backpressure bounds the one part you control: how much each socket is allowed to queue.',
    },
    {
      type: 'callout',
      tone: 'tip',
      title: 'Measure before you blame the buffer',
      text: 'Take a heap snapshot (or run with `--heapsnapshot-signal=SIGUSR2`) under load and look at what actually dominates. In our case the unbounded per-connection queues were the growth path, but the exact split between text, framing and SDK buffers is something to verify in your own system rather than assume.',
    },
    {
      type: 'callout',
      title: 'The Concept: Backpressure',
      text: 'Backpressure is a simple engineering principle: if the receiver cannot consume data fast enough, the producer must pause until the buffer clears.',
    },
    {
      type: 'paragraph',
      text: 'How we solved it: In Node.js, `res.write()` tells you if the network buffer is full by returning `false`. When it returns `false`, we pause the AI stream and wait for the `drain` event before asking for more words:',
    },
    {
      type: 'code',
      language: 'typescript',
      caption: 'Backpressure-aware streaming loop',
      code: `// Resolves when the socket has room again OR the client has gone away.
// Waiting on 'drain' alone can hang forever if the client disconnects.
function waitForDrain(res: Response) {
  return new Promise<void>((resolve) => {
    const done = () => {
      res.off('drain', done)
      res.off('close', done)
      resolve()
    }
    res.once('drain', done)
    res.once('close', done)
  })
}

for await (const chunk of openAIStream) {
  if (res.destroyed) break // client already left

  const word = chunk.choices[0]?.delta?.content || ''
  if (!word) continue

  // Try to write word to the client
  const hasBufferSpace = res.write(\`data: \${JSON.stringify({ text: word })}\\n\\n\`)

  // BACKPRESSURE: If the user's network buffer is full, pause!
  if (!hasBufferSpace) {
    // Wait until the user has caught up before pulling more tokens
    await waitForDrain(res)
  }
}`,
    },
    {
      type: 'interactive',
      id: 'llm-backpressure',
      caption:
        'Run Steady or Spike traffic. Watch each connection lane fill, then turn on backpressure and stop billing on close.',
    },

    {
      type: 'heading',
      text: 'The ghost tabs burning our API credits',
    },
    {
      type: 'paragraph',
      text: 'Once we fixed backpressure, our memory dropped to a steady, calm 180 megabytes. The server stopped crashing. But three days later, our finance dashboard showed another alarming problem: our AI provider bill was 40% higher than projected.',
    },
    {
      type: 'paragraph',
      text: 'Where was all that money going?',
    },
    {
      type: 'paragraph',
      text: 'We traced the logs and found a very human behavior: a user asks a question, watches the first sentence stream in, realizes they made a typo, and immediately closes the browser tab or clicks "Cancel."',
    },
    {
      type: 'paragraph',
      text: 'To the user, the interaction is over. But on our backend server, our loop was still running in the background! It was still happily downloading the remaining 2,000 words from the AI provider and paying for every single token, only to throw them into an abandoned, dead socket.',
    },
    {
      type: 'image',
      src: `${img}/ghost-tab-billing-leak.webp`,
      alt: 'Infographic showing the ghost tab problem where closing a browser tab leaves the backend loop running and burning API money, compared to AbortController immediately terminating the upstream stream',
      caption:
        'The Ghost Tab Leak. When users close their tab after a typo, naive loops keep pulling tokens in the background, burning thousands of dollars on abandoned generation.',
    },
    {
      type: 'callout',
      title: 'The Fix: AbortController',
      text: 'Whenever a user closes their tab or navigates away, the connection closes. You must wire that to an AbortController so the server immediately tells the AI: "Stop! The user left!" Listen on the response (`res.on("close")`) and check `res.writableFinished`. On modern Node the request stream can emit `close` as soon as the body has been read, which is not the same as the client leaving.',
    },
    {
      type: 'code',
      language: 'typescript',
      caption: 'Hooking tab closures to immediate AI cancellation',
      code: `app.post('/api/chat', async (req, res) => {
  const abortController = new AbortController()

  // Detect when the user closes their browser tab or navigates away.
  // Use the RESPONSE's 'close' event, and ignore the normal end of a finished stream.
  res.on('close', () => {
    if (!res.writableFinished) {
      console.log('User closed tab! Cancelling AI generation immediately...')
      abortController.abort() // Stops the AI model and saves your money!
    }
  })

  try {
    const stream = await openai.chat.completions.create(
      {
        model: 'gpt-4o',
        messages: [{ role: 'user', content: req.body.prompt }],
        stream: true,
      },
      { signal: abortController.signal } // Pass the cancellation signal
    )

    for await (const chunk of stream) {
      const word = chunk.choices[0]?.delta?.content || ''
      const ok = res.write(\`data: \${JSON.stringify({ text: word })}\\n\\n\`)
      if (!ok) {
        await waitForDrain(res)
      }
    }
  } catch (err: any) {
    if (err.name === 'AbortError') {
      // Clean cancellation, zero wasted dollars
    } else if (!res.headersSent) {
      res.status(500)
    }
  } finally {
    res.end()
  }
})`,
    },

    {
      type: 'heading',
      text: 'Keeping a 45-second stream alive',
    },
    {
      type: 'paragraph',
      text: 'The last row of the table below is the one that bites after everything else is fixed. A stream that goes quiet for a while looks idle to every proxy, load balancer and mobile network between you and the browser, and idle connections get cut. A long generation, or a model that pauses to think, can easily exceed a default read timeout.',
    },
    {
      type: 'code',
      language: 'typescript',
      caption: 'SSE heartbeat: a comment line every 15 seconds keeps the connection from looking idle',
      code: `// Lines starting with ":" are SSE comments. The browser ignores them,
// but proxies and load balancers see traffic and keep the socket open.
const heartbeat = setInterval(() => {
  res.write(': ping\\n\\n')
}, 15_000)

res.on('close', () => clearInterval(heartbeat))`,
    },
    {
      type: 'code',
      language: 'text',
      caption: 'NGINX: let a long stream through without buffering or timing out',
      code: `location /api/chat {
  proxy_pass http://app;
  proxy_http_version 1.1;
  proxy_set_header Connection '';
  proxy_buffering off;        # same effect as X-Accel-Buffering: no
  proxy_read_timeout 120s;    # must be longer than your slowest generation
}`,
    },
    {
      type: 'paragraph',
      text: 'Match every hop: the proxy read timeout, the load balancer idle timeout and the heartbeat interval should all agree, with the heartbeat comfortably shorter than the smallest timeout in the chain.',
    },

    {
      type: 'heading',
      text: 'The 4 lessons every backend engineer needs to know',
    },
    {
      type: 'paragraph',
      text: 'If you are building any AI product that uses streaming today, keep this mental model in your pocket:',
    },
    {
      type: 'table',
      headers: ['Failure Scenario', 'What Actually Happened', 'The Engineering Solution'],
      rows: [
        [
          'The 25-Second Freeze',
          'Reverse proxy (NGINX/Cloudflare) was buffering small token chunks',
          'Send X-Accel-Buffering: no to tell the proxy to let words flow immediately',
        ],
        [
          'The 3.8GB Memory Crash',
          'Fast AI poured tokens faster than slow mobile users could consume, and every slow socket queued without limit',
          'Listen to res.write() and wait for the drain event, or close (Backpressure)',
        ],
        [
          'The Runaway AI Bill',
          'Users closed tabs, but the server kept generating tokens for ghosts',
          'Hook res.on("close") to an AbortController to cut upstream API calls',
        ],
        [
          'Dropped Connections',
          'Long-lived 45s sockets timed out on default proxy settings',
          'Raise the proxy read timeout and send a periodic SSE ": ping" comment (see the heartbeat section above)',
        ],
      ],
      caption: 'The four hidden operational problems of LLM streaming and how to solve them.',
    },

    {
      type: 'heading',
      text: 'Final thoughts',
    },
    {
      type: 'paragraph',
      text: 'In the era of AI, it is very easy to write demo code. You import an SDK, pass an API key, and watch things work on your machine.',
    },
    {
      type: 'paragraph',
      text: 'Real engineering is what happens between your demo and 500 real humans on unpredictable mobile networks. When you understand how networks buffer data, how streams apply backpressure, and how to protect your server memory, you move from someone who just uses AI APIs to someone who builds systems that stay online when it matters most.',
    },
  ],
}
