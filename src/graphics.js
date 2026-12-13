/*!
The MIT License

Copyright © 2010-2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
*/
import {WebGLRenderer,Scene,PerspectiveCamera,OrthographicCamera,Mesh,MeshPhongMaterial,SphereGeometry,DirectionalLight,HemisphereLight,BufferGeometry,Float32BufferAttribute,DoubleSide} from 'three'

// Positions are in camera space, shared with the vector axes and accessible hit areas.
window.createAtlasRenderer=canvas=>{
 const renderer=new WebGLRenderer({canvas,alpha:true,antialias:true})
 const scene=new Scene(),sphere=new SphereGeometry(1,24,16)
 const key=new DirectionalLight(0xffffff,2.35),rim=new DirectionalLight(0xc4d8ff,1.5)
 key.position.set(-4,6,5)
 rim.position.set(2,2,-4)
 scene.add(key,rim,new HemisphereLight(0xffffff,0xbcc4df,1.65))
 const balls=[],panels=[]
 let width,height,camera
 function panel(i,vertices,color,alpha,shaded){
  if(!panels[i]){
   const geometry=new BufferGeometry()
   const material=new MeshPhongMaterial({side:DoubleSide,transparent:true,depthWrite:false,flatShading:true,shininess:14})
   panels[i]=new Mesh(geometry,material)
   scene.add(panels[i])
  }
  const mesh=panels[i],geo=mesh.geometry
  const values=vertices.flatMap(p=>p.eye)
  if(geo.attributes.position?.array.length!==values.length){
   geo.dispose()
   geo.setAttribute('position',new Float32BufferAttribute(values,3))
  }else{
   geo.attributes.position.array.set(values)
   geo.attributes.position.needsUpdate=true
  }
  geo.computeBoundingSphere()
  mesh.visible=true
  mesh.material.color.set(color)
  mesh.material.emissive.set(color).multiplyScalar(shaded ? .1 : .42)
  mesh.material.opacity=alpha
  mesh.material.forceSinglePass=true
 }
 function paint({w,h,scale,perspective,ox,oy,points,colors,planes,faces}){
  if(width!==w||height!==h){
   width=w;height=h
   renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1))
   renderer.setSize(w,h,false)
  }
  if(perspective){
   const dist=1/perspective
   camera=new PerspectiveCamera(Math.atan(h/(2*scale*dist))*360/Math.PI,w/h,.01,dist+10)
   camera.position.z=dist
  }else{
   camera=new OrthographicCamera(-w/2/scale,w/2/scale,h/2/scale,-h/2/scale,.01,30)
   camera.position.z=10
  }
  camera.setViewOffset(w,h,-ox,-oy,w,h)
  for(const mesh of panels)mesh.visible=false
  let n=0
  for(const plane of planes){
   const [a,b,c,d]=plane.vertices
   panel(n++,[a,b,c,a,c,d],plane.color,.12,false)
  }
  for(const face of faces)panel(n++,face.vertices,face.color,face.alpha,true)
  points.forEach((m,i)=>{
   if(!balls[i]){
    balls[i]=new Mesh(sphere,new MeshPhongMaterial({specular:0x999999,shininess:42}))
    scene.add(balls[i])
   }
   const ball=balls[i]
   ball.visible=true
   ball.position.set(...m.eye)
   ball.scale.setScalar(m.radius/scale)
   ball.material.color.set(colors[m.provider])
   ball.material.emissive.copy(ball.material.color).multiplyScalar(.1)
   const muted=m.alpha<1
   if(ball.material.transparent!==muted){
    ball.material.transparent=muted
    ball.material.depthWrite=!muted
    ball.material.needsUpdate=true
   }
   ball.material.opacity=m.alpha
  })
  for(let i=points.length;i<balls.length;i++)balls[i].visible=false
  renderer.render(scene,camera)
 }
 return {paint}
}
