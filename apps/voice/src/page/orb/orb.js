const orb = document.querySelector('.orb');
const glow = document.querySelector('.glow');
const ring = document.querySelector('.ring');

/**
 * Eara's look: the orb breathes while listening, swells with Eara's voice, and a light
 * circles it while Eara looks something up. Drawn frame by frame, because CSS transitions
 * can stall in the bot's browser.
 */
export function animateOrb(view, loudness) {
  let voice = 0;
  let thinking = 0;

  const draw = (now) => {
    const speaking = view.state === 'speaking';
    const loud = speaking ? loudness() : 0;
    voice = ease(voice, loud, loud > voice ? 0.5 : 0.15);
    thinking = ease(thinking, view.thinking === 'true' && !speaking ? 1 : 0, 0.08);

    const breath = Math.sin(now / 1400) * 0.025;
    const dim = view.state === 'ducked' ? 0.6 : 1;
    orb.style.transform = `scale(${1 + breath + voice * 0.14})`;
    glow.style.transform = `scale(${1 + breath * 1.5 + voice * 0.3})`;
    glow.style.opacity = String((0.45 + voice * 0.5 + thinking * 0.15) * dim);
    ring.style.transform = `rotate(${(now / 4) % 360}deg)`;
    ring.style.opacity = String(thinking);
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}

const ease = (from, to, speed) => from + (to - from) * speed;
