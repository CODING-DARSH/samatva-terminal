/**
 * BYOK Gemini API Key manager card inside Data Sources & Settings (#connections).
 * Keys are AES-256-GCM encrypted per Google account scope on Cloudflare D1 and never returned raw.
 */
import * as D from '/data.js';
import * as U from '/ui.js';

export async function renderByokGemini(ctx) {
  const host = ctx.root.querySelector('#byok-gemini');
  if (!host) return;
  try {
    const st = await D.api('byok/gemini');
    if (!ctx.valid()) return;
    host.innerHTML = U.card(
      'Gemini API Key (BYOK · Optional PDF Decoding)',
      '<div class="pad">' +
        (st.configured
          ? '<p><span class="pill good">Verified · Ending …' + U.esc(st.last4 || '****') + '</span>' +
            (st.updatedAt ? ' · Saved ' + U.esc(U.time(st.updatedAt)) : '') + '</p>' +
            '<p class="small muted">Used only by your Google account inside Filings &amp; peers to extract verbatim quotes from official concall and annual report PDFs.</p>' +
            '<div class="actions"><button type="button" id="byok-gemini-remove">Remove saved key</button></div>'
          : '<p><span class="pill">' + (st.ownerServerKeyAvailable ? 'Owner server key active' : 'Bring your own key') + '</span> ' +
            'Paste your own free Google AI Studio key to decode official Concall / Annual Report PDFs inside <strong>Filings &amp; peers</strong>. Other users never touch your quota.</p>' +
            '<form id="byok-gemini-form" class="actions">' +
            '<label>Gemini API Key<input name="apiKey" type="password" autocomplete="off" spellcheck="false" maxlength="200" placeholder="Paste your Gemini API key" required></label>' +
            '<button type="submit" class="primary">Verify &amp; save to my account</button></form>' +
            '<p>' + U.link('Get a free Gemini API key (Google AI Studio)', 'https://aistudio.google.com/apikey').html + '</p>') +
        '<p class="small muted">Encrypted with AES-256-GCM tied solely to your Google account ID. The raw key is never sent back to any browser.</p>' +
        '<div id="byok-gemini-result" role="status"></div></div>'
    );
    const out = host.querySelector('#byok-gemini-result');
    const form = host.querySelector('#byok-gemini-form');
    const rem = host.querySelector('#byok-gemini-remove');
    if (form) {
      form.onsubmit = async (ev) => {
        ev.preventDefault();
        const btn = form.querySelector('button');
        const apiKey = form.elements.apiKey.value.trim();
        form.elements.apiKey.value = '';
        btn.disabled = true;
        out.innerHTML = U.loading('Verifying Gemini API key with Google…');
        try {
          const saved = await D.api('byok/gemini', { method: 'POST', body: { apiKey } });
          if (ctx.valid()) {
            await renderByokGemini(ctx);
            if (saved?.warning) U.toast(saved.warning);
          }
        } catch (err) {
          if (ctx.valid()) out.innerHTML = U.error(err);
        } finally {
          btn.disabled = false;
        }
      };
    }
    if (rem) {
      rem.onclick = async () => {
        rem.disabled = true;
        try {
          await D.api('byok/gemini', { method: 'DELETE' });
          if (ctx.valid()) await renderByokGemini(ctx);
        } catch (err) {
          if (ctx.valid()) { out.innerHTML = U.error(err); rem.disabled = false; }
        }
      };
    }
  } catch (err) {
    if (ctx.valid() && !D.cancelled(err)) host.innerHTML = U.error(err);
  }
}
