const $ = (id) => document.getElementById(id), [question, value] = await window.ask.question();
$('q').textContent = question; $('v').value = value; $('v').focus(); $('v').select();
$('f').onsubmit = (e) => { e.preventDefault(); window.ask.answer($('v').value); }; $('no').onclick = () => window.ask.answer(null);
addEventListener('keydown', (e) => { if (e.key === 'Escape') window.ask.answer(null); });
