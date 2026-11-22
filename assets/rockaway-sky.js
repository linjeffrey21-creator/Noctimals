/* J2000 equatorial coordinates in degrees and visual magnitudes. Bright-star
 * subset for offline use. See HYG catalog documentation in About Me. */
(() => {
  const anchors = [
    ['Polaris',37.9546,89.2641,1.98],['Kochab',222.6764,74.1555,2.08],
    ['Pherkad',230.1822,71.8340,3.05],['Yildun',263.0538,86.5865,4.35],
    ['Dubhe',165.9320,61.7510,1.79],['Merak',165.4603,56.3824,2.37],
    ['Phecda',178.4577,53.6948,2.44],['Megrez',183.8565,57.0326,3.31],
    ['Alioth',193.5073,55.9598,1.76],['Mizar',200.9814,54.9254,2.23],['Alkaid',206.8852,49.3133,1.85],
    ['Caph',2.2945,59.1498,2.28],['Schedar',10.1268,56.5373,2.24],
    ['Gamma Cas',14.1771,60.7167,2.47],['Ruchbah',21.4540,60.2353,2.68],['Segin',28.5989,63.6701,3.35],
    ['Betelgeuse',88.7929,7.4071,.42],['Bellatrix',81.2828,6.3497,1.64],
    ['Mintaka',83.0017,-.2991,2.23],['Alnilam',84.0534,-1.2019,1.69],['Alnitak',85.1897,-1.9426,1.74],
    ['Saiph',86.9391,-9.6696,2.06],['Rigel',78.6345,-8.2016,.13],
    ['Vega',279.2347,38.7837,.03],['Deneb',310.3580,45.2803,1.25],['Altair',297.6958,8.8683,.77],
    ['Sadr',305.5571,40.2567,2.23],['Albireo',292.6803,27.9597,3.05],
    ['Gienah',311.5528,33.9703,2.46],['Fawaris',296.2437,45.1308,2.86],
    ['Sirius',101.2872,-16.7161,-1.46],['Procyon',114.8255,5.2250,.34],
    ['Capella',79.1723,45.9980,.08],['Arcturus',213.9153,19.1824,-.05],
    ['Spica',201.2982,-11.1613,.98],['Regulus',152.0936,11.9672,1.35],
    ['Aldebaran',68.9802,16.5093,.85],['Antares',247.3519,-26.4320,1.06],
    ['Pollux',116.3289,28.0262,1.14],['Castor',113.6494,31.8883,1.58],
    ['Fomalhaut',344.4127,-29.6222,1.16],['Alpheratz',2.0969,29.0904,2.06],
    ['Markab',346.1902,15.2053,2.49],['Scheat',345.9436,28.0828,2.42],['Algenib',3.3090,15.1836,2.83],
  ];
  const figures = {
    'Big Dipper':[['Dubhe','Merak','Phecda','Megrez','Dubhe'],['Megrez','Alioth','Mizar','Alkaid']],
    Cassiopeia:[['Caph','Schedar','Gamma Cas','Ruchbah','Segin']],
    Orion:[['Betelgeuse','Bellatrix','Mintaka','Rigel','Saiph','Alnitak','Betelgeuse'],['Mintaka','Alnilam','Alnitak']],
    'Northern Cross':[['Deneb','Sadr','Albireo'],['Gienah','Sadr','Fawaris']],
    'Summer Triangle':[['Vega','Deneb','Altair','Vega']],
    'Great Square of Pegasus':[['Alpheratz','Scheat','Markab','Algenib','Alpheratz']],
  };
  const radians=Math.PI/180;
  function horizontal(ra,dec,time,latitude,longitude){
    const days=time/86400000+2440587.5-2451545;
    const sidereal=(280.46061837+360.98564736629*days+longitude)%360;
    const hour=(sidereal-ra)*radians;
    return horizontalVector(hour,dec*radians,latitude*radians);
  }
  function horizontalVector(hour,declination,phi){
    return [
      -Math.cos(declination)*Math.sin(hour),
      Math.sin(declination)*Math.sin(phi)+Math.cos(declination)*Math.cos(hour)*Math.cos(phi),
      Math.cos(declination)*Math.cos(hour)*Math.sin(phi)-Math.sin(declination)*Math.cos(phi),
    ];
  }
  function starProjection(time,latitude,longitude){
    const engine=window.Astronomy;
    if(!engine)return (ra,dec)=>horizontal(ra,dec,time,latitude,longitude);
    const date=engine.MakeTime(new Date(time));
    const rotation=engine.Rotation_EQJ_HOR(date,new engine.Observer(latitude,longitude,0));
    return (ra,dec)=>{
      const longitudeRadians=ra*radians,latitudeRadians=dec*radians;
      const cosDec=Math.cos(latitudeRadians);
      const vector=new engine.Vector(cosDec*Math.cos(longitudeRadians),cosDec*Math.sin(longitudeRadians),Math.sin(latitudeRadians),date);
      const local=engine.RotateVector(rotation,vector);
      // Astronomy Engine uses north, west, up. The scene uses east, up, south.
      return [-local.y,local.z,-local.x];
    };
  }
  // NOAA fractional-year approximation, with all clock inputs in UTC.
  function solarDirection(time,latitude,longitude){
    const year=new Date(time).getUTCFullYear();
    const start=Date.UTC(year,0,1);
    const day=(time-start)/86400000;
    const minutes=(day-Math.floor(day))*1440;
    const gamma=2*Math.PI*(day-.5)/((Date.UTC(year+1,0,1)-start)/86400000);
    const equation=229.18*(.000075+.001868*Math.cos(gamma)-.032077*Math.sin(gamma)-.014615*Math.cos(2*gamma)-.040849*Math.sin(2*gamma));
    const declination=.006918-.399912*Math.cos(gamma)+.070257*Math.sin(gamma)-.006758*Math.cos(2*gamma)
      +.000907*Math.sin(2*gamma)-.002697*Math.cos(3*gamma)+.00148*Math.sin(3*gamma);
    const hour=((minutes+equation+4*longitude)/4-180)*radians;
    return horizontalVector(hour,declination,latitude*radians);
  }
  const solarElevation=(...args)=>Math.asin(solarDirection(...args)[1])/radians;
  window.rockawaySky={anchors,figures,horizontal,starProjection,solarElevation,solarDirection};
})();
