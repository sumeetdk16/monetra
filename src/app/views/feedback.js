// Feedback: ask for an app, or leave a note. For this draft notes are kept in
// this browser; wire FEEDBACK_URL to a form or issue tracker to send them.

import * as store from '../../shared/store.js';
import { APPS } from '../../shared/apps.js';
import { esc, date } from '../../shared/format.js';
import { toast } from '../ui.js';

export const FEEDBACK_URL = ''; // e.g. a GitHub "new issue" link, or a form

export function renderFeedback(root, { state, ui }) {
  const draft = ui.feedback; // outlives a repaint: a sync can land while you type
  const soon = APPS.filter((a) => !a.ready);
  root.innerHTML = `<div class="page narrow">
    <header class="view-head"><div><h1>Feedback</h1><p class="lede">Which app should Monetra read next? Anything confusing, broken or missing?</p></div></header>
    <form class="card settings-card" id="fb">
      <div class="set-row">
        <span class="text"><b>About</b><span>Pick an app, or leave it general.</span></span>
        <select id="fb-app"><option value="">General</option>${soon.map((a) => `<option value="${a.id}">Add ${esc(a.name)}</option>`).join('')}<option value="other">Another app</option></select>
      </div>
      <textarea id="fb-text" aria-label="Your note" placeholder="Tell us what you'd like to see" required>${esc(draft.text)}</textarea>
      <div class="row end"><span class="faint small grow">Notes stay in this browser for now.</span><button class="btn primary" type="submit">Save note</button></div>
    </form>
    ${state.requests.length ? `<h2 class="sect-title">Your notes</h2><ul class="notes">${state.requests.map((r) => `<li><span class="micro">${date(r.at)} · ${esc(r.about || 'General')}</span><p>${esc(r.text)}</p></li>`).join('')}</ul>` : ''}
  </div>`;

  const about = root.querySelector('#fb-app'), note = root.querySelector('#fb-text');
  about.value = draft.about;
  about.addEventListener('change', () => { draft.about = about.value; });
  note.addEventListener('input', () => { draft.text = note.value; });

  root.querySelector('#fb').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = note.value.trim();
    if (!text) return;
    const topic = about.value ? about.options[about.selectedIndex].text : '';
    const kept = { ...draft };
    Object.assign(draft, { about: '', text: '' }); // the save repaints this page, empty
    try {
      await store.addRequest({ about: topic, text });
    } catch (err) {
      Object.assign(draft, kept);
      return toast(`Could not save that note: ${err.message}`, { error: true });
    }
    if (FEEDBACK_URL) open(`${FEEDBACK_URL}${FEEDBACK_URL.includes('?') ? '&' : '?'}body=${encodeURIComponent(`${topic}\n\n${text}`)}`, '_blank');
    toast('Note saved.');
  });
}
