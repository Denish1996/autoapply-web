// Opens the panel on the page in front, shows what is open right now and holds the settings.
const $ = id => document.getElementById(id);
const ask = message => chrome.runtime.sendMessage({...message,from:'popup'});
const optional = {everywhere:['https://*/*'],gmail:['https://mail.google.com/*']};
const welcome = location.search === '?welcome';
document.body.classList.toggle('page',welcome || innerWidth > 420);
$('welcome').hidden = !welcome;
$('open').hidden = $('here').hidden = welcome || innerWidth > 420;

function button(label, press) {
  const item = document.createElement('button');
  item.type = 'button';
  item.textContent = label;
  item.onclick = press;
  return item;
}
function runRow(run) {
  const row = document.createElement('div');
  const text = document.createElement('div');
  const title = document.createElement('b');
  const status = document.createElement('small');
  row.className = run.parked ? 'run held' : 'run';
  title.textContent = run.title;
  status.textContent = `${run.company} · ${run.status}`;
  text.append(title,status);
  row.append(text,button('Show',() => ask({type:'show',id:run.id}).then(() => window.close())),
    button(run.guided ? 'Forget' : 'Stop',() => ask({type:'stop',id:run.id}).then(paint)));
  return row;
}
let first = true;
async function paint() {
  const state = await ask({type:'state'});
  // Open applications need the room. The settings are one press away then.
  if (first && innerWidth <= 420) $('settings').open = !state.runs.length;
  first = false;
  $('version').textContent = `v${state.version}`;
  $('everywhere').checked = state.everywhere;
  $('gmail').checked = state.gmail;
  $('alone').checked = state.alone;
  if (document.activeElement !== $('mode')) $('mode').value = state.panel;
  if (state.runs.length) $('runs').replaceChildren(...state.runs.map(runRow));
  else {
    const none = document.createElement('p');
    none.className = 'empty';
    none.textContent = 'None right now.';
    $('runs').replaceChildren(none);
  }
}
for (const [name,origins] of Object.entries(optional)) {
  $(name).onchange = async event => {
    const on = event.target.checked;
    $('problem').hidden = true;
    try {
      // The browser's own question can close this popup, so the choice is noted first.
      // It counts only together with the permission.
      if (name === 'gmail') ask({type:'gmail',on});
      if (on) await chrome.permissions.request({origins});
      else await chrome.permissions.remove({origins}).catch(() => {});
      await ask({type:'changed'});
    } catch (error) {
      $('problem').textContent = error.message;
      $('problem').hidden = false;
    }
    await paint();
  };
}
$('mode').onchange = event => ask({type:'panel',value:event.target.value});
$('alone').onchange = event => ask({type:'alone',on:event.target.checked});
$('panel').onclick = async () => {
  const reply = await ask({type:'here'});
  if (reply?.ok) return window.close();
  $('hereNote').textContent = reply?.error === 'auto' ? 'Autopilot is working on this page. Stop it below first.' : 'Open the page of a job or its application form first.';
};
$('site').onclick = () => ask({type:'open'}).then(() => window.close());
paint();
if (!welcome) setInterval(paint,2000);
