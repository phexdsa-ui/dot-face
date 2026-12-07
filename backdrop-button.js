// "Background" button for the live test pages: pick a picture or a video to
// put behind the dot face (src/plugins/backdrop.js); press again to remove it.
//
//   core.use(backdrop, { canvas });
//   addBackdropButton({ core });

export function addBackdropButton({ core, parent = null, button = null } = {}) {
  if (!button) {
    button = document.createElement('button');
    const host = parent ?? document.querySelector('#bar .row') ?? document.getElementById('bar');
    if (host) host.append(button);
    else {
      button.style.cssText = 'position:fixed; left:8px; bottom:40px; z-index:2;';
      document.body.append(button);
    }
  }
  button.title = 'A picture or video behind the face';
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*,video/*';
  input.hidden = true;
  button.after(input);

  let url = null;
  const show = (kind) => { button.textContent = `Background: ${kind === 'none' ? 'none' : kind === 'image' ? 'picture' : kind}`; };
  core.events.on('backdrop:changed', ({ kind }) => show(kind));
  show('none');

  button.onclick = () => {
    if (!url) return input.click();
    core.events.emit('backdrop:clear');
    URL.revokeObjectURL(url);
    url = null;
  };
  input.onchange = () => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(file);
    const kind = file.type.startsWith('video/') ? 'video' : 'image';
    core.events.emit('backdrop:set', { src: url, kind });
  };
  return button;
}
