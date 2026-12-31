// Mock posts in the two layouts X serves: the older one marked with
// data-testid, and the one from December 2026 with none, where a post is
// div[role=article][data-href] and its parts carry ids ending in -author,
// -time, -text, -social, -promoted and -attachments.
//
// Both functions are also sent into pages as source (toString), so they use
// nothing from outside but pic().
//   o: { rt: 'Name' (reposted by), ad, tr: 'translation', video, photos: [colors] | [src], quote: 'text' }

export const pic = (c) =>
  c.startsWith('data:') ? c
    : 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="${c}"/></svg>`);

export function oldTweet(id, handle, name, text, o = {}) {
  return `
    <div data-testid="cellInnerDiv"><article data-testid="tweet" role="article">
      ${o.rt ? '<span data-testid="socialContext">' + o.rt + ' reposted</span>' : ''}
      <div data-testid="Tweet-User-Avatar"><img src="${pic('#c33')}"></div>
      <div data-testid="User-Name"><a href="/${handle}"><span>${name}<img alt="🔥" src=""></span></a>
        <div><a href="/${handle}">@${handle}</a> · ${o.ad ? '<span>Ad</span>' : '<a href="/' + handle + '/status/' + id + '"><time datetime="2026-11-09T10:00:00.000Z">1h</time></a>'}</div></div>
      <div data-testid="tweetText"><span>${text}${o.tr ? '<font class="notranslate immersive-translate-target-wrapper"><br><font class="notranslate immersive-translate-target-translation-block-wrapper">' + o.tr + '</font></font>' : ''}</span></div>
      ${o.video ? '<div data-testid="videoPlayer"><video poster="' + pic('#933') + '#video_thumb"></video></div>' : ''}
      ${(o.photos || []).map((c) => '<a href="/' + handle + '/status/' + id + '/photo/1"><div data-testid="tweetPhoto"><img src="' + pic(c) + '"></div></a>').join('')}
      ${o.quote ? '<div role="link" tabindex="0"><div data-testid="User-Name"><div><span>Quoted Person</span></div><div><span>@qp</span><span>·</span><time>2h</time></div></div><a href="/q/status/999"><time datetime="x">2h</time></a><div data-testid="tweetText"><span>' + o.quote + '</span></div><div data-testid="tweetPhoto"><img src="' + pic('#000') + '"></div></div>' : ''}
    </article></div>`;
}

export function newTweet(id, handle, name, text, o = {}) {
  const r = `_r_${id}_`;
  const avatar = (h, c) => '<div class="x-avatar"><img alt="@' + h + '" src="' + pic(c) + '"></div>';
  return `
    <li><div role="article" tabindex="0" data-href="/${handle}/status/${id}"
        aria-labelledby="${r}-promoted ${r}-social ${r}-author ${r}-time ${r}-text ${r}-attachments">
      <article role="none">
        ${o.rt ? '<div id="' + r + '-social"><span><svg></svg></span><div><a href="/rt">' + o.rt + ' reposted</a></div></div>' : ''}
        <div><div data-post-avatar="true"><div></div></div>
          <div data-anchor-to-hovered-child="">
            <a href="/${handle}">${avatar(handle, '#c33')}</a>
            <div id="${r}-author"><span><a href="/${handle}"><div dir="auto">${name}<img alt="🔥" src=""></div></a></span>
              <span><a href="/${handle}"><span dir="ltr">@${handle}</span></a></span></div>
          </div>
          ${o.ad ? '<a id="' + r + '-promoted" href="/' + handle + '">Ad</a>' : '<a id="' + r + '-time" href="/' + handle + '/status/' + id + '">1h</a>'}
          <div class="letterforms-chirp" dir="auto" lang="en"><span id="${r}-text"><span>${text}${o.tr ? '<font class="notranslate immersive-translate-target-wrapper"><br><font class="notranslate immersive-translate-target-translation-block-wrapper">' + o.tr + '</font></font>' : ''}</span></span> <button lang="en" type="button">Show more</button></div>
          <div id="${r}-attachments">
            ${o.video ? '<div aria-label="Video" role="group"><video poster="' + pic('#933') + '#video_thumb"></video><img alt="Video thumbnail" src="' + pic('#933') + '#video_thumb"><a href="/src/status/1">' + avatar('src', '#393') + '</a></div>' : ''}
            ${(o.photos || []).map((c, i) => '<a aria-label="Image" href="/' + handle + '/status/' + id + '/photo/' + (i + 1) + '"><img alt="Image" src="' + pic(c) + '"></a>').join('')}
            ${o.quote ? '<div data-slot="embedded-tweet-frame" role="link" tabindex="0" data-href="/qp/status/999"><a aria-hidden="true" href="/qp/status/999" tabindex="-1"></a><article><div data-anchor-to-hovered-child="">' + avatar('qp', '#333') + '<div><span><div dir="auto">Quoted Person</div></span><span><span dir="ltr">@qp</span></span></div></div><span><span id="_r_q' + id + '_">2h</span></span><div class="letterforms-chirp" dir="auto" lang="en"><span>' + o.quote + '</span></div><a href="/qp/status/999/photo/1"><img alt="Image" src="' + pic('#000') + '"></a></article></div>' : ''}
          </div>
        </div>
      </article>
    </div></li>`;
}

export const layouts = { new: newTweet, old: oldTweet };

// What the extension has stored, newest first. Each post has a key of its
// own, "post:<id>"; up to 0.2.1 they were one list under "items".
export async function storedPosts(sw) {
  const all = await sw.evaluate(() => chrome.storage.local.get(null));
  const posts = new Map((all.items || []).map((i) => [i.id, i]));
  for (const [k, v] of Object.entries(all)) if (k.startsWith('post:')) posts.set(v.id, v);
  return [...posts.values()].sort((a, b) => b.seenAt - a.seenAt);
}
