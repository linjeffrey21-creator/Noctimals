(() => {
  const year=2025;
  const dimension=600;
  const naturalLuminance=.174;
  const atlasUrl='https://djlorenz.github.io/astronomy/binary_tiles';

  function tileAt(lat,lng){
    if(!Number.isFinite(lat)||!Number.isFinite(lng)||lat< -65||lat>=75)throw new RangeError('Location is outside the atlas');
    const along=((lng+180)%360+360)%360;
    const up=lat+65;
    const x=Math.floor(along/5),y=Math.floor(up/5);
    const toIndex=degrees=>Math.min(dimension-1,Math.floor(degrees*120));
    return {x:x+1,y:y+1,col:toIndex(along-5*x),row:toIndex(up-5*y)};
  }

  function decodeTile(bytes,{row,col}){
    if(bytes.byteLength!==dimension**2+1)throw new Error('Unexpected atlas tile size');
    const signed=new Int8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    let sample=128*signed[0]+signed[1];
    for(let i=1;i<=row;i++)sample+=signed[dimension*i+1];
    for(let j=1;j<=col;j++)sample+=signed[dimension*row+1+j];
    if(sample<0||sample>1000)throw new Error('Invalid sky brightness sample');
    const ratio=Math.expm1(.0195*sample)/39;
    return {year,ratio,artificialLuminance:ratio*naturalLuminance,magnitude:22-2.5*Math.log10(1+ratio)};
  }

  async function sample(lat,lng){
    const tile=tileAt(lat,lng);
    const response=await fetch(`${atlasUrl}/${year}/binary_tile_${tile.x}_${tile.y}.dat.gz`,{signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw new Error('Sky brightness atlas unavailable');
    const raw=new Uint8Array(await response.arrayBuffer());
    let bytes=raw;
    if(raw[0]===31&&raw[1]===139){
      const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
      bytes=new Uint8Array(await new Response(stream).arrayBuffer());
    }
    return decodeTile(bytes,tile);
  }

  function regionalGlow(atlas){
    // A bounded display mapping. The ratio is preserved separately for the data readout.
    return atlas ? Math.min(.58,.32*Math.log10(1+atlas.ratio)) : 0;
  }
  function nakedEyeLimit(atlas){
    // Crumey (2014), Eq. 53, with the paper's illustrative field factor F=2.
    const luminance=(naturalLuminance+(atlas?.artificialLuminance??0))*.001;
    const threshold=2*(6.505e-4*luminance**.25-8.461e-4*Math.sqrt(luminance))**2;
    return -2.5*Math.log10(threshold/2.54e-6);
  }

  window.rockawaySkyglow={tileAt,decodeTile,sample,regionalGlow,nakedEyeLimit};
})();
