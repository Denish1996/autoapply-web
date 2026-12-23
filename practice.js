document.getElementById('preview').onclick = () => AutoApplyEngine(new URL('./bridge.html',location.href).href);
document.getElementById('form').onsubmit = event => {
  event.preventDefault();
  const done = document.createElement('h1');
  done.textContent = 'Thank you for applying';
  const note = document.createElement('p');
  note.textContent = 'This was only practice. No application was sent. You can close this tab.';
  document.getElementById('practice').replaceChildren(done,note);
};
