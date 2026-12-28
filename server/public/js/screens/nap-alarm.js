/**
 * 115-1 CPD Project | Bloomorrow
 * The sound at the end of a nap. Browsers only allow sound after a tap, so
 * unlockAlarm() runs when the nap button is pressed.
 */
let audio = null;
let lastRing = 0;

export function unlockAlarm() {
  audio ??= new AudioContext();
  audio.resume();
}

/** Called every frame while the nap is over: two short beeps every 2 seconds. */
export function ringAlarm() {
  if (Date.now() - lastRing < 2000) return;
  lastRing = Date.now();
  navigator.vibrate?.(200);
  if (!audio) return;
  for (const delay of [0, 0.25]) {
    const beep = audio.createOscillator(), volume = audio.createGain();
    beep.type = 'square';
    beep.frequency.value = 880;
    volume.gain.value = 0.08;
    beep.connect(volume).connect(audio.destination);
    beep.start(audio.currentTime + delay);
    beep.stop(audio.currentTime + delay + 0.15);
  }
}
