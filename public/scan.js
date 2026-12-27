/* global jsQR */
// Reads ticket QR codes with the device camera. Browsers only allow the camera on
// https pages and on localhost, so elsewhere the desk falls back to typing codes.
const box = document.querySelector('[data-scanner]');
if (box && navigator.mediaDevices) {
  box.hidden = false;
  const video = box.querySelector('video');
  const button = box.querySelector('button');
  const result = document.querySelector('[data-scan-result]');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  let stream;
  let last = '';
  let lastSeen = 0;

  const say = (message, good) => {
    result.textContent = message;
    result.className = good ? 'notice' : 'problem';
  };

  const send = async (code) => {
    try {
      const res = await fetch(box.dataset.scanner, { method: 'POST', headers: { Accept: 'application/json' }, body: new URLSearchParams({ code }) });
      const data = await res.json();
      if (!res.ok) return say(data.error, false);
      say(data.message, !data.already);
      const row = document.querySelector(`[data-player="${data.id}"]`);
      if (row && !row.classList.contains('here')) {
        row.classList.add('here');
        row.querySelector('form').replaceWith('Here');
        const count = document.querySelector('[data-here-count]');
        count.textContent = Number(count.textContent) + 1;
      }
    } catch {
      say("That ticket wasn't saved. Check the connection, then scan it again.", false);
      last = '';
    }
  };

  const look = async () => {
    if (!stream) return;
    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      const scale = Math.min(1, 640 / video.videoWidth);
      canvas.width = video.videoWidth * scale;
      canvas.height = video.videoHeight * scale;
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
      const found = jsQR(data, width, height, { inversionAttempts: 'dontInvert' })?.data;
      if (found) {
        // Ignore the same ticket while it stays in front of the camera.
        const fresh = found !== last || Date.now() - lastSeen > 4000;
        last = found;
        lastSeen = Date.now();
        if (fresh) await send(found);
      }
    }
    setTimeout(look, 150);
  };

  button.addEventListener('click', async () => {
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
      stream = null;
      video.hidden = true;
      button.textContent = 'Turn on camera';
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    } catch {
      return say("The camera didn't start. Allow it in the browser's site settings, or type the code instead.", false);
    }
    video.srcObject = stream;
    video.hidden = false;
    await video.play();
    button.textContent = 'Turn off camera';
    look();
  });
}
