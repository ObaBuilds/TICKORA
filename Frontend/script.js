const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
function toast(msg) { let t = $('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.append(t) } t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2500) }
// mood chips
$$('.chips .chip').forEach(c => c.addEventListener('click', () => { $$('.chips .chip').forEach(x => x.classList.remove('active')); c.classList.add('active'); const m = c.dataset.mood; $$('.event').forEach(e => e.classList.toggle('hidden', m !== 'all' && e.dataset.mood !== m)) }));
// search
const sf = $('#searchForm'); if (sf) sf.addEventListener('submit', e => { e.preventDefault(); const q = $('#q').value.toLowerCase().trim(); let n = 0; $$('.event').forEach(ev => { const hit = !q || ev.textContent.toLowerCase().includes(q); ev.classList.toggle('hidden', !hit); if (hit) n++ }); toast(n ? `${n} event${n > 1 ? 's' : ''} found` : 'No events match. Try another search.') });
// subscribe
const sub = $('#subForm'); if (sub) sub.addEventListener('submit', e => { e.preventDefault(); toast('Subscribed. Check your inbox.'); sub.reset() });
// hero dots
const dots = $$('.dots button'); if (dots.length) { let i = 0; const go = n => { dots.forEach((d, k) => d.classList.toggle('on', k === n)); i = n }; dots.forEach((d, k) => d.addEventListener('click', () => go(k))); setInterval(() => go((i + 1) % dots.length), 3500) }
// payment
const PRICE = 15000, FEE = 1500;
$$('.pay').forEach(p => p.addEventListener('click', () => { $$('.pay').forEach(x => x.classList.remove('sel')); p.classList.add('sel'); $('#cardField').hidden = p.dataset.m !== 'card' }));
const qty = $('#qty'); if (qty) { const calc = () => { const n = +qty.value, t = n * PRICE + FEE, f = v => '₦' + v.toLocaleString('en-NG'); $('#tPrice').textContent = f(n * PRICE); $$('.tTotal').forEach(x => x.textContent = f(t)); $$('.tQty').forEach(x => x.textContent = '× ' + n) }; qty.addEventListener('change', calc); calc() }
const card = $('#card'); if (card) card.addEventListener('input', () => { card.value = card.value.replace(/\D/g, '').slice(0, 16).replace(/(.{4})/g, '$1 ').trim() });
const cvv = $('#cvv'); if (cvv) cvv.addEventListener('input', () => { cvv.value = cvv.value.replace(/\D/g, '').slice(0, 3) });
const done = $('#complete'); if (done) done.addEventListener('click', () => {
    const m = $('.pay.sel').dataset.m;
    if (m === 'card' && card.value.replace(/\s/g, '').length < 16) { card.focus(); return toast('Enter a valid 16-digit card number.') }
    if (m === 'card' && (!cvv || cvv.value.length !== 3)) { if (cvv) cvv.focus(); return toast('Enter a valid 3-digit CVV.') }
    toast('Booking confirmed. Your tickets are ready.');
    setTimeout(() => { window.location.href = 'attendee-dashboard.html' }, 1300);
});
