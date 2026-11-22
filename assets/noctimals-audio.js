window.createNoctimalsSound = function createNoctimalsSound(button) {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  let context, master, surf, foam, buzz, wings;
  let enabled = false, inScene = true, nextUpdate = 0, nextCall = 0;
  let closeBird = null;

  function level(param, value, speed = .12) {
    param.setTargetAtTime(value, context.currentTime, speed);
  }

  function refreshVolume() {
    if (master) level(master.gain, enabled && inScene && !document.hidden ? .55 : 0);
  }

  function channel() {
    const gain = context.createGain();
    gain.gain.value = 0;
    const pan = context.createStereoPanner();
    gain.connect(pan).connect(master);
    return {gain, pan};
  }

  function noiseLayer(buffer, type, frequency) {
    const output = channel();
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = .65;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(filter).connect(output.gain);
    source.start();
    return output;
  }

  function initialize() {
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = 0;
    master.connect(context.destination);
    const buffer = context.createBuffer(1, context.sampleRate * 3, context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    surf = noiseLayer(buffer, 'lowpass', 285);
    foam = noiseLayer(buffer, 'bandpass', 1460);
    buzz = noiseLayer(buffer, 'bandpass', 480);
    wings = context.createOscillator();
    wings.type = 'triangle';
    const wingGain = context.createGain();
    wingGain.gain.value = .16;
    wings.connect(wingGain).connect(buzz.gain);
    wings.start();
  }

  button.disabled = !AudioContext;
  button.addEventListener('click', async () => {
    if (enabled) {
      enabled = false;
    } else {
      try {
        if (!context) initialize();
        await context.resume();
        enabled = true;
      } catch (error) {
        console.warn('Noctimals sound could not start', error);
        button.textContent = 'Sound unavailable';
        button.disabled = true;
        return;
      }
    }
    button.setAttribute('aria-pressed', String(enabled));
    button.textContent = enabled ? 'Sound on' : 'Sound off';
    refreshVolume();
  });
  document.addEventListener('visibilitychange', refreshVolume);

  function panTo(camera, sourceX, sourceZ) {
    const dx = sourceX - camera.position.x, dz = sourceZ - camera.position.z;
    const distance = Math.max(.1, Math.hypot(dx, dz));
    const right = camera.matrixWorld.elements;
    return Math.max(-1, Math.min(1, (dx * right[0] + dz * right[2]) / distance));
  }

  function nearest(camera, animals, radius) {
    let source = null, distance = radius;
    for (const animal of animals) {
      if (!animal) continue;
      const {root} = animal;
      const gap = camera.position.distanceTo(root.position);
      if (root.visible && gap < distance) {
        source = animal;
        distance = gap;
      }
    }
    return {source, distance};
  }

  function birdCall(pan, volume, migrant) {
    const output = context.createStereoPanner();
    output.pan.value = pan;
    output.connect(master);
    const peaks = migrant ? [1240, 1560, 1030] : [2440, 2840, 2540];
    const spacing = migrant ? .19 : .14;
    for (const [i, peak] of peaks.entries()) {
      const start = context.currentTime + i * spacing;
      const voice = context.createOscillator();
      const envelope = context.createGain();
      voice.type = 'triangle';
      voice.frequency.setValueAtTime(peak * .79, start);
      voice.frequency.exponentialRampToValueAtTime(peak, start + .033);
      voice.frequency.exponentialRampToValueAtTime(peak * .73, start + .105);
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(volume, start + .018);
      envelope.gain.exponentialRampToValueAtTime(.0001, start + .11);
      voice.connect(envelope).connect(output);
      voice.start(start);
      voice.stop(start + .125);
      voice.onended = () => {
        voice.disconnect();
        envelope.disconnect();
        if (i === 2) output.disconnect();
      };
    }
  }

  return {
    setScene(active) {
      inScene = active;
      refreshVolume();
    },
    update(camera, animals, migrant, shoreZ, shoreY, waveHeight, wavePhase, time) {
      if (!enabled || !inScene || document.hidden || time < nextUpdate) return;
      nextUpdate = time + .06;
      const listener = camera.position;
      const distance = Math.hypot(listener.y - shoreY, listener.z - shoreZ);
      const surfVolume = .035 + .31 / (1 + (distance / 20) ** 2);
      const wave = .48 + .52 * (.5 + .5 * Math.sin(wavePhase)) ** 2;
      const shorePan = panTo(camera, listener.x, shoreZ) * .46;
      level(surf.gain.gain, surfVolume * wave * (.8 + .12 * waveHeight));
      level(foam.gain.gain, surfVolume * wave ** 2 * .78);
      level(surf.pan.pan, shorePan);
      level(foam.pan.pan, shorePan);

      const insects = nearest(camera, animals.moths, 2.2);
      const firefly = nearest(camera, [animals.firefly], .42);
      const insect = firefly.source ? firefly : insects;
      if (insect.source) {
        const {x, z} = insect.source.root.position;
        const radius = firefly.source ? .42 : 2.2;
        level(buzz.gain.gain, (firefly.source ? .09 : .14) * (1 - insect.distance / radius) ** 2);
        level(wings.frequency, firefly.source ? 123 : 96);
        level(buzz.pan.pan, panTo(camera, x, z));
      } else {
        level(buzz.gain.gain, 0);
      }

      const passingBird = nearest(camera, [migrant], 30);
      const bird = passingBird.source ? passingBird : nearest(camera, animals.plovers, 30);
      if (bird.source !== closeBird) {
        closeBird = bird.source;
        nextCall = Math.min(nextCall, time + .55);
      }
      if (bird.source && time >= nextCall) {
        const {x, z} = bird.source.root.position;
        birdCall(panTo(camera, x, z), .022 * (1 - bird.distance / 30) ** 2 + .001, bird.source === migrant);
        nextCall = time + 5 + Math.random() * 5;
      }
    },
    get active() {
      return enabled && inScene && !document.hidden;
    },
  };
};
