import React,{useLayoutEffect,useRef} from "react";
import {Group} from "three";
import {useThree} from "../../components/islandFiber";
import {SHORE_LIFT, DISTRICT_SHORE_X} from "../../app/_lib/islandBridges";
import {sceneBlocksShore} from "../../app/_lib/shoreClearance";

// Plots at the shore, plus the deck corridor back toward the main disk.
// The island base (disk, cone, and the rest of that group) is not a decoration.
// Bridge meshes are children of this group and are skipped. Anything else in either box defers the shore.
export default function ShoreClearance({children,revision,onResult}:{
 children:React.ReactNode;revision:readonly unknown[];onResult:(clear:boolean)=>void;
}){
 const root=useRef<Group>(null);
 const scene=useThree(s=>s.scene);
 useLayoutEffect(()=>{
  if(!root.current)return;
  const shore=root.current;
  let clear=true;
  try {
   scene.updateMatrixWorld(true);
   clear=!sceneBlocksShore(scene, shore);
  } catch {
   clear=false;
  }
  shore.visible=clear;
  onResult(clear);
 },[scene,onResult,...revision]);
 return <group ref={root} position={[DISTRICT_SHORE_X,SHORE_LIFT,0]}>{children}</group>;
}
