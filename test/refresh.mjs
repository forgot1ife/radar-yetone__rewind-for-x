// Posts that are on screen only for a moment before something replaces them:
// a page reload, a timeline refresh, another view. Every one must be kept.
//   node test/refresh.mjs [new|old]   (needs Playwright with Chromium)
// KEEP_GOING=1 runs every check and lists the failures at the end.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pic, layouts, storedPosts } from './layouts.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const ext = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const failures = [];
async function check(name, fn) {
  try {
    await fn();
    console.log(`ok  ${name}`);
  } catch (e) {
    if (!process.env.KEEP_GOING) throw e;
    failures.push(name);
    console.log(`FAIL  ${name}: ${e.message.split('\n')[0]}`);
  }
}

const range = (from, n) => Array.from({ length: n }, (_, i) => String(from + i));

for (const layout of process.argv[2] ? [process.argv[2]] : Object.keys(layouts)) {
  console.log(`-- ${layout} layout`);
  const ctx = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1280, height: 800 },
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  });
  // body: a script that runs while the page is parsed; tail: markup after it.
  let body = '';
  let tail = '';
  const html = () => `<!doctype html><html><head><meta charset="utf-8"><style>
    body { margin: 0; background: #fff; } li { list-style: none; }
    [role="article"] { display: block; height: var(--h, 300px); overflow: hidden; box-sizing: border-box; }
  </style></head><body><main><div id="tl"></div></main><script>
    const pic = ${pic.toString()};
    window.tweet = ${layouts[layout].toString()};
    window.show = (...ids) => {
      document.getElementById('tl').innerHTML = ids.map((id) => tweet(id, 'u' + id, 'U' + id, 'post ' + id)).join('');
    };
    window.painted = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
    ${body}
  </script>${tail}</body></html>`;
  await ctx.route(/^https:\/\/x\.com\//, async (r) => {
    if (r.request().url().endsWith('/slow.js')) {
      await new Promise((ok) => setTimeout(ok, 1500));
      return r.fulfill({ contentType: 'text/javascript', body: '' }).catch(() => {});
    }
    return r.fulfill({ contentType: 'text/html', body: html() });
  });
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
  const errors = [];
  const newPage = async () => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    return p;
  };
  const page = await newPage();
  const open = async (p = page) => {
    body = '';
    tail = '';
    await p.goto('https://x.com/home');
    await p.waitForSelector('#x-rewind', { state: 'attached' });
  };
  const ids = async () => (await storedPosts(sw)).map((i) => i.id);
  const kept = async (...want) => {
    let missing;
    for (const end = Date.now() + 2500; ;) {
      const got = await ids();
      missing = want.filter((id) => !got.includes(id));
      if (!missing.length || Date.now() > end) break;
      await page.waitForTimeout(100);
    }
    assert.deepEqual(missing, [], 'missing');
  };

  await check('reload right after posts appear', async () => {
    await open();
    await Promise.all([
      page.waitForEvent('load'),
      page.evaluate(async () => {
        show('1101', '1102');
        await painted();
        setTimeout(() => location.reload(), 50);
      }),
    ]);
    await kept('1101', '1102');
  });

  await check('reload in the middle of scrolling', async () => {
    await open();
    const all = range(1200, 40);
    await Promise.all([
      page.waitForEvent('load'),
      page.evaluate(async (all) => {
        show(...all);
        for (let y = 0; y <= 40 * 300 - 800; y += 60) {
          scrollTo(0, y);
          await painted();
        }
        setTimeout(() => location.reload(), 30);
      }, all),
    ]);
    await kept(...all);
  });

  await check('timeline swapped a frame after it was drawn', async () => {
    await open();
    await page.evaluate(async () => {
      show('1301', '1302');
      await painted();
      await painted();
      show('1303');
      await painted();
      await painted();
      show('1304');
    });
    await kept('1301', '1302', '1303', '1304');
  });

  await check('first posts replaced while the page still loads', async () => {
    body = "show('1401', '1402'); setTimeout(() => show('1403'), 500);";
    tail = '<script src="https://x.com/slow.js"></script>';
    await page.goto('https://x.com/home');
    await kept('1401', '1402', '1403');
  });

  await check('tall posts, partly on screen', async () => {
    await open();
    // Scroll a post in from below until this much of it shows, and stop.
    const reveal = (id, height, px) => page.evaluate(async ([id, height, px]) => {
      document.body.style.setProperty('--h', `${height}px`);
      document.querySelector('main').style.padding = '900px 0 3000px';
      scrollTo(0, 0);
      show(id);
      for (let y = 100; y <= 100 + px; y += 10) {
        scrollTo(0, y);
        await painted();
      }
    }, [id, height, px]);
    await reveal('1501', 1000, 400);
    await reveal('1502', 6000, 700); // taller than seven screens
    await reveal('1503', 700, 60); // a sliver is not a post seen
    await kept('1501', '1502');
    assert.ok(!(await ids()).includes('1503'), 'a sliver does not count');
  });

  if (layout === 'new') {
    await check('an element reused for another post', async () => {
      await open();
      await page.evaluate(async () => {
        show('1601');
        await new Promise((r) => setTimeout(r, 1800));
        const el = document.querySelector('[role="article"]');
        const from = document.createElement('div');
        from.innerHTML = tweet('1602', 'u1602', 'U1602', 'post 1602');
        const next = from.querySelector('[role="article"]');
        el.replaceChildren(...next.childNodes);
        el.dataset.href = next.dataset.href;
      });
      await kept('1601', '1602');
      const post = (await storedPosts(sw)).find((i) => i.id === '1602');
      assert.equal(post.text, 'post 1602');
    });
  }

  await check('timeline refreshed behind a photo, then back to it', async () => {
    await open();
    await page.evaluate(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      history.pushState({}, '', '/u1/status/1/photo/1');
      show('1701', '1702');
      await wait(300);
      history.pushState({}, '', '/home');
      await wait(700);
      show('1703');
    });
    await kept('1701', '1702', '1703');
  });

  await check("a thread's posts stay out on the way back", async () => {
    await open();
    await page.evaluate(async () => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      history.pushState({}, '', '/u1/status/1');
      show('1751', '1752', '1753', '1754');
      await wait(300);
      history.pushState({}, '', '/home');
      for (let y = 20; y <= 200; y += 20) { // still there, and moving
        scrollTo(0, y);
        await painted();
      }
      show('1755');
    });
    await kept('1755');
    await page.waitForTimeout(1000);
    assert.deepEqual((await ids()).filter((id) => /^175[1-4]$/.test(id)), []);
  });

  await check('two tabs, one after the other', async () => {
    const other = await newPage();
    await open(other);
    await page.bringToFront();
    await open();
    await page.evaluate(() => show('1801'));
    await page.waitForTimeout(150);
    await other.bringToFront();
    await other.evaluate(() => show('1802'));
    await other.waitForTimeout(150);
    await other.close();
    await page.bringToFront();
    await kept('1801', '1802');
  });

  await check('a post seen before keeps its first time', async () => {
    const before = (await storedPosts(sw)).find((i) => i.id === '1703').seenAt;
    body = "show('1703');";
    await page.goto('https://x.com/home');
    await kept('1703');
    assert.equal((await storedPosts(sw)).find((i) => i.id === '1703').seenAt, before);
  });

  await check('clearing right after a post appears clears it', async () => {
    await open();
    await page.evaluate(() => show('1901'));
    await page.waitForTimeout(300);
    await page.locator('#x-rewind .fab').click();
    await page.locator('#x-rewind .clear').click();
    await page.locator('#x-rewind .clear').click();
    await page.waitForTimeout(2200);
    assert.deepEqual(await ids(), []);
  });

  await check('the list of 0.2.1 is split, and the oldest dropped past 3000', async () => {
    await page.goto('about:blank');
    await sw.evaluate(async () => {
      const now = Date.now();
      const items = Array.from({ length: 3000 }, (_, i) => ({
        id: String(500000 - i), url: `https://x.com/a/status/${500000 - i}`, handle: 'a', name: 'A', avatar: '',
        text: '很久以前看过的一条推文。'.repeat(20), quote: null, media: [], context: '', postedAt: '', seenAt: now - (i + 1) * 1000,
      }));
      await chrome.storage.local.set({ items });
      await splitItems();
    });
    const all = await sw.evaluate(() => chrome.storage.local.get(null));
    assert.equal(all.items, undefined);
    assert.equal(Object.keys(all).filter((k) => k.startsWith('post:')).length, 3000);
    await open();
    await page.evaluate(() => show('2001', '2002'));
    await kept('2001', '2002');
    await page.waitForTimeout(300);
    const got = await ids();
    assert.equal(got.length, 3000);
    assert.deepEqual(got.slice(0, 3).sort(), ['2001', '2002', '500000']);
    assert.ok(!got.includes('497001') && !got.includes('497002') && got.includes('497003'));
    await page.locator('#x-rewind .fab').click();
    assert.equal(await page.locator('#x-rewind .count').textContent(), '3000');
  });

  await check('no page errors', () => assert.deepEqual(errors, []));
  await ctx.close();
}
if (failures.length) {
  console.log(`${failures.length} failed`);
  process.exit(1);
}
console.log('all passed');
