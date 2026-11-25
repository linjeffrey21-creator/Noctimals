(() => {
  const cellSize=2;
  const columns=230,rows=145;
  const west=-230,south=-197;

  function cellAt(x,z){
    const col=Math.floor((x-west)/cellSize),row=Math.floor((z-south)/cellSize);
    return col>=0&&col<columns&&row>=0&&row<rows?{col,row,index:row*columns+col}:null;
  }

  function impression(x,z,mark){
    const scale=mark.scale??1;
    const dx=x-mark.x,dz=z-mark.z;
    const across=dx*mark.cos-dz*mark.sin;
    const along=dx*mark.sin+dz*mark.cos;
    const r=Math.hypot(across/(.087*scale),along/(.15*scale));
    if(r>1.55)return 0;
    const depression=-.022*Math.max(0,1-r*r)**2;
    // A backward flipper stroke piles more sand at the trailing edge.
    const tail=r>0?along/(.15*scale*r):0;
    const rim=.008*(1-.65*tail)*Math.max(0,1-Math.abs(r-1.10)/.44)**2;
    return (depression+rim)*scale;
  }

  function makeSurface(T,baseGeometry,material){
    const originalIndices=baseGeometry.index.array.slice();
    const patches=new Map();
    const dirty=new Set();
    const group=new T.Group();
    baseGeometry.setAttribute('sandIndentation',new T.Float32BufferAttribute(new Float32Array(baseGeometry.attributes.position.count),1));

    function patchFor(cell){
      let patch=patches.get(cell.index);
      if(patch)return patch;
      const x=west+cell.col*cellSize,z=south+cell.row*cellSize;
      const mesh=new T.Mesh(new T.BufferGeometry(),material);mesh.receiveShadow=true;group.add(mesh);
      patch={mesh,x,z,marks:[]};patches.set(cell.index,patch);
      const start=cell.index*6;
      baseGeometry.index.array.fill(originalIndices[start],start,start+6);
      baseGeometry.index.needsUpdate=true;
      return patch;
    }

    function stamp(x,z,angle,scale=1){
      const radius=.25*scale;
      const mark={x,z,cos:Math.cos(angle),sin:Math.sin(angle),scale,radius};
      const offsets=[-radius,0,radius];
      const touched=new Map();
      for(const dx of offsets)for(const dz of offsets){
        const cell=cellAt(x+dx,z+dz);
        if(cell)touched.set(cell.index,cell);
      }
      for(const cell of touched.values()){
        const patch=patchFor(cell);
        patch.marks.push(mark);
        dirty.add(patch);
      }
    }

    function samplesAlong(origin,size,marks,axis){
      const end=origin+size;
      const values=new Set([origin,end]);
      for(const mark of marks)for(let i=-7;i<=7;i++){
        const value=Math.round((mark[axis]+mark.radius*i/7)*1000)/1000;
        if(value>origin&&value<end)values.add(value);
      }
      return Array.from(values).sort((a,b)=>a-b);
    }

    function displacementAt(x,z,marks){
      let height=0;
      for(const mark of marks){
        if(Math.abs(x-mark.x)<=mark.radius&&Math.abs(z-mark.z)<=mark.radius)height+=impression(x,z,mark);
      }
      const scale=marks[0].scale;
      return Math.min(.014*scale,Math.max(-.05*scale,height));
    }

    function heightOffsetAt(x,z){
      const cell=cellAt(x,z);
      const patch=cell&&patches.get(cell.index);
      return patch?displacementAt(x,z,patch.marks):0;
    }

    function flush(){
      for(const {mesh,x,z,marks} of dirty){
        const positions=[],normals=[],indentation=[],uv=[],indices=[];
        const limit=marks[0].scale;
        const divisions=8,size=cellSize/divisions;
        const cell=cellAt(x,z);
        const a=cell.row*(columns+1)+cell.col,b=a+1,c=a+columns+1,d=c+1;
        const heights=[a,b,c,d].map(index=>baseGeometry.attributes.position.getY(index));
        const source=baseGeometry.attributes.normal;
        const step=.001;
        for(let j=0;j<divisions;j++)for(let i=0;i<divisions;i++){
          const sectionX=x+i*size,sectionZ=z+j*size;
          const sectionMarks=marks.filter(mark=>
            mark.x+mark.radius>=sectionX&&mark.x-mark.radius<=sectionX+size&&
            mark.z+mark.radius>=sectionZ&&mark.z-mark.radius<=sectionZ+size
          );
          const xs=samplesAlong(sectionX,size,sectionMarks,'x');
          const zs=samplesAlong(sectionZ,size,sectionMarks,'z');
          const stride=xs.length,offset=positions.length/3;
          for(let row=0;row<zs.length;row++){
            const pz=zs[row];
            const nearby=sectionMarks.filter(mark=>Math.abs(pz-mark.z)<=mark.radius);
            for(let col=0;col<stride;col++){
              const px=xs[col];
              let displacement=0;
              for(const mark of nearby)if(Math.abs(px-mark.x)<=mark.radius)displacement+=impression(px,pz,mark);
              displacement=Math.min(.014*limit,Math.max(-.05*limit,displacement));
              const u=(px-x)/cellSize,v=(pz-z)/cellSize;
              const upper=u+v<=1;
              const weights=upper?[1-u-v,u,v,0]:[0,1-v,1-u,u+v-1];
              // Keep undisturbed patch edges on the original terrain triangles.
              const baseHeight=heights.reduce((sum,height,k)=>sum+height*weights[k],0);
              positions.push(px,baseHeight+displacement,pz);
              const blend=axis=>source.array[3*a+axis]*weights[0]+source.array[3*b+axis]*weights[1]
                +source.array[3*c+axis]*weights[2]+source.array[3*d+axis]*weights[3];
              let nx=blend(0),ny=blend(1),nz=blend(2);
              if(nearby.some(mark=>Math.abs(px-mark.x)<=mark.radius+step)){
                nx-=ny*(displacementAt(px+step,pz,marks)-displacementAt(px-step,pz,marks))/(2*step);
                nz-=ny*(displacementAt(px,pz+step,marks)-displacementAt(px,pz-step,marks))/(2*step);
              }
              const magnitude=Math.hypot(nx,ny,nz)||1;
              normals.push(nx/magnitude,ny/magnitude,nz/magnitude);
              indentation.push(-displacement/limit);
              uv.push((px-west)/(columns*cellSize),1-(pz-south)/(rows*cellSize));
              if(row<zs.length-1&&col<stride-1){
                const a=offset+row*stride+col;
                indices.push(a,a+stride,a+1,a+stride,a+stride+1,a+1);
              }
            }
          }
        }
        const geometry=new T.BufferGeometry();
        geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
        geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
        geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
        geometry.setAttribute('sandIndentation',new T.Float32BufferAttribute(indentation,1));
        geometry.setIndex(indices);
        geometry.computeBoundingSphere();
        mesh.geometry.dispose();
        mesh.geometry=geometry;
      }
      dirty.clear();
    }

    function reset(){
      if(!patches.size)return;
      for(const {mesh} of patches.values()){group.remove(mesh);mesh.geometry.dispose();}
      patches.clear();dirty.clear();
      baseGeometry.index.array.set(originalIndices);baseGeometry.index.needsUpdate=true;
    }

    return {group,stamp,flush,reset,heightOffsetAt};
  }

  window.rockawaySand={columns,rows,cellAt,impression,makeSurface};
})();
