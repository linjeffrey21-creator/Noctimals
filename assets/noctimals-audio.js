window.createNoctimalsSound = function createNoctimalsSound(button) {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  let context, master, surf, foam, buzz, wings, wingbeat, sand, footfall;
  let enabled = Boolean(AudioContext), inScene = true, nextUpdate = 0, nextCall = 0;
  let closeBird = null;
  let nextBatCall = 0;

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

  function noiseLayer(buffer, type, frequency, flutter) {
    const output = channel();
    const filter = context.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = .65;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filtered=source.connect(filter);
    if(flutter)filtered.connect(flutter).connect(output.gain);
    else filtered.connect(output.gain);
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
    const flutter=context.createGain();
    flutter.gain.value=.57;
    buzz = noiseLayer(buffer, 'bandpass', 740, flutter);
    sand = noiseLayer(buffer, 'bandpass', 650);
    footfall = noiseLayer(buffer, 'bandpass', 1120);
    wings = context.createOscillator();
    wings.type = 'triangle';
    const wingGain = context.createGain();
    wingGain.gain.value = .46;
    wings.connect(wingGain).connect(flutter);
    wings.start();
    wingbeat=context.createOscillator();
    wingbeat.frequency.value=11;
    const modulation=context.createGain();
    modulation.gain.value=.42;
    wingbeat.connect(modulation).connect(flutter.gain);
    wingbeat.start();
  }

  function syncButton() {
    button.setAttribute('aria-pressed', String(enabled));
    button.textContent = enabled ? 'On' : 'Off';
  }
  async function ensureStarted() {
    if (!enabled || !AudioContext) return;
    try {
      if (!context) initialize();
      if (context.state === 'suspended') await context.resume();
      refreshVolume();
    } catch {}
  }
  button.disabled = !AudioContext;
  syncButton();
  if (AudioContext) {
    ensureStarted();
    const unlock = () => {
      ensureStarted();
      if (context && context.state === 'running') {
        window.removeEventListener('pointerdown', unlock, true);
        window.removeEventListener('keydown', unlock, true);
      }
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
  }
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
        button.textContent = 'Unavailable';
        button.disabled = true;
        return;
      }
    }
    syncButton();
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
      const root = animal.root || animal.turtle;
      const gap = camera.position.distanceTo(root.position);
      if (root.visible && gap < distance) {
        source = animal;
        distance = gap;
      }
    }
    return {source, distance};
  }

  function animalCall(pan, volume, type) {
    const output = context.createStereoPanner();
    output.pan.value = pan;
    output.connect(master);
    const peaks = type==='bat' ? [3950,3640,4180] : type==='migrant' ? [1240,1560,1030] : [2440,2840,2540];
    const spacing = type==='bat' ? .067 : type==='migrant' ? .19 : .14;
    const length = type==='bat' ? .035 : .125;
    for (const [i, peak] of peaks.entries()) {
      const start = context.currentTime + i * spacing;
      const voice = context.createOscillator();
      const envelope = context.createGain();
      voice.type = 'triangle';
      voice.frequency.setValueAtTime(peak * .79, start);
      voice.frequency.exponentialRampToValueAtTime(peak, start + length*.26);
      voice.frequency.exponentialRampToValueAtTime(peak * .73, start + length*.84);
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(volume, start + length*.14);
      envelope.gain.exponentialRampToValueAtTime(.0001, start + length*.88);
      voice.connect(envelope).connect(output);
      voice.start(start);
      voice.stop(start + length);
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
    update(camera, animals, hatchlings, migrant, shoreZ, shoreY, waveHeight, wavePhase, time) {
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
        level(buzz.gain.gain, (firefly.source ? .37 : .48) * (1 - insect.distance / radius) ** 2);
        level(wings.frequency, firefly.source ? 123 : 96);
        level(wingbeat.frequency, firefly.source ? 11 : 17);
        level(buzz.pan.pan, panTo(camera, x, z));
      } else {
        level(buzz.gain.gain, 0);
      }

      const turtle=nearest(camera,hatchlings.filter(hatchling=>hatchling.audioMoving),.9);
      const crab=nearest(camera,[animals.crab?.audioMoving ? animals.crab : null],1.6);
      for(const [crawler,channel,radius,rate,volume] of [[turtle,sand,.9,9,.16],[crab,footfall,1.6,19,.10]]){
        if(crawler.source){
          const {x,z}=(crawler.source.root||crawler.source.turtle).position;
          const steps=(.5+.5*Math.sin(time*rate))**3;
          level(channel.gain.gain,volume*steps*(1-crawler.distance/radius)**2,.055);
          level(channel.pan.pan,panTo(camera,x,z));
        }else level(channel.gain.gain,0);
      }
      // Audible stand-in for a bat detector during a close pass.
      const bat=nearest(camera,animals.bats,5.5);
      if(bat.source&&time>=nextBatCall){
        const {x,z}=bat.source.root.position;
        animalCall(panTo(camera,x,z),.015*(1-bat.distance/5.5)**2+.001,'bat');
        nextBatCall=time+1.45;
      }

      const passingBird = nearest(camera, [migrant], 30);
      const bird = passingBird.source ? passingBird : nearest(camera, animals.plovers, 30);
      if (bird.source !== closeBird) {
        closeBird = bird.source;
        nextCall = Math.min(nextCall, time + .55);
      }
      if (bird.source && time >= nextCall) {
        const {x, z} = bird.source.root.position;
        animalCall(panTo(camera, x, z), .022 * (1 - bird.distance / 30) ** 2 + .001, bird.source===migrant?'migrant':'plover');
        nextCall = time + 5 + Math.random() * 5;
      }
    },
    get active() {
      return enabled && inScene && !document.hidden;
    },
  };
};
