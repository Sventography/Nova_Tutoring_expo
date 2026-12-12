import React,{useLayoutEffect,useRef} from "react";
import {Box3,Group,InstancedMesh,Matrix4,Mesh,Object3D,Vector3} from "three";
import {useThree} from "../../components/islandFiber";
import {SHORE_LIFT, DECK_CLEARANCE_MIN_X, DISTRICT_SHORE_X} from "../../app/_lib/islandBridges";

// Plots at the shore, plus the deck corridor back toward the main disk.
// The corridor starts outside the grass cylinder so the island itself does not defer the shore.
// Bridge meshes are children of this group and are skipped. Anything else in either box defers the shore.
const plot=new Box3(new Vector3(DISTRICT_SHORE_X-6.2,-.6,-2.2),new Vector3(DISTRICT_SHORE_X+6.2,3.2,2.2));
const deck=new Box3(new Vector3(DECK_CLEARANCE_MIN_X,-.6,-2.2),new Vector3(DISTRICT_SHORE_X-6.2,3.2,2.2));
function hitsParcel(box:Box3){return plot.intersectsBox(box)||deck.intersectsBox(box);}
export default function ShoreClearance({children,revision,onResult}:{
 children:React.ReactNode;revision:readonly unknown[];onResult:(clear:boolean)=>void;
}){
 const root=useRef<Group>(null);
 const scene=useThree(s=>s.scene);
 useLayoutEffect(()=>{
  if(!root.current)return;
  const shore=root.current, bounds=new Box3(),instance=new Matrix4();
  let clear=true;
  try {
   scene.updateMatrixWorld(true);
   scene.traverse(node=>{
    if(!clear||!(node instanceof Mesh))return;
    for(let p:Object3D|null=node;p;p=p.parent)if(p===shore)return;
    const g=node.geometry;
    if(!g)return;
    if(!g.boundingBox)g.computeBoundingBox();
    if(!g.boundingBox){clear=false;return;}
    if(node instanceof InstancedMesh){
     for(let i=0;clear&&i<node.count;i++){
       node.getMatrixAt(i,instance);
       if(hitsParcel(bounds.copy(g.boundingBox).applyMatrix4(instance).applyMatrix4(node.matrixWorld)))clear=false;
     }
    }else if(hitsParcel(bounds.copy(g.boundingBox).applyMatrix4(node.matrixWorld)))clear=false;
   });
  } catch {
   clear=false;
  }
  shore.visible=clear;
  onResult(clear);
 },[scene,onResult,...revision]);
 return <group ref={root} position={[DISTRICT_SHORE_X,SHORE_LIFT,0]}>{children}</group>;
}
