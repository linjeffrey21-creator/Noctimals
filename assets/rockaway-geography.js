(() => {
  // Beach 97th Street boardwalk reference point. World +X follows the boardwalk
  // east-northeast; +Z points toward the Atlantic. Scene origin is 14 m seaward.
  const boardwalk={lat:40.582806,lng:-73.817611};
  const angle=21.3*Math.PI/180;
  const metresPerLatitude=111060;
  const metresPerLongitude=111320*Math.cos(boardwalk.lat*Math.PI/180);
  function eastSouthToWorld(east,south){
    return [east*Math.cos(angle)-south*Math.sin(angle),east*Math.sin(angle)+south*Math.cos(angle)];
  }
  function toWorld(longitude,latitude){
    const [x,z]=eastSouthToWorld((longitude-boardwalk.lng)*metresPerLongitude,(boardwalk.lat-latitude)*metresPerLatitude);
    return [x,z-14];
  }
  function toGeographic(x,z){
    const cross=z+14;
    const east=x*Math.cos(angle)+cross*Math.sin(angle);
    const south=-x*Math.sin(angle)+cross*Math.cos(angle);
    return {lat:boardwalk.lat-south/metresPerLatitude,lng:boardwalk.lng+east/metresPerLongitude};
  }
  function buildFootprintQuery(){
    return 'https://services2.arcgis.com/IsDCghZ73NgoYoz5/ArcGIS/rest/services/NYC_Building_Footprint/FeatureServer/0/query?'+new URLSearchParams({
      where:'1=1',geometry:'-73.8205,40.58212,-73.8149,40.5857',geometryType:'esriGeometryEnvelope',inSR:'4326',outSR:'4326',
      outFields:'FID,NAME,HEIGHTROOF',returnGeometry:'true',resultRecordCount:'500',f:'geojson',
    });
  }
  function buildingShapes(data){
    if(!Array.isArray(data.features))throw new Error('Missing NYC building features');
    const buildings=[];
    for(const {geometry,properties} of data.features){
      const roofFeet=Number(properties?.HEIGHTROOF);
      if(!geometry||!Number.isFinite(roofFeet)||roofFeet<=0)continue;
      const polygons=geometry.type==='Polygon'?[geometry.coordinates]:geometry.type==='MultiPolygon'?geometry.coordinates:[];
      for(const polygon of polygons){
        const rings=polygon.filter(ring=>ring.length>=4).map(ring=>ring.slice(0,-1).map(([lon,lat])=>toWorld(lon,lat)));
        if(!rings.length||!rings.every(ring=>ring.every(point=>point.every(Number.isFinite))))continue;
        const [boundary]=rings;
        const centre=boundary.reduce(([x,z],[px,pz])=>[x+px/boundary.length,z+pz/boundary.length],[0,0]);
        if(Math.abs(centre[0])>220||centre[1]<-185||centre[1]>8)continue;
        buildings.push({rings,centre,height:roofFeet*.3048});
      }
    }
    return buildings.sort((a,b)=>Math.hypot(...a.centre)-Math.hypot(...b.centre));
  }
  window.rockawayGeography={boardwalk,eastSouthToWorld,toWorld,toGeographic,buildFootprintQuery,buildingShapes};
})();
