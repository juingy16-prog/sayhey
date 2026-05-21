const nickInput = document.getElementById('nick');
const roomInput = document.getElementById('room');
const joinBtn   = document.getElementById('joinBtn');

nickInput.addEventListener('keydown', e => { if (e.key === 'Enter') roomInput.focus(); });
roomInput.addEventListener('keydown', e => { if (e.key === 'Enter') join(); });
joinBtn.addEventListener('click', join);

function join() {
  const nick = nickInput.value.trim();
  const room = roomInput.value.trim().toUpperCase();

  if (!nick) { nickInput.focus(); return; }
  if (!room) { roomInput.focus(); return; }

  const params = new URLSearchParams({ room, nick });
  location.href = `room.html?${params}`;
}
